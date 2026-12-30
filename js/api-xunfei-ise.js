// ============================================================================
// api-xunfei-ise.js — iFlytek Speech Evaluation (ISE) WebSocket Client
// - Priority 1: CloudBase Cloud Function (rg-xunfei-auth) ephemeral WSS sign (Zero client secret)
// - Priority 2: Local Parent-configured Web Crypto HMAC-SHA256 WSS Auth
// - Real-time Microphone 16kHz 16-bit Mono PCM Resampler (1280B / 40ms frames)
// - Dual Mode: Chinese (cn_vip) & English (en_vip) XML Result Parser
// - Seamless Mock High/Low Score Fallback when neither cloud proxy nor local keys exist
// ============================================================================

import { fetchXunfeiCloudAuth, fetchXunfeiIatCloudAuth, hasCloudXunfeiProxy } from './cloudbase-bridge.js?v=v48';

const ISE_HOST = 'ise-api.xfyun.cn';
const ISE_PATH = '/v2/open-ise';
const IAT_HOST = 'iat-api.xfyun.cn';
const IAT_PATH = '/v2/iat';

async function buildSignedWsUrl(apiKey, apiSecret, host, path) {
  const dateStr = new Date().toUTCString();
  const signatureOrigin = `host: ${host}\ndate: ${dateStr}\nGET ${path} HTTP/1.1`;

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
    host
  });
  return `wss://${host}${path}?${params.toString()}`;
}

/**
 * Generates authenticated WSS URL for iFlytek ISE using browser-native Web Crypto API.
 */
export async function buildXunfeiAuthUrl(apiKey, apiSecret) {
  return await buildSignedWsUrl(apiKey, apiSecret, ISE_HOST, ISE_PATH);
}

/**
 * Generates authenticated WSS URL for iFlytek IAT (speech-to-text) using browser-native Web Crypto API.
 */
export async function buildXunfeiIatAuthUrl(apiKey, apiSecret) {
  return await buildSignedWsUrl(apiKey, apiSecret, IAT_HOST, IAT_PATH);
}

/**
 * 合并讯飞 IAT 动态修正（dwa: 'wpgs'）分片结果并返回实时完整文本
 */
export function mergeIatDynamicResult(slicesMap, resultObj) {
  if (!resultObj || !(slicesMap instanceof Map)) return '';
  let piece = '';
  if (Array.isArray(resultObj.ws)) {
    for (const w of resultObj.ws) {
      if (w && Array.isArray(w.cw) && w.cw[0] && w.cw[0].w) {
        piece += String(w.cw[0].w);
      }
    }
  }
  const sn = Number(resultObj.sn || 0);
  if (resultObj.pgs === 'rpl' && Array.isArray(resultObj.rg) && resultObj.rg.length === 2) {
    const start = Number(resultObj.rg[0]);
    const end = Number(resultObj.rg[1]);
    for (let i = start; i <= end; i++) {
      slicesMap.delete(i);
    }
  }
  slicesMap.set(sn, piece);
  const sortedKeys = [...slicesMap.keys()].sort((a, b) => a - b);
  return sortedKeys.map((k) => slicesMap.get(k) || '').join('').trim();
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

    // 讯飞 IAT 自由口语听写状态
    this.iatWs = null;
    this.iatSlices = new Map();
    this.iatFrameTimer = null;
    this.iatTimeout = null;
    this.storyCompleted = false;
    this.storyStopping = false;
    this.storyEngine = 'none';
    this.storyAudioUrl = null;
    this.storyLastError = '';
    this.storyOnStatus = null;
    this.storyOnTranscript = null;
    this.storyOnComplete = null;
    this.storyFallbackCleanup = null;
  }

  applyIatResultFrame(resultObj) {
    return mergeIatDynamicResult(this.iatSlices, resultObj);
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

    // 在点击手势同步阶段提前创建并唤醒 AudioContext，防 iOS Safari / 微信内置浏览器在 await 后挂起静音
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      try {
        this.audioCtx = new Ctx();
        if (this.audioCtx.state === 'suspended' && typeof this.audioCtx.resume === 'function') {
          this.audioCtx.resume().catch(() => {});
        }
      } catch (_ctxErr) {
        this.audioCtx = null;
      }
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
        if (this.audioCtx) {
          try { this.audioCtx.close(); } catch (_e) {}
          this.audioCtx = null;
        }
        this.runMockSession('auto_high', onStatus, onResult, '云端讯飞尚未配置环境变量 → 自动切换模拟声波体验');
        return;
      }

      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      if (!this.audioCtx && Ctx) {
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended' && typeof this.audioCtx.resume === 'function') {
        await this.audioCtx.resume();
      }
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
   * 优先级：
   *   1. 讯飞 IAT 实时流式听写（dwa:'wpgs' 动态修正，国内平板/微信/全浏览器通用）
   *   2. 浏览器原生 SpeechRecognition（仅作备用，显式透出错误原因，绝不静默吞错）
   */
  async startStoryRecording({ settings = {}, lang = 'zh_cn', onStatus, onTranscript, onComplete } = {}) {
    const isEn = String(lang || '').toLowerCase().startsWith('en');
    this.stop();
    this.active = true;
    this.recordStartTs = Date.now();
    this.recordedChunks = [];
    this.transcriptFinal = '';
    this.transcriptInterim = '';
    this.speechSupported = false;
    this.iatSlices = new Map();
    this.storyCompleted = false;
    this.storyStopping = false;
    this.storyEngine = 'none';
    this.storyAudioUrl = null;
    this.storyLastError = '';
    this.storyOnStatus = onStatus || null;
    this.storyOnTranscript = onTranscript || null;
    this.storyOnComplete = onComplete || null;

    const getCurrentTranscript = () => {
      if (this.storyEngine === 'xunfei_iat') {
        const sortedKeys = [...this.iatSlices.keys()].sort((a, b) => a - b);
        const merged = sortedKeys.map((k) => this.iatSlices.get(k) || '').join('').trim();
        return merged || this.transcriptFinal.trim();
      }
      return (this.transcriptFinal + this.transcriptInterim).trim();
    };

    const finalizeStory = ({ hasMic = true, errorMsg = '', fallbackComplete = null } = {}) => {
      if (this.storyCompleted) return;
      this.storyCompleted = true;
      this.active = false;
      this.storyStopping = false;

      if (this.iatFrameTimer) {
        clearInterval(this.iatFrameTimer);
        this.iatFrameTimer = null;
      }
      if (this.iatTimeout) {
        clearTimeout(this.iatTimeout);
        this.iatTimeout = null;
      }

      const durationSec = Math.max(1, Math.round((Date.now() - (this.recordStartTs || Date.now())) / 1000));
      const transcript = getCurrentTranscript();
      const engine = this.storyEngine;
      const supported = this.speechSupported;
      const cb = fallbackComplete || this.storyOnComplete;

      this.stopSpeechRec();
      if (this.iatWs) {
        const ws = this.iatWs;
        this.iatWs = null;
        try {
          ws.onclose = null;
          ws.onerror = null;
          ws.onmessage = null;
          ws.close();
        } catch (_e) {}
      }

      const emitDone = (audioUrl) => {
        this.releaseMic();
        this.mediaRecorder = null;
        if (cb) {
          cb({
            durationSec,
            audioUrl: audioUrl || this.storyAudioUrl || null,
            transcript,
            hasMic,
            speechSupported: supported,
            engine,
            error: errorMsg || this.storyLastError || ''
          });
        }
      };

      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        const mr = this.mediaRecorder;
        let emitted = false;
        const doneOnce = (u) => {
          if (emitted) return;
          emitted = true;
          emitDone(u);
        };
        const guard = window.setTimeout(() => doneOnce(this.storyAudioUrl), 320);
        mr.onstop = () => {
          clearTimeout(guard);
          let url = null;
          if (this.recordedChunks.length > 0) {
            try {
              const blob = new Blob(this.recordedChunks, { type: mr.mimeType || 'audio/webm' });
              url = URL.createObjectURL(blob);
              this.storyAudioUrl = url;
            } catch (_e) {}
          }
          doneOnce(url);
        };
        try {
          mr.stop();
          return;
        } catch (_e) {
          clearTimeout(guard);
        }
      }

      emitDone(this.storyAudioUrl);
    };
    this._finalizeStorySession = finalizeStory;

    const mapSpeechErrorMsg = (errCode) => {
      switch (String(errCode || '')) {
        case 'not-allowed':
        case 'service-not-allowed':
          return '麦克风权限未打开哦，请在浏览器提示里点“允许”，或点“✏️ 改字”直接输入。';
        case 'audio-capture':
          return '没找到可用的麦克风哦，可以直接点“✏️ 改字”写下你想说的话。';
        case 'no-speech':
          return '刚才声音有点轻没听清，再靠近麦克风大声说一次吧！';
        case 'network':
          return '当前网络语音识别受限，可以先点“✏️ 改字”输入或请家人帮听。';
        default:
          return '暂时没法实时听写，你可以点“✏️ 改字”输入想说的话哦！';
      }
    };

    const startBrowserSpeechFallback = (statusPrefix = '') => {
      const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
      if (!SpeechRec) {
        this.speechSupported = false;
        this.storyEngine = 'none';
        this.storyLastError = '当前浏览器不支持语音听写';
        if (onStatus) {
          onStatus(statusPrefix || '当前设备没法自动听写，你可以点“✏️ 改字”输入想说的话哦！');
        }
        return false;
      }
      try {
        const rec = new SpeechRec();
        rec.lang = isEn ? 'en-US' : 'zh-CN';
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
          const full = (finalStr + interimStr).trim();
          if (onTranscript) onTranscript(full, { engine: 'web_speech', isFinal: false });
        };
        rec.onerror = (evt) => {
          const msg = mapSpeechErrorMsg(evt && evt.error);
          this.storyLastError = msg;
          if (evt && (evt.error === 'not-allowed' || evt.error === 'service-not-allowed' || evt.error === 'network' || evt.error === 'audio-capture')) {
            this.speechSupported = false;
            this.stopSpeechRec();
          }
          if (onStatus) onStatus(`🎙️ ${msg}`);
        };
        rec.onend = () => {
          if (this.active && !this.storyStopping && this.recognition === rec) {
            try { rec.start(); } catch (_e) {}
          }
        };
        this.recognition = rec;
        this.speechSupported = true;
        this.storyEngine = 'web_speech';
        rec.start();
        if (onStatus) onStatus(statusPrefix || '🎙️ 正在认真听你说…讲完点“⏹ 说完啦”！');
        return true;
      } catch (_e) {
        this.recognition = null;
        this.speechSupported = false;
        this.storyEngine = 'none';
        this.storyLastError = '语音听写启动失败';
        if (onStatus) onStatus('🎙️ 暂时没法启动听写，可以点“✏️ 改字”输入想说的话哦！');
        return false;
      }
    };

    const hasLocalKeys = Boolean(settings && settings.xfAppId && settings.xfApiKey && settings.xfApiSecret);
    const hasCloudProxy = hasCloudXunfeiProxy(settings);
    const canTryIat = !window.__CANVAS_PREVIEW__ && (hasCloudProxy || hasLocalKeys);
    const Ctx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);

    const releaseUnusedAudioCtx = () => {
      if (this.audioCtx) {
        try { this.audioCtx.close(); } catch (_e) {}
        this.audioCtx = null;
      }
    };

    // 在点击手势同步阶段提前创建并唤醒 AudioContext，防 iOS Safari / 微信内置浏览器在 await 后挂起静音
    if (canTryIat && Ctx && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        this.audioCtx = new Ctx();
        if (this.audioCtx.state === 'suspended' && typeof this.audioCtx.resume === 'function') {
          this.audioCtx.resume().catch(() => {});
        }
      } catch (_ctxErr) {
        this.audioCtx = null;
      }
    }

    // 尝试申请麦克风（优先带降噪回声消除约束，兼容老设备自动回退 { audio: true }）
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      releaseUnusedAudioCtx();
      const okRec = startBrowserSpeechFallback();
      return { mode: okRec ? 'web_speech' : 'timer_only', speechSupported: okRec, engine: this.storyEngine };
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    } catch (_cErr) {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (_micErr) {
        releaseUnusedAudioCtx();
        this.storyLastError = '麦克风未打开';
        if (onStatus) onStatus('🎙️ 麦克风没打开哦，请在提示里点“允许”，或直接点“✏️ 改字”输入。');
        return { mode: 'timer_only', speechSupported: false, engine: 'none' };
      }
    }

    // 独立挂载可选 MediaRecorder 仅用于本地「▶️ 回放」，失败绝不阻断语音听写
    if (typeof MediaRecorder !== 'undefined') {
      try {
        this.mediaRecorder = new MediaRecorder(this.stream);
        this.mediaRecorder.ondataavailable = (evt) => {
          if (evt.data && evt.data.size > 0) this.recordedChunks.push(evt.data);
        };
        this.mediaRecorder.start();
      } catch (_mrErr) {
        this.mediaRecorder = null;
      }
    }

    // 通道 1：首选讯飞 IAT 实时流式听写（国内平板 / 微信 / iOS / Android 均稳定）
    let staleIatNotice = '';
    if (canTryIat) {
      let activeAppId = '';
      let wssUrl = '';
      if (hasCloudProxy) {
        if (onStatus) onStatus('🎙️ 正在打开耳朵听你说…');
        const cloudAuth = await fetchXunfeiIatCloudAuth(settings);
        if (cloudAuth && cloudAuth.ok && cloudAuth.wssUrl && cloudAuth.appId) {
          const urlStr = String(cloudAuth.wssUrl);
          if (urlStr.includes('iat-api.xfyun.cn')) {
            activeAppId = cloudAuth.appId;
            wssUrl = urlStr;
          } else {
            // 防呆拦截：线上 rg-xunfei-auth 若尚未升级到 v35 会误返回 ise-api.xfyun.cn
            staleIatNotice = '云端语音听写服务待更新，已尝试备用听写';
            this.storyLastError = staleIatNotice;
          }
        }
      }
      if (!wssUrl && hasLocalKeys) {
        activeAppId = settings.xfAppId;
        wssUrl = await buildXunfeiIatAuthUrl(settings.xfApiKey, settings.xfApiSecret);
      }

      if (wssUrl && activeAppId && this.active) {
        try {
          if (!this.audioCtx) {
            if (!Ctx) throw new Error('AudioContext unavailable');
            this.audioCtx = new Ctx();
          }
          if (this.audioCtx.state === 'suspended' && typeof this.audioCtx.resume === 'function') {
            await this.audioCtx.resume();
          }
          const source = this.audioCtx.createMediaStreamSource(this.stream);
          this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);

          this.storyEngine = 'xunfei_iat';
          this.speechSupported = true;
          let wsOpened = false;
          let gotAnyText = false;
          let fallbackTriggered = false;

          const fallbackFromIat = (reasonMsg) => {
            if (fallbackTriggered || this.storyCompleted || !this.active) return;
            fallbackTriggered = true;
            this.storyLastError = reasonMsg;
            if (this.iatFrameTimer) {
              clearInterval(this.iatFrameTimer);
              this.iatFrameTimer = null;
            }
            if (this.iatWs) {
              const oldWs = this.iatWs;
              this.iatWs = null;
              try {
                oldWs.onclose = null;
                oldWs.onerror = null;
                oldWs.onmessage = null;
                oldWs.close();
              } catch (_e) {}
            }
            if (gotAnyText || this.storyStopping) {
              finalizeStory({ hasMic: true, errorMsg: reasonMsg });
              return;
            }
            const okWeb = startBrowserSpeechFallback(`🎙️ ${reasonMsg}，已切换备用听写…`);
            if (!okWeb && onStatus) {
              onStatus(`🎙️ ${reasonMsg}，可以点“✏️ 改字”直接输入想说的话哦！`);
            }
          };

          this.ws = new WebSocket(wssUrl);
          this.iatWs = this.ws;

          this.ws.onopen = () => {
            if (!this.active || this.storyCompleted || this.iatWs !== this.ws) return;
            wsOpened = true;
            const firstPayload = {
              common: { app_id: activeAppId },
              business: isEn
                ? {
                    language: 'en_us',
                    domain: 'iat',
                    vad_eos: 7000,
                    ptt: 1
                  }
                : {
                    language: 'zh_cn',
                    domain: 'iat',
                    accent: 'mandarin',
                    dwa: 'wpgs',
                    vad_eos: 8000,
                    ptt: 1
                  },
              data: {
                status: 0,
                format: 'audio/L16;rate=16000',
                encoding: 'raw',
                audio: ''
              }
            };
            this.ws.send(JSON.stringify(firstPayload));
            if (onStatus) onStatus('🎙️ 正在认真听你说…说完点“⏹ 说完啦”！');

            this.iatFrameTimer = window.setInterval(() => {
              if (!this.iatWs || this.iatWs.readyState !== WebSocket.OPEN) return;
              if (this.pcmQueue.length >= 1280) {
                const chunk = this.pcmQueue.slice(0, 1280);
                this.pcmQueue = this.pcmQueue.slice(1280);
                this.iatWs.send(
                  JSON.stringify({
                    data: {
                      status: 1,
                      format: 'audio/L16;rate=16000',
                      encoding: 'raw',
                      audio: arrayBufferToBase64(chunk.buffer)
                    }
                  })
                );
              }
            }, 40);
          };

          this.ws.onmessage = (evt) => {
            if (this.storyCompleted) return;
            try {
              const msg = JSON.parse(evt.data);
              if (msg.code !== 0) {
                fallbackFromIat(`听写连接波动（${msg.code}）`);
                return;
              }
              if (msg.data && msg.data.result) {
                const liveText = this.applyIatResultFrame(msg.data.result);
                if (liveText) {
                  gotAnyText = true;
                  this.transcriptFinal = liveText;
                }
                if (onTranscript) {
                  onTranscript(liveText, {
                    engine: 'xunfei_iat',
                    isFinal: msg.data.status === 2
                  });
                }
              }
              if (msg.data && msg.data.status === 2) {
                finalizeStory({ hasMic: true });
              }
            } catch (_e) {
              fallbackFromIat('听写消息解析异常');
            }
          };

          this.ws.onerror = () => {
            fallbackFromIat(wsOpened ? '网络晃动导致听写中断' : '实时听写暂时连不上');
          };

          this.ws.onclose = () => {
            if (this.storyCompleted) return;
            if (this.storyStopping || gotAnyText) {
              finalizeStory({ hasMic: true });
            } else if (!fallbackTriggered) {
              fallbackFromIat('听写连接已断开');
            }
          };

          this.processor.onaudioprocess = (e) => {
            if (!this.active || this.storyStopping) return;
            const input = e.inputBuffer.getChannelData(0);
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
          return { mode: 'xunfei_iat', speechSupported: true, engine: 'xunfei_iat' };
        } catch (_iatErr) {
          this.storyEngine = 'none';
          this.speechSupported = false;
        }
      }
    }

    // 通道 2：备用浏览器 SpeechRecognition（先释放未用到的预创建 AudioContext）
    releaseUnusedAudioCtx();
    const okFallback = startBrowserSpeechFallback(
      staleIatNotice ? `🎙️ ${staleIatNotice}…` : ''
    );
    if (!okFallback && staleIatNotice && onStatus) {
      onStatus(`🎙️ ${staleIatNotice}，可以先点“✏️ 改字”输入想说的话哦！`);
    }
    return {
      mode: okFallback ? 'web_speech' : (this.mediaRecorder ? 'mic' : 'timer_only'),
      speechSupported: okFallback,
      engine: this.storyEngine
    };
  }

  stopSpeechRec() {
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      try {
        rec.onend = null;
        rec.onerror = null;
        rec.stop();
      } catch (_e) {}
    }
  }

  stopStoryRecording(onCompleteFallback) {
    if (this.storyCompleted) return;
    this.storyStopping = true;
    this.active = false;

    if (onCompleteFallback && !this.storyOnComplete) {
      this.storyOnComplete = onCompleteFallback;
    }

    // 讯飞 IAT 模式：停定时分片，发尾帧 status:2，释放麦克风并设 3.5 秒超时兜底
    if (this.storyEngine === 'xunfei_iat' && this.iatWs) {
      if (this.iatFrameTimer) {
        clearInterval(this.iatFrameTimer);
        this.iatFrameTimer = null;
      }
      if (this.storyOnStatus) this.storyOnStatus('⚡ 正在整理最后一句话…');
      if (this.iatWs.readyState === WebSocket.OPEN) {
        const tailBytes = this.pcmQueue.length > 0 ? this.pcmQueue : new Uint8Array(0);
        this.pcmQueue = new Uint8Array(0);
        try {
          // 讯飞支持单帧尾包携带余量 PCM（如超出 12800 字节则按小块发中间帧再发尾包）
          const CHUNK = 1280;
          let offset = 0;
          while (tailBytes.length - offset > CHUNK) {
            const part = tailBytes.slice(offset, offset + CHUNK);
            this.iatWs.send(
              JSON.stringify({
                data: {
                  status: 1,
                  format: 'audio/L16;rate=16000',
                  encoding: 'raw',
                  audio: arrayBufferToBase64(part.buffer)
                }
              })
            );
            offset += CHUNK;
          }
          const finalPart = tailBytes.slice(offset);
          this.iatWs.send(
            JSON.stringify({
              data: {
                status: 2,
                format: 'audio/L16;rate=16000',
                encoding: 'raw',
                audio: finalPart.length > 0 ? arrayBufferToBase64(finalPart.buffer) : ''
              }
            })
          );
        } catch (_e) {
          if (this._finalizeStorySession) this._finalizeStorySession({ hasMic: true, fallbackComplete: onCompleteFallback });
          return;
        }
        // 只断开采集节点保留 ws 等最后修正帧
        if (this.processor) {
          try { this.processor.disconnect(); } catch (_e) {}
          this.processor = null;
        }
        if (this.audioCtx) {
          try { this.audioCtx.close(); } catch (_e) {}
          this.audioCtx = null;
        }
        if (this.iatTimeout) clearTimeout(this.iatTimeout);
        this.iatTimeout = window.setTimeout(() => {
          if (this._finalizeStorySession) this._finalizeStorySession({ hasMic: true, fallbackComplete: onCompleteFallback });
        }, 3500);
        return;
      }
    }

    if (this._finalizeStorySession) {
      this._finalizeStorySession({ hasMic: Boolean(this.mediaRecorder || this.stream), fallbackComplete: onCompleteFallback });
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
    this.storyStopping = false;
    this._finalizeStorySession = null;
    if (this.mockTimer) {
      clearTimeout(this.mockTimer);
      this.mockTimer = null;
    }
    if (this.frameTimer) {
      clearInterval(this.frameTimer);
      this.frameTimer = null;
    }
    if (this.iatFrameTimer) {
      clearInterval(this.iatFrameTimer);
      this.iatFrameTimer = null;
    }
    if (this.resultTimeout) {
      clearTimeout(this.resultTimeout);
      this.resultTimeout = null;
    }
    if (this.iatTimeout) {
      clearTimeout(this.iatTimeout);
      this.iatTimeout = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.onstop = null;
        this.mediaRecorder.stop();
      } catch (_e) {}
    }
    this.stopSpeechRec();
    this.mediaRecorder = null;
    if (this.iatWs) {
      try {
        this.iatWs.onclose = null;
        this.iatWs.onerror = null;
        this.iatWs.onmessage = null;
        this.iatWs.close();
      } catch (_e) {}
      this.iatWs = null;
    }
    if (this.ws) {
      try { this.ws.close(); } catch (_e) {}
      this.ws = null;
    }
    this.iatSlices = new Map();
    this.pcmQueue = new Uint8Array(0);
    this.releaseMic();
  }
}
