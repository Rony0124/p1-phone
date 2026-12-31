// 주인공 장포 자락이 팔·손에 딸려 올라오는 것을 고친다 (REQ-0014 규칙, REQ-0029). 모델을 읽은 뒤 뼈 무게만 바꾼다 — 파일·동작은 그대로
// 허리 아래(키의 55% 밑) 점 중 옷자락 조각이거나 팔에서 떨어진(키의 3.5% 밖) 점의 팔·손 무게를 지우고 몸·다리 무게로 채운다
const ARM = /Clavicle|Upperarm|Forearm|Hand|Thumb|Index|Mid|Ring|Pinky|Elbow/;
export function fixRobe(mesh, {below = 0.55, near = 0.035} = {}) {
  const sk = mesh.skeleton, P = mesh.getVerticesData('position'), I = mesh.getVerticesData('matricesIndices'), W = mesh.getVerticesData('matricesWeights'); if (!sk || !P || !I || !W) return null;
  const n = P.length / 3, inv = b => (b.getAbsoluteInverseBindMatrix ? b.getAbsoluteInverseBindMatrix() : b.getInvertedAbsoluteTransform()).clone().invert().getTranslation().asArray();
  const head = sk.bones.map(inv), arm = sk.bones.map(b => ARM.test(b.name)), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  const up = [0, 1, 2].reduce((a, k) => hi[k] - lo[k] > hi[a] - lo[a] ? k : a, 0), H = hi[up] - lo[up];   // 가장 긴 축 = 키
  const hd = sk.bones.findIndex(b => b.name === 'Head'), flip = head[hd][up] < (lo[up] + hi[up]) / 2;
  const segs = sk.bones.map((b, i) => [b.getParent(), i]).filter(([p, i]) => p && arm[i] && ARM.test(p.name) && !/Clavicle/.test(p.name)).map(([p, i]) => [head[sk.bones.indexOf(p)], head[i]]);
  const d2seg = (i, a, c) => { let t = 0, l = 0; for (let k = 0; k < 3; k++) { const s = c[k] - a[k]; t += (P[i * 3 + k] - a[k]) * s; l += s * s; } t = Math.max(0, Math.min(1, t / Math.max(l, 1e-12))); let d = 0; for (let k = 0; k < 3; k++) d += (a[k] + (c[k] - a[k]) * t - P[i * 3 + k]) ** 2; return Math.sqrt(d) / H; };
  // 메시 조각(UV 이음매로 나뉜 덩어리)마다 팔 조각인지 옷자락 조각인지: 옷자락 조각이면 팔에 가까워도 팔 무게를 지운다
  const T = mesh.getIndices(), par = Int32Array.from({length: n}, (_, i) => i), root = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (let i = 0; i < T.length; i += 3) { par[root(T[i])] = root(T[i + 1]); par[root(T[i + 1])] = root(T[i + 2]); }
  const armW = i => { let w = 0; for (let k = 0; k < 4; k++) if (arm[I[i * 4 + k]]) w += W[i * 4 + k]; return w; };
  const isl = {}; for (let i = 0; i < n; i++) { const o = isl[root(i)] ??= [0, 0]; o[0] += armW(i); o[1]++; }
  const cloth = i => { const o = isl[root(i)]; return o[0] / o[1] < 0.5; };
  const low = [], good = [], bad = [];
  for (let i = 0; i < n; i++) { const h = (P[i * 3 + up] - lo[up]) / H; if ((flip ? 1 - h : h) >= below) continue; low.push(i);
    if (armW(i) <= 0.02) good.push(i); else if (cloth(i) || Math.min(...segs.map(s => d2seg(i, ...s))) > near) bad.push(i); }
  const I2 = Float32Array.from(I), W2 = Float32Array.from(W);
  for (const i of bad) { let src = i, s = 0; for (let k = 0; k < 4; k++) if (!arm[I[i * 4 + k]]) s += W[i * 4 + k];
    if (s < 0.15) { let bd = 1e9; for (const j of good) { let d = 0; for (let k = 0; k < 3; k++) d += (P[j * 3 + k] - P[i * 3 + k]) ** 2; if (d < bd) { bd = d; src = j; } } }   // 남는 무게가 없으면 가장 가까운 자락 점을 따라간다
    s = 0; for (let k = 0; k < 4; k++) if (!arm[I[src * 4 + k]]) s += W[src * 4 + k];
    for (let k = 0; k < 4; k++) { I2[i * 4 + k] = I[src * 4 + k]; W2[i * 4 + k] = arm[I[src * 4 + k]] ? 0 : W[src * 4 + k] / s; } }
  mesh.setVerticesData('matricesIndices', I2, false); mesh.setVerticesData('matricesWeights', W2, false);
  return {verts: n, low: low.length, fixed: bad.length, up, flip};
}
