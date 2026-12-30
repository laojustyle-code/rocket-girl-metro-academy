// ============================================================================
// eggy-3d-engine.js — 离线软胶手办舞台 / WebGL 1
// 支持 6 只角色（蛋小黄/蛋小蓝/蛋小粉/蛋小黑/蛋小红/蛋小绿）专属灵魂眼妆、
// 剧情演出指令 act({ skin, expr, anim, prop })、实时揉捏凹陷、按扁弹飞、
// 咸鱼拍晕、滚蛋冲刺、冰冻连戳破冰、卡门推屁股与凤凰蛋皇冠加冕。
// 零外部依赖，兼容 file:// 双击离线运行。
// ============================================================================
(function (global) {
  'use strict';

  const NS = (global.EggyAcademy = global.EggyAcademy || {});

  const SKINS = [
    {
      id: 'yellow', name: '蛋小黄', emoji: '💛', tag: '元气开心果',
      topHex: '#FFE04A', midHex: '#FFD330', botHex: '#F2B918',
      baseVec: [1.0, 0.83, 0.19], shadowTint: [0.85, 0.62, 0.28], rimColor: [1.0, 0.96, 0.78],
      darkBody: false,
    },
    {
      id: 'blue', name: '蛋小蓝', emoji: '💙', tag: '高冷大侦探',
      topHex: '#84DFEA', midHex: '#62CFE0', botHex: '#43B3C7',
      baseVec: [0.38, 0.81, 0.88], shadowTint: [0.46, 0.67, 0.80], rimColor: [0.84, 0.97, 1.0],
      darkBody: false,
    },
    {
      id: 'pink', name: '蛋小粉', emoji: '🩷', tag: '星光啦啦队',
      topHex: '#FBA6C6', midHex: '#F083AE', botHex: '#DC6194',
      baseVec: [0.94, 0.51, 0.68], shadowTint: [0.80, 0.48, 0.64], rimColor: [1.0, 0.90, 0.95],
      darkBody: false,
    },
    {
      id: 'black', name: '蛋小黑', emoji: '🖤', tag: '酷炫眼罩侠',
      topHex: '#3A3533', midHex: '#282423', botHex: '#1A1717',
      baseVec: [0.16, 0.14, 0.14], shadowTint: [0.58, 0.56, 0.62], rimColor: [0.76, 0.82, 0.98],
      darkBody: true,
    },
    {
      id: 'red', name: '蛋小红', emoji: '❤️', tag: '热血冲锋王',
      topHex: '#FF6B59', midHex: '#EC493A', botHex: '#CE2F24',
      baseVec: [0.93, 0.29, 0.23], shadowTint: [0.78, 0.38, 0.32], rimColor: [1.0, 0.86, 0.82],
      darkBody: false,
    },
    {
      id: 'green', name: '蛋小绿', emoji: '🟢', tag: '隐藏幸运星',
      topHex: '#D6EEA8', midHex: '#BDDFA0', botHex: '#9AC676',
      baseVec: [0.74, 0.87, 0.63], shadowTint: [0.58, 0.72, 0.46], rimColor: [0.94, 1.0, 0.86],
      darkBody: false,
    },
  ];

  function findSkin(id) {
    return SKINS.find(function (s) { return s.id === id; }) || SKINS[0];
  }

  // ---------- 3D 向量与矩阵 ----------
  const V3 = {
    sub: function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    dot: function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross: function (a, b) { return [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]]; },
    norm: function (a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0]/l, a[1]/l, a[2]/l]; },
  };
  function mat4Id() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
  function mat4Mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
      }
    }
    return o;
  }
  function mat4Persp(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    const o = new Float32Array(16);
    o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
    return o;
  }
  function mat4Look(eye, ctr, up) {
    const z = V3.norm(V3.sub(eye, ctr));
    const x = V3.norm(V3.cross(up, z));
    const y = V3.cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
      -V3.dot(x, eye), -V3.dot(y, eye), -V3.dot(z, eye), 1
    ]);
  }
  function mat4T(x, y, z) { const m = mat4Id(); m[12] = x; m[13] = y; m[14] = z; return m; }
  function mat4S(x, y, z) { const m = mat4Id(); m[0] = x; m[5] = y; m[10] = z; return m; }
  function mat4RX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); }
  function mat4RY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); }
  function mat4RZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]); }
  function mat4Inv(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
    inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
    inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
    inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
    inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
    inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
    inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
    inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
    inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
    inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
    inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
    inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
    inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
    inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
    inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
    inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
    let det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
    if (!det) return mat4Id();
    det = 1 / det;
    for (let i = 0; i < 16; i++) inv[i] *= det;
    return inv;
  }
  function tfPt(m, p) {
    const w = m[3]*p[0] + m[7]*p[1] + m[11]*p[2] + m[15] || 1;
    return [(m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12])/w, (m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13])/w, (m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14])/w];
  }

  function calcNorms(pos, norm, idx) {
    norm.fill(0);
    for (let i = 0; i < idx.length; i += 3) {
      const i0 = idx[i]*3, i1 = idx[i+1]*3, i2 = idx[i+2]*3;
      const e1x = pos[i1]-pos[i0], e1y = pos[i1+1]-pos[i0+1], e1z = pos[i1+2]-pos[i0+2];
      const e2x = pos[i2]-pos[i0], e2y = pos[i2+1]-pos[i0+1], e2z = pos[i2+2]-pos[i0+2];
      const nx = e1y*e2z - e1z*e2y, ny = e1z*e2x - e1x*e2z, nz = e1x*e2y - e1y*e2x;
      norm[i0]+=nx; norm[i0+1]+=ny; norm[i0+2]+=nz;
      norm[i1]+=nx; norm[i1+1]+=ny; norm[i1+2]+=nz;
      norm[i2]+=nx; norm[i2+1]+=ny; norm[i2+2]+=nz;
    }
    for (let i = 0; i < norm.length; i += 3) {
      const l = Math.hypot(norm[i], norm[i+1], norm[i+2]) || 1;
      norm[i]/=l; norm[i+1]/=l; norm[i+2]/=l;
    }
  }

  function starPath(ctx, x, y, pts, rOut, rIn) {
    ctx.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const a = (i * Math.PI) / pts - Math.PI / 2;
      const r = i % 2 === 0 ? rOut : rIn;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // Rest-pose shoe offsets, measured in shell coordinates.
  const FOOT_RISE = Object.freeze({"yellow":0.06,"black":0.044,"blue":0.026,"pink":0.016,"green":0.044,"red":0.044});

  function Eggy3DStage(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.onSquish = opts.onSquish || null;
    this.onIceBreak = opts.onIceBreak || null;
    this.onPushPop = opts.onPushPop || null;
    this.onStatus = opts.onStatus || null;
    this.onIceProgress = opts.onIceProgress || null;
    this.onPushProgress = opts.onPushProgress || null;
    this.interactive = opts.interactive !== false;
    this.rafId = null;
    this.destroyed = false;

    this.st = {
      skinId: opts.skin || 'yellow',
      forcedExpr: null, // null = default official face | 'star' | 'squish' | 'stuck' | 'dizzy' | 'frozen' | 'phoenix'
      camYaw: 0.04, camPitch: 0.10, targetYaw: 0.04, targetPitch: 0.10, camDist: opts.camDist || 5.25,
      posY: 0, velY: 0, posX: 0, velX: 0,
      scaleY: 1, velScaleY: 0, targetScaleY: 1,
      tiltZ: 0, velTiltZ: 0, tiltX: 0, velTiltX: 0,
      spinY: 0, velSpinY: 0, rollX: 0, rollTimer: 0,
      hairAngle: 0, hairVel: 0,
      dragging: false, dragMode: 'none', lastX: 0, lastY: 0, startY: 0, lastHit: null,
      lookX: 0, lookY: 0, targetLookX: 0, targetLookY: 0,
      lastTapTs: -Infinity, squishCount: 0,
      frozen: false, freezeMix: 0, freezeTaps: 0,
      stuck: false, pushTaps: 0,
      phoenix: false, crownPop: 0,
      dizzyTimer: 0, slapTimer: 0,
      blinkTimer: 2.2, blinkAmt: 0, blushBoost: 0,
      particles: [],
      lightTheme: opts.lightTheme !== false,
    };

    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true })
            || canvas.getContext('experimental-webgl', { antialias: true, alpha: true });
    this.gl = gl;
    if (!gl) {
      this.lastVP=mat4Id(); this.lastModel=mat4Id();
      this._fallback2d(opts.skin || 'yellow');
      this._bindEvents();
      return;
    }

    // 脸盘与眼睛使用同一套局部坐标。软体位移后再沿当前法线隆起眼球。
    // uPart: 0 通用，1 壳体与脸，2 地面阴影，3 冰，4 手臂，5 袜，6 鞋，7 鱼。
    const VS = `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      attribute vec3 aPos, aNorm;
      attribute vec2 aUv;
      uniform mat4 uMVP, uModel;
      uniform mat3 uNormal;
      uniform float uPart;
      uniform vec4 uEye;
      varying vec3 vWP, vN, vLocal;
      varying vec2 vUv;
      void main() {
        vec3 p = aPos;
        if (uPart == 1.0 && uEye.x > 0.0) {
          vec2 d = (vec2(abs(aUv.x-0.5), aUv.y-0.5) - uEye.zw) / uEye.xy;
          float h = max(0.0, 1.0-dot(d,d));
          p += aNorm * (0.048*h*h);
        }
        vLocal = p;
        vWP = (uModel * vec4(p,1.0)).xyz;
        vN = uNormal * aNorm;
        vUv = aUv;
        gl_Position = uMVP * vec4(p,1.0);
      }`;

    const FS = `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      varying vec3 vWP, vN, vLocal;
      varying vec2 vUv;
      uniform sampler2D uTex, uScene;
      uniform vec2 uPixel;
      uniform vec4 uPress;
      uniform vec3 uCamPos, uBaseColor, uShadowTint, uRimColor;
      uniform mat3 uNormal;
      uniform vec4 uEye;
      uniform float uAlpha, uFreezeMix, uMetallic, uUnlit, uPart, uSpecStrength;
      float sat(float a) { return clamp(a,0.0,1.0); }
      float sq(float x) { return x*x; }
      float spot(vec3 d, float k) { return exp2(-k*dot(d,d)); }
      // 归一化微表面高光，宽主瓣与清漆层共用半角向量
      float lobe(float nh, float rough) {
        float a = rough*rough;
        return sq(a / (1.0-(1.0-a)*nh*nh));
      }
      void main() {
        if (uUnlit > 0.5) {
          float a = uAlpha;
          if (uPart == 2.0) {
            vec2 d = vUv*2.0-1.0;
            a *= sq(max(0.0,1.0-dot(d,d)));
          }
          gl_FragColor = vec4(uBaseColor,a);
          return;
        }
        vec3 N = normalize(vN), V = normalize(uCamPos-vWP);
        vec3 key = normalize(vec3(-0.52,0.92,0.46));
        vec3 H = normalize(key+V);
        float nv = sat(dot(N,V));
        if (uPart == 3.0) {
          // 圆角冰壳的折射只在冰冻时复制一次当前帧，裂纹随连戳加深
          vec3 p = abs(vLocal)/vec3(1.21,1.31,1.04);
          float edge = smoothstep(0.80,1.0,max(min(p.x,p.y),min(max(p.x,p.y),p.z)));
          float frost = sq(1.0-nv);
          vec2 uv = gl_FragCoord.xy*uPixel;
          vec2 offset = (N.xy - 0.36*vLocal.xy)*uPixel.y*(0.021+0.044*edge);
          vec4 refr = texture2D(uScene,uv-offset);
          vec3 ice = mix(vec3(0.56,0.89,1.0),refr.rgb,refr.a*0.86);
          float cracks = texture2D(uTex,vUv).r;
          float streak = smoothstep(0.91,0.97,cos(12.0*vLocal.x-7.0*vLocal.y+0.9));
          ice = mix(ice,vec3(0.18,0.67,0.95),0.12+0.45*edge);
          ice += vec3(0.40,0.70,0.86)*(0.65*frost+0.065*streak+0.58*lobe(sat(dot(H,N)),0.24));
          ice += vec3(0.06,0.11,0.15)*edge;
          ice = mix(ice,vec3(0.94,1.0,1.0),sat(cracks+0.6*edge*streak+0.85*sq(frost)));
          gl_FragColor = vec4(ice,uAlpha*sat(0.63+edge*0.3+cracks*0.38));
          return;
        }
        vec3 base = uBaseColor;
        float ao = 1.0, face = 0.0, eye = 0.0;
        if (uPart == 1.0) {
          vec2 q = vUv-0.5;
          float r = length(q)*2.207;
          face = 1.0-smoothstep(0.995,1.005,r);
          base = mix(base,texture2D(uTex,vUv).rgb,face);
          ao -= 0.23*exp2(-sq((r-1.0)*65.0)) + 0.10*face*smoothstep(0.88,1.0,r);
          vec3 a = abs(vLocal);
          if(uPress.w>0.001) ao *= 1.0-uPress.w*spot(vLocal-uPress.xyz,8.5);
          ao *= 1.0-0.34*spot(vec3(a.x-0.89,vLocal.y+0.21,a.z-0.08),16.0)
                   -0.15*spot(vec3(a.x,vLocal.y-0.93,a.z),92.0);
          if (uEye.x > 0.0 && r < 0.89) {
            vec2 d = (vec2(abs(q.x),q.y)-uEye.zw)/uEye.xy;
            float rr = dot(d,d);
            eye = 1.0-smoothstep(0.94,1.03,rr);
            float bevel = exp2(-sq((rr-1.0)*7.0));
            if (uEye.w>0.0) {
              float lid = smoothstep(-0.57,-0.35,d.y+0.25*d.x);
              eye*=lid; bevel*=lid;
            }
            ao *= 1.0 - (0.12-0.065*d.y)*bevel - 0.11*eye*smoothstep(0.52,1.0,rr);
            vec3 tangent = normalize(uNormal*vec3(sign(q.x)*d.x+0.0001,-d.y,0.19*d.y));
            vec3 slope = tangent-N*dot(tangent,N);
            N = normalize(N+slope*(0.76*eye*max(0.0,1.0-rr)*sqrt(rr)-0.21*bevel));
            nv = sat(dot(N,V));
          }
        } else if (uPart == 4.0) {
          ao = mix(0.62,1.0,smoothstep(-0.12,0.15,vLocal.x));
        } else if (uPart == 5.0) {
          ao = 0.98-0.32*smoothstep(0.13,0.28,vLocal.y);
        } else if (uPart == 6.0) {
          ao = 1.0-0.28*smoothstep(0.02,0.14,vLocal.y);
        } else if (uPart == 7.0) {
          base = mix(vec3(0.83,0.94,1.0),vec3(0.09,0.39,0.62),smoothstep(-0.08,0.16,vLocal.y));
          float scales = sin(vLocal.x*61.0+sin(vLocal.y*52.0)*1.5);
          base += 0.065*scales*smoothstep(-0.32,-0.22,vLocal.x);
        }
        float nk = dot(N,key);
        float fill = sat(dot(N,normalize(vec3(0.95,0.25,0.52))));
        float kick = sat(dot(N,normalize(vec3(0.46,0.72,-0.72))));
        float fres = sq(1.0-nv);
        vec3 sky = mix(vec3(0.48,0.39,0.37),vec3(0.77,0.86,1.0),N.y*0.5+0.5);
        vec3 ambient = sky*0.47 + 0.11*uShadowTint + vec3(0.11,0.15,0.20)*fill;
        float wrap = smoothstep(-0.64,1.0,nk);
        vec3 irradiance = ambient + vec3(0.55,0.52,0.50)*wrap + vec3(0.38,0.29,0.20)*kick;
        irradiance += vec3(0.085,0.042,0.014)*(1.0-abs(nk))*(1.0-eye);
        irradiance = mix(irradiance,0.18+0.78*irradiance,face);
        vec3 col = base*sqrt(irradiance);
        col += vec3(0.085,0.031,0.016)*max(0.0,-N.y)*base;
        col += vec3(0.11,0.115,0.14)*fres*(0.45+0.55*fill);
        float nh = sat(dot(N,H));
        float gloss = lobe(nh,0.34) + 0.55*lobe(nh,0.135);
        float spec = gloss*uSpecStrength*mix(1.0,0.36,face);
        spec += 0.27*eye*lobe(nh,0.115);
        spec += 0.08*lobe(sat(dot(N,normalize(V+vec3(0.6,0.72,-0.48)))),0.23);
        col += spec*vec3(1.0,0.99,0.95);
        float softbox = lobe(sat(dot(N,normalize(vec3(0.59,0.74,0.33)))),0.28);
        col += (1.0-face)*vec3(0.115,0.12,0.14)*softbox;
        col += uRimColor*(0.062+0.24*kick)*fres + vec3(0.065,0.032,0.01)*kick*kick;
        if (uMetallic > 0.0) {
          vec3 R = reflect(-V,N);
          float band = smoothstep(-0.22,0.14,R.y);
          float panel = lobe(abs(R.x)*0.83+abs(R.z)*0.54,0.14);
          vec3 metal = base*(0.44+0.59*band+0.26*max(0.0,-R.y)+0.24*nk);
          metal += vec3(1.0,0.94,0.73)*(0.65*panel+0.78*lobe(nh,0.14)+0.34*fres);
          col = mix(col,metal,uMetallic);
        }
        col *= ao;
        // 高光软压缩，保留白鞋与暖白展台的层次。
        vec3 excess=max(vec3(0.0),col-0.905);
        col=min(col,vec3(0.905))+excess/(1.0+excess*10.54);
        col = mix(col,col*vec3(0.73,0.93,1.0)+vec3(0.05,0.12,0.17),uFreezeMix*0.7);
        gl_FragColor = vec4(col,uAlpha);
      }`;


    function mkSh(t, s) {
      const sh = gl.createShader(t);
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      return sh;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, mkSh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, mkSh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog,gl.LINK_STATUS)) {
      const log=gl.getAttachedShaders(prog).map(sh=>gl.getShaderInfoLog(sh)).join(' ');
      throw new Error(log+' '+gl.getProgramInfoLog(prog));
    }
    gl.getAttachedShaders(prog).forEach(sh=>gl.deleteShader(sh));
    gl.useProgram(prog);
    this.prog = prog;

    const L = {};
    ['aPos','aNorm','aUv'].forEach(function (n) { L[n] = gl.getAttribLocation(prog, n); });
    ['uMVP','uModel','uCamPos','uBaseColor','uPart','uTex','uScene','uPixel','uPress','uNormal','uEye','uShadowTint','uRimColor','uSpecStrength','uAlpha','uFreezeMix','uMetallic','uUnlit'].forEach(function (n) { L[n] = gl.getUniformLocation(prog, n); });
    this.L = L;
    for (const loc of [L.aPos,L.aNorm,L.aUv]) gl.enableVertexAttribArray(loc);

    function mkMesh(pos, norm, uvs, idx, dyn) {
      const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, pos, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      const nb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferData(gl.ARRAY_BUFFER, norm, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      const ub = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ub); gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      return { pb: pb, nb: nb, ub: ub, ib: ib, count: idx.length, pos: pos, norm: norm, idx: idx };
    }
    function buildEllip(rx, ry, rz, su, sv, fn) {
      const v = [], uv = [], idx = [];
      for (let j = 0; j <= sv; j++) {
        const vt = j / sv, th = vt * Math.PI, ct = Math.cos(th), st = Math.sin(th);
        for (let i = 0; i <= su; i++) {
          const ut = i / su, ph = (ut - 0.5) * Math.PI * 2, sp = Math.sin(ph), cp = Math.cos(ph);
          const p = fn ? fn(ct, st, sp, cp) : [rx*st*sp, ry*ct, rz*st*cp];
          v.push(p[0], p[1], p[2]); uv.push(ut, vt);
        }
      }
      const stride = su + 1;
      for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) {
        const a = j*stride+i, b = a+1, c = (j+1)*stride+i, d = c+1;
        idx.push(a, c, b, b, c, d);
      }
      const pos = new Float32Array(v), norm = new Float32Array(v.length), indices = new Uint16Array(idx);
      calcNorms(pos, norm, indices);
      return { pos: pos, norm: norm, uvs: new Float32Array(uv), idx: indices };
    }
    function buildDisc(r, seg) {
      const v = [0,0,0], n = [0,1,0], uv = [0.5,0.5], idx = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i/seg)*Math.PI*2, c = Math.cos(a), s = Math.sin(a);
        v.push(r*s, 0, r*c); n.push(0,1,0); uv.push(0.5+s*0.5, 0.5+c*0.5);
      }
      for (let i = 1; i <= seg; i++) idx.push(0, i, i+1);
      return mkMesh(new Float32Array(v), new Float32Array(n), new Float32Array(uv), new Uint16Array(idx));
    }
    function buildTorus(R, r, su, sv) {
      const v = [], uv = [], idx = [];
      for (let i = 0; i <= su; i++) {
        const u = (i/su)*Math.PI*2, cu = Math.cos(u), su0 = Math.sin(u);
        for (let j = 0; j <= sv; j++) {
          const vv = (j/sv)*Math.PI*2, cv = Math.cos(vv), sv0 = Math.sin(vv);
          v.push((R+r*cv)*su0, r*sv0, (R+r*cv)*cu); uv.push(i/su, j/sv);
        }
      }
      const st = sv+1;
      for (let i = 0; i < su; i++) for (let j = 0; j < sv; j++) {
        const a = i*st+j, b = a+1, c = (i+1)*st+j, d = c+1;
        idx.push(a, c, b, b, c, d);
      }
      const pos = new Float32Array(v), norm = new Float32Array(pos.length), indices = new Uint16Array(idx);
      calcNorms(pos, norm, indices);
      return mkMesh(pos, norm, new Float32Array(uv), indices);
    }
    function buildStar(ro, ri, dep) {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = (i/10)*Math.PI*2 - Math.PI/2, r = i%2===0 ? ro : ri;
        pts.push([Math.cos(a)*r, -Math.sin(a)*r]);
      }
      const v = [0,0,dep, 0,0,-dep], uv = [0.5,0.5, 0.5,0.5], idx = [];
      for (let i = 0; i < 10; i++) { v.push(pts[i][0], pts[i][1], 0); uv.push(0.5,0.5); }
      for (let i = 0; i < 10; i++) { const a = 2+i, b = 2+((i+1)%10); idx.push(0,a,b, 1,b,a); }
      const pos = new Float32Array(v), norm = new Float32Array(pos.length), indices = new Uint16Array(idx);
      calcNorms(pos, norm, indices);
      return mkMesh(pos, norm, new Float32Array(uv), indices);
    }

    function solid(g) { return mkMesh(g.pos, g.norm, g.uvs, g.idx); }
    function oval(x,y,z,su=20,sv=14,fn) { return solid(buildEllip(x,y,z,su,sv,fn)); }

    // 闭合的纬圈共用首尾顶点，避免侧光下的经线接缝。
    function rings(n, rows, sample, reverse) {
      const v=[], uv=[], idx=[];
      for (let j=0; j<rows; j++) {
        for (let i=0; i<n; i++) {
          const a=i*2*Math.PI/n;
          const [x,y,z,u=0,vv=0] = sample(j,Math.sin(a),Math.cos(a),a);
          v.push(x,y,z); uv.push(u,vv);
          if (!j) continue;
          const b=j*n+i, d=j*n+(i+1)%n;
          if (reverse) idx.push(b-n,d-n,b, b,d-n,d);
          else idx.push(b-n,b,d-n, b,d,d-n);
        }
      }
      const pos=new Float32Array(v), norm=new Float32Array(v.length), indices=new Uint16Array(idx);
      calcNorms(pos,norm,indices);
      return {pos,norm,uvs:new Float32Array(uv),idx:indices};
    }
    // 从下至上，每圈为 [高度, 横半径, 纵深半径, 前移]。
    function lathe(profile,n=28) {
      return solid(rings(n,profile.length,(j,s,c)=>{
        const [y,x,z=x,d=0]=profile[j];
        return [s*x,y,c*z+d];
      },true));
    }

    // 从脸盘中心向后铺设同心环，包边处加密，独立控制槽底与外壳的倒圆。
    const profile=[];
    for (let i=0;i<=16;i++) profile.push([i*0.808/16, -0.024]);
    profile.push([0.828,-0.025],[0.842,-0.031],[0.85,-0.035],[0.859,-0.019],
                 [0.874,-0.004],[0.893,0],[0.916,0]);
    for (let i=1;i<=29;i++) profile.push([0.916+(Math.PI-0.916)*i/29,0]);
    const segments=72;
    const eg=rings(segments,profile.length,(j,s,c)=>{
      const [a,groove]=profile[j], r=0.937+groove;
      const h=Math.sin(a), x=r*h*c, y=r*h*s;
      const z=r*Math.cos(a)*0.985;
      const fy=y*0.982+z*0.189, fz=z*0.982-y*0.189;
      const taper=1.0-0.026*fy-0.013*fy*fy;
      const uvR=0.453125*(a<1.5 ? h/Math.sin(0.85) : 1.34);
      return [x*taper,fy,fz*taper,0.5+uvR*c,0.5-uvR*s];
    });
    // 环形网格的两个极点焊为单顶点，消除缩放后可能出现的针孔。
    const lastRing=eg.pos.length/3-segments;
    for(let i=0;i<eg.idx.length;i++) {
      if(eg.idx[i]<segments) eg.idx[i]=0;
      if(eg.idx[i]>=lastRing) eg.idx[i]=lastRing;
    }
    calcNorms(eg.pos,eg.norm,eg.idx);
    this.eggRest = new Float32Array(eg.pos);
    this.eggOff = new Float32Array(eg.pos.length);
    this.eggVel = new Float32Array(eg.pos.length);
    this.eggVertCount = eg.pos.length / 3;
    this.softTime = 0;
    this.held = new Float32Array(eg.pos.length);

    const crown = rings(80,9,(j,s,c,a)=>{
      const peak = Math.pow(0.5+0.5*Math.cos(5*a),2);
      const y=0.155+0.215*peak, r=0.475+peak*0.069;
      const [radius,height]=[[0.384,0],[0.428,0],[0.445,0.038],[r-0.008,y-0.02],
        [r,y],[r-0.012,y+0.009],[r-0.04,y],[0.397,0.045],[0.384,0]][j];
      return [radius*s,height,radius*c];
    },true);
    this.meshes = {
      egg: mkMesh(new Float32Array(eg.pos),eg.norm,eg.uvs,eg.idx,true),
      arm: oval(1,1,1,24,18,(ct,st,sp,cp)=>{
        const t=(1-ct)*0.5, r=0.173*Math.pow(st,0.80)*(1-0.14*ct);
        return [0.19*t-0.08*t*t+r*sp,0.185-0.785*t,0.155*t*t+r*cp];
      }),
      antStick: lathe([[-0.02,0.126],[0.012,0.111],[0.037,0.082],[0.066,0.066],[0.173,0.052],[0.2,0.067]]),
      antBall: oval(0.148,0.148,0.148,28,18),
      sock: lathe([[0,0.155],[0.076,0.164],[0.113,0.174],[0.151,0.181],[0.171,0.189],[0.185,0.192],[0.197,0.19],[0.205,0.178],[0.213,0.162],[0.305,0.16],[0.305,0.001]]),
      stripeThick: buildTorus(0.183,0.014,32,8),
      stripeThin: buildTorus(0.176,0.008,32,8),
      shoe: lathe([[-0.105,0.208,0.252,0.054],[-0.096,0.222,0.268,0.054],[-0.078,0.228,0.275,0.055],[-0.052,0.232,0.279,0.055],[-0.023,0.23,0.276,0.054],[0.009,0.221,0.264,0.049],[0.04,0.209,0.239,0.037],[0.068,0.19,0.208,0.023],[0.087,0.17,0.176,0.006],[0.096,0.158,0.155,0],[0.096,0.001]]),
      sole: lathe([[-0.126,0.001],[-0.126,0.174,0.215,0.054],[-0.124,0.19,0.233,0.054],[-0.119,0.204,0.249,0.054],[-0.11,0.216,0.262,0.054],[-0.101,0.221,0.267,0.054],[-0.098,0.222,0.268,0.054],[-0.093,0.216,0.262,0.054],[-0.093,0.001]]),
      crownBand: buildTorus(0.435,0.038,48,10),
      crown: solid(crown),
      gem: oval(0.085,0.105,0.065,12,10),
      ball: oval(0.045,0.045,0.045,14,10),
      feather: oval(1,1,1,14,14,(ct,st,sp,cp)=>{
        const t=(1-ct)*0.5;
        return [t,0.11*st*(1+0.48*ct)*sp+0.23*t*t,0.064*st*cp];
      }),
      ice: oval(1,1,1,40,28,(ct,st,sp,cp)=>{
        const box=x=>Math.abs(x)<1e-6?0:Math.sign(x)*Math.pow(Math.abs(x),0.36);
        return [1.21*box(st*sp),1.31*box(ct),1.04*box(st*cp)];
      }),
      fishBody: oval(0.64,0.226,0.14,24,14),
      fin: oval(0.216,0.091,0.039,14,10),
      stage: buildDisc(1.48,80),
      rim: lathe([[-0.083,1.426],[-0.069,1.464],[-0.041,1.482],[-0.004,1.482],[0,1.478]],80),
      ring: buildTorus(1.467,0.016,80,8),
      shadow: buildDisc(1,48),
      star: buildStar(0.15,0.065,0.045),
      gatePillar: lathe([[0,0.146],[0.047,0.146],[0.085,0.121],[2.295,0.121],[2.335,0.116],[2.35,0.09],[2.35,0.001]]),
      collar: lathe([[0,0.12],[0.013,0.148],[0.063,0.148],[0.078,0.12]]),
    };
    // 冰块正面投影，侧面延展至冰棱。裂痕仅在进度改变时重画。
    const ice=this.meshes.ice, iceUV=new Float32Array(ice.pos.length/3*2);
    for(let i=0;i<iceUV.length/2;i++) {
      iceUV[i*2]=0.5+ice.pos[i*3]/2.42;
      iceUV[i*2+1]=0.5-ice.pos[i*3+1]/2.62;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,ice.ub);
    gl.bufferData(gl.ARRAY_BUFFER,iceUV,gl.STATIC_DRAW);
    function texture() {
      const t=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      return t;
    }
    this.sceneTex=texture();
    this.crackTex=texture();
    this.faceTex=texture();
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,512,512,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    this.faceCanvas=document.createElement('canvas');
    this.faceCanvas.width=this.faceCanvas.height=512;
    this.fCtx=this.faceCanvas.getContext('2d');
    this.lastFaceKey='';
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,this.sceneTex);
    gl.uniform1i(L.uScene,1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(L.uTex,0);


    this.lastVP = mat4Id();
    this.lastModel = mat4Id();
    this.lastTs = performance.now();
    this.tSec = 0;
    this.rollTrailAcc = 0;

    this._bindEvents();
    const self = this;
    function loop(now) {
      if (self.destroyed) return;
      self._tick(now);
      self.rafId = global.requestAnimationFrame(loop);
    }
    this.rafId = global.requestAnimationFrame(loop);
  }

  Eggy3DStage.prototype._fallback2d = function (skinId) {
    const sk = findSkin(skinId);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this.canvas.width = 480; this.canvas.height = 320;
    ctx.fillStyle = sk.midHex;
    ctx.beginPath(); ctx.ellipse(240, 160, 90, 96, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#F7D8C0';
    ctx.beginPath(); ctx.ellipse(240, 165, 62, 62, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2B201B';
    ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(sk.name, 240, 290);
  };

  Eggy3DStage.prototype.setSkin = function (skinId, silent) {
    this.st.skinId = findSkin(skinId).id;
    if(!this.gl) return this._fallback2d(this.st.skinId);
    this.lastFaceKey = '';
    if (!silent) {
      this.st.velY = 3.2;
      this.st.velScaleY = 5.4;
      this.spawnParticles(10, this.st.phoenix ? 'gold' : 'roll', [0, 0.25, 0]);
    }
  };

  Eggy3DStage.prototype.setLightTheme = function (isLight) {
    this.st.lightTheme = Boolean(isLight);
  };

  Eggy3DStage.prototype.setInteractive = function (v) {
    if (!v && this._onUp) this._onUp();
    this.interactive = Boolean(v);
  };

  Eggy3DStage.prototype.act = function (cmd) {
    cmd = cmd || {};
    const st = this.st;
    if (cmd.skin) {
      st.skinId = findSkin(cmd.skin).id;
      this.lastFaceKey = '';
    }
    if (!this.gl) this._fallback2d(st.skinId);
    if (cmd.expr !== undefined) {
      st.forcedExpr = cmd.expr === 'default' ? null : cmd.expr;
      this.lastFaceKey = '';
    }
    if (cmd.prop !== undefined) {
      if (cmd.expr===undefined && ((st.forcedExpr==='frozen' && cmd.prop!=='ice') ||
          (st.forcedExpr==='stuck' && cmd.prop!=='keep_stuck') ||
          (st.forcedExpr==='phoenix' && cmd.prop!=='crown'))) st.forcedExpr=null;
      st.phoenix = cmd.prop === 'crown';
      if (cmd.prop==='ice' || cmd.prop==='stuck') {
        st.rollTimer=st.rollX=st.spinY=st.velSpinY=st.slapTimer=st.dizzyTimer=0;
        st.posX=st.velX=st.posY=st.velY=st.tiltZ=st.tiltX=0;
        st.scaleY=st.targetScaleY=1; st.velScaleY=0;
      }
      if (cmd.prop === 'ice') {
        st.frozen = true; st.freezeTaps = 0; st.stuck = false;
        this.spawnParticles(14, 'ice', [0, 0.2, 0]);
        if (this.onIceProgress) this.onIceProgress(0, 3);
      } else {
        st.frozen = false; st.freezeTaps = 0;
      }
      if (cmd.prop === 'stuck') {
        st.stuck = true; st.pushTaps = 0; st.frozen = false;
        st.targetYaw = 0.0; st.targetPitch = 0.08;
        st.forcedExpr = 'stuck';
        if (this.onPushProgress) this.onPushProgress(0, 3);
      } else if (cmd.prop !== 'keep_stuck') {
        st.stuck = false;
      }
    }
    if (cmd.anim === 'jump' || cmd.anim === 'celebrate') {
      st.velY = cmd.anim === 'celebrate' ? 4.8 : 3.8;
      st.velScaleY = 6.2;
      if (cmd.anim === 'celebrate') {
        st.velSpinY = 6.283;
        this.spawnParticles(18, 'gold', [0, 0.5, 0]);
      }
    } else if (cmd.anim === 'slap') {
      this.triggerSlap();
    } else if (cmd.anim === 'roll') {
      this.triggerRoll();
    } else if (cmd.anim === 'reset') {
      st.targetYaw = 0.04; st.targetPitch = 0.10;
      st.targetScaleY = 1.0; st.dizzyTimer = 0; st.slapTimer = 0;
      st.rollTimer = 0; st.frozen = false; st.stuck = false; st.forcedExpr = null;
    } else if (cmd.anim === 'push_pop') {
      st.stuck = false; st.forcedExpr = 'star';
      st.velY = 5.0; st.velScaleY = 8.2; st.velSpinY = 6.283;
      this.spawnParticles(22, 'roll', [0, 0.25, 0]);
    }
  };

  Eggy3DStage.prototype.triggerSlap = function () {
    const st = this.st;
    if (st.frozen) { st.frozen = false; st.freezeTaps = 0; this.spawnParticles(18, 'ice', [0, 0.2, 0]); }
    if(st.forcedExpr==='frozen') st.forcedExpr=null;
    st.slapTimer = 0.72;
  };

  Eggy3DStage.prototype.triggerRoll = function () {
    const st = this.st;
    st.frozen = false; st.stuck = false; st.dizzyTimer = 0; st.forcedExpr=null; st.slapTimer=0;
    st.rollTimer = 1.3; st.velY = 3.0; st.targetScaleY = 1.0;
    if (NS.SFX) NS.SFX.play('roll');
  };

  Eggy3DStage.prototype.toggleFreeze = function () {
    const st = this.st;
    if(st.frozen && st.forcedExpr==='frozen') st.forcedExpr=null;
    st.frozen = !st.frozen;
    if(st.frozen) {
      st.phoenix=false; st.slapTimer=0; st.rollX=0;
      if(st.forcedExpr==='stuck') st.forcedExpr=null;
    }
    st.freezeTaps = 0;
    if (st.frozen) {
      st.rollTimer = 0; st.dizzyTimer = 0; st.stuck = false;
      st.velScaleY = -4.2;
      if (NS.SFX) NS.SFX.play('ice');
      this.spawnParticles(14, 'ice', [0, 0.2, 0]);
    } else {
      if (NS.SFX) NS.SFX.play('shatter');
      this.spawnParticles(22, 'ice', [0, 0.2, 0]);
      st.velY = 3.8;
    }
    return st.frozen;
  };

  Eggy3DStage.prototype.togglePhoenix = function () {
    const st = this.st;
    st.phoenix = !st.phoenix;
    if(!st.phoenix && st.forcedExpr==='phoenix') st.forcedExpr=null;
    if (st.phoenix) {
      st.dizzyTimer = 0; st.velY = 4.8; st.velSpinY = 6.283; st.velScaleY = 7.0;
      if (NS.SFX) NS.SFX.play('crown');
      this.spawnParticles(22, 'gold', [0, 0.85, 0]);
    } else if (NS.SFX) {
      NS.SFX.play('boing');
    }
    return st.phoenix;
  };

  Eggy3DStage.prototype.spawnParticles = function (count, kind, origin) {
    origin = origin || [0, 0.2, 0];
    const pal = kind === 'ice'
      ? [[0.65,0.94,1.0],[0.85,0.98,1.0],[0.42,0.80,1.0]]
      : kind === 'gold'
        ? [[1.0,0.86,0.22],[1.0,0.65,0.16],[1.0,0.97,0.72]]
        : [[1.0,0.36,0.45],[1.0,0.84,0.20],[0.28,0.88,0.56],[0.32,0.74,1.0],[0.86,0.45,1.0]];
    count=Math.min(count,64-this.st.particles.length);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = kind === 'roll' ? (0.8 + Math.random()*1.4) : (1.2 + Math.random()*2.3);
      this.st.particles.push({
        x: origin[0]+(Math.random()-0.5)*0.4, y: origin[1]+(Math.random()-0.5)*0.3, z: origin[2]+(Math.random()-0.5)*0.4,
        vx: Math.cos(a)*spd*(kind==='roll'?0.5:1), vy: kind==='ice' ? (1.8+Math.random()*2.2) : (1.5+Math.random()*2.5),
        vz: Math.sin(a)*spd*(kind==='roll'?0.5:1) + (kind==='roll'?-1.4:0),
        rot: Math.random()*6, vrot: (Math.random()-0.5)*9,
        life: 0, maxLife: 0.65 + Math.random()*0.45,
        size: kind==='ice' ? (0.48+Math.random()*0.52) : (0.62+Math.random()*0.48),
        color: pal[i % pal.length], kind: kind,
      });
    }
  };


  // 缓存手指目标形变，按住不动时也保持凹陷。限制切向拖动，避免快速划动翻面。
  Eggy3DStage.prototype._dent = function (lp,dv,strength,hold) {
    const rest=this.eggRest, buf=hold?this.held:this.eggVel;
    if(!buf) return;
    if (hold) buf.fill(0);
    this.softTime=1.25;
    const gain=1/Math.max(1,Math.hypot(...dv));
    for(let i=0;i<rest.length;i+=3) {
      const x=rest[i],y=rest[i+1],z=rest[i+2];
      const dd=(x-lp[0])**2+(y-lp[1])**2+(z-lp[2])**2;
      if(dd>1.18) continue;
      const bell=Math.exp(-dd/0.131);
      const ring=Math.exp(-((dd-0.29)**2)/0.037);
      // 天线和鞋袜根部保留支撑，周围一圈轻微鼓起。
      const weight=Math.min(1,Math.max(0,(0.92-Math.abs(y))*4.2))*
        Math.min(1,Math.max(0,(1.03-Math.abs(x))*3.7));
      const p=strength*weight*(-bell+0.16*ring);
      const shear=gain*bell*strength*0.21*weight;
      buf[i]+=x*p+dv[0]*shear;
      buf[i+1]+=y*p+dv[1]*shear;
      buf[i+2]+=z*p+dv[2]*shear;
    }
  };
  Eggy3DStage.prototype._pokeImpulse = function(lp,dv,strength) {
    this._dent(lp,dv,strength*0.63,false);
  };
  Eggy3DStage.prototype._holdIndent = function(lp,dv) {
    this._dent(lp,dv,0.225,true);
  };

  Eggy3DStage.prototype._pick = function (clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    if(!this.gl) return nx*nx+ny*ny<0.35?[nx,ny,0]:null;
    const invVP = mat4Inv(this.lastVP);
    const invM = mat4Inv(this.lastModel);
    const o = tfPt(invM, tfPt(invVP, [nx, ny, -1]));
    const d = V3.norm(V3.sub(tfPt(invM, tfPt(invVP, [nx, ny, 1])), o));
    const ir = [1/0.935, 1/0.937, 1/0.92];
    const os = [o[0]*ir[0], o[1]*ir[1], o[2]*ir[2]];
    const ds = [d[0]*ir[0], d[1]*ir[1], d[2]*ir[2]];
    const A = V3.dot(ds, ds), B = 2*V3.dot(os, ds), C = V3.dot(os, os) - 1;
    const disc = B*B - 4*A*C;
    if (disc < 0) return null;
    const t = (-B - Math.sqrt(disc)) / (2*A);
    return t < 0 ? null : [o[0]+d[0]*t, o[1]+d[1]*t, o[2]+d[2]*t];
  };

  Eggy3DStage.prototype._bindEvents = function () {
    const self = this, cv = this.canvas, st = this.st;
    this._onDown = function (e) {
      if (!self.interactive || st.dragging || e.isPrimary===false) return;
      try { cv.setPointerCapture(e.pointerId); } catch (_e) {}
      const rect = cv.getBoundingClientRect();
      st.targetLookX = Math.max(-1, Math.min(1, ((e.clientX - rect.left)/rect.width)*2 - 1));
      st.targetLookY = Math.max(-1, Math.min(1, ((e.clientY - rect.top)/rect.height)*2 - 1));
      st.pointerId=e.pointerId; st.dragging = true; st.lastX = e.clientX; st.lastY = st.startY = e.clientY;
      const hit = self._pick(e.clientX, e.clientY);
      if (hit) {
        if (st.frozen) {
          st.freezeTaps += 1;
          st.velTiltZ += (st.freezeTaps % 2 ? 1 : -1) * 5.2;
          st.velScaleY -= 3.8;
          self.spawnParticles(8, 'ice', hit);
          if (st.freezeTaps >= 3) {
            st.frozen = false; st.freezeTaps = 0; st.forcedExpr=null;
            if (NS.SFX) NS.SFX.play('shatter');
            self.spawnParticles(24, 'ice', [0, 0.25, 0]);
            st.velY = 4.6; st.velScaleY = 6.5;
            if (self.onIceBreak) self.onIceBreak();
          } else {
            if (NS.SFX) NS.SFX.play('ice');
            if (self.onIceProgress) self.onIceProgress(st.freezeTaps, 3);
          }
          st.squishCount += 1; if (self.onSquish) self.onSquish(st.squishCount);
          st.dragMode = 'none';
          return;
        }
        if (st.stuck) {
          st.pushTaps += 1;
          st.velScaleY -= 5.8;
          st.velTiltZ += (st.pushTaps % 2 ? 1 : -1) * 4.5;
          self._pokeImpulse(hit, [0, 0, -0.8], 8.0);
          self.spawnParticles(7, 'roll', hit);
          if (st.pushTaps >= 3) {
            st.stuck = false; st.pushTaps = 0; st.forcedExpr = 'star';
            if (NS.SFX) NS.SFX.play('boing');
            st.velY = 5.2; st.velScaleY = 8.4; st.velSpinY = 6.283;
            self.spawnParticles(22, 'gold', [0, 0.35, 0]);
            if (self.onPushPop) self.onPushPop();
          } else {
            if (NS.SFX) NS.SFX.play('squish');
            if (self.onPushProgress) self.onPushProgress(st.pushTaps, 3);
          }
          st.squishCount += 1; if (self.onSquish) self.onSquish(st.squishCount);
          st.dragMode = 'none';
          return;
        }
        const now = performance.now();
        if (now - st.lastTapTs < 290) {
          st.lastTapTs = 0;
          st.velY = 5.2; st.velSpinY = 12.6; st.velScaleY = 5.5; st.blushBoost = 1.0;
          if (NS.SFX) NS.SFX.play('boing');
          self.spawnParticles(14, st.phoenix ? 'gold' : 'roll', [0, 0.4, 0]);
          st.squishCount += 1; if (self.onSquish) self.onSquish(st.squishCount);
          st.dragMode = 'none';
          return;
        }
        st.lastTapTs = now;
        st.lastHit = hit;
        st.dragMode = hit[1] > 0.45 ? 'squash' : 'poke';
        self._pokeImpulse(hit, [0, 0, -0.5], 5.4);
        self._holdIndent(hit,[0,0,0]);
        st.targetScaleY = hit[1] > 0.45 ? 0.64 : 0.88;
        st.blushBoost = 0.85;
        if (NS.SFX) NS.SFX.play('squish');
        st.squishCount += 1; if (self.onSquish) self.onSquish(st.squishCount);
      } else {
        st.dragMode = 'orbit';
      }
    };
    this._onMove = function (e) {
      if(!self.interactive || (st.dragging && e.pointerId!==st.pointerId)) return;
      const rect = cv.getBoundingClientRect();
      st.targetLookX = Math.max(-1, Math.min(1, ((e.clientX - rect.left)/rect.width)*2 - 1));
      st.targetLookY = Math.max(-1, Math.min(1, ((e.clientY - rect.top)/rect.height)*2 - 1));
      if (!st.dragging || !self.interactive) return;
      const dx = e.clientX - st.lastX, dy = e.clientY - st.lastY;
      const ax=Math.max(-22,Math.min(22,dx)), ay=Math.max(-22,Math.min(22,dy));
      st.lastX = e.clientX; st.lastY = e.clientY;
      if (st.dragMode === 'orbit') {
        st.targetYaw -= dx * 0.011;
        st.targetPitch = Math.max(-0.22, Math.min(0.68, st.targetPitch + dy * 0.008));
      } else if (st.dragMode === 'squash') {
        const totalDy = e.clientY - st.startY;
        st.targetScaleY = Math.max(0.52, Math.min(1.06, 0.72 - totalDy * 0.0034));
        st.velTiltZ += ax * 0.048; st.blushBoost = 1.0;
        self._holdIndent([0, 0.80, 0.1], [dx*0.018, -0.35, 0]);
      } else if (st.dragMode === 'poke') {
        const hit = self._pick(e.clientX, e.clientY) || st.lastHit;
        if (hit) {
          st.lastHit = hit;
          self._holdIndent(hit, [dx*0.025, -dy*0.025, 0]);
          st.velTiltZ += ax*0.049; st.velTiltX += ay*0.035; st.blushBoost = 1.0;
        }
      }
    };
    this._onUp = function (e) {
      if (!st.dragging || (e && e.pointerId!==st.pointerId)) return;
      if (st.dragMode === 'squash') {
        const dep = 1.0 - st.targetScaleY;
        st.targetScaleY = 1.0; st.velScaleY = 10.2 * Math.max(0.45, dep); st.velY = 3.0 + dep*5.0;
        if (NS.SFX) NS.SFX.play('boing');
        self.spawnParticles(10, st.phoenix ? 'gold' : 'roll', [0, -0.5, 0]);
      } else if (st.dragMode === 'poke') {
        st.targetScaleY = 1.0; st.velScaleY = 5.4;
        if (NS.SFX) NS.SFX.play('boing');
      }
      st.dragging = false; st.dragMode = 'none'; st.lastHit = null;
    };
    cv.addEventListener('pointerdown', this._onDown);
    cv.addEventListener('pointermove', this._onMove);
    cv.addEventListener('pointerup', this._onUp);
    cv.addEventListener('pointercancel', this._onUp);
    cv.addEventListener('lostpointercapture',this._onUp);
  };

  Eggy3DStage.prototype._drawFace = function (expr) {
    const st = this.st, sk = findSkin(st.skinId), ctx = this.fCtx;
    const key = sk.id + '|' + expr + '|' + Math.round(st.lookX*16) + '|' + Math.round(st.lookY*16) + '|' + Math.round(st.blinkAmt*8) + '|' + Math.round(st.blushBoost*8) + '|' + (expr==='dizzy' ? Math.floor(this.tSec*10) : 0);
    if (key === this.lastFaceKey) return;
    this.lastFaceKey = key;

    // 512² 贴图只覆盖脸盘；旧版整球贴图上的脸盘约为 252²。
    const cx=128,faceCy=128,faceRx=116;
    ctx.save();
    ctx.setTransform(2,0,0,2,0,0);
    const fg=ctx.createRadialGradient(cx,faceCy-23,10,cx,faceCy,faceRx);
    fg.addColorStop(0,'#ffe5d4');fg.addColorStop(0.76,'#f8d1bb');fg.addColorStop(1,'#edc1ad');
    ctx.fillStyle=fg;ctx.fillRect(0,0,256,256);
    const eyeY=faceCy-9,eyeSep=41,lx=cx-eyeSep,rx=cx+eyeSep;
    const special=['squish','dizzy','stuck','phoenix','star'].includes(expr);
    const rad=special || st.blinkAmt>0.72 ? 0 : sk.id==='black'?25:32;
    const lid=sk.id==='blue';
    this.eye=[rad/256,rad*(1-st.blinkAmt*0.82)*(lid?0.55:1)/256,eyeSep/256,
      (eyeY+(lid?12:0)-faceCy)/256];
    const blushR = (expr === 'star' || expr === 'phoenix' ? 30 : 20) + st.blushBoost * 8;
    const blushA = Math.min(0.84, (expr === 'star' || expr === 'phoenix' ? 0.56 : 0.24) + st.blushBoost * 0.34);
    [lx - 22, rx + 22].forEach(function (bx) {
      ctx.save();ctx.translate(bx,eyeY+34);ctx.scale(1.17,0.73);
      const bGrad=ctx.createRadialGradient(0,0,1,0,0,blushR);
      bGrad.addColorStop(0,'rgba(255,117,102,'+blushA+')');
      bGrad.addColorStop(1,'rgba(255,117,102,0)');
      ctx.fillStyle=bGrad;ctx.fillRect(-blushR,-blushR,2*blushR,2*blushR);ctx.restore();
    });

    if (expr === 'star' || expr === 'phoenix') {
      ctx.strokeStyle = 'rgba(245,130,102,0.75)'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
      [lx - 26, rx + 10].forEach(function (sx) {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath(); ctx.moveTo(sx+i*8, eyeY+38); ctx.lineTo(sx+i*8+4, eyeY+30); ctx.stroke();
        }
      });
    }

    const lineCol = '#2B221E', gX = st.lookX * 6.5, gY = st.lookY * 5.2;

    if (sk.id === 'black' && expr !== 'squish' && expr !== 'dizzy' && expr !== 'stuck') {
      ctx.fillStyle = '#1c171a';
      ctx.beginPath();
      ctx.ellipse(lx-2, eyeY, 40, 39, -0.06, 0, Math.PI*2); ctx.fill();ctx.beginPath();
      ctx.ellipse(rx+2, eyeY, 40, 39, 0.06, 0, Math.PI*2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(lx+8, eyeY-30); ctx.bezierCurveTo(lx+30,eyeY-31,cx-14,eyeY-12,cx,eyeY-12); ctx.bezierCurveTo(cx+14,eyeY-12,rx-30,eyeY-31,rx-8,eyeY-30);
      ctx.lineTo(rx-8, eyeY+30); ctx.bezierCurveTo(rx-30,eyeY+31,cx+14,eyeY+12,cx,eyeY+12); ctx.bezierCurveTo(cx-14,eyeY+12,lx+30,eyeY+31,lx+8,eyeY+30);
      ctx.closePath(); ctx.fill();
    }

    if (expr === 'squish') {
      ctx.strokeStyle = lineCol; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(lx-18, eyeY-13); ctx.lineTo(lx+14, eyeY); ctx.lineTo(lx-18, eyeY+13); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rx+18, eyeY-13); ctx.lineTo(rx-14, eyeY); ctx.lineTo(rx+18, eyeY+13); ctx.stroke();
    } else if (expr === 'stuck') {
      // 《你好，我的小蛋仔》招牌卡门 O ━ O 呆滞挤扁脸
      ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = lineCol; ctx.lineWidth = 4.6;
      [lx - 2, rx + 2].forEach(function (ex) {
        ctx.beginPath(); ctx.ellipse(ex, eyeY + 2, 23, 21, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
      });
      // 额头汗滴
      ctx.fillStyle = '#7CE0FF'; ctx.strokeStyle = '#2B7DA8'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(rx+38, eyeY-36); ctx.quadraticCurveTo(rx+50, eyeY-12, rx+38, eyeY-6); ctx.quadraticCurveTo(rx+26, eyeY-12, rx+38, eyeY-36); ctx.fill(); ctx.stroke();
    } else if (expr === 'dizzy') {
      const spin = this.tSec * 9;
      [lx, rx].forEach(function (ex, i) {
        ctx.save(); ctx.translate(ex, eyeY); ctx.rotate(i===0 ? spin : -spin);
        ctx.strokeStyle = lineCol; ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let a = 0; a < Math.PI*4.8; a += 0.22) {
          const r = a*1.5, px = Math.cos(a)*r, py = Math.sin(a)*r;
          if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke(); ctx.restore();
      });
    } else if (expr === 'star' || expr === 'phoenix') {
      [lx, rx].forEach(function (ex) {
        ctx.fillStyle = '#5B3A24'; ctx.beginPath(); ctx.arc(ex, eyeY, 27, 0, Math.PI*2); ctx.fill();
        const sg2 = ctx.createRadialGradient(ex, eyeY, 4, ex, eyeY, 26);
        sg2.addColorStop(0, 'rgba(255,240,110,0.85)'); sg2.addColorStop(1, 'rgba(255,210,60,0)');
        ctx.fillStyle = sg2; ctx.beginPath(); ctx.arc(ex, eyeY, 26, 0, Math.PI*2); ctx.fill();
        starPath(ctx, ex, eyeY, 4, 22, 8.5); ctx.fillStyle = '#FFF166'; ctx.fill(); ctx.strokeStyle = '#D49A1A'; ctx.lineWidth = 2.2; ctx.stroke();
        starPath(ctx, ex, eyeY, 4, 12, 4.5); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      });
    } else if (st.blinkAmt > 0.72) {
      ctx.strokeStyle = sk.id === 'black' ? '#FFFFFF' : lineCol; ctx.lineWidth = 7.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(lx, eyeY+4, 20, Math.PI*1.15, Math.PI*1.85); ctx.stroke();
      ctx.beginPath(); ctx.arc(rx, eyeY+4, 20, Math.PI*1.15, Math.PI*1.85); ctx.stroke();
    } else {
      const os = Math.max(0.28, 1.0 - st.blinkAmt*0.82);
      if (expr === 'frozen' && sk.id!=='red') {
        ctx.strokeStyle = '#4B6E8C'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(lx-18, eyeY-30); ctx.lineTo(lx+10, eyeY-38); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(rx+18, eyeY-30); ctx.lineTo(rx-10, eyeY-38); ctx.stroke();
      }
      // 眼白内侧的遮蔽、虹膜底部的透光和两粒灯箱反射分别绘制。
      const id=sk.id, blue=id==='blue', black=id==='black', pink=id==='pink', red=id==='red';
      const radius=black?25:32;
      const iris=black?18:blue?17:pink?23:red?21:id==='green'?23:16.5;
      const irisColors={
        yellow:['#190f14','#472d23','#a26e47'], blue:['#0d1623','#26394d','#74a7b8'],
        pink:['#073c46','#078981','#7cf4c2'], black:['#0e384d','#21a1bc','#b5faff'],
        red:['#681422','#ed3a1d','#ffbf36'], green:['#103c61','#1199ab','#7ff4ff']
      }[id];
      function disk(x,y,r,color) {
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
      }
      function gradient(y,r,colors) {
        const g=ctx.createLinearGradient(0,y-r,0,y+r);
        colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));return g;
      }
      [lx,rx].forEach(function(ex,i) {
        const side=i?1:-1;
        ctx.save();ctx.translate(ex,eyeY);ctx.scale(1,os);
        if (blue) {
          ctx.beginPath();ctx.moveTo(-35,-1+6*side);ctx.lineTo(35,-1-6*side);
          ctx.lineTo(36,36);ctx.lineTo(-36,36);ctx.closePath();ctx.clip();
        }
        disk(0,0,radius,gradient(0,radius,['#c6b5b0','#fffdf8','#fffefa','#eee8e5']));
        ctx.save();ctx.clip();
        const px=gX*0.82-side*(id==='yellow'?4:2)+(blue?5:0), py=gY*0.78+(blue?4:-2);
        disk(px,py,iris+0.65,irisColors[0]);
        disk(px,py,iris,gradient(py,iris,irisColors));
        if(pink || id==='green') {
          const n=pink?5:4;
          starPath(ctx,px,py+1,n,14.6,6.7);
          ctx.fillStyle=gradient(py,15,pink?['#fffacd','#fff15c','#ffbc32']:['#ffffff','#d2ffff','#8defff']);
          ctx.fill();
        } else {
          disk(px,py-1,iris*(red?0.49:0.72),red?'#a01f16':'#110f16');
          disk(px+2,py+iris*0.68,iris*0.23,'rgba(255,240,211,0.19)');
        }
        disk(px-iris*0.32,py-iris*(blue?0.1:0.44),pink?3.2:4.0,'#ffffff');
        disk(px+iris*0.51,py+iris*0.22,1.65,'#fffdf4');
        ctx.restore();
        if(blue) {
          ctx.strokeStyle='#211c21';ctx.lineWidth=6;ctx.beginPath();
          ctx.moveTo(-33,-1+5.7*side);ctx.lineTo(33,-1-5.7*side);ctx.stroke();
        }
        if(pink) {
          ctx.scale(side,1);ctx.fillStyle='#281924';
          ctx.beginPath();ctx.moveTo(-31,-7);ctx.bezierCurveTo(-26,-41,17,-45,30,-17);
          ctx.quadraticCurveTo(35,-15,42,-23);ctx.quadraticCurveTo(41,-16,33,-10);
          ctx.lineTo(41,-11);ctx.quadraticCurveTo(34,-5,32,3);
          ctx.bezierCurveTo(31,-33,-15,-44,-31,-7);ctx.fill();
        }
        ctx.restore();
        if(red) {
          ctx.save();ctx.translate(ex,eyeY);ctx.scale(side,1);
          ctx.beginPath();ctx.moveTo(-27,-14);ctx.quadraticCurveTo(-29,-23,-21,-27);
          ctx.quadraticCurveTo(9,-38,34,-37);ctx.lineTo(30,-29);
          ctx.quadraticCurveTo(5,-26,-27,-14);ctx.fillStyle='#2a1619';ctx.fill();ctx.restore();
        }
      });
    }

    const mouthY = faceCy + 38;
    ctx.strokeStyle = lineCol; ctx.lineWidth = 4.0; ctx.lineCap = 'round';
    if (expr === 'squish') {
      ctx.beginPath(); ctx.moveTo(cx-14, mouthY+2); ctx.quadraticCurveTo(cx, mouthY-6, cx+14, mouthY+2); ctx.stroke();
    } else if (expr === 'stuck') {
      // 招牌挤扁 H 咬牙 / 扁嘴
      ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.moveTo(cx-14, mouthY-8); ctx.lineTo(cx-14, mouthY+12); ctx.moveTo(cx+14, mouthY-8); ctx.lineTo(cx+14, mouthY+12); ctx.moveTo(cx-14, mouthY+2); ctx.lineTo(cx+14, mouthY+2); ctx.stroke();
    } else if (expr === 'dizzy') {
      ctx.fillStyle = '#C94B57'; ctx.beginPath(); ctx.ellipse(cx+2, mouthY+4, 10, 11.5, -0.15, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    } else if (expr === 'frozen') {
      ctx.fillStyle = '#E6F8FF'; ctx.strokeStyle = '#2B5B78'; ctx.lineWidth = 3.8;
      ctx.beginPath(); ctx.roundRect(cx-18, mouthY-4, 36, 14, 5); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx-17, mouthY+3); ctx.lineTo(cx+17, mouthY+3); ctx.moveTo(cx-6, mouthY-4); ctx.lineTo(cx-6, mouthY+10); ctx.moveTo(cx+6, mouthY-4); ctx.lineTo(cx+6, mouthY+10); ctx.stroke();
    } else if (expr === 'star' || expr === 'phoenix') {
      ctx.fillStyle = '#5B3A24'; ctx.beginPath(); ctx.ellipse(cx, mouthY-2, 7.5, 11.5, 0, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#FF8A8A'; ctx.beginPath(); ctx.ellipse(cx, mouthY+3, 4.5, 4.2, 0, 0, Math.PI*2); ctx.fill();
    } else if (sk.id === 'blue') {
      ctx.beginPath(); ctx.moveTo(cx-8, mouthY+2); ctx.lineTo(cx+8, mouthY+2); ctx.stroke();
    } else if (sk.id === 'black') {
      ctx.beginPath(); ctx.moveTo(cx-11, mouthY+1); ctx.quadraticCurveTo(cx+2, mouthY+8, cx+13, mouthY-4); ctx.stroke();
    } else {
      ctx.save();ctx.translate(cx,mouthY);
      ctx.beginPath();ctx.moveTo(-15,-7);ctx.quadraticCurveTo(0,-10,15,-7);
      ctx.bezierCurveTo(14,22,-14,22,-15,-7);ctx.closePath();
      ctx.fillStyle='#511322';ctx.fill();ctx.lineWidth=2.7;ctx.stroke();ctx.clip();
      ctx.fillStyle='#fff8f1';ctx.beginPath();ctx.ellipse(0,-7,12.5,5.5,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#f35364';ctx.beginPath();ctx.ellipse(2,14,13,8,0,0,Math.PI*2);ctx.fill();
      ctx.restore();
    }

    ctx.restore();
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.faceTex);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,this.faceCanvas);
  };

  Eggy3DStage.prototype._draw = function (mesh, model, vp, camPos, opts) {
    const gl=this.gl, L=this.L;
    gl.uniformMatrix4fv(L.uMVP,false,mat4Mul(vp,model));
    gl.uniformMatrix4fv(L.uModel,false,model);
    // 逆转置矩阵使非等比按扁时的光照仍与曲面垂直。
    const m=mat4Inv(model);
    gl.uniformMatrix3fv(L.uNormal,false,[m[0],m[4],m[8],m[1],m[5],m[9],m[2],m[6],m[10]]);
    gl.uniform3fv(L.uBaseColor,opts.color || [1,1,1]);
    gl.uniform1f(L.uPart,opts.part || 0);
    gl.uniform1f(L.uSpecStrength,opts.spec === undefined ? 0.14 : opts.spec);
    gl.uniform1f(L.uAlpha,opts.alpha === undefined ? 1.0 : opts.alpha);
    gl.uniform1f(L.uFreezeMix,opts.freeze || 0);
    gl.uniform1f(L.uMetallic,opts.metal || 0);
    gl.uniform1f(L.uUnlit,opts.unlit ? 1 : 0);
    if(opts.tex) gl.bindTexture(gl.TEXTURE_2D,opts.tex);
    gl.bindBuffer(gl.ARRAY_BUFFER,mesh.pb); gl.vertexAttribPointer(L.aPos,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,mesh.nb); gl.vertexAttribPointer(L.aNorm,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,mesh.ub); gl.vertexAttribPointer(L.aUv,2,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.ib);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
  };

  Eggy3DStage.prototype._iceTexture = function (w,h,taps) {
    const gl=this.gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,this.sceneTex);
    if (this.sceneW!==w || this.sceneH!==h) {
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      this.sceneW=w; this.sceneH=h;
    }
    gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(this.L.uPixel,1/w,1/h);
    if (this.crackLevel===taps) return;
    this.crackLevel=taps;
    const cv=document.createElement('canvas');cv.width=cv.height=512;
    const c=cv.getContext('2d');
    c.fillStyle='black';c.fillRect(0,0,512,512);
    let seed=131;
    const rand=()=> (seed=seed*16807%2147483647)/2147483647;
    function fissure(x,y,a,len,width) {
      c.beginPath(); c.moveTo(x,y);
      const offsets=[];
      for(let i=0;i<6;i++) {
        const b=a+(rand()-0.5)*1.35;
        x+=Math.cos(b)*len/6; y+=Math.sin(b)*len/6;
        offsets.push([x,y]); c.lineTo(x,y);
      }
      c.lineWidth=width; c.strokeStyle='#ffffff'; c.stroke();
      if(width>1.2) {
        fissure(...offsets[1],a+0.82,len*0.43,width*0.56);
        fissure(...offsets[3],a-0.76,len*0.39,width*0.47);
      }
    }
    for(let i=0;i<9;i++) {
      const a=i*2*Math.PI/9+0.22;
      fissure(256+256*Math.cos(a),256+256*Math.sin(a),a+Math.PI,68+rand()*57,1.65);
    }
    for(let j=0;j<taps;j++) for(let k=0;k<7;k++)
      fissure(j?376:142,j?163:327,k*0.9+0.18,88+rand()*110,2.9);
    for(let i=0;i<95;i++) {
      const x=rand()*512,y=rand()*512;
      if(Math.hypot(x-256,y-256)<175) continue;
      c.beginPath(); c.arc(x,y,rand()*3+0.5,0,Math.PI*2);
      c.lineWidth=1.4; c.strokeStyle='#aaaaaa'; c.stroke();
    }
    gl.bindTexture(gl.TEXTURE_2D,this.crackTex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cv);
  };


  Eggy3DStage.prototype._tick = function (now) {
    const gl = this.gl, st = this.st, dt = Math.min(0.033, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now; this.tSec += dt;

    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || document.hidden) return;
    // 高分屏优先保留轮廓；持续超出帧预算时才逐档降低像素密度。
    if (!this.density) { this.density=2; this.frames=0; this.frameSum=0; }
    this.frameSum+=dt;
    if (++this.frames>=60) {
      if (this.frameSum>1.23) this.density=Math.max(1,this.density-0.25);
      else if (this.frameSum<1.04) this.density=Math.min(2,this.density+0.125);
      this.frames=this.frameSum=0;
    }
    const dpr=Math.min(global.devicePixelRatio||1,this.density,Math.sqrt(850000/(rect.width*rect.height)));
    const w = Math.max(120, Math.round(rect.width * dpr)), h = Math.max(120, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.viewport(0, 0, w, h);

    st.camYaw += (st.targetYaw - st.camYaw) * Math.min(1, dt * 8);
    st.camPitch += (st.targetPitch - st.camPitch) * Math.min(1, dt * 8);
    st.lookX += (st.targetLookX - st.lookX) * Math.min(1, dt * 7);
    st.lookY += (st.targetLookY - st.lookY) * Math.min(1, dt * 7);
    st.blushBoost = Math.max(0, st.blushBoost - dt * 0.9);

    st.blinkTimer -= dt;
    if (st.blinkTimer <= 0) {
      st.blinkAmt = Math.min(1, st.blinkAmt + dt * 11);
      if (st.blinkAmt >= 1) st.blinkTimer = 2.4 + Math.random() * 2.4;
    } else {
      st.blinkAmt = Math.max(0, st.blinkAmt - dt * 9);
    }

    const breath = (st.frozen || st.stuck) ? 0 : Math.sin(this.tSec * 3.1) * 0.02;
    const goalSY = st.targetScaleY + breath;
    st.velScaleY += (goalSY - st.scaleY) * 145 * dt;
    st.velScaleY *= Math.exp(-8.5 * dt);
    st.scaleY = Math.max(0.45, Math.min(1.48, st.scaleY + st.velScaleY * dt));

    if (st.posY > 0 || st.velY > 0) {
      st.velY -= 16.5 * dt; st.posY += st.velY * dt;
      if (st.posY <= 0) {
        st.posY = 0; const imp = Math.abs(st.velY);
        if (imp > 1.2) { st.velScaleY -= Math.min(11, imp*1.45); st.velY = imp > 3.2 ? imp*0.28 : 0; st.hairVel += imp*1.5; }
        else st.velY = 0;
      }
    }
    st.velX += -st.posX * 42 * dt; st.velX *= Math.exp(-6.5*dt); st.posX += st.velX * dt;
    const tiltLimit=st.stuck?0.06:st.frozen?0.185:0.45;
    st.velTiltZ=Math.max(-7,Math.min(7,st.velTiltZ));
    st.velTiltX=Math.max(-4,Math.min(4,st.velTiltX));
    st.velTiltZ += -st.tiltZ * 75 * dt; st.velTiltZ *= Math.exp(-7.2*dt); st.tiltZ += st.velTiltZ * dt;
    st.velTiltX += -st.tiltX * 75 * dt; st.velTiltX *= Math.exp(-7.2*dt); st.tiltX += st.velTiltX * dt;
    st.tiltZ=Math.max(-tiltLimit,Math.min(tiltLimit,st.tiltZ));
    st.tiltX=Math.max(-0.32,Math.min(0.32,st.tiltX));
    st.velSpinY *= Math.exp(-4.2*dt); st.spinY += st.velSpinY * dt;
    if (Math.abs(st.velSpinY) < 0.08 && st.rollTimer <= 0) {
      const wr = ((st.spinY + Math.PI) % (Math.PI*2) + Math.PI*2) % (Math.PI*2) - Math.PI;
      st.spinY = wr * Math.exp(-4.5*dt);
    }
    st.hairVel += (-st.hairAngle*85 - st.velTiltZ*1.4) * dt; st.hairVel *= Math.exp(-5.0*dt); st.hairAngle += st.hairVel * dt;

    if (st.rollTimer > 0) {
      st.rollTimer -= dt; st.rollX += dt * 13.5; this.rollTrailAcc += dt;
      if (this.rollTrailAcc > 0.045) { this.rollTrailAcc = 0; this.spawnParticles(2, 'roll', [st.posX, st.posY+0.05, -0.55]); }
      if (st.rollTimer <= 0) { st.rollX = 0; st.velScaleY = 5.5; st.velY = 2.4; }
    } else st.rollX *= Math.exp(-10*dt);

    st.freezeMix += ((st.frozen ? 1 : 0) - st.freezeMix) * Math.min(1, dt * 8);
    if (st.dizzyTimer > 0) st.dizzyTimer -= dt;
    if (st.slapTimer>0) {
      if(st.slapTimer>0.55 && st.slapTimer-dt<=0.55) {
        if(NS.SFX) NS.SFX.play('slap');
        st.velX=-3.4;st.velY=4.2;st.velSpinY=16.5;st.velTiltZ=7;st.velScaleY=-8.0;
        st.dizzyTimer=2.3;
        this._pokeImpulse([0.65,0.1,0.58],[-1,0,-0.3],7.6);
        this.spawnParticles(14,'gold',[0.3,0.35,0.2]);
      }
      st.slapTimer-=dt;
    }
    st.crownPop += ((st.phoenix ? 1 : 0) - st.crownPop) * Math.min(1, dt * 11);

    // 空闲时不遍历顶点，也不重传网格。固定最大积分步长，降低不同刷新率的手感差异。
    const holding=st.dragging && (st.dragMode==='poke'||st.dragMode==='squash');
    if(holding) this.softTime=1.25;
    if(this.softTime>0) {
      this.softTime-=dt;
      const em=this.meshes.egg, off=this.eggOff, vel=this.eggVel;
      const steps=Math.ceil(dt*90), step=dt/steps, k=holding?275:202;
      const drag=Math.exp(-(holding?22:12)*step);
      let dirty=false;
      for(let i=0;i<off.length;i++) {
        const target=holding?this.held[i]:0;
        let x=off[i], v=vel[i];
        if(!v && x===Math.fround(target)) continue;
        for(let j=0;j<steps;j++) {
          v=(v+(target-x)*k*step)*drag;
          x+=v*step;
        }
        if(this.softTime<=0 || (Math.abs(x-target)<0.00008 && Math.abs(v)<0.001)) {
          x=target; v=0;
        }
        vel[i]=v;
        if(x!==off[i]) {
          off[i]=x;
          em.pos[i]=this.eggRest[i]+Math.max(-0.29,Math.min(0.29,x));
          dirty=true;
        }
      }
      if(dirty) {
        calcNorms(em.pos,em.norm,em.idx);
        gl.bindBuffer(gl.ARRAY_BUFFER,em.pb); gl.bufferSubData(gl.ARRAY_BUFFER,0,em.pos);
        gl.bindBuffer(gl.ARRAY_BUFFER,em.nb); gl.bufferSubData(gl.ARRAY_BUFFER,0,em.norm);
      }
    }

    // 决定当前表情
    let expr = 'default';
    if (st.frozen) expr = 'frozen';
    else if (st.stuck) expr = 'stuck';
    else if (st.dizzyTimer > 0.1) expr = 'dizzy';
    else if (st.dragging && (st.dragMode === 'squash' || st.dragMode === 'poke')) expr = 'squish';
    else if (st.phoenix) expr = 'phoenix';
    else if (st.forcedExpr) expr = st.forcedExpr;
    this._drawFace(expr);

    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);

    const sk=findSkin(st.skinId), light=st.lightTheme, floorY=-1.23;
    const shv=st.frozen?Math.sin(this.tSec*52)*0.012:(st.stuck?Math.sin(this.tSec*16)*0.009:0);
    const sxz=st.stuck?0.86:1/Math.sqrt(Math.max(0.49,st.scaleY));
    const ssy=st.stuck?1.055+(st.scaleY-1)*0.25:st.scaleY;
    const heel=st.rollTimer>0?0:0.30*Math.abs(Math.sin(st.tiltZ))+0.15*Math.abs(Math.sin(st.tiltX));
    const footRise=FOOT_RISE[sk.id] || 0;
    const lift=(ssy-1)*1.23+heel-ssy*footRise;
    // 在竖屏、跳起、佩戴皇冠或压扁时留出轮廓空间。
    const aspect=w/h, cs=st.crownPop;
    const rise=Math.max(0,st.posY+lift+1.29*(ssy-1));
    const focusY=0.025+rise*0.53;
    const iceFit=st.freezeMix*(0.045+Math.abs(st.tiltZ)*0.36+0.095*Math.abs(Math.sin(2*st.camYaw)));
    const fit=Math.max(1+iceFit,(1.29+cs*0.56+iceFit)*sxz/(1.49*aspect),1+0.32*rise);
    const dist=st.camDist*fit;
    const proj=mat4Persp(0.60,aspect,0.1,40);
    const camPos=[Math.sin(st.camYaw)*Math.cos(st.camPitch)*dist,
      focusY+Math.sin(st.camPitch)*dist, Math.cos(st.camYaw)*Math.cos(st.camPitch)*dist];
    const vp=mat4Mul(proj,mat4Look(camPos,[0,focusY,0],[0,1,0]));
    this.lastVP=vp;
    gl.useProgram(this.prog);
    const L=this.L;
    gl.uniform3fv(L.uCamPos,camPos);
    gl.uniform3fv(L.uShadowTint,sk.shadowTint);
    gl.uniform3fv(L.uRimColor,sk.rimColor);
    gl.uniform4fv(L.uEye,this.eye);
    if(holding && st.lastHit) this.pressPoint=st.lastHit;
    this.pressAO=((this.pressAO||0)+(holding?dt*1.95:-dt*1.53));
    this.pressAO=Math.min(0.22,Math.max(0,this.pressAO));
    gl.uniform4f(L.uPress,...(this.pressPoint||[0,0,0]),this.pressAO);
    const draw=(key,m,o)=>this._draw(this.meshes[key],m,vp,camPos,o);
    const chain=(...ms)=>ms.reduce(mat4Mul);
    const gold={color:[1,0.69,0.13],metal:0.88,spec:0.33};
    const silver={color:[0.69,0.78,0.89],metal:0.66,spec:0.32};
    const rubber={color:sk.baseVec,spec:sk.darkBody?0.19:0.145,freeze:st.freezeMix};
    const feet={color:[0.956,0.959,0.968],spec:0.09,freeze:st.freezeMix};
    const ink={color:[0.093,0.084,0.102],spec:0.042};
    const base=mat4T(0,floorY-0.002,0);
    draw('rim',base,{color:light?[0.88,0.71,0.55]:[0.18,0.17,0.28],spec:0.08});
    draw('stage',base,{color:light?[0.928,0.903,0.875]:[0.26,0.27,0.42],spec:0.01});
    draw('ring',base,st.phoenix?gold:{color:light?[0.94,0.72,0.38]:[0.42,0.54,1],metal:0.42});
    const shadow=(x,z,rx,rz,a)=>draw('shadow',chain(mat4T(x,floorY+0.001,z),mat4S(rx,1,rz)),
      {part:2,color:[0.19,0.10,0.12],unlit:true,alpha:a});
    gl.depthMask(false);
    const contact=Math.max(0,1-st.posY*3);
    shadow(st.posX+0.09,-0.07,1.23,1.01,0.22+0.11*contact);
    shadow(st.posX,0,0.84,0.56,0.28*contact);
    for (const side of [-1,1]) {
      const x=st.posX+side*0.31*sxz*Math.cos(st.spinY);
      const z=0.1-side*0.31*sxz*Math.sin(st.spinY);
      if(st.rollTimer<=0) shadow(x,z,0.36,0.44,0.65*contact);
      if(st.stuck) shadow(side*0.93,0,0.33,0.33,0.56);
    }
    gl.depthMask(true);

    if(st.stuck) for(const side of [-1,1]) {
      const post=mat4T(0.93*side,floorY,0);
      draw('gatePillar',post,silver);
      for(const y of [0.02,2.22]) draw('collar',chain(post,mat4T(0,y,0)),ink);
      for(let i=0;i<3;i++) draw('collar',chain(post,mat4T(0,1.72+i*0.11,0),mat4S(0.93,0.72,0.93)),
        {color:i<st.pushTaps?[0.12,0.95,0.61]:[1,0.46,0.08],spec:0.23});
      draw('ball',chain(post,mat4T(0,2.07,0.113)),{color:[1,0.08,0.09],spec:0.45});
    }

    const eggM=chain(mat4T(st.posX+shv,st.posY+lift,0),mat4RY(st.spinY),
      mat4RZ(st.tiltZ),mat4RX(st.tiltX+st.rollX),mat4S(sxz,ssy,st.stuck?1.09:sxz));
    this.lastModel=eggM;
    draw('egg',eggM,{...rubber,tex:this.faceTex,part:1});
    if(cs<0.5) {
      const scale=1-cs*1.98;
      const ab=chain(eggM,mat4T(0,0.912,0),mat4RZ(st.hairAngle*0.63),mat4S(scale,scale,scale));
      draw('antStick',ab,rubber);
      draw('antBall',chain(ab,mat4T(0,0.241,0)),rubber);
    }
    const sway=Math.sin(this.tSec*3.1)*0.043;
    if(st.rollTimer<=0) for(const side of [-1,1]) {
      const swing=st.phoenix?0.84+0.12*Math.sin(this.tSec*8):0.145+sway;
      const arm=chain(eggM,mat4S(side,1,1),mat4RY(st.stuck?-0.83:-0.105),
        mat4T(0.833,-0.04,0),mat4RZ(swing+st.tiltZ*side*0.32));
      draw('arm',arm,{...rubber,part:4});
      const kick=st.posY>0.15?Math.sin(this.tSec*20)*0.34:st.stuck?Math.sin(this.tSec*18)*0.12:0;
      const foot=chain(eggM,mat4T(side*0.306,-0.797,0.037),mat4RY(side*0.155),mat4RX(side*kick),mat4T(0,-0.307+footRise,0));
      draw('sock',foot,{...feet,part:5});
      draw('stripeThick',chain(foot,mat4T(0,0.151,0)),ink);
      draw('stripeThin',chain(foot,mat4T(0,0.116,0)),ink);
      draw('shoe',foot,{...feet,part:6});
      draw('sole',foot,{color:[0.941,0.94,0.946],spec:0.08});
    }

    if(cs>0.02) {
      const cb=chain(eggM,mat4T(0,0.823,0),mat4RZ(st.hairAngle*0.19),mat4S(cs,cs,cs));
      draw('crown',cb,gold);
      draw('crownBand',chain(cb,mat4T(0,0.041,0)),gold);
      for(let i=0;i<5;i++) {
        const pivot=chain(cb,mat4RY(i*Math.PI*0.4));
        draw('ball',chain(pivot,mat4T(0,0.383,0.535)),gold);
        draw('gem',chain(pivot,mat4T(0,0.148,0.46),mat4S(1.15,1.12,0.85)),gold);
        draw('gem',chain(pivot,mat4T(0,0.15,0.491),mat4RX(-0.28)),
          {color:i===0?[0.89,0.038,0.16]:[0.09,0.66,0.78],spec:0.75});
      }
      for(const side of [-1,1]) {
        const wing=chain(eggM,mat4S(side,1,1),mat4T(0.723,0.023,-0.31),mat4RY(0.15),
          mat4RZ(0.10*Math.sin(this.tSec*7.5)),mat4S(cs,cs,cs));
        for(let i=0;i<6;i++) {
          const len=1.056-i*0.091;
          draw('feather',chain(wing,mat4T(0,0.087-i*0.015,0.039*i),mat4RZ(0.53-i*0.208),mat4S(len,1.32,1)),
            {color:[1,0.91-i*0.051,0.54-i*0.075],spec:0.27,metal:0.29});
        }
        for(let i=0;i<3;i++) {
          draw('feather',chain(wing,mat4T(0,0.014,0.18+0.04*i),mat4RZ(0.37-i*0.345),mat4S(0.61-i*0.041,0.96,1)),
            {color:[1,0.96,0.78],spec:0.2});
        }
        const phase=this.tSec*3+side, k=0.38+0.22*Math.sin(phase);
        draw('star',chain(wing,mat4T(0.7,0.85+0.066*Math.sin(phase),0),mat4RZ(phase),mat4S(k,k,k)),gold);
      }
    }

    if(st.dizzyTimer>0.1) for(let i=0;i<3;i++) {
      const a=this.tSec*5.2+i*Math.PI*2/3;
      draw('star',chain(mat4T(st.posX+Math.cos(a)*0.68,st.posY+1.24+Math.sin(a*2)*0.06,Math.sin(a)*0.46),mat4RY(this.tSec*4+i)),gold);
    }
    if(st.slapTimer>0) {
      const p=1-st.slapTimer/0.72;
      const sw=p<0.25?(1-p/0.25)*1.55:-Math.sin((p-0.25)*4.5)*0.91;
      const fx=p<0.25?2.28-p*5.98:0.785+(p-0.25)*3.85;
      const fish=chain(mat4T(fx,0.095,0.9),mat4RZ(sw),mat4RY(-0.16));
      const fin={color:[0.11,0.44,0.65],spec:0.22};
      draw('fishBody',fish,{part:7,spec:0.32});
      for(const side of [-1,1]) {
        draw('fin',chain(fish,mat4T(0.705,side*0.096,0),mat4RZ(side*0.62)),fin);
        const eye=chain(fish,mat4T(-0.428,0.052,side*0.105));
        draw('ball',chain(eye,mat4S(1.68,1.68,0.87)),feet);
        draw('ball',chain(eye,mat4T(-0.02,0.006,side*0.026)),ink);
        draw('fin',chain(fish,mat4T(0.05,-0.043,side*0.137),mat4RZ(-0.37),mat4S(0.75,0.78,0.64)),fin);
      }
      draw('fin',chain(fish,mat4T(0,0.208,0),mat4RZ(-0.11)),fin);
      draw('ball',chain(fish,mat4T(-0.608,-0.026,0),mat4S(1,0.77,1.63)),{color:[0.99,0.54,0.36]});
    }
    if(st.freezeMix>0.04) {
      this._iceTexture(w,h,st.freezeTaps);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(false);
      draw('ice',chain(eggM,mat4T(0,0.063,0)),{part:3,tex:this.crackTex,alpha:st.freezeMix});
      gl.depthMask(true);
      gl.disable(gl.CULL_FACE);
    }


    for (let i = st.particles.length - 1; i >= 0; i--) {
      const pt = st.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) { st.particles.splice(i, 1); continue; }
      pt.vy -= 7.8*dt; pt.x += pt.vx*dt; pt.y += pt.vy*dt; pt.z += pt.vz*dt; pt.rot += pt.vrot*dt;
      const rt = 1.0 - pt.life/pt.maxLife, s = pt.size*rt;
      this._draw(pt.kind === 'ice' ? this.meshes.gem : this.meshes.star, mat4Mul(mat4T(pt.x,pt.y,pt.z), mat4Mul(mat4RY(pt.rot), mat4Mul(mat4RZ(pt.rot*0.7), mat4S(s,s,s)))), vp, camPos, {
        color: pt.color, unlit: pt.kind !== 'ice', alpha: Math.min(1, rt*1.4), spec: 0.9, shine: 60
      });
    }
  };

  Eggy3DStage.prototype.destroy = function () {
    if(this.destroyed) return;
    this.destroyed = true;
    if (this.rafId) global.cancelAnimationFrame(this.rafId);
    if(this.gl && this.prog) {
      const gl=this.gl;
      for(const mesh of Object.values(this.meshes)) {
        for(const b of [mesh.pb,mesh.nb,mesh.ub,mesh.ib]) gl.deleteBuffer(b);
      }
      for(const t of [this.faceTex,this.sceneTex,this.crackTex]) gl.deleteTexture(t);
      gl.useProgram(null);
      gl.deleteProgram(this.prog);
      this.prog=null;
    }
    const cv = this.canvas;
    if (this._onDown) cv.removeEventListener('pointerdown', this._onDown);
    if (this._onMove) cv.removeEventListener('pointermove', this._onMove);
    if (this._onUp) { cv.removeEventListener('pointerup', this._onUp); cv.removeEventListener('pointercancel', this._onUp); cv.removeEventListener('lostpointercapture',this._onUp); }
  };

  NS.SKINS = SKINS;
  NS.findSkin = findSkin;
  NS.Eggy3DStage = Eggy3DStage;
})(window);
