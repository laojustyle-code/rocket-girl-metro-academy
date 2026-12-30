// ============================================================================
// eggy-3d-engine.js — 1:1 对照官方 3D 参考图校准的可复用软体五小只舞台引擎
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

    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false })
            || canvas.getContext('experimental-webgl', { antialias: true, alpha: true });
    this.gl = gl;
    if (!gl) {
      this._fallback2d(opts.skin || 'yellow');
      return;
    }

    const VS = [
      'attribute vec3 aPos; attribute vec3 aNorm; attribute vec2 aUv;',
      'uniform mat4 uMVP; uniform mat4 uModel;',
      'varying vec3 vWP; varying vec3 vN; varying vec2 vUv;',
      'void main() {',
      '  vec4 wp = uModel * vec4(aPos, 1.0);',
      '  vWP = wp.xyz;',
      '  vN = normalize(mat3(uModel) * aNorm);',
      '  vUv = aUv;',
      '  gl_Position = uMVP * vec4(aPos, 1.0);',
      '}'
    ].join('\n');

    const FS = [
      'precision mediump float;',
      'varying vec3 vWP; varying vec3 vN; varying vec2 vUv;',
      'uniform vec3 uCamPos; uniform vec3 uBaseColor; uniform float uUseTex; uniform sampler2D uTex;',
      'uniform vec3 uShadowTint; uniform vec3 uRimColor; uniform float uSpecStrength; uniform float uShininess;',
      'uniform float uAlpha; uniform float uFreezeMix; uniform float uMetallic; uniform float uUnlit;',
      'void main() {',
      '  vec4 ts = uUseTex > 0.5 ? texture2D(uTex, vUv) : vec4(uBaseColor, 1.0);',
      '  vec3 base = ts.rgb;',
      '  if (uUnlit > 0.5) { gl_FragColor = vec4(base, ts.a * uAlpha); return; }',
      '  vec3 N = normalize(vN);',
      '  vec3 V = normalize(uCamPos - vWP);',
      '  vec3 L1 = normalize(vec3(0.48, 0.78, 0.85));',
      '  vec3 L2 = normalize(vec3(-0.75, 0.35, -0.45));',
      '  float wrapDiff = smoothstep(0.10, 0.92, dot(N, L1) * 0.5 + 0.5);',
      '  vec3 sh = mix(base * uShadowTint, base * 0.82 + vec3(0.06, 0.03, 0.01), uMetallic * 0.25);',
      '  vec3 col = mix(sh, base * 1.06, wrapDiff);',
      '  col += base * vec3(0.95, 0.97, 1.0) * max(dot(N, L2), 0.0) * 0.22;',
      '  vec3 H = normalize(L1 + V);',
      '  float sw = pow(max(dot(N, H), 0.0), uShininess) * uSpecStrength;',
      '  float ss = pow(max(dot(N, H), 0.0), 84.0) * (uSpecStrength * 0.75 + uMetallic * 0.65);',
      '  col += mix(vec3(1.0, 0.99, 0.94), vec3(1.0, 0.93, 0.65), uMetallic) * (sw + ss);',
      '  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.8);',
      '  col += uRimColor * fres * (0.34 + 0.22 * uMetallic);',
      '  if (uFreezeMix > 0.01) {',
      '    vec3 ic = vec3(0.66, 0.92, 1.0);',
      '    col = mix(col, ic * (0.85 + 0.35 * (0.25 + 0.75 * fres)), uFreezeMix * 0.38);',
      '    col += vec3(0.7, 0.95, 1.0) * fres * uFreezeMix * 0.45;',
      '  }',
      '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), uAlpha);',
      '}'
    ].join('\n');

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
    gl.useProgram(prog);
    this.prog = prog;

    const L = {};
    ['aPos','aNorm','aUv'].forEach(function (n) { L[n] = gl.getAttribLocation(prog, n); });
    ['uMVP','uModel','uCamPos','uBaseColor','uUseTex','uTex','uShadowTint','uRimColor','uSpecStrength','uShininess','uAlpha','uFreezeMix','uMetallic','uUnlit'].forEach(function (n) { L[n] = gl.getUniformLocation(prog, n); });
    this.L = L;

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
    function buildCone(rb, rt, h, seg) {
      const v = [], n = [], uv = [], idx = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i/seg)*Math.PI*2, ca = Math.cos(a), sa = Math.sin(a);
        v.push(rb*sa, 0, rb*ca, rt*sa, h, rt*ca);
        const sl = (rb-rt)/(h||1), l = Math.hypot(sa, sl, ca)||1;
        n.push(sa/l, sl/l, ca/l, sa/l, sl/l, ca/l);
        uv.push(i/seg, 0, i/seg, 1);
      }
      for (let i = 0; i < seg; i++) { const a = i*2; idx.push(a, a+2, a+1, a+1, a+2, a+3); }
      const tc = v.length/3; v.push(0, h, 0); n.push(0,1,0); uv.push(0.5,0.5);
      for (let i = 0; i < seg; i++) idx.push(tc, i*2+1, (i+1)*2+1);
      return mkMesh(new Float32Array(v), new Float32Array(n), new Float32Array(uv), new Uint16Array(idx));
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

    const eg = buildEllip(1,1,1, 46,32, function (ct, st, sp, cp) {
      const pr = 1.0 - 0.035*ct + 0.028*(1.0 - ct*ct), r = 0.90*pr;
      return [r*st*sp, 0.93*ct, r*st*cp*0.96];
    });
    this.eggRest = new Float32Array(eg.pos);
    this.eggOff = new Float32Array(eg.pos.length);
    this.eggVel = new Float32Array(eg.pos.length);
    this.eggVertCount = eg.pos.length / 3;

    this.meshes = {
      egg: mkMesh(new Float32Array(eg.pos), new Float32Array(eg.norm), eg.uvs, eg.idx, true),
      arm: (function () { const g = buildEllip(0.155, 0.30, 0.155, 16, 12); return mkMesh(g.pos, g.norm, g.uvs, g.idx); })(),
      antStick: buildCone(0.052, 0.042, 0.19, 14),
      antBall: (function () { const g = buildEllip(0.112, 0.112, 0.112, 16, 12); return mkMesh(g.pos, g.norm, g.uvs, g.idx); })(),
      sock: buildCone(0.145, 0.156, 0.28, 20),
      stripeThick: buildTorus(0.153, 0.020, 24, 8),
      stripeThin: buildTorus(0.153, 0.011, 24, 8),
      shoe: (function () { const g = buildEllip(0.185, 0.105, 0.24, 16, 12); return mkMesh(g.pos, g.norm, g.uvs, g.idx); })(),
      sole: (function () { const g = buildEllip(0.180, 0.036, 0.232, 16, 10); return mkMesh(g.pos, g.norm, g.uvs, g.idx); })(),
      crownBand: buildTorus(0.39, 0.055, 28, 10),
      crownSpike: buildCone(0.11, 0.015, 0.25, 10),
      gem: (function () { const g = buildEllip(0.085, 0.105, 0.065, 12, 10); return mkMesh(g.pos, g.norm, g.uvs, g.idx); })(),
      ball: (function () { const g = buildEllip(0.055, 0.055, 0.055, 10, 8); return mkMesh(g.pos, g.norm, g.uvs, g.idx); })(),
      wing: (function () { const g = buildEllip(0.42, 0.21, 0.06, 14, 10); return mkMesh(g.pos, g.norm, g.uvs, g.idx); })(),
      ice: (function () {
        const g = buildEllip(1,1,1, 12,8, function (ct, st, sp, cp) {
          const j = 1.0 + 0.055*Math.sin(Math.acos(ct)*6.0)*Math.cos(Math.atan2(sp,cp)*5.0);
          return [1.08*j*st*sp, 1.08*j*ct+0.02, 1.04*j*st*cp];
        });
        return mkMesh(g.pos, g.norm, g.uvs, g.idx);
      })(),
      fishBody: (function () { const g = buildEllip(0.68, 0.19, 0.11, 18, 12); return mkMesh(g.pos, g.norm, g.uvs, g.idx); })(),
      fishTail: buildCone(0.24, 0.02, 0.34, 8),
      stage: buildDisc(1.85, 44),
      ring: buildTorus(1.84, 0.025, 48, 8),
      shadow: buildDisc(1.08, 32),
      star: buildStar(0.15, 0.065, 0.045),
      gatePillar: buildCone(0.13, 0.13, 2.2, 12),
    };

    // 软阴影纹理
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 256;
    const sctx = sc.getContext('2d');
    const sg = sctx.createRadialGradient(128,128,6, 128,128,124);
    sg.addColorStop(0.0, 'rgba(65, 42, 18, 0.34)');
    sg.addColorStop(0.5, 'rgba(65, 42, 18, 0.16)');
    sg.addColorStop(1.0, 'rgba(65, 42, 18, 0.0)');
    sctx.fillStyle = sg; sctx.fillRect(0,0,256,256);
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc);

    // 脸部贴图 Canvas
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 1024;
    this.faceCanvas.height = 512;
    this.fCtx = this.faceCanvas.getContext('2d');
    this.faceTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.faceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.lastFaceKey = '';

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
      lastTapTs: 0, squishCount: 0,
      frozen: false, freezeMix: 0, freezeTaps: 0,
      stuck: false, pushTaps: 0,
      phoenix: false, crownPop: 0,
      dizzyTimer: 0, slapTimer: 0,
      blinkTimer: 2.2, blinkAmt: 0, blushBoost: 0,
      particles: [],
      lightTheme: opts.lightTheme !== false,
    };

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
    this.interactive = Boolean(v);
  };

  Eggy3DStage.prototype.act = function (cmd) {
    cmd = cmd || {};
    const st = this.st;
    if (cmd.skin) {
      st.skinId = findSkin(cmd.skin).id;
      this.lastFaceKey = '';
    }
    if (cmd.expr !== undefined) {
      st.forcedExpr = cmd.expr === 'default' ? null : cmd.expr;
      this.lastFaceKey = '';
    }
    if (cmd.prop !== undefined) {
      st.phoenix = cmd.prop === 'crown';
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
    st.slapTimer = 0.72;
    const self = this;
    global.setTimeout(function () {
      if (self.destroyed || st.slapTimer <= 0) return;
      if (NS.SFX) NS.SFX.play('slap');
      st.velX = -3.4; st.velY = 4.2; st.velSpinY = 16.5; st.velTiltZ = 10.0; st.velScaleY = -11.5;
      st.dizzyTimer = 2.3;
      self._pokeImpulse([0.65, 0.1, 0.3], [-1.0, 0, -0.3], 8.5);
      self.spawnParticles(14, 'gold', [0.3, 0.35, 0.2]);
    }, 170);
  };

  Eggy3DStage.prototype.triggerRoll = function () {
    const st = this.st;
    st.frozen = false; st.stuck = false; st.dizzyTimer = 0;
    st.rollTimer = 1.3; st.velY = 3.0; st.targetScaleY = 1.0;
    if (NS.SFX) NS.SFX.play('roll');
  };

  Eggy3DStage.prototype.toggleFreeze = function () {
    const st = this.st;
    st.frozen = !st.frozen;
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

  Eggy3DStage.prototype._pokeImpulse = function (lp, dv, strength) {
    for (let i = 0; i < this.eggVertCount; i++) {
      const k = i*3;
      const rx = this.eggRest[k], ry = this.eggRest[k+1], rz = this.eggRest[k+2];
      const d2 = (rx-lp[0])*(rx-lp[0]) + (ry-lp[1])*(ry-lp[1]) + (rz-lp[2])*(rz-lp[2]);
      const gauss = Math.exp(-d2 / 0.16);
      const ring = Math.exp(-Math.pow(Math.sqrt(d2)-0.56, 2) / 0.055) * 0.34;
      if (gauss > 0.01 || ring > 0.01) {
        const nl = Math.hypot(rx, ry, rz) || 1;
        const p = -gauss*strength + ring*strength*0.45;
        this.eggVel[k]   += (rx/nl)*p + dv[0]*gauss*strength*0.75;
        this.eggVel[k+1] += (ry/nl)*p + dv[1]*gauss*strength*0.75;
        this.eggVel[k+2] += (rz/nl)*p + dv[2]*gauss*strength*0.75;
      }
    }
  };

  Eggy3DStage.prototype._holdIndent = function (lp, dv) {
    for (let i = 0; i < this.eggVertCount; i++) {
      const k = i*3;
      const rx = this.eggRest[k], ry = this.eggRest[k+1], rz = this.eggRest[k+2];
      const d2 = (rx-lp[0])*(rx-lp[0]) + (ry-lp[1])*(ry-lp[1]) + (rz-lp[2])*(rz-lp[2]);
      const gauss = Math.exp(-d2 / 0.19);
      if (gauss > 0.02) {
        const nl = Math.hypot(rx, ry, rz) || 1;
        const ring = Math.exp(-Math.pow(Math.sqrt(d2)-0.58, 2) / 0.06) * 0.14;
        const tx = -(rx/nl)*gauss*0.24 + (rx/nl)*ring + dv[0]*gauss*0.22;
        const ty = -(ry/nl)*gauss*0.24 + (ry/nl)*ring + dv[1]*gauss*0.22;
        const tz = -(rz/nl)*gauss*0.24 + (rz/nl)*ring + dv[2]*gauss*0.22;
        this.eggOff[k] += (tx - this.eggOff[k]) * 0.28;
        this.eggOff[k+1] += (ty - this.eggOff[k+1]) * 0.28;
        this.eggOff[k+2] += (tz - this.eggOff[k+2]) * 0.28;
      }
    }
  };

  Eggy3DStage.prototype._pick = function (clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    const invVP = mat4Inv(this.lastVP);
    const invM = mat4Inv(this.lastModel);
    const o = tfPt(invM, tfPt(invVP, [nx, ny, -1]));
    const d = V3.norm(V3.sub(tfPt(invM, tfPt(invVP, [nx, ny, 1])), o));
    const ir = [1/0.90, 1/0.93, 1/0.88];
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
      if (!self.interactive) return;
      try { cv.setPointerCapture(e.pointerId); } catch (_e) {}
      const rect = cv.getBoundingClientRect();
      st.targetLookX = Math.max(-1, Math.min(1, ((e.clientX - rect.left)/rect.width)*2 - 1));
      st.targetLookY = Math.max(-1, Math.min(1, ((e.clientY - rect.top)/rect.height)*2 - 1));
      st.dragging = true; st.lastX = e.clientX; st.lastY = st.startY = e.clientY;
      const hit = self._pick(e.clientX, e.clientY);
      if (hit) {
        if (st.frozen) {
          st.freezeTaps += 1;
          st.velTiltZ += (st.freezeTaps % 2 ? 1 : -1) * 5.2;
          st.velScaleY -= 3.8;
          self.spawnParticles(8, 'ice', hit);
          if (st.freezeTaps >= 3) {
            st.frozen = false; st.freezeTaps = 0;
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
        self._pokeImpulse(hit, [0, 0, -0.5], 6.5);
        st.targetScaleY = hit[1] > 0.45 ? 0.64 : 0.88;
        st.blushBoost = 0.85;
        if (NS.SFX) NS.SFX.play('squish');
        st.squishCount += 1; if (self.onSquish) self.onSquish(st.squishCount);
      } else {
        st.dragMode = 'orbit';
      }
    };
    this._onMove = function (e) {
      const rect = cv.getBoundingClientRect();
      st.targetLookX = Math.max(-1, Math.min(1, ((e.clientX - rect.left)/rect.width)*2 - 1));
      st.targetLookY = Math.max(-1, Math.min(1, ((e.clientY - rect.top)/rect.height)*2 - 1));
      if (!st.dragging || !self.interactive) return;
      const dx = e.clientX - st.lastX, dy = e.clientY - st.lastY;
      st.lastX = e.clientX; st.lastY = e.clientY;
      if (st.dragMode === 'orbit') {
        st.targetYaw -= dx * 0.011;
        st.targetPitch = Math.max(-0.22, Math.min(0.68, st.targetPitch + dy * 0.008));
      } else if (st.dragMode === 'squash') {
        const totalDy = e.clientY - st.startY;
        st.targetScaleY = Math.max(0.52, Math.min(1.06, 0.72 - totalDy * 0.0034));
        st.velTiltZ += dx * 0.08; st.blushBoost = 1.0;
        self._holdIndent([0, 0.80, 0.1], [dx*0.018, -0.35, 0]);
      } else if (st.dragMode === 'poke') {
        const hit = self._pick(e.clientX, e.clientY) || st.lastHit;
        if (hit) {
          st.lastHit = hit;
          self._holdIndent(hit, [dx*0.025, -dy*0.025, 0]);
          st.velTiltZ += dx*0.075; st.velTiltX += dy*0.045; st.blushBoost = 1.0;
        }
      }
    };
    this._onUp = function () {
      if (!st.dragging) return;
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
  };

  Eggy3DStage.prototype._drawFace = function (expr) {
    const st = this.st, sk = findSkin(st.skinId), ctx = this.fCtx;
    const key = sk.id + '|' + expr + '|' + Math.round(st.lookX*16) + '|' + Math.round(st.lookY*16) + '|' + Math.round(st.blinkAmt*8) + '|' + Math.round(st.blushBoost*8) + '|' + (expr==='dizzy' ? Math.floor(this.tSec*10) : 0);
    if (key === this.lastFaceKey) return;
    this.lastFaceKey = key;

    const W = 1024, H = 512;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.0, sk.topHex); bg.addColorStop(0.55, sk.midHex); bg.addColorStop(1.0, sk.botHex);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    const cx = 512, faceCy = 230, faceRx = 126, faceRy = 122;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(cx, faceCy, faceRx+4, faceRy+4, 0, 0, Math.PI*2);
    ctx.fillStyle = sk.darkBody ? 'rgba(12,10,10,0.42)' : 'rgba(145,92,42,0.22)'; ctx.fill();

    const fg = ctx.createRadialGradient(cx, faceCy-24, 16, cx, faceCy, faceRx+8);
    fg.addColorStop(0.0, '#FDE9DA'); fg.addColorStop(0.72, '#F7D8C0'); fg.addColorStop(1.0, '#EBC2A4');
    ctx.beginPath(); ctx.ellipse(cx, faceCy, faceRx, faceRy, 0, 0, Math.PI*2);
    ctx.fillStyle = fg; ctx.fill();
    ctx.clip();

    const eyeY = faceCy - 8, eyeSep = 45, lx = cx - eyeSep, rx = cx + eyeSep;
    const blushR = (expr === 'star' || expr === 'phoenix' ? 30 : 20) + st.blushBoost * 8;
    const blushA = Math.min(0.84, (expr === 'star' || expr === 'phoenix' ? 0.56 : 0.24) + st.blushBoost * 0.34);
    [lx - 22, rx + 22].forEach(function (bx) {
      const bGrad = ctx.createRadialGradient(bx, eyeY+34, 2, bx, eyeY+34, blushR);
      bGrad.addColorStop(0, 'rgba(255,132,114,' + blushA + ')');
      bGrad.addColorStop(1, 'rgba(255,132,114,0)');
      ctx.fillStyle = bGrad;
      ctx.beginPath(); ctx.ellipse(bx, eyeY+34, blushR*1.15, blushR*0.65, 0, 0, Math.PI*2); ctx.fill();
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
      ctx.fillStyle = '#222021';
      ctx.beginPath();
      ctx.ellipse(lx-2, eyeY+2, 41, 35, -0.06, 0, Math.PI*2);
      ctx.ellipse(rx+2, eyeY+2, 41, 35, 0.06, 0, Math.PI*2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(lx+10, eyeY-22); ctx.quadraticCurveTo(cx, eyeY-9, rx-10, eyeY-22);
      ctx.lineTo(rx-10, eyeY+22); ctx.quadraticCurveTo(cx, eyeY+10, lx+10, eyeY+22);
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
      if (expr === 'frozen') {
        ctx.strokeStyle = '#4B6E8C'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(lx-18, eyeY-30); ctx.lineTo(lx+10, eyeY-38); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(rx+18, eyeY-30); ctx.lineTo(rx-10, eyeY-38); ctx.stroke();
      }
      if (sk.id === 'blue') {
        [lx, rx].forEach(function (ex, i) {
          ctx.save(); ctx.translate(ex, eyeY+2); ctx.scale(1, os);
          ctx.beginPath(); ctx.ellipse(0,0,26,22,0,0,Math.PI*2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
          ctx.save(); ctx.clip();
          const px = Math.max(-7, Math.min(8, gX+3.5)), py = Math.max(-4, Math.min(5, gY-1));
          ctx.fillStyle = '#2B3645'; ctx.beginPath(); ctx.arc(px, py, 12.5, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#7AA8C8'; ctx.beginPath(); ctx.arc(px, py+2.5, 8.5, 0, Math.PI); ctx.fill();
          ctx.fillStyle = '#18202B'; ctx.beginPath(); ctx.arc(px, py, 6.2, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(px-3.5, py-4, 3.6, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#F7D8C0';
          ctx.beginPath(); ctx.moveTo(-30,-28); ctx.lineTo(30,-28); ctx.lineTo(30, i===0?0:-4); ctx.lineTo(-30, i===0?-4:0); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#26201D'; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-27, i===0?-4:0); ctx.lineTo(27, i===0?0:-4); ctx.stroke();
          ctx.restore(); ctx.restore();
        });
      } else if (sk.id === 'pink') {
        [lx, rx].forEach(function (ex, i) {
          const sd = i===0 ? -1 : 1;
          ctx.save(); ctx.translate(ex, eyeY); ctx.scale(1, os);
          ctx.strokeStyle = '#241B19'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(sd*21, -13); ctx.lineTo(sd*33, -21); ctx.moveTo(sd*24, -4); ctx.lineTo(sd*34, -8); ctx.stroke();
          ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#2A2220'; ctx.lineWidth = 3.2;
          ctx.beginPath(); ctx.arc(0,0,27.5,0,Math.PI*2); ctx.fill(); ctx.stroke();
          const px = Math.max(-5, Math.min(5, gX)), py = Math.max(-4, Math.min(4, gY));
          const ig = ctx.createRadialGradient(px, py+4, 2, px, py, 20);
          ig.addColorStop(0, '#5AD1A8'); ig.addColorStop(1, '#1E7F6D');
          ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(px, py, 19.5, 0, Math.PI*2); ctx.fill();
          starPath(ctx, px, py, 5, 12.2, 5.4); ctx.fillStyle = '#FFE95C'; ctx.fill();
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(px-6, py-9, 4.2, 0, Math.PI*2); ctx.fill();
          ctx.restore();
        });
      } else if (sk.id === 'black') {
        [lx, rx].forEach(function (ex) {
          ctx.save(); ctx.translate(ex, eyeY+2); ctx.scale(1, os);
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(0,0,21.5,22.5,0,0,Math.PI*2); ctx.fill();
          const px = Math.max(-6, Math.min(6, gX)), py = Math.max(-5, Math.min(5, gY));
          const ig = ctx.createRadialGradient(px, py, 2, px, py, 14);
          ig.addColorStop(0, '#7CE3FF'); ig.addColorStop(1, '#2D88B8');
          ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(px, py, 13.5, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#151B22'; ctx.beginPath(); ctx.arc(px, py, 6.8, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(px-4.2, py-4.8, 3.6, 0, Math.PI*2); ctx.fill();
          ctx.restore();
        });
      } else if (sk.id === 'red') {
        ctx.strokeStyle = '#2B1B18'; ctx.lineWidth = 7.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(lx-22, eyeY-31); ctx.lineTo(lx+15, eyeY-21); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(rx+22, eyeY-31); ctx.lineTo(rx-15, eyeY-21); ctx.stroke();
        [lx, rx].forEach(function (ex) {
          ctx.save(); ctx.translate(ex, eyeY+2); ctx.scale(1, os);
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(0,0,26.5,0,Math.PI*2); ctx.fill();
          const px = Math.max(-6, Math.min(6, gX)), py = Math.max(-5, Math.min(5, gY));
          const ig = ctx.createRadialGradient(px, py+5, 2, px, py, 18);
          ig.addColorStop(0, '#FFAE3D'); ig.addColorStop(0.55, '#E8472A'); ig.addColorStop(1, '#7D1916');
          ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(px, py, 17.5, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(px-5.2, py-5.8, 5.2, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.arc(px+5.2, py+5.2, 2.3, 0, Math.PI*2); ctx.fill();
          ctx.restore();
        });
      } else if (sk.id === 'green') {
        [lx, rx].forEach(function (ex) {
          ctx.save(); ctx.translate(ex, eyeY); ctx.scale(1, os);
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(0,0,26.5,0,Math.PI*2); ctx.fill();
          const px = Math.max(-5, Math.min(5, gX)), py = Math.max(-4, Math.min(4, gY));
          const ig = ctx.createRadialGradient(px, py, 2, px, py, 19);
          ig.addColorStop(0, '#6EE0E8'); ig.addColorStop(1, '#2D8CA6');
          ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(px, py, 18.5, 0, Math.PI*2); ctx.fill();
          starPath(ctx, px, py, 4, 12.5, 4.8); ctx.fillStyle = '#EFFFFF'; ctx.fill();
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(px-5.5, py-8.5, 3.8, 0, Math.PI*2); ctx.fill();
          ctx.restore();
        });
      } else {
        [lx, rx].forEach(function (ex, i) {
          ctx.save(); ctx.translate(ex, eyeY); ctx.scale(1, os);
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(0,0,28.5,0,Math.PI*2); ctx.fill();
          ctx.strokeStyle = 'rgba(135,96,68,0.25)'; ctx.lineWidth = 1.8; ctx.stroke();
          const px = Math.max(-7, Math.min(7, gX + (i===0 ? 2.0 : -2.0)));
          const py = Math.max(-6, Math.min(6, gY + 1.2));
          ctx.fillStyle = '#33241D'; ctx.beginPath(); ctx.arc(px, py, 16.5, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#6E4933'; ctx.beginPath(); ctx.arc(px, py+4.8, 9.2, 0.1, Math.PI-0.1); ctx.fill();
          ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(px-5.0, py-5.6, 5.6, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.arc(px+5.0, py+5.0, 2.2, 0, Math.PI*2); ctx.fill();
          ctx.restore();
        });
      }
    }

    const mouthY = faceCy + 35;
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
      ctx.beginPath(); ctx.moveTo(cx-8, mouthY+2); ctx.lineTo(cx+8, mouthY); ctx.stroke();
    } else if (sk.id === 'black') {
      ctx.beginPath(); ctx.moveTo(cx-11, mouthY+1); ctx.quadraticCurveTo(cx+2, mouthY+8, cx+13, mouthY-4); ctx.stroke();
    } else {
      ctx.save(); ctx.beginPath(); ctx.arc(cx, mouthY-3, 14.5, 0, Math.PI, false); ctx.closePath();
      ctx.fillStyle = '#7A2429'; ctx.fill(); ctx.clip();
      ctx.fillStyle = '#FFFFFF'; ctx.fillRect(cx-12, mouthY-4, 24, 5.2);
      ctx.fillStyle = '#FF6B77'; ctx.beginPath(); ctx.ellipse(cx, mouthY+10, 12.5, 8.2, 0, 0, Math.PI*2); ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.arc(cx, mouthY-3, 14.5, 0, Math.PI, false); ctx.closePath(); ctx.stroke();
    }

    ctx.restore();
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.faceTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.faceCanvas);
  };

  Eggy3DStage.prototype._draw = function (mesh, model, vp, camPos, opts) {
    const gl = this.gl, L = this.L;
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(L.uMVP, false, mat4Mul(vp, model));
    gl.uniformMatrix4fv(L.uModel, false, model);
    gl.uniform3fv(L.uCamPos, camPos);
    gl.uniform3fv(L.uBaseColor, opts.color || [1,1,1]);
    gl.uniform1f(L.uUseTex, opts.tex ? 1.0 : 0.0);
    gl.uniform3fv(L.uShadowTint, opts.shadowTint || [0.76,0.56,0.42]);
    gl.uniform3fv(L.uRimColor, opts.rimColor || [1.0,0.94,0.72]);
    gl.uniform1f(L.uSpecStrength, opts.spec !== undefined ? opts.spec : 0.14);
    gl.uniform1f(L.uShininess, opts.shine !== undefined ? opts.shine : 14.0);
    gl.uniform1f(L.uAlpha, opts.alpha !== undefined ? opts.alpha : 1.0);
    gl.uniform1f(L.uFreezeMix, opts.freeze || 0.0);
    gl.uniform1f(L.uMetallic, opts.metal || 0.0);
    gl.uniform1f(L.uUnlit, opts.unlit ? 1.0 : 0.0);
    if (opts.tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, opts.tex);
      gl.uniform1i(L.uTex, 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pb); gl.enableVertexAttribArray(L.aPos); gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.nb); gl.enableVertexAttribArray(L.aNorm); gl.vertexAttribPointer(L.aNorm, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.ub); gl.enableVertexAttribArray(L.aUv); gl.vertexAttribPointer(L.aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  };

  Eggy3DStage.prototype._tick = function (now) {
    const gl = this.gl, st = this.st, dt = Math.min(0.033, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now; this.tSec += dt;

    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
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
    st.velTiltZ += -st.tiltZ * 75 * dt; st.velTiltZ *= Math.exp(-7.2*dt); st.tiltZ += st.velTiltZ * dt;
    st.velTiltX += -st.tiltX * 75 * dt; st.velTiltX *= Math.exp(-7.2*dt); st.tiltX += st.velTiltX * dt;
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
    if (st.slapTimer > 0) st.slapTimer -= dt;
    st.crownPop += ((st.phoenix ? 1 : 0) - st.crownPop) * Math.min(1, dt * 11);

    // 软体顶点回弹
    let moved = false;
    const kV = st.dragging ? 42 : 125, dV = Math.exp(-(st.dragging ? 6.5 : 7.8) * dt);
    const em = this.meshes.egg;
    for (let i = 0; i < this.eggOff.length; i++) {
      const o = this.eggOff[i]; let v = this.eggVel[i];
      if (Math.abs(o) > 0.0005 || Math.abs(v) > 0.0005) {
        v += (-o * kV) * dt; v *= dV; this.eggVel[i] = v; this.eggOff[i] = o + v*dt;
        em.pos[i] = this.eggRest[i] + this.eggOff[i]; moved = true;
      } else if (em.pos[i] !== this.eggRest[i]) {
        em.pos[i] = this.eggRest[i]; this.eggOff[i] = 0; this.eggVel[i] = 0; moved = true;
      }
    }
    if (moved) {
      calcNorms(em.pos, em.norm, em.idx);
      gl.bindBuffer(gl.ARRAY_BUFFER, em.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, em.pos);
      gl.bindBuffer(gl.ARRAY_BUFFER, em.nb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, em.norm);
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
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const proj = mat4Persp(0.60, w / h, 0.1, 40);
    const camPos = [
      Math.sin(st.camYaw)*Math.cos(st.camPitch)*st.camDist,
      0.22 + Math.sin(st.camPitch)*st.camDist,
      Math.cos(st.camYaw)*Math.cos(st.camPitch)*st.camDist
    ];
    const vp = mat4Mul(proj, mat4Look(camPos, [0, 0.02, 0], [0, 1, 0]));
    this.lastVP = vp;

    const sk = findSkin(st.skinId), light = st.lightTheme, floorY = -1.16;
    const shv = st.frozen ? Math.sin(this.tSec * 52) * 0.024 : (st.stuck ? Math.sin(this.tSec * 16) * 0.015 : 0);

    this._draw(this.meshes.stage, mat4T(0, floorY - 0.015, 0), vp, camPos, {
      color: light ? [0.96,0.92,0.86] : [0.22,0.24,0.40],
      shadowTint: light ? [0.88,0.82,0.74] : [0.16,0.18,0.30],
      rimColor: light ? [1,0.98,0.92] : [0.55,0.65,1], spec: 0.08, shine: 10, alpha: 0.92
    });
    this._draw(this.meshes.ring, mat4T(0, floorY + 0.002, 0), vp, camPos, {
      color: st.phoenix ? [1,0.80,0.20] : (light ? [0.96,0.76,0.34] : [0.46,0.58,0.98]),
      spec: 0.35, shine: 24, metal: st.phoenix ? 0.8 : 0.0, alpha: 0.72
    });

    const sxz = st.stuck ? 0.86 : (1.0 / Math.sqrt(Math.max(0.45, st.scaleY)));
    const ssy = st.stuck ? 1.12 : st.scaleY;
    const shS = Math.max(0.45, (1.06 - st.posY * 0.26) * sxz);
    gl.depthMask(false);
    this._draw(this.meshes.shadow, mat4Mul(mat4T(st.posX + shv, floorY + 0.008, 0), mat4S(shS, 1, shS)), vp, camPos, {
      tex: this.shadowTex, unlit: true, alpha: Math.max(0.18, 0.95 - st.posY * 0.24)
    });
    gl.depthMask(true);

    // 卡门防盗门两根银灰立柱（仅卡门剧情时出现！）
    if (st.stuck) {
      const pOpts = { color: [0.76, 0.80, 0.86], shadowTint: [0.46, 0.50, 0.58], rimColor: [1,1,1], spec: 0.65, shine: 36, metal: 0.6 };
      this._draw(this.meshes.gatePillar, mat4T(-0.78, floorY, 0.0), vp, camPos, pOpts);
      this._draw(this.meshes.gatePillar, mat4T(0.78, floorY, 0.0), vp, camPos, pOpts);
    }

    const lift = (1.0 - ssy) * -1.16;
    const eggM = mat4Mul(
      mat4T(st.posX + shv, st.posY + lift + 0.02, 0),
      mat4Mul(mat4Mul(mat4Mul(mat4RY(st.spinY), mat4RZ(st.tiltZ)), mat4RX(st.tiltX + st.rollX)), mat4S(sxz, ssy, st.stuck ? 1.12 : sxz))
    );
    this.lastModel = eggM;

    this._draw(em, eggM, vp, camPos, {
      tex: this.faceTex, shadowTint: sk.shadowTint, rimColor: sk.rimColor,
      spec: sk.darkBody ? 0.16 : 0.12, shine: 12.0, freeze: st.freezeMix
    });

    if (st.crownPop < 0.25) {
      const as = 1.0 - st.crownPop * 3.5;
      const ab = mat4Mul(eggM, mat4Mul(mat4T(0, 0.86, 0), mat4Mul(mat4RZ(st.hairAngle * 0.9), mat4S(as, as, as))));
      const ao = { color: sk.baseVec, shadowTint: sk.shadowTint, rimColor: sk.rimColor, spec: 0.14, shine: 14, freeze: st.freezeMix };
      this._draw(this.meshes.antStick, ab, vp, camPos, ao);
      this._draw(this.meshes.antBall, mat4Mul(ab, mat4T(0, 0.23, 0)), vp, camPos, ao);
    }

    const sway = Math.sin(this.tSec * 3.1) * 0.06;
    if (st.rollTimer <= 0) {
      const lP = mat4Mul(eggM, mat4Mul(mat4T(-0.77, -0.02, 0.05), mat4RZ(st.phoenix ? 2.25 + Math.sin(this.tSec*9)*0.18 : (st.stuck ? -1.15 : -0.60 - sway))));
      const rP = mat4Mul(eggM, mat4Mul(mat4T(0.77, -0.02, 0.05), mat4RZ(st.phoenix ? -2.25 - Math.sin(this.tSec*9)*0.18 : (st.stuck ? 1.15 : 0.60 + sway))));
      const armO = { color: sk.baseVec, shadowTint: sk.shadowTint, rimColor: sk.rimColor, spec: 0.12, shine: 12, freeze: st.freezeMix };
      this._draw(this.meshes.arm, mat4Mul(lP, mat4T(0, -0.22, 0)), vp, camPos, armO);
      this._draw(this.meshes.arm, mat4Mul(rP, mat4T(0, -0.22, 0)), vp, camPos, armO);

      const kick = st.posY > 0.15 ? Math.sin(this.tSec * 24) * 0.30 : (st.stuck ? Math.sin(this.tSec*18)*0.18 : 0);
      const sockO = { color: [0.97,0.97,0.99], shadowTint: [0.78,0.80,0.86], rimColor: [1,1,1], spec: 0.10, shine: 10, freeze: st.freezeMix };
      const stO = { color: [0.22,0.24,0.28], shadowTint: [0.16,0.17,0.22], rimColor: [0.55,0.58,0.65], spec: 0.08, shine: 8, freeze: st.freezeMix };
      const shoeO = { color: [0.96,0.97,0.99], shadowTint: [0.76,0.79,0.85], rimColor: [1,1,1], spec: 0.20, shine: 18, freeze: st.freezeMix };
      const soleO = { color: [0.76,0.78,0.83], shadowTint: [0.58,0.60,0.66], rimColor: [0.9,0.92,0.95], spec: 0.10, shine: 10, freeze: st.freezeMix };
      [-1, 1].forEach((side) => {
        const lb = mat4Mul(eggM, mat4Mul(mat4T(side*0.27, -0.78, 0.03), mat4Mul(mat4RY(-side*0.12), mat4RX(side*kick))));
        const sm = mat4Mul(lb, mat4T(0, -0.26, 0));
        this._draw(this.meshes.sock, sm, vp, camPos, sockO);
        this._draw(this.meshes.stripeThick, mat4Mul(sm, mat4T(0, 0.21, 0)), vp, camPos, stO);
        this._draw(this.meshes.stripeThin, mat4Mul(sm, mat4T(0, 0.14, 0)), vp, camPos, stO);
        this._draw(this.meshes.shoe, mat4Mul(sm, mat4T(0, 0.0, 0.06)), vp, camPos, shoeO);
        this._draw(this.meshes.sole, mat4Mul(sm, mat4T(0, -0.075, 0.055)), vp, camPos, soleO);
      });
    }

    if (st.crownPop > 0.02) {
      const cs = st.crownPop;
      const cb = mat4Mul(eggM, mat4Mul(mat4T(0, 0.88, 0.02), mat4Mul(mat4RZ(st.hairAngle*0.25), mat4S(cs, cs, cs))));
      const go = { color: [1.0,0.79,0.16], shadowTint: [0.72,0.44,0.08], rimColor: [1,0.96,0.72], spec: 0.75, shine: 42, metal: 0.9 };
      this._draw(this.meshes.crownBand, cb, vp, camPos, go);
      for (let i = 0; i < 5; i++) {
        const a = (i/5)*Math.PI*2, sx = Math.sin(a)*0.36, sz = Math.cos(a)*0.36;
        this._draw(this.meshes.crownSpike, mat4Mul(cb, mat4Mul(mat4T(sx, 0.02, sz), mat4RZ(-sx*0.48))), vp, camPos, go);
        this._draw(this.meshes.ball, mat4Mul(cb, mat4T(sx*1.1, 0.28, sz*1.1)), vp, camPos, go);
      }
      this._draw(this.meshes.gem, mat4Mul(cb, mat4T(0, 0.03, 0.42)), vp, camPos, { color: [1,0.18,0.30], shadowTint: [0.55,0.05,0.12], rimColor: [1,0.75,0.80], spec: 0.95, shine: 68 });
      const flap = Math.sin(this.tSec * 7.5) * 0.22;
      this._draw(this.meshes.wing, mat4Mul(eggM, mat4Mul(mat4T(-0.96, 0.18, -0.26), mat4Mul(mat4RY(0.28), mat4Mul(mat4RZ(0.42+flap), mat4S(cs,cs,cs))))), vp, camPos, { color: [1,0.89,0.42], shadowTint: [0.85,0.58,0.16], rimColor: [1,0.98,0.84], spec: 0.55, shine: 28, metal: 0.55 });
      this._draw(this.meshes.wing, mat4Mul(eggM, mat4Mul(mat4T(0.96, 0.18, -0.26), mat4Mul(mat4RY(-0.28), mat4Mul(mat4RZ(-0.42-flap), mat4S(cs,cs,cs))))), vp, camPos, { color: [1,0.89,0.42], shadowTint: [0.85,0.58,0.16], rimColor: [1,0.98,0.84], spec: 0.55, shine: 28, metal: 0.55 });
    }

    if (st.dizzyTimer > 0.1) {
      for (let i = 0; i < 3; i++) {
        const a = this.tSec*5.2 + (i*Math.PI*2)/3;
        this._draw(this.meshes.star, mat4Mul(mat4T(st.posX+Math.cos(a)*0.68, st.posY+1.24+Math.sin(a*2)*0.06, Math.sin(a)*0.46), mat4RY(this.tSec*4+i)), vp, camPos, { color: [1,0.86,0.18], spec: 0.8, shine: 40, metal: 0.7 });
      }
    }

    if (st.slapTimer > 0) {
      const p = 1.0 - st.slapTimer / 0.72;
      const sw = p < 0.25 ? (1.0 - p/0.25)*1.65 : -Math.sin((p-0.25)*4.5)*0.9;
      const fx = p < 0.28 ? 2.4 - p*6.0 : 0.72 + (p-0.28)*3.8;
      const fm = mat4Mul(mat4T(fx, 0.18, 0.68), mat4Mul(mat4RZ(sw), mat4RY(0.18)));
      this._draw(this.meshes.fishBody, fm, vp, camPos, { color: [0.56,0.74,0.88], shadowTint: [0.25,0.36,0.48], spec: 0.55, shine: 32, metal: 0.35 });
      this._draw(this.meshes.fishTail, mat4Mul(fm, mat4Mul(mat4T(0.72, 0, 0), mat4RZ(-Math.PI/2))), vp, camPos, { color: [0.42,0.62,0.78], shadowTint: [0.20,0.30,0.42] });
    }

    if (st.freezeMix > 0.04) {
      gl.depthMask(false);
      this._draw(this.meshes.ice, mat4Mul(eggM, mat4S(1.0 + st.freezeTaps*0.015, 1, 1)), vp, camPos, {
        color: [0.55,0.88,1.0], shadowTint: [0.28,0.62,0.90], rimColor: [1,1,1], spec: 1.0, shine: 84, alpha: 0.34*st.freezeMix
      });
      gl.depthMask(true);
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
    this.destroyed = true;
    if (this.rafId) global.cancelAnimationFrame(this.rafId);
    const cv = this.canvas;
    if (this._onDown) cv.removeEventListener('pointerdown', this._onDown);
    if (this._onMove) cv.removeEventListener('pointermove', this._onMove);
    if (this._onUp) { cv.removeEventListener('pointerup', this._onUp); cv.removeEventListener('pointercancel', this._onUp); }
  };

  NS.SKINS = SKINS;
  NS.findSkin = findSkin;
  NS.Eggy3DStage = Eggy3DStage;
})(window);
