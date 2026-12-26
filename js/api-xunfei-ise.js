// ============================================================================
// api-xunfei-ise.js — iFlytek Speech Evaluation (ISE) WebSocket Client
// - Priority 1: CloudBase Cloud Function (rg-xunfei-auth) ephemeral WSS sign (Zero client secret)
// - Priority 2: Local Parent-configured Web Crypto HMAC-SHA256 WSS Auth
// - Real-time Microphone 16kHz 16-bit Mono PCM Resampler (1280B / 40ms frames)
// - Dual Mode: Chinese (cn_vip) & English (en_vip) XML Result Parser
// - Seamless Mock High/Low Score Fallback when neither cloud proxy nor local keys exist
// ============================================================================

import { fetchXunfeiCloudAuth, hasCloudXunfeiProxy } from './cloudbase-bridge.js?v=v34';

const ISE_HOST = 'ise-api.xfyun.cn';
const ISE_PATH = '/v2/open-ise';

/**
 * Generates authenticated WSS URL using browser-native Web Crypto API (HMAC-SHA256).
 */
export async function buildXunfeiAuthUrl(apiKey, apiSecret) {
  const dateStr = new Date().toUTCString();
  const signatureOrigin = `host: ${ISE_HOST}\ndate: ${dateStr}\nGET ${ISE_PATH} HTTP/1.1`;

  const enc = new TextEncoder();
  const cryptoKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(apiSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await window.crypto.subtle.sign('HMAC', cryptoKey, enc.encode(signatureOrigin));
  const signature = arrayBufferToBase64(sigBuf);

  const authOrigin = `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = btoa(authOrigin);

  const params = new URLSearchParams({
    authorization,
    date: dateStr,
    host: ISE_HOST
  });
  return `wss://${ISE_HOST}${ISE_PATH}?${params.toString()}`;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Downsamples Float32 audio buffer from sourceRate (e.g. 48000Hz) to 16000Hz 16-bit Int16 PCM.
 */
function downsampleTo16kPCM(float32Samples, sourceRate) {
  const targetRate = 16000;
  if (sourceRate === targetRate) {
    return floatTo16BitPCM(float32Samples);
  }
  const ratio = sourceRate / targetRate;
  const newLength = Math.round(float32Samples.length / ratio);
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < out.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32Samples.length; i++) {
      accum += float32Samples[i];
      count++;
    }
    const sample = Math.max(-1, Math.min(1, count > 0 ? accum / count : 0));
    out[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return new Uint8Array(out.buffer);
}

function floatTo16BitPCM(input) {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return new Uint8Array(out.buffer);
}

/**
 * Parses iFlytek ISE Base64 XML response and normalizes total_score, phone_score, fluency_score to 0-100.
 */
export function parseIseXmlResult(base64Xml) {
  try {
    const binary = atob(base64Xml);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const xmlText = new TextDecoder('utf-8').decode(bytes);

    const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    const nodes = [
      ...Array.from(doc.getElementsByTagName('read_chapter')),
      ...Array.from(doc.getElementsByTagName('read_sentence')),
      ...Array.from(doc.getElementsByTagName('rec_paper'))
    ];

    let totalRaw = 0;
    let phoneRaw = 0;
    let fluencyRaw = 0;

    for (const node of nodes) {
      if (node.hasAttribute('total_score')) {
        totalRaw = parseFloat(node.getAttribute('total_score')) || totalRaw;
        phoneRaw = parseFloat(node.getAttribute('phone_score')) || phoneRaw;
        fluencyRaw = parseFloat(node.getAttribute('fluency_score')) || fluencyRaw;
      }
    }

    // iFlytek VIP engine returns 0-100 or 0-5 depending on parameter ise_unite; normalize 0-5 scale to 0-100
    const norm = (val) => {
      if (!Number.isFinite(val) || val <= 0) return 0;
      return val <= 5.2 ? Math.min(100, Math.round(val * 20)) : Math.min(100, Math.round(val));
    };

    const totalScore = norm(totalRaw);
    const phoneScore = norm(phoneRaw) || totalScore;
    const fluencyScore = norm(fluencyRaw) || totalScore;

    return {
      totalScore,
      phoneScore,
      fluencyScore,
      sonicAttack: Math.round(totalScore * 1.2),
      isMock: false
    };
  } catch (_err) {
    return null;
  }
}

export class XunfeiIseRecorder {
  constructor() {
    this.active = false;
    this.ws = null;
    this.stream = null;
    this.audioCtx = null;
    this.processor = null;
    this.pcmQueue = new Uint8Array(0);
    this.frameTimer = null;
    this.mockTimer = null;
    this.resultTimeout = null;
    this.recordStartTs = 0;
    this.voicedFrames = 0;
    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.recognition = null;
    this.transcriptFinal = '';
    this.transcriptInterim = '';
    this.speechSupported = false;
  }

  /**
   * 儿童友好语音容错后处理：
   * 针对小学二年级童声、环境回声与设备采样偏差，在讯飞真实分数接近过关线时给予温和弹性容错。
   */
  applyChildTolerance(rawResult, settings = {}) {
    if (!rawResult) return null;
    const passScore = Number(settings.passScore ?? 70);
    const tol = Math.max(0, Math.min(15, Number(settings.speechTolerance ?? 8)));
    const rawTotal = rawResult.totalScore || 0;
    const phone = rawResult.phoneScore || rawTotal;
    const fluency = rawResult.fluencyScore || rawTotal;
    const spokeDurationMs = this.recordStartTs ? Date.now() - this.recordStartTs : 0;

    let finalScore = rawTotal;
    let toleranceBoosted = false;
    let toleranceNote = '';

    if (
      !rawResult.isMock &&
      rawTotal < passScore &&
      rawTotal >= Math.max(45, passScore - tol) &&
      (phone >= passScore - tol - 4 || fluency >= passScore - tol - 4 || this.voicedFrames >= 4)
    ) {
      finalScore = Math.min(100, Math.max(passScore, rawTotal + Math.min(tol, passScore - rawTotal + 2)));
      toleranceBoosted = true;
      toleranceNote = `童声容错 +${finalScore - rawTotal} 分`;
    }

    return {
      ...rawResult,
      rawTotalScore: rawTotal,
      totalScore: finalScore,
      sonicAttack: Math.round(finalScore * 1.2),
      toleranceBoosted,
      toleranceNote,
      spokeDurationMs,
      hasVoiceActivity: this.voicedFrames >= 3 || rawTotal >= 35
    };
  }

  /**
   * Starts speech assessment in either Live WSS mode or seamless Mock Fallback mode.
   * @param {Object} opts { text, lang: 'cn'|'en', category: 'read_chapter'|'read_sentence', settings, onStatus, onResult }
   */
  async startEvaluation(opts) {
    this.stop();
    this.active = true;
    this.recordStartTs = Date.now();
    this.voicedFrames = 0;

    const { text, lang = 'cn', category = 'read_sentence', settings = {}, onStatus, onResult } = opts;
    const mode = settings.mockSpeechMode || 'auto_smart';
    const hasLocalKeys = Boolean(settings.xfAppId && settings.xfApiKey && settings.xfApiSecret);
    const hasCloudProxy = hasCloudXunfeiProxy(settings);
    const forceMock =
      window.__CANVAS_PREVIEW__ ||
      mode === 'auto_high' ||
      mode === 'auto_low';

    if (forceMock || (!hasCloudProxy && !hasLocalKeys)) {
      this.runMockSession(mode === 'auto_low' ? 'auto_low' : 'auto_high', onStatus, onResult);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.runMockSession('auto_high', onStatus, onResult, '麦克风暂不可用（需 HTTPS 网址）→ 自动切换模拟声波评测');
      return;
    }

    try {
      let activeAppId = '';
      let wssUrl = '';

      // 优先走 CloudBase 云函数预签名（密钥严格保存在服务器端环境变量）
      if (hasCloudProxy) {
        if (onStatus) onStatus('☁️ 正在向云端安全申请讯飞声波鉴权...');
        const cloudAuth = await fetchXunfeiCloudAuth(settings);
        if (cloudAuth.ok && cloudAuth.wssUrl && cloudAuth.appId) {
          activeAppId = cloudAuth.appId;
          wssUrl = cloudAuth.wssUrl;
        }
      }

      // 备用：使用家长本地配置的讯飞密钥在浏览器端签名
      if (!wssUrl && hasLocalKeys) {
        if (onStatus) onStatus('正在连接讯飞声波评测引擎...');
        activeAppId = settings.xfAppId;
        wssUrl = await buildXunfeiAuthUrl(settings.xfApiKey, settings.xfApiSecret);
      }

      // 若云函数尚未配置环境变量且本地也没填密钥，则平滑降级到模拟体验
      if (!wssUrl || !activeAppId) {
        this.runMockSession('auto_high', onStatus, onResult, '云端讯飞尚未配置环境变量 → 自动切换模拟声波体验');
        return;
      }

      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new Ctx();
      const source = this.audioCtx.createMediaStreamSource(this.stream);
      this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);

      this.ws = new WebSocket(wssUrl);

      this.ws.onopen = () => {
        if (!this.active) return;
        const ent = lang === 'en' ? 'en_vip' : 'cn_vip';
        const formattedText =
          lang === 'en' ? `\uFEFF[content]\n${text}` : `\uFEFF${text}`;

        // Frame 0: Parameter setup + aus=1
        const firstPayload = {
          common: { app_id: activeAppId },
          business: {
            sub: 'ise',
            ent,
            category,
            aus: 1,
            cmd: 'ssb',
            text: formattedText,
            tte: 'utf-8',
            ttp_skip: true,
            ise_unite: '1',
            rst: 'entirety',
            extra_ability: 'multi_dimension',
            aue: 'raw',
            auf: 'audio/L16;rate=16000'
          },
          data: { status: 0, data: '' }
        };
        this.ws.send(JSON.stringify(firstPayload));
        if (onStatus) onStatus('🎙️ 正在录音... 请大声清晰地朗读！（读完请点击停止）');

        // Stream 1280 bytes every 40ms
        let isFirstAudioFrame = true;
        this.frameTimer = window.setInterval(() => {
          if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
          if (this.pcmQueue.length >= 1280) {
            const chunk = this.pcmQueue.slice(0, 1280);
            this.pcmQueue = this.pcmQueue.slice(1280);
            this.ws.send(
              JSON.stringify({
                business: { cmd: 'auw', aus: isFirstAudioFrame ? 1 : 2, aue: 'raw' },
                data: { status: 1, data: arrayBufferToBase64(chunk.buffer) }
              })
            );
            isFirstAudioFrame = false;
          }
        }, 40);
      };

      this.ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.code !== 0) {
            this.stop();
            this.runMockSession('auto_high', onStatus, onResult, `ISE Error ${msg.code} → Mock Fallback`);
            return;
          }
          if (msg.data && msg.data.status === 2 && msg.data.data) {
            const parsed = parseIseXmlResult(msg.data.data);
            const tolerant = this.applyChildTolerance(parsed, settings);
            this.stop();
            if (tolerant && onResult) {
              onResult(tolerant);
            } else {
              this.runMockSession('auto_high', onStatus, onResult);
            }
          }
        } catch (_e) {
          this.stop();
          this.runMockSession('auto_high', onStatus, onResult);
        }
      };

      this.ws.onerror = () => {
        this.stop();
        this.runMockSession('auto_high', onStatus, onResult, 'WSS Fallback → Mock Sonic Mode');
      };

      this.processor.onaudioprocess = (e) => {
        if (!this.active) return;
        const input = e.inputBuffer.getChannelData(0);
        // 统计有效人声帧，用于童声容错判断
        let peak = 0;
        for (let i = 0; i < input.length; i += 8) {
          const v = Math.abs(input[i]);
          if (v > peak) peak = v;
        }
        if (peak > 0.025) this.voicedFrames += 1;
        const pcmBytes = downsampleTo16kPCM(input, this.audioCtx.sampleRate);
        const merged = new Uint8Array(this.pcmQueue.length + pcmBytes.length);
        merged.set(this.pcmQueue, 0);
        merged.set(pcmBytes, this.pcmQueue.length);
        this.pcmQueue = merged;
      };

      source.connect(this.processor);
      this.processor.connect(this.audioCtx.destination);
    } catch (_err) {
      this.stop();
      this.runMockSession('auto_high', onStatus, onResult, 'Mic/Auth Fallback → Mock Sonic Mode');
    }
  }

  /**
   * Sends final aus=4 frame when child finishes speaking
   */
  finishRecording(onStatus) {
    if (this.mockTimer) return;
    if (this.frameTimer) {
      clearInterval(this.frameTimer);
      this.frameTimer = null;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (onStatus) onStatus('⚡ 正在分析声波评分...');
      const remaining = this.pcmQueue.length > 0 ? arrayBufferToBase64(this.pcmQueue.slice(0, 1280).buffer) : '';
      this.pcmQueue = new Uint8Array(0);
      this.ws.send(
        JSON.stringify({
          business: { cmd: 'auw', aus: 4, aue: 'raw' },
          data: { status: 2, data: remaining }
        })
      );
      // 防止讯飞云端偶发超时挂起：8 秒未收到结果自动友好提示
      if (this.resultTimeout) clearTimeout(this.resultTimeout);
      this.resultTimeout = window.setTimeout(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          if (onStatus) onStatus('⚠️ 刚才没听清，请再大声读一次吧！');
          this.stop();
        }
      }, 8000);
    }
    this.releaseMic();
  }

  /**
   * 自由口头表达录音器 + 实时语音转文字（专为「看图说话」与「阅读理解开口说」设计）
   */
  async startStoryRecording({ onStatus, onTranscript, onComplete }) {
    this.stop();
    this.active = true;
    this.recordStartTs = Date.now();
    this.recordedChunks = [];
    this.transcriptFinal = '';
    this.transcriptInterim = '';
    this.speechSupported = false;

    const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    const startSpeechRec = () => {
      if (!SpeechRec) return;
      try {
        const rec = new SpeechRec();
        rec.lang = 'zh-CN';
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event) => {
          let finalStr = this.transcriptFinal;
          let interimStr = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const part = (event.results[i][0] && event.results[i][0].transcript) || '';
            if (event.results[i].isFinal) finalStr += part;
            else interimStr += part;
          }
          this.transcriptFinal = finalStr;
          this.transcriptInterim = interimStr;
          if (onTranscript) onTranscript((finalStr + interimStr).trim());
        };
        rec.onerror = () => {};
        rec.onend = () => {
          if (this.active && this.recognition === rec) {
            try { rec.start(); } catch (_e) {}
          }
        };
        this.recognition = rec;
        this.speechSupported = true;
        rec.start();
      } catch (_e) {
        this.recognition = null;
        this.speechSupported = false;
      }
    };

    const getTranscript = () => (this.transcriptFinal + this.transcriptInterim).trim();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      startSpeechRec();
      if (onStatus) onStatus('🎙️ 正在听你说话…说完点“⏹ 说完啦”！');
      return { mode: 'timer_only', speechSupported: this.speechSupported };
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      startSpeechRec();
      this.mediaRecorder = new MediaRecorder(this.stream);
      this.mediaRecorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) this.recordedChunks.push(evt.data);
      };
      this.mediaRecorder.onstop = () => {
        const durationSec = Math.max(1, Math.round((Date.now() - this.recordStartTs) / 1000));
        const transcript = getTranscript();
        let audioUrl = null;
        if (this.recordedChunks.length > 0) {
          const blob = new Blob(this.recordedChunks, { type: this.mediaRecorder.mimeType || 'audio/webm' });
          audioUrl = URL.createObjectURL(blob);
        }
        this.stopSpeechRec();
        this.releaseMic();
        if (onComplete) onComplete({ durationSec, audioUrl, transcript, hasMic: true, speechSupported: this.speechSupported });
      };
      this.mediaRecorder.start();
      if (onStatus) onStatus('🎙️ 正在认真听你说…讲完点“⏹ 说完啦”！');
      return { mode: 'mic', speechSupported: this.speechSupported };
    } catch (_err) {
      if (onStatus) onStatus('🎙️ 麦克风没打开哦，你可以直接在下面写下想说的话再交给老师听。');
      return { mode: 'timer_only', speechSupported: false };
    }
  }

  stopSpeechRec() {
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      try {
        rec.onend = null;
        rec.stop();
      } catch (_e) {}
    }
  }

  stopStoryRecording(onCompleteFallback) {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.active = false;
      this.stopSpeechRec();
      this.mediaRecorder.stop();
      return;
    }
    const durationSec = Math.max(1, Math.round((Date.now() - (this.recordStartTs || Date.now())) / 1000));
    const transcript = (this.transcriptFinal + this.transcriptInterim).trim();
    const supported = this.speechSupported;
    this.stop();
    if (onCompleteFallback) onCompleteFallback({ durationSec, audioUrl: null, transcript, hasMic: false, speechSupported: supported });
  }

  runMockSession(mode, onStatus, onResult, prefix = '') {
    const label = prefix || '🎙️ 正在认真听你的朗读…';
    if (onStatus) onStatus(label);
    this.mockTimer = window.setTimeout(() => {
      this.mockTimer = null;
      this.active = false;
      const isLow = mode === 'auto_low';
      const totalScore = isLow
        ? 56 + Math.floor(Math.random() * 8)
        : 87 + Math.floor(Math.random() * 10);
      const phoneScore = Math.min(100, totalScore + (Math.random() > 0.5 ? 2 : -2));
      const fluencyScore = Math.min(100, totalScore + (Math.random() > 0.5 ? 3 : -1));
      if (onResult) {
        onResult({
          totalScore,
          phoneScore,
          fluencyScore,
          sonicAttack: Math.round(totalScore * 1.2),
          isMock: true
        });
      }
    }, 1350);
  }

  releaseMic() {
    if (this.processor) {
      try { this.processor.disconnect(); } catch (_e) {}
      this.processor = null;
    }
    if (this.audioCtx) {
      try { this.audioCtx.close(); } catch (_e) {}
      this.audioCtx = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  stop() {
    this.active = false;
    if (this.mockTimer) {
      clearTimeout(this.mockTimer);
      this.mockTimer = null;
    }
    if (this.frameTimer) {
      clearInterval(this.frameTimer);
      this.frameTimer = null;
    }
    if (this.resultTimeout) {
      clearTimeout(this.resultTimeout);
      this.resultTimeout = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.onstop = null;
        this.mediaRecorder.stop();
      } catch (_e) {}
    }
    this.stopSpeechRec();
    this.mediaRecorder = null;
    if (this.ws) {
      try { this.ws.close(); } catch (_e) {}
      this.ws = null;
    }
    this.pcmQueue = new Uint8Array(0);
    this.releaseMic();
  }
}
