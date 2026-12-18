// ============================================================================
// api-xunfei-ise.js — iFlytek Speech Evaluation (ISE) WebSocket Client
// - Native Web Crypto API (crypto.subtle) RFC1123 + HMAC-SHA256 WSS Auth
// - Real-time Microphone 16kHz 16-bit Mono PCM Resampler (1280B / 40ms frames)
// - Dual Mode: Chinese (cn_vip) & English (en_vip) XML Result Parser
// - Seamless Mock High/Low Score Fallback when API keys are unconfigured
// ============================================================================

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
  }

  /**
   * Starts speech assessment in either Live WSS mode or seamless Mock Fallback mode.
   * @param {Object} opts { text, lang: 'cn'|'en', category: 'read_chapter'|'read_sentence', settings, onStatus, onResult }
   */
  async startEvaluation(opts) {
    this.stop();
    this.active = true;

    const { text, lang = 'cn', category = 'read_sentence', settings = {}, onStatus, onResult } = opts;
    const hasKeys = Boolean(settings.xfAppId && settings.xfApiKey && settings.xfApiSecret);
    const useMock =
      window.__CANVAS_PREVIEW__ ||
      !hasKeys ||
      settings.mockSpeechMode === 'auto_high' ||
      settings.mockSpeechMode === 'auto_low';

    if (useMock && (!hasKeys || settings.mockSpeechMode !== 'live_only')) {
      this.runMockSession(settings.mockSpeechMode, onStatus, onResult);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.runMockSession('auto_high', onStatus, onResult, 'Mic unavailable (HTTP/Sandbox) → Mock Sonic Scan');
      return;
    }

    try {
      if (onStatus) onStatus('Connecting to Xunfei ISE Sonic Engine...');
      const wssUrl = await buildXunfeiAuthUrl(settings.xfApiKey, settings.xfApiSecret);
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
          common: { app_id: settings.xfAppId },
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
        if (onStatus) onStatus('🎙️ Recording 16kHz PCM... Speak Loud & Clear! (Tap Stop when done)');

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
            this.stop();
            if (parsed && onResult) {
              onResult(parsed);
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
      if (onStatus) onStatus('⚡ Analyzing Sonic Power...');
      const remaining = this.pcmQueue.length > 0 ? arrayBufferToBase64(this.pcmQueue.slice(0, 1280).buffer) : '';
      this.pcmQueue = new Uint8Array(0);
      this.ws.send(
        JSON.stringify({
          business: { cmd: 'auw', aus: 4, aue: 'raw' },
          data: { status: 2, data: remaining }
        })
      );
    }
    this.releaseMic();
  }

  runMockSession(mode, onStatus, onResult, prefix = '') {
    const label = prefix || '🎙️ Mock Sonic Scanner Active — Reading Voice Wave...';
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
    if (this.ws) {
      try { this.ws.close(); } catch (_e) {}
      this.ws = null;
    }
    this.pcmQueue = new Uint8Array(0);
    this.releaseMic();
  }
}
