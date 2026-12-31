// 동작 이음 손질 (애니메이션 섹션 REQ-0017 4판). 판정·수치는 안 건드리고 "그려지는 자세"만 고친다. ?motion=0 이면 끔
//   enemy() : 적 동작이 바뀔 때 앞 자세에서 0.1초쯤 섞어 넘어감 + 몸 돌리기 부드럽게
//   heroYaw(): 주인공 몸이 한 칸에 휙 돌지 않게  · heroFeet(): 공격·대기 때 디딘 발을 바닥에 붙임
//   (보스가 뛰어들어 찍는 것은 메카닉 bossReach 가 한다)
export function create({scene}) {
  const V3 = BABYLON.Vector3, Q4 = BABYLON.Quaternion, MX = BABYLON.Matrix;
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
  const upd = n => { n.computeWorldMatrix(true); for (const c of n.getChildren()) upd(c); };
  // 보이는 방향: 목표(face)를 짧은 시간에 따라간다. 돌려주는 값 = holder 에 더할 각도
  const turner = tau => { let shown = null, t0 = 0; return (face, t) => {
    if (shown === null || t < t0) shown = face;
    shown += wrap(face - shown) * (1 - Math.exp(-Math.max(0, t - t0) / tau)); t0 = t; return wrap(shown - face); }; };

  // ---------- 적: 자세 섞기 ----------
  const BLEND = {death: 0.07, hit: 0.05, slash: 0.12, slam: 0.12, jab: 0.1, spin: 0.12, groggy: 0.15};
  function enemyState(rig) {
    const nodes = [...new Set(Object.values(rig.G).flatMap(g => g.targetedAnimations.map(a => a.target)))].filter(n => n.rotationQuaternion);
    return {nodes, clip: nodes.map(() => null), out: nodes.map(() => null), from: null, tok: null, t0: 0, dur: 0, turn: turner(0.05)};
  }
  function enemy(rig, tok, key, holder, baseYaw, face, t) {
    const st = rig.__mo || (rig.__mo = enemyState(rig));
    if (holder) holder.rotation.y = baseYaw + st.turn(face, t);
    // 동작이 이번에 안 쓴 뼈(멈춤·끝난 동작)는 지난번에 내가 쓴 값 그대로다 → 기억해 둔 원래 값을 쓴다
    st.nodes.forEach((n, i) => { const o = st.out[i], c = st.clip[i];
      if (!(o && c && n.rotationQuaternion.equals(o.q) && n.position.equals(o.p))) st.clip[i] = {q: n.rotationQuaternion.clone(), p: n.position.clone()}; });
    if (tok !== st.tok) {
      // 되돌아오는 구간(w3 → r3)은 같은 동작이 이어지는 것이라 섞지 않는다
      const same = st.tok && tok && st.tok[0] === 'w' && tok[0] === 'r' && st.tok.slice(1) === tok.slice(1);
      if (st.tok !== null && !same && st.out[0]) { st.from = st.out.map(o => ({q: o.q.clone(), p: o.p.clone()})); st.t0 = t; st.dur = BLEND[key] || 0.13; }
      st.tok = tok;
    }
    const k = st.from ? Math.min(1, Math.max(0, (t - st.t0) / st.dur)) : 1, w = k * k * (3 - 2 * k);
    if (k >= 1) st.from = null;
    st.nodes.forEach((n, i) => { const c = st.clip[i], f = st.from && st.from[i];
      if (f) { Q4.SlerpToRef(f.q, c.q, w, n.rotationQuaternion); V3.LerpToRef(f.p, c.p, w, n.position); }
      else { n.rotationQuaternion.copyFrom(c.q); n.position.copyFrom(c.p); }
      st.out[i] = {q: n.rotationQuaternion.clone(), p: n.position.clone()}; });
  }

  // ---------- 주인공 ----------
  const hTurn = turner(0.03);
  const heroYaw = (H, face, t) => { H.holder.rotation.y = H.baseYaw + H.yawOff + hTurn(face, t); };
  const rotM = q => { const m = new MX(); q.toRotationMatrix(m); return m; };
  // 세계 좌표에서 점 c 를 축으로 rot 만큼 뼈를 돌린다 (glTF 뿌리의 좌우 뒤집힘은 부모 역행렬에서 지워진다)
  function rotAbout(n, c, rot) {
    const m = n.getWorldMatrix().multiply(MX.Translation(-c.x, -c.y, -c.z)).multiply(rotM(rot)).multiply(MX.Translation(c.x, c.y, c.z));
    m.multiply(MX.Invert(n.parent.getWorldMatrix())).decompose(undefined, n.rotationQuaternion, n.position); upd(n);
  }
  const between = (a, b) => { const q = new Q4(); Q4.FromUnitVectorsToRef(a.normalizeToNew(), b.normalizeToNew(), q); return q; };
  function legTo(th, ca, ft, T, fwd) {   // 허벅지·종아리 두 마디로 발목을 T 에
    const footRot = ft.getWorldMatrix().clone(), a = th.getAbsolutePosition().clone(); let k = ca.getAbsolutePosition().clone(), f = ft.getAbsolutePosition().clone();
    const l1 = V3.Distance(a, k), l2 = V3.Distance(k, f), d = Math.min((l1 + l2) * 0.998, Math.max(Math.abs(l1 - l2) + 0.02, V3.Distance(a, T)));
    const u = a.subtract(k).normalize(), v = f.subtract(k).normalize(); let ax = V3.Cross(u, v);
    if (ax.length() < 0.06) ax = V3.Cross(fwd, V3.Up());   // 다리가 거의 펴졌으면 무릎은 앞으로 굽힌다
    {
      const now = Math.acos(Math.max(-1, Math.min(1, V3.Dot(u, v)))), want = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2))));
      rotAbout(ca, k, Q4.RotationAxis(ax.normalize(), want - now)); f = ft.getAbsolutePosition().clone();
    }
    rotAbout(th, a, between(f.subtract(a), T.subtract(a)));
    const p = ft.getAbsolutePosition().clone(), m = footRot; m.setTranslation(p);   // 발바닥 각도는 원래대로
    m.multiply(MX.Invert(ft.parent.getWorldMatrix())).decompose(undefined, ft.rotationQuaternion, ft.position); upd(ft);
  }
  const LOCKED = k => /^(hit\d|idle|flinch|parry|CRD-)/.test(k || '');
  const shrink = (o, dt) => { const l = o.length(); o.scaleInPlace(l < 1e-4 ? 0 : Math.max(0, l - 4.5 * dt) / l); };   // 발을 옮기는 빠르기 4.5 m/s
  const feet = {}; let ft0 = 0;
  function heroFeet(H, t, face) {
    const fwd = new V3(Math.sin(face), 0, Math.cos(face));
    const dt = Math.max(0, Math.min(0.05, t - ft0)); ft0 = t;
    if (H.COMBO && H.token !== H.comboTok) { H.comboTok = H.token; H.comboT0 = t; }
    for (const s of ['L', 'R']) {
      const th = H.byName[s + '_Thigh'], ca = H.byName[s + '_Calf'], ft = H.byName[s + '_Foot']; if (!th || !ca || !ft) continue;
      const F = feet[s] || (feet[s] = {P: null, off: new V3(), stepT: 1, rest: 1e9});
      const A = ft.getAbsolutePosition().clone(); if (H.key === 'idle') F.rest = Math.min(F.rest, A.y);
      const ground = A.y < (F.rest < 1 ? F.rest : 0.1) + 0.07;
      if (!LOCKED(H.key)) { F.P = null; shrink(F.off, dt); }
      else if (H.COMBO && H.key === 'hit1' && t - (H.comboT0 ?? -9) < 0.1) { F.P = null; shrink(F.off, dt); }   // 새 3연타(REQ-0029) 1타 시작: 모은 발을 넓게 벌려 디딜 때까지는 안 묶는다
      else if (F.P) {
        const o = new V3(F.P.x - A.x, 0, F.P.z - A.z);
        if (o.length() > 1.2) { F.P = null; F.off.set(0, 0, 0); }              // 순간 이동
        else { F.off.copyFrom(o); if (!ground || o.length() > 0.3) { F.P = null; F.stepT = 0; } }   // 너무 벌어지면 짧게 한 발 옮긴다
      } else {
        shrink(F.off, dt); F.stepT += dt;
        if (ground && F.off.length() < 0.05 && F.stepT > 0.06) F.P = new V3(A.x + F.off.x, 0, A.z + F.off.z);
      }
      if (F.off.length() > 0.004) { const lift = F.P ? 0 : Math.min(0.07, F.off.length() * 0.35); legTo(th, ca, ft, new V3(A.x + F.off.x, A.y + lift, A.z + F.off.z), fwd); }
    }
  }

  return {enemy, heroYaw, heroFeet};
}
