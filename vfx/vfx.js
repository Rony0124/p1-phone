// p1 VFX R&D — 전투 효과 모듈 (FX-001 휘두르기 궤적 · FX-002 타격 · FX-003 폭발 · FX-004 쓰러짐 · FX-005 피격 · FX-006 카드 찬스 · FX-007 고른 카드 · FX-008 회복·연계 카드)
// p1/mechanic/index.html 이 ?vfx=a 또는 ?vfx=b 일 때 불러온다. 없으면 아무것도 안 바뀐다.
//   a = 불씨 (다크 신화 방향: 금빛 칼빛, 주황 불꽃, 연기)
//   b = 칼빛 (선명한 흰·청록 칼날, 별빛 섬광, 날카로운 충격파 링, 연기 적게)
// 파티클은 직접 만든 사각형 묶음 두 장(더하기 섞기 / 일반 섞기)으로 매 프레임 다시 그린다.
// 시간은 update(dt)로만 흐른다 → 헤드리스 캡처에서 같은 입력이면 같은 그림. 연출 난수는 게임 난수와 따로.

const PRESETS = {
  a: {
    name: '불씨',
    trail: {core: [1, 0.95, 0.8], edge: [1, 0.55, 0.15], inner: 0.35, width: 1, alpha: 0.95, fade: 0.16, tail: 0.75, layers: 2},
    trailFin: {core: [1, 0.9, 0.6], edge: [1, 0.35, 0.05]},
    trailCounter: {core: [1, 0.85, 0.7], edge: [1, 0.25, 0.1]},
    hit: {flash: [1, 0.85, 0.5], flashSize: 0.95, spark: [[1, 0.9, 0.5], [1, 0.45, 0.1]], sparks: 12, speed: [5, 13], grav: -16, slash: [1, 0.8, 0.45], streaks: 0, ring: 0, embers: 4},
    boom: {fire: 1, smoke: 1, sparks: 1, rings: 1, streaks: 0, light: 1},
    hang: 0.15,   // 히트스톱 동안 파티클이 이 배속으로 움직인다 (멈춘 듯 떠 있음)
    // FX-006 카드 찬스: 카드는 아래에서 솟아오름, 화면은 따뜻한 호박색으로 가라앉음
    qte: {enter: 'rise', gap: 0.12, dur: 0.24, sat: 0.35, dim: 0.2, tint: '60,30,5', glow: '255,170,60', ring: [1, 0.7, 0.3], flash: '255,200,120'},
  },
  b: {
    name: '칼빛',
    trail: {core: [1, 1, 1], edge: [0.35, 0.85, 1], inner: 0.55, width: 1, alpha: 1, fade: 0.11, tail: 0.55, layers: 2},
    trailFin: {core: [1, 1, 1], edge: [0.55, 0.65, 1]},
    trailCounter: {core: [1, 1, 0.9], edge: [1, 0.6, 0.3]},
    hit: {flash: [0.85, 0.95, 1], flashSize: 1.2, spark: [[1, 1, 1], [0.4, 0.8, 1]], sparks: 6, speed: [9, 18], grav: -4, slash: [1, 1, 1], streaks: 6, ring: 1, embers: 0},
    boom: {fire: 0.45, smoke: 0.3, sparks: 0.7, rings: 2, streaks: 1, light: 0.8},
    hang: 0.05,
    // FX-006 카드 찬스: 카드가 뒤집히며 나옴, 화면은 차가운 청백색으로 얼어붙음
    qte: {enter: 'flip', gap: 0.12, dur: 0.24, sat: 0.15, dim: 0.18, tint: '5,20,45', glow: '120,200,255', ring: [0.6, 0.85, 1], flash: '210,235,255'},
  },
};

const VS = `precision highp float;
attribute vec3 position; attribute vec2 uv; attribute vec4 color; attribute vec2 uv2;
uniform mat4 worldViewProjection;
varying vec2 vUV; varying vec4 vC; varying vec2 vS;
void main() { vUV = uv; vC = color; vS = uv2; gl_Position = worldViewProjection * vec4(position, 1.0); }`;
// 모양 (uv2.x): 0 부드러운 점, 1 뜨거운 점(가운데 흰색), 2 띠(링·줄), 3 별빛 섬광, 4 연기, 5 칼날(바깥 가장자리가 밝음)
const FS = `precision highp float;
varying vec2 vUV; varying vec4 vC; varying vec2 vS;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vUV * 2.0 - 1.0; float s = vS.x; float a; float hot = 0.0;
  if (s < 0.5) { float d = length(p); a = clamp(1.0 - d, 0.0, 1.0); a *= a; }
  else if (s < 1.5) { float d = length(p); a = exp(-d * d * 5.0) * step(d, 1.0); hot = exp(-d * d * 30.0); }
  else if (s < 2.5) { float v = abs(p.y); a = pow(clamp(1.0 - v, 0.0, 1.0), 1.6); hot = pow(clamp(1.0 - v, 0.0, 1.0), 8.0); }
  else if (s < 3.5) { float d = length(p);
    float cr = exp(-p.y * p.y * 400.0) * exp(-p.x * p.x * 1.5) + exp(-p.x * p.x * 400.0) * exp(-p.y * p.y * 1.5);
    a = exp(-d * d * 9.0) + cr * 0.9; hot = exp(-d * d * 40.0) + cr * 0.5; }
  else if (s < 4.5) { float d = length(p); float n = noise(p * 2.5 + vS.y * 17.0) * 0.6 + noise(p * 5.0 - vS.y * 9.0) * 0.4;
    a = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.5); }
  else { float v = vUV.y; a = pow(v, 2.2) * smoothstep(1.0, 0.86, v); hot = pow(v, 10.0) * smoothstep(1.0, 0.9, v); }
  vec3 col = mix(vC.rgb, vec3(1.0), clamp(hot, 0.0, 1.0) * 0.85);
  gl_FragColor = vec4(col, vC.a * clamp(a, 0.0, 1.0));
}`;

export function create(scene, cam, presetName, opts = {}) {
  const B = BABYLON, V3 = B.Vector3;
  const P = PRESETS[presetName] || PRESETS.a;
  let rs = 20261217;
  const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  const rr = (a, b) => a + (b - a) * rnd();

  // ---------- 그리기 묶음 ----------
  function batch(name, mode, alphaIndex, cap, onTop) {
    const mat = new B.ShaderMaterial(name, scene, {vertexSource: VS, fragmentSource: FS},
      {attributes: ['position', 'uv', 'color', 'uv2'], uniforms: ['worldViewProjection'], needAlphaBlending: true});
    mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.alphaMode = mode;
    if (onTop) mat.depthFunction = B.Constants.ALWAYS;   // 칼빛·섬광은 맞는 몸에 가려지지 않게
    const m = new B.Mesh(name, scene);
    const pos = new Float32Array(cap * 12), uv = new Float32Array(cap * 8), col = new Float32Array(cap * 16), uv2 = new Float32Array(cap * 8);
    const idx = new Uint32Array(cap * 6);
    for (let i = 0; i < cap; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    m.setVerticesData(B.VertexBuffer.PositionKind, pos, true, 3);
    m.setVerticesData(B.VertexBuffer.UVKind, uv, true, 2);
    m.setVerticesData(B.VertexBuffer.ColorKind, col, true, 4);
    m.setVerticesData(B.VertexBuffer.UV2Kind, uv2, true, 2);
    m.setIndices(idx);
    m.material = mat; m.alphaIndex = alphaIndex; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.hasVertexAlpha = true;
    const b = {m, pos, uv, col, uv2, n: 0, cap};
    b.quad = (pts, uvs, cols, shape, seed = 0) => {   // pts: 4개 [x,y,z], uvs: 4개 [u,v], cols: 4개 [r,g,b,a]
      if (b.n >= cap) return;
      const i = b.n++;
      for (let k = 0; k < 4; k++) {
        pos.set(pts[k], (i * 4 + k) * 3); uv.set(uvs[k], (i * 4 + k) * 2); col.set(cols[k], (i * 4 + k) * 4);
        uv2[(i * 4 + k) * 2] = shape; uv2[(i * 4 + k) * 2 + 1] = seed;
      }
    };
    b.flush = () => {
      pos.fill(0, b.n * 12);
      m.updateVerticesData(B.VertexBuffer.PositionKind, pos); m.updateVerticesData(B.VertexBuffer.UVKind, uv);
      m.updateVerticesData(B.VertexBuffer.ColorKind, col); m.updateVerticesData(B.VertexBuffer.UV2Kind, uv2);
      b.n = 0;
    };
    return b;
  }
  const ADD = batch('fxAdd', B.Engine.ALPHA_ADD, 3, 6000);
  const MIX = batch('fxMix', B.Engine.ALPHA_COMBINE, 2, 2000);
  const TOP = batch('fxTop', B.Engine.ALPHA_ADD, 4, 1500, true);
  const UVQ = [[0, 0], [1, 0], [1, 1], [0, 1]];

  // 번쩍임 조명 (폭발·마무리 타격)
  const light = new B.PointLight('fxLight', new V3(0, 2, 0), scene);
  light.intensity = 0; light.range = 9; light.diffuse = new B.Color3(1, 0.6, 0.25); light.specular = B.Color3.Black();
  let lightT = 0, lightMax = 0;

  // 화면 번쩍임 (큰 폭발만)
  const flashEl = Object.assign(document.createElement('div'), {style: 'position:fixed;inset:0;pointer-events:none;background:#fff;opacity:0;mix-blend-mode:screen'});
  document.body.append(flashEl);
  let screenT = 0, screenMax = 0;

  // ---------- FX-006 카드 찬스 (강한 슬로우 화면 + 카드 한 장씩 등장) ----------
  //   카드 UI(DOM)는 메카닉 것, 여기선 모양만 움직인다. 시간은 전부 '실제 시간'(st.real = 카드 창이 열린 뒤 실제 초) → 슬로우 배율과 무관
  //   카드 3장이 다 서는 데 gap*2+dur+0.05 ≈ 0.53초. 그동안에도 1·2·3 키 / 클릭은 그대로 받는다 (고르는 시간을 막지 않음)
  const Q6 = P.qte, canvas = scene.getEngine().getRenderingCanvas();
  const qWrap = Object.assign(document.createElement('div'), {style: 'position:fixed;inset:0;pointer-events:none;opacity:0;overflow:hidden'});
  const qRing = Object.assign(document.createElement('div'), {style: `position:absolute;border-radius:50%;border:solid rgba(${Q6.glow},1);opacity:0;box-shadow:0 0 30px rgba(${Q6.glow},.8), inset 0 0 30px rgba(${Q6.glow},.6)`});
  const qFlash = Object.assign(document.createElement('div'), {style: `position:absolute;inset:0;background:radial-gradient(circle at var(--x) var(--y), rgba(${Q6.flash},.9), rgba(${Q6.flash},0) 45%);opacity:0;mix-blend-mode:screen`});
  qWrap.append(qFlash); document.body.append(qWrap, qRing);
  const qteBox = document.getElementById('qte');
  if (qteBox) { document.body.insertBefore(qWrap, qteBox); document.body.insertBefore(qRing, qteBox); }   // 카드보다 아래에 깐다
  let qk = 0, qLastReal = -1;
  const easeOut = u => 1 - Math.pow(1 - u, 3), easeBack = u => { const c = 1.9; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
  function playerScreen() {
    const p = opts.player ? opts.player.position : V3.Zero(), e = scene.getEngine(), r = canvas.getBoundingClientRect();
    const pr = V3.Project(new V3(p.x, 1.0, p.z), B.Matrix.Identity(), scene.getTransformMatrix(), cam.viewport.toGlobal(e.getRenderWidth(), e.getRenderHeight()));
    return [r.left + pr.x / e.getRenderWidth() * r.width, r.top + pr.y / e.getRenderHeight() * r.height];
  }
  function qte(st, realDt) {
    if (st) {
      const t = st.real;
      if (qLastReal < 0 || t < qLastReal) {   // 방금 열림: 주인공 발밑에 시간이 멎는 고리 (실제 시간으로 퍼짐)
        const p = opts.player ? opts.player.position : {x: 0, z: 0};
        for (let j = 0; j < 2; j++) rings.push({x: p.x, z: p.z, y: 0.07, r0: 0.3, r1: 4.5 + j * 2.5, w0: 0.5, w1: 0.04, age: 0, delay: j * 0.08, life: 0.45 + j * 0.1, c0: C4(Q6.ring, 0.9), c1: C4(Q6.ring, 0), flat: true, real: true});
      }
      qLastReal = t;
      qk = Math.min(1, t / 0.16);
      // 카드: 한 장씩
      const cards = st.cards ? [...st.cards] : [];
      cards.forEach((el, i) => {
        const s0 = 0.05 + i * Q6.gap, u = Math.max(0, Math.min(1, (t - s0) / Q6.dur)), land = t - s0 - Q6.dur;
        if (u >= 1 && land > 0.2) { if (el.style.transform) { el.style.transform = el.style.opacity = el.style.filter = ''; } return; }
        const e = easeBack(u), flash = land > 0 ? Math.max(0, 1 - land / 0.2) : 0;
        el.style.transform = Q6.enter === 'flip'
          ? `perspective(700px) translateY(${(1 - easeOut(u)) * 40}px) rotateY(${(1 - easeOut(u)) * -110}deg) scale(${0.9 + 0.1 * e})`
          : `translateY(${(1 - e) * 90}px) rotate(${(1 - e) * (i - 1) * 10}deg) scale(${0.8 + 0.2 * e})`;
        el.style.opacity = String(Math.min(1, u * 3));
        el.style.filter = `brightness(${1 + 0.9 * flash})`;
      });
      if (st.title) { const u = Math.min(1, t / 0.2); st.title.style.transform = `scale(${1.6 - 0.6 * easeOut(u)})`; st.title.style.opacity = String(u); }
    } else {
      qLastReal = -1;
      qk = Math.max(0, qk - realDt / 0.25);
    }
    // 화면: 색이 빠지고 가장자리가 가라앉음 + 숨 쉬듯 아주 약하게 맥박
    const t = qLastReal < 0 ? 1 : qLastReal, beat = 0.06 * Math.sin(t * 6.283 * 1.1);
    canvas.style.filter = qk > 0.001 ? `saturate(${1 - (1 - Q6.sat) * qk}) brightness(${1 - Q6.dim * qk}) contrast(${1 + 0.1 * qk})` : '';
    const [px, py] = qk > 0.001 ? playerScreen() : [0, 0];
    qWrap.style.opacity = String(qk);
    qWrap.style.background = `radial-gradient(ellipse 70% 65% at ${px}px ${py}px, rgba(${Q6.tint},0) 30%, rgba(${Q6.tint},${0.55 + beat}) 100%)`;
    qWrap.style.boxShadow = `inset 0 0 ${120 + 40 * beat}px ${20}px rgba(${Q6.glow},${0.35 + beat})`;
    // 열리는 순간: 주인공 쪽에서 번쩍 + 화면 고리가 퍼짐 (0.4초)
    const ot = qLastReal < 0 ? 9 : qLastReal;
    qFlash.style.setProperty('--x', px + 'px'); qFlash.style.setProperty('--y', py + 'px');
    qFlash.style.opacity = String(ot < 0.12 ? 1 - ot / 0.12 : 0);
    if (ot < 0.4) {
      const u = easeOut(ot / 0.4), d = 40 + u * Math.max(innerWidth, innerHeight) * 1.6;
      Object.assign(qRing.style, {left: px - d / 2 + 'px', top: py - d / 2 + 'px', width: d + 'px', height: d + 'px', borderWidth: (14 * (1 - u) + 1) + 'px', opacity: String(1 - ot / 0.4)});
    } else qRing.style.opacity = '0';
  }

  const parts = [];   // {x,y,z,vx,vy,vz,age,life,delay,s0,s1,c:[[r,g,b,a]...],shape,stretch,drag,grav,mix,seed,rot,ground}
  const trails = [];
  const rings = [];   // 바닥 원 띠: {x,z,r0,r1,w0,w1,age,life,c0,c1,mix,delay}
  const P0 = (o) => { parts.push(Object.assign({age: 0, delay: 0, vx: 0, vy: 0, vz: 0, s1: o.s0, stretch: 0, drag: 0, grav: 0, mix: false, seed: rnd(), rot: rnd() * 6.283, ground: false}, o)); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpC = (cs, t) => {   // 색 여러 개를 수명 비율로 이어 붙임
    const n = cs.length - 1, f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), k = f - i;
    return [0, 1, 2, 3].map(j => lerp(cs[i][j], cs[i + 1][j], k));
  };
  const C4 = (c, a = 1) => [c[0], c[1], c[2], a];

  // ---------- FX-001 휘두르기 궤적 ----------
  // n: 콤보 순서(0,1,2) → 1타 왼→오, 2타 오→왼, 3타(마무리) 왼→오 크게
  function swing(o) {
    const fin = !!o.finisher, cfg = {...P.trail, ...(fin ? P.trailFin : {}), ...(o.counter ? P.trailCounter : {})};
    trails.push({real: !!(opts.frozen && opts.frozen()),   // 멈춘 동안 시작한 것(카드 공격)은 실제 시간으로 바로 긋는다
      face: o.face, half: o.arc / 2 * Math.PI / 180 * 1.08, range: o.range * (fin ? 1.12 : 1.04), dir: o.n === 1 ? -1 : 1,
      sweep: Math.max(0.05, (o.dur || 0.08) * 1.1), age: 0, cfg, fin, y: fin ? 0.75 : o.n === 1 ? 1.05 : 0.9, tilt: o.n === 1 ? -0.08 : 0.08});
  }
  function drawTrail(t) {
    const c = t.cfg, anchor = opts.player ? opts.player.position : {x: 0, z: 0};
    const pSweep = Math.min(1, t.age / t.sweep), after = Math.max(0, t.age - t.sweep), fadeK = 1 - Math.min(1, after / c.fade);
    if (fadeK <= 0) return false;
    const head = -t.half + 2 * t.half * pSweep, tailLen = 2 * t.half * c.tail;
    const tail = Math.max(-t.half, head - tailLen - after * 9);   // 다 휘두른 뒤엔 꼬리가 머리를 따라 줄어든다
    if (head - tail < 1e-3) return false;
    const N = 28, R1 = t.range, R0 = t.range * c.inner;
    for (const layer of (c.layers > 1 ? [0, 1] : [0])) {
      const w = layer === 0 ? 1 : 0.55, rr1 = R1 * (layer === 0 ? 1 : 1.03), col = layer === 0 ? c.edge : c.core;
      const al = c.alpha * fadeK * (layer === 0 ? 0.85 : 1) * (t.fin ? 1.1 : 1);
      for (let i = 0; i < N; i++) {
        const u0 = i / N, u1 = (i + 1) / N;
        const a0 = tail + (head - tail) * u0, a1 = tail + (head - tail) * u1;
        const th0 = 0.15 + 0.85 * u0, th1 = 0.15 + 0.85 * u1;   // 꼬리 쪽은 얇게
        const in0 = rr1 - (rr1 - R0) * th0 * w * c.width, in1 = rr1 - (rr1 - R0) * th1 * w * c.width;
        const pt = (ang, r) => { const wa = t.face + ang * t.dir; return [anchor.x + Math.sin(wa) * r, t.y + Math.sin(ang * t.dir) * t.tilt * r, anchor.z + Math.cos(wa) * r]; };
        const ca0 = al * Math.pow(u0, 1.4), ca1 = al * Math.pow(u1, 1.4);
        TOP.quad([pt(a0, in0), pt(a1, in1), pt(a1, rr1), pt(a0, rr1)], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]],
          [C4(col, ca0), C4(col, ca1), C4(col, ca1), C4(col, ca0)], 5);
      }
    }
    // 칼끝 반짝임
    if (pSweep < 1) {
      const wa = t.face + head * t.dir, x = anchor.x + Math.sin(wa) * R1, z = anchor.z + Math.cos(wa) * R1;
      const tc = [...c.core, 0.9]; tc.top = true; billboard(x, t.y, z, (t.fin ? 0.9 : 0.6), 0, tc, 1, 0, 0);
    }
    return true;
  }

  // ---------- FX-002 타격 ----------
  function hit(o) {
    const H = P.hit, fin = !!o.finisher, k = fin ? 1.8 : o.counter ? 1.4 : 1;
    const dx = o.dx || 0, dz = o.dz || 1, x = o.x - dx * 0.45, y = o.y || 1.0, z = o.z - dz * 0.45;   // 맞은 쪽 표면
    const flashC = o.counter ? [1, 0.7, 0.35] : H.flash;
    // 섬광
    P0({x, y, z, life: 0.11 * (fin ? 1.4 : 1), s0: H.flashSize * k, s1: H.flashSize * k * 1.25, c: [C4(flashC, 1), C4(flashC, 0)], shape: 3, top: true});
    P0({x, y, z, top: true, life: 0.06, s0: 0.45 * k, s1: 0.7 * k, c: [[1, 1, 1, 0.9], [1, 1, 1, 0]], shape: 1});
    // 베인 자국: 치는 방향에 수직인 밝은 선
    const sa = Math.atan2(dx, dz) + Math.PI / 2 + rr(-0.35, 0.35);
    P0({x, y: y + 0.05, z, top: true, life: 0.13, s0: 0.12 * k, vx: Math.sin(sa) * 0.001, vz: Math.cos(sa) * 0.001, stretch: 0, len: 2.2 * k,
      c: [C4(H.slash, 1), C4(H.slash, 0)], shape: 1});
    // 불똥
    const n = Math.round(H.sparks * k * (fin ? 1.3 : 1));
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dx, dz) + rr(-1.1, 1.1), sp = rr(H.speed[0], H.speed[1]) * (fin ? 1.2 : 1);
      P0({x, y, z, vx: Math.sin(a) * sp, vy: rr(0.5, 5), vz: Math.cos(a) * sp, life: rr(0.16, 0.34), s0: rr(0.07, 0.13), s1: 0.03,
        c: [C4(H.spark[0], 1), C4(H.spark[1], 0.9), C4(H.spark[1], 0)], shape: 1, stretch: 0.045, drag: 4, grav: H.grav});
    }
    // 방사 줄 (b)
    for (let i = 0; i < H.streaks * (fin ? 2 : 1); i++) {
      const a = i / (H.streaks * (fin ? 2 : 1)) * 6.283 + rr(0, 0.5), sp = rr(18, 26);
      P0({x, y, z, vx: Math.sin(a) * sp, vy: 0, vz: Math.cos(a) * sp, life: 0.09, s0: 0.06, s1: 0.02, c: [[1, 1, 1, 1], C4(H.spark[1], 0)], shape: 1, stretch: 0.03, drag: 12});
    }
    if (H.ring || fin) rings.push({x, z, y: fin ? 0.06 : y, r0: 0.2, r1: fin ? 2.4 : 1.2, w0: 0.35, w1: 0.05, age: 0, life: fin ? 0.26 : 0.14, c0: C4(H.flash, 0.9), c1: C4(H.spark[1], 0), flat: fin});
    for (let i = 0; i < H.embers * (fin ? 3 : 1); i++)
      P0({x: x + rr(-0.3, 0.3), y: y + rr(-0.2, 0.3), z: z + rr(-0.3, 0.3), vx: rr(-1, 1) + dx * 1.5, vy: rr(1, 3), vz: rr(-1, 1) + dz * 1.5, life: rr(0.5, 0.9), s0: 0.08, s1: 0.02,
        c: [[1, 0.7, 0.3, 1], [1, 0.3, 0.05, 0.8], [0.6, 0.1, 0, 0]], shape: 1, drag: 2, grav: 1.5});
    if (fin) pulseLight(x, z, 1.6, [1, 0.75, 0.4], 0.12);
  }

  // ---------- FX-003 폭발 ----------
  // kind: slam(적 내려찍기 — 흙먼지), big(큰 기술 — 불꽃), card(카드 공격 — 금빛), death(쓰러짐 — 작게), jab(찌르기 — 앞으로 뻗음)
  const PAL = {
    slam: {fire: [[1, 0.85, 0.6, 1], [0.9, 0.45, 0.15, 0.8], [0.4, 0.15, 0.05, 0]], smoke: [0.33, 0.28, 0.24], spark: [[1, 0.8, 0.5], [0.9, 0.35, 0.1]], ring: [1, 0.6, 0.35], light: [1, 0.55, 0.25]},
    big: {fire: [[1, 0.95, 0.7, 1], [1, 0.5, 0.1, 0.9], [0.7, 0.12, 0.02, 0.6], [0.2, 0.03, 0.02, 0]], smoke: [0.2, 0.15, 0.13], spark: [[1, 0.9, 0.5], [1, 0.3, 0.05]], ring: [1, 0.55, 0.15], light: [1, 0.45, 0.15]},
    card: {fire: [[1, 1, 0.9, 1], [1, 0.85, 0.4, 0.9], [1, 0.5, 0.1, 0.5], [0.5, 0.15, 0.02, 0]], smoke: [0.35, 0.3, 0.25], spark: [[1, 1, 0.8], [1, 0.75, 0.25]], ring: [1, 0.85, 0.45], light: [1, 0.8, 0.4]},
    death: {fire: [[1, 0.8, 0.5, 1], [0.8, 0.3, 0.1, 0.7], [0.3, 0.05, 0.05, 0]], smoke: [0.15, 0.13, 0.13], spark: [[1, 0.8, 0.5], [0.9, 0.3, 0.1]], ring: [0.9, 0.5, 0.3], light: [1, 0.5, 0.2]},
  };
  if (presetName === 'b') {   // 칼빛: 플레이어 쪽(카드·쓰러짐)은 청백색
    PAL.card = {fire: [[1, 1, 1, 1], [0.6, 0.9, 1, 0.9], [0.3, 0.5, 1, 0.5], [0.1, 0.1, 0.4, 0]], smoke: [0.25, 0.28, 0.35], spark: [[1, 1, 1], [0.4, 0.8, 1]], ring: [0.6, 0.9, 1], light: [0.6, 0.85, 1]};
    PAL.death = {fire: [[1, 1, 1, 1], [0.6, 0.85, 1, 0.7], [0.2, 0.3, 0.6, 0]], smoke: [0.15, 0.15, 0.2], spark: [[1, 1, 1], [0.5, 0.8, 1]], ring: [0.6, 0.9, 1], light: [0.6, 0.85, 1]};
  }
  function explode(x, z, kind = 'slam', o = {}) {
    if (kind === 'jab') return thrust(x, z, o);
    const Bm = P.boom, pal = PAL[kind] || PAL.slam;
    const r = o.r || (kind === 'big' ? 3.4 : kind === 'card' ? 2.2 : kind === 'death' ? 0.9 : 1.8);
    const k = r / 1.8 * (o.shine ? 1.3 : 1), big = kind === 'big' || kind === 'card';
    // 중심 섬광
    const kc = Math.min(k, 1.3);   // 섬광은 반지름만큼 키우지 않는다 (큰 기술에서 화면이 하얗게 묻힘)
    P0({x, y: 0.9, z, life: big ? 0.12 : 0.09, s0: 1.0 * kc, s1: 2.0 * kc, c: [[1, 1, 0.95, 1], C4(pal.fire[1], 0)], shape: 1});
    if (big) P0({x, y: 1.0, z, life: 0.12, s0: 2.4 * kc, s1: 3.2 * kc, c: [C4(pal.ring, 0.6), C4(pal.ring, 0)], shape: 3});
    // 불덩이
    const nf = Math.round((big ? 26 : kind === 'death' ? 8 : 16) * Bm.fire * Math.min(2, k));
    for (let i = 0; i < nf; i++) {
      const a = rr(0, 6.283), sp = (i % 3 === 0 ? rr(0.05, 0.3) : rr(0.5, 1)) * r * 3.2;   // 셋 중 하나는 가운데에 남아 속을 채운다
      P0({x: x + Math.sin(a) * 0.2, y: rr(0.2, 0.8), z: z + Math.cos(a) * 0.2, vx: Math.sin(a) * sp, vy: rr(1, 4) * Math.min(1.5, k), vz: Math.cos(a) * sp,
        life: rr(0.3, 0.55) * (big ? 1.2 : 1), delay: rr(0, 0.04), s0: rr(0.4, 0.75) * Math.sqrt(kc), s1: rr(1.0, 1.6) * Math.sqrt(kc), c: pal.fire, shape: 0, drag: 5, grav: 2});
    }
    // 연기
    const ns = Math.round((big ? 16 : kind === 'death' ? 5 : 11) * Bm.smoke * Math.min(2, k));
    for (let i = 0; i < ns; i++) {
      const a = rr(0, 6.283), sp = rr(0.5, 1) * r * 1.8;
      P0({x: x + Math.sin(a) * r * 0.3, y: rr(0.3, 0.9), z: z + Math.cos(a) * r * 0.3, vx: Math.sin(a) * sp, vy: rr(0.6, 1.6), vz: Math.cos(a) * sp,
        life: rr(0.8, 1.4), delay: rr(0.05, 0.15), s0: rr(0.7, 1.1) * Math.sqrt(k), s1: rr(1.8, 2.6) * Math.sqrt(k),
        c: [C4(pal.smoke, 0), C4(pal.smoke, 0.55), C4(pal.smoke, 0.35), C4(pal.smoke, 0)], shape: 4, drag: 3, grav: 0.5, mix: true});
    }
    // 파편 불똥
    const nk = Math.round((big ? 40 : kind === 'death' ? 12 : 24) * Bm.sparks * Math.min(2, k));
    for (let i = 0; i < nk; i++) {
      const a = rr(0, 6.283), sp = rr(6, 16) * Math.sqrt(k);
      P0({x, y: 0.5, z, vx: Math.sin(a) * sp, vy: rr(2, 9), vz: Math.cos(a) * sp, life: rr(0.25, 0.6), s0: rr(0.07, 0.14), s1: 0.03,
        c: [C4(pal.spark[0], 1), C4(pal.spark[1], 1), C4(pal.spark[1], 0)], shape: 1, stretch: 0.04, drag: 2.5, grav: -22});
    }
    // 방사 줄 (b)
    for (let i = 0; i < Math.round(10 * Bm.streaks * (big ? 1.5 : 1)); i++) {
      const a = rr(0, 6.283), sp = rr(20, 32) * Math.sqrt(k);
      P0({x, y: 0.6, z, vx: Math.sin(a) * sp, vy: 0, vz: Math.cos(a) * sp, life: 0.12, s0: 0.1, s1: 0.03, c: [[1, 1, 1, 1], C4(pal.ring, 0)], shape: 1, stretch: 0.035, drag: 10});
    }
    // 충격파 링
    for (let j = 0; j < Bm.rings; j++)
      rings.push({x, z, y: 0.06, r0: r * 0.15, r1: r * (1.15 + 0.35 * j), w0: 0.6 * Math.sqrt(k), w1: 0.08, age: 0, delay: j * 0.06, life: 0.3 + 0.08 * j, c0: C4(pal.ring, 0.95), c1: C4(pal.ring, 0), flat: true});
    // 그을음
    P0({x, y: 0.045, z, life: big ? 2.2 : 1.4, s0: r * 1.5, s1: r * 1.7, c: [[0, 0, 0, 0.32], [0, 0, 0, 0.25], [0, 0, 0, 0]], shape: 0, mix: true, ground: true});
    P0({x, y: 0.05, z, life: 0.35, s0: r * 0.9, s1: r * 1.2, c: [C4(pal.fire[1], 0.28), C4(pal.fire[2], 0)], shape: 0, ground: true});
    pulseLight(x, z, (big ? 4 : kind === 'death' ? 1.2 : 2.2) * Bm.light, pal.light, big ? 0.3 : 0.18);
    if (big) { screenT = screenMax = 0.12; flashEl.style.background = `rgb(${pal.light.map(v => Math.round(v * 255)).join(',')})`; }
  }
  // 찌르기: 적 앞으로 뻗는 줄기
  function thrust(x, z, o) {
    const f = o.face || 0, r = o.r || 3.2, fx = Math.sin(f), fz = Math.cos(f), pal = PAL.slam;
    for (let i = 0; i < 10; i++) {
      const a = f + rr(-0.25, 0.25), sp = rr(10, 20);
      P0({x: x + fx * 0.6, y: 1.0, z: z + fz * 0.6, vx: Math.sin(a) * sp, vy: rr(-0.5, 0.5), vz: Math.cos(a) * sp, life: rr(0.12, 0.2), s0: 0.12, s1: 0.04,
        c: [[1, 0.9, 0.7, 1], C4(pal.spark[1], 0)], shape: 1, stretch: 0.05, drag: 6});
    }
    const tx = x + fx * r * 0.85, tz = z + fz * r * 0.85;
    P0({x: tx, y: 1.0, z: tz, life: 0.09, s0: 1.2, s1: 1.6, c: [[1, 0.8, 0.5, 0.9], [1, 0.4, 0.1, 0]], shape: 3});
    for (let i = 0; i < 6; i++) P0({x: tx, y: 0.4, z: tz, vx: rr(-2, 2) + fx * 2, vy: rr(0.3, 1), vz: rr(-2, 2) + fz * 2, life: rr(0.5, 0.9), s0: 0.5, s1: 1.2,
      c: [C4(pal.smoke, 0), C4(pal.smoke, 0.4), C4(pal.smoke, 0)], shape: 4, drag: 3, mix: true});
  }
  function death(x, z) { explode(x, z, 'death'); }
  // FX-005 피격: 빨간 불똥 조금
  function hurt(x, z) {
    for (let i = 0; i < 8; i++) {
      const a = rr(0, 6.283), sp = rr(3, 8);
      P0({x, y: 1.0, z, vx: Math.sin(a) * sp, vy: rr(1, 4), vz: Math.cos(a) * sp, life: rr(0.2, 0.35), s0: 0.1, s1: 0.03,
        c: [[1, 0.6, 0.5, 1], [0.9, 0.1, 0.1, 0.8], [0.5, 0, 0, 0]], shape: 1, stretch: 0.03, drag: 4, grav: -12});
    }
    P0({x, y: 1.0, z, life: 0.08, s0: 1.2, s1: 1.5, c: [[1, 0.4, 0.35, 0.8], [1, 0, 0, 0]], shape: 3});
  }
  // 적 공격이 떨어짐: 영역 모양에 맞춰
  function impact(area, result) {
    if (!area) return;
    if (area.kind === 'jab') thrust(area.x, area.z, {face: area.face, r: area.r});
    else explode(area.x, area.z, area.big ? 'big' : 'slam', {r: area.r});
  }

  function pulseLight(x, z, intensity, c, life) {
    light.position.set(x, 2.2, z); light.diffuse = new B.Color3(...c);
    lightMax = Math.max(intensity, lightT > 0 ? light.intensity : 0); lightT = life; light._life = life;
  }

  // ---------- 그리기 ----------
  const tmp = {r: new V3(), u: new V3(), f: new V3()};
  function billboard(x, y, z, size, rot, c, shape, seed, len, vx = 0, vy = 0, vz = 0, stretch = 0) {
    const f = tmp.f, R = tmp.r, U = tmp.u;
    let ax = R.x, ay = R.y, az = R.z, bx = U.x, by = U.y, bz = U.z;
    if (rot) { const cs = Math.cos(rot), sn = Math.sin(rot); [ax, ay, az, bx, by, bz] = [R.x * cs + U.x * sn, R.y * cs + U.y * sn, R.z * cs + U.z * sn, -R.x * sn + U.x * cs, -R.y * sn + U.y * cs, -R.z * sn + U.z * cs]; }
    let hl = size / 2, hw = size / 2;
    if ((stretch > 0 || len) && (vx || vy || vz)) {   // 속도 방향(화면 평면)으로 늘림
      const d = vx * f.x + vy * f.y + vz * f.z, px = vx - f.x * d, py = vy - f.y * d, pz = vz - f.z * d, pl = Math.hypot(px, py, pz);
      if (pl > 1e-6) {
        ax = px / pl; ay = py / pl; az = pz / pl;
        bx = f.y * az - f.z * ay; by = f.z * ax - f.x * az; bz = f.x * ay - f.y * ax;
        hl = len ? len / 2 : size / 2 + Math.hypot(vx, vy, vz) * stretch;
      }
    }
    const p = (sa, sb) => [x + ax * hl * sa + bx * hw * sb, y + ay * hl * sa + by * hw * sb, z + az * hl * sa + bz * hw * sb];
    const b = c.mix ? MIX : c.top ? TOP : ADD;
    b.quad([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], UVQ, [c, c, c, c], shape, seed);
  }
  function groundQuad(x, y, z, size, c, shape, seed, mix) {
    const h = size / 2, b = mix ? MIX : ADD;
    b.quad([[x - h, y, z - h], [x + h, y, z - h], [x + h, y, z + h], [x - h, y, z + h]], UVQ, [c, c, c, c], shape, seed);
  }
  function drawRing(g) {
    const t = Math.min(1, g.age / g.life), e = 1 - Math.pow(1 - t, 3);
    const r = lerp(g.r0, g.r1, e), w = Math.min(lerp(g.w0, g.w1, t), r * 0.45), c = [0, 1, 2, 3].map(j => lerp(g.c0[j], g.c1[j], t));
    const N = 40;
    for (let i = 0; i < N; i++) {
      const a0 = i / N * 6.283, a1 = (i + 1) / N * 6.283;
      const P_ = (a, rr_) => g.flat ? [g.x + Math.sin(a) * rr_, g.y, g.z + Math.cos(a) * rr_]
        : [g.x + (tmp.r.x * Math.sin(a) + tmp.u.x * Math.cos(a)) * rr_, g.y + (tmp.r.y * Math.sin(a) + tmp.u.y * Math.cos(a)) * rr_, g.z + (tmp.r.z * Math.sin(a) + tmp.u.z * Math.cos(a)) * rr_];
      ADD.quad([P_(a0, r - w), P_(a1, r - w), P_(a1, r + w), P_(a0, r + w)], UVQ, [c, c, c, c], 2);
    }
  }

  // ---------- FX-007 고른 카드 : 튀어 올라 번쩍이고 주인공에게 빨려 들어감 (실제 시간 0.32초) ----------
  const picks = [], ROLE = {attack: '255,120,110', control: '120,175,255', survive: '95,225,160', chain: '245,185,95'};
  const pickBox = Object.assign(document.createElement('div'), {style: 'position:fixed;inset:0;pointer-events:none;z-index:7;overflow:hidden'});
  document.body.append(pickBox);
  function pick(el, role) {
    if (!el) return;
    const r = el.getBoundingClientRect(), hand = el.classList.contains('hc'), c = el.cloneNode(true);
    if (!hand) Object.assign(c.style, {position: 'absolute', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', boxSizing: 'border-box'});
    const base = c.style.transform || ''; c.style.transition = 'none'; c.style.zIndex = '1';
    pickBox.append(c); picks.push({c, base, cx: r.left + r.width / 2, cy: r.top + r.height / 2, age: 0, col: ROLE[role] || '255,255,255'});
  }
  function drawPicks(dt) {
    for (let i = picks.length - 1; i >= 0; i--) {
      const q = picks[i]; q.age += dt; const u = q.age / 0.32;
      if (u >= 1) { q.c.remove(); picks.splice(i, 1); continue; }
      // 앞 0.3: 튀어 오름 → 뒤 0.7: 작아지며 주인공에게 빨려 들어감 (주인공을 가리지 않게)
      const up = easeOut(Math.min(1, u / 0.3)), v = Math.max(0, (u - 0.3) / 0.7), go = v * v, [hx, hy] = playerScreen();
      q.c.style.transform = `translate(${(hx - q.cx) * go}px, ${-34 * up * (1 - go) + (hy - q.cy) * go}px) ${q.base} scale(${(1 + 0.18 * up) * (1 - 0.88 * go)})`;
      q.c.style.opacity = String(1 - 0.5 * v); q.c.style.filter = `brightness(${1 + 1.4 * Math.max(0, 1 - u / 0.3) + 2.5 * go})`;
      q.c.style.boxShadow = `0 0 ${20 + 30 * up}px ${6 + 8 * up}px rgba(${q.col},0.85)`;
    }
  }

  // ---------- FX-008 나를 돕는 카드 (회복·보호막 / 연계 버프) : 주인공 자리에서 ----------
  function aid(role, o = {}) {
    const p = opts.player ? opts.player.position : {x: 0, z: 0}, k = o.shine ? 1.35 : 1, heal = role === 'survive';
    const c0 = heal ? [0.55, 1, 0.75] : [1, 0.8, 0.4], c1 = heal ? [0.15, 0.8, 0.45] : [1, 0.42, 0.1];
    P0({x: p.x, y: 1.0, z: p.z, life: 0.2, s0: 1.4 * k, s1: 2.6 * k, c: [C4(c0, 0.9), C4(c1, 0)], shape: 3, top: true});
    // 회복은 바닥에서 몸으로 모였다 퍼지고, 연계는 밖으로 두 번 터진다
    rings.push({x: p.x, z: p.z, y: 0.07, r0: heal ? 2.2 * k : 0.4, r1: heal ? 0.5 : 2.6 * k, w0: 0.12, w1: 0.3, age: 0, delay: 0, life: 0.32, c0: C4(c1, 0.35), c1: C4(c0, heal ? 0.9 : 0), flat: true});
    rings.push({x: p.x, z: p.z, y: 0.07, r0: 0.4, r1: 2.0 * k, w0: 0.4, w1: 0.05, age: 0, delay: heal ? 0.3 : 0.14, life: 0.4, c0: C4(c0, 0.9), c1: C4(c1, 0), flat: true});
    const n = Math.round(30 * k);
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + rr(0, 0.2), r = rr(0.45, 1.0), sp = heal ? 0.6 : 4.5;   // 회복: 천천히 떠오름 / 연계: 몸을 감아 돈다
      P0({x: p.x + Math.sin(a) * r, y: rr(0.1, 0.7), z: p.z + Math.cos(a) * r, vx: Math.cos(a) * sp, vz: -Math.sin(a) * sp, vy: heal ? rr(1.6, 3.4) : rr(2.5, 5), delay: rr(0, 0.22), life: rr(0.4, 0.8),
        s0: rr(0.1, 0.2), s1: 0.03, c: [C4(c0, 1), C4(c1, 0.9), C4(c1, 0)], shape: 1, stretch: heal ? 0.03 : 0.05, drag: heal ? 0.8 : 2.2, top: true});
    }
    pulseLight(p.x, p.z, 1.3, c0, 0.4);
  }

  function update(realDt) {
    // 히트스톱이면 P.hang 배속, 카드 찬스 슬로우면 세계와 같은 배속으로 파티클도 느려진다 (opts.slow)
    const dt = realDt * (opts.frozen && opts.frozen() ? P.hang : 1) * (opts.slow ? opts.slow() : 1);
    cam.getDirectionToRef(B.Axis.X, tmp.r); cam.getDirectionToRef(B.Axis.Y, tmp.u); cam.getDirectionToRef(B.Axis.Z, tmp.f);
    // 궤적은 칼과 같은 시계로: 히트스톱에 칼이 멈추면 칼빛도 같이 멈췄다가 이어 그어진다 (예전엔 칼은 멈췄는데 칼빛만 먼저 지나갔다)
    const swingDt = opts.frozen && opts.frozen() ? 0 : realDt;
    drawPicks(realDt);
    for (let i = trails.length - 1; i >= 0; i--) { const t = trails[i]; t.age += t.real ? realDt : swingDt; if (!drawTrail(t)) trails.splice(i, 1); }
    for (let i = rings.length - 1; i >= 0; i--) {
      const g = rings[i];
      const gd = g.real ? realDt : dt;   // real: 카드 찬스 고리처럼 슬로우와 무관하게 퍼지는 것
      if (g.delay > 0) { g.delay -= gd; continue; }
      g.age += gd; if (g.age >= g.life) { rings.splice(i, 1); continue; } drawRing(g);
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      if (q.delay > 0) { q.delay -= dt; continue; }
      q.age += dt; if (q.age >= q.life) { parts.splice(i, 1); continue; }
      const dg = Math.exp(-q.drag * dt);
      q.vx *= dg; q.vy *= dg; q.vz *= dg; q.vy += q.grav * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.05 && !q.ground) { q.y = 0.05; q.vy = Math.abs(q.vy) * 0.3; }
      const t = q.age / q.life, s = lerp(q.s0, q.s1, t), c = lerpC(q.c, t);
      c.mix = q.mix; c.top = q.top;
      if (q.ground) groundQuad(q.x, q.y, q.z, s, c, q.shape, q.seed, q.mix);
      else billboard(q.x, q.y, q.z, s, q.shape === 4 || q.shape === 3 ? q.rot : 0, c, q.shape, q.seed, q.len, q.vx, q.vy, q.vz, q.stretch);
    }
    ADD.flush(); MIX.flush(); TOP.flush();
    if (lightT > 0) { lightT -= realDt; light.intensity = lightMax * Math.max(0, lightT / light._life); } else light.intensity = 0;
    if (screenT > 0) { screenT -= realDt; flashEl.style.opacity = String(0.18 * Math.max(0, screenT / screenMax)); } else flashEl.style.opacity = '0';
  }

  return {name: P.name, swing, hit, explode, impact, death, hurt, update, qte, pick, aid, count: () => parts.length};
}
