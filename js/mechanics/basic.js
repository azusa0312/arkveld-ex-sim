/* =====================================================================
 * 基本機制（P1、P2 都會重複出現）：
 * 咆哮、護龍亂擊、鎖刃敲打 ×2、回旋鎖刃【龍閃】＋龍光擴散、甩尾突刺、鎖刃下揮（分攤）
 * ===================================================================== */

const sideName = (n) => where({ x: n.x * 12, z: n.z * 12 });

// 咆哮：全體 AOE（times 次）
function roar(next, times = 1) {
  bossHome();
  setCast('咆哮', times > 1 ? `全體傷害 ×${times}` : '全體傷害', 5);
  advice = '全體 AOE，不用移動（治療注意血量）。';
  setPlan(idle);
  const hit = (k) => {
    animRoar(t + (k === 0 ? 5 : 6));
    at(t + (k === 0 ? 5 : 6), () => {
      if (state !== 'running') return;
      screenFlash();
      if (k + 1 < times) hit(k + 1);
      else next();
    });
  };
  hit(0);
}

// 護龍亂擊：3 段全體傷害（轉場、狂暴）
function forgedFury(next, enrage) {
  bossHome();
  setCast('護龍亂擊', enrage ? '狂暴：讀完全滅' : '三段全體傷害，最後一下最痛', 5);
  advice = enrage ? '狂暴技：實戰要在讀條結束前打倒王。' : '轉場全體傷害：開減傷、補血。';
  setPlan(idle);
  animRoar(t + 7);
  animDoubleSlam(t + 10.2, 1.25);
  [7, 7.8, 10.2].forEach((d, i) =>
    at(t + d, () => {
      if (state !== 'running') return;
      screenFlash();
      if (i === 2) {
        if (enrage) finishNote = '練習場到此結束：實戰要在護龍亂擊（狂暴）讀完前打倒王。';
        next();
      }
    }),
  );
}

/* ---------- 鎖刃敲打 ×2：先打舉手那一側半場，再打另一側 ---------- */
const BLOW_F = { MT: 3.5, ST: 3.5, D1: 5, D2: 6.5, H1: 10, H2: 11, D3: 9, D4: 12 };
// 離中線至少 6 公尺（範圍越過中線 6 公尺），紅圈外緣 6～7.8 公尺之間還打得到王
const BLOW_R = { MT: 6.8, ST: 7.4, D1: 7, D2: 6.8, H1: 7, H2: 7.6, D3: 7.4, D4: 6.8 };
function chainBlow(next) {
  bossHome();
  const T1 = isP2 ? 6.2 : 7.2;
  const side = variant('blowVar', ['L', 'R']);
  setArmUp(side);
  const s = side === 'R' ? 1 : -1;
  const R = bRight(),
    o = bPos();
  const n1 = { x: R.x * s, z: R.z * s },
    n2 = { x: -n1.x, z: -n1.z };
  setCast('鎖刃敲打', `王舉起${side === 'R' ? '右' : '左'}手（${sideName(n1)}側）：先打舉手側，再打另一側`, T1);
  advice = `先站「沒舉手」的${sideName(n2)}側、離中線 6 公尺以上（紅圈的外緣）；第一下打完立刻對穿到${sideName(n1)}側的同一個距離。`;
  const spot = (m, sg) => local(BLOW_F[m.id], sg * BLOW_R[m.id]);
  const w1 = omen(halfMesh(o, n1, -BLOW_OVER, 0xff5a3a, 0.3), T1 + 0.1);
  setPlan((m) => spot(m, -s), 0.3);
  animSlam(side, t + T1);
  at(t + T1, () => {
    if (state !== 'running') return;
    removeFx(w1);
    strongFlash(halfMesh(o, n1, -BLOW_OVER, 0xff5a3a, 0.5));
    const ok = judge('鎖刃敲打（第一下）', (m) =>
      inHalf(m, o, n1, -BLOW_OVER) ? `${who(m)} 被第一下打到（${where(m)}）：第一下打舉手的${sideName(n1)}側，範圍會越過中線 6 公尺，要站另一側的紅圈外緣。` : '',
    );
    if (!ok) return;
    setArmUp(side === 'R' ? 'L' : 'R');
    const w2 = omen(halfMesh(o, n2, -BLOW_OVER, 0xff5a3a, 0.3), 4.2);
    advice = `第二下打${sideName(n2)}側：馬上換到${sideName(n1)}側！`;
    setPlan((m) => spot(m, s), 0.15);
    animSlam(side === 'R' ? 'L' : 'R', t + 4.1);
    at(t + 4.1, () => {
      if (state !== 'running') return;
      removeFx(w2);
      strongFlash(halfMesh(o, n2, -BLOW_OVER, 0xff5a3a, 0.5));
      const ok2 = judge('鎖刃敲打（第二下）', (m) =>
        inHalf(m, o, n2, -BLOW_OVER) ? `${who(m)} 被第二下打到（${where(m)}）：第一下打完要立刻換到${sideName(n1)}側，離中線 6 公尺以上。` : '',
      );
      setArmUp(null);
      if (ok2) next();
    });
  });
}

/* ---------- 回旋鎖刃【龍閃】＋龍光擴散：王在場中，安全在尾巴／手比較低的那半邊，同時散開 ---------- */
// [離安全側正中的角度, 離王的距離]
const OURO_SPOTS = {
  MT: [60, 5.5],
  ST: [-60, 5.5],
  D1: [77, 11.5],
  D2: [-77, 11.5],
  H1: [38, 12],
  H2: [-38, 12],
  D3: [0, 11.5],
  D4: [0, 18],
};
function ouroblade(next) {
  homeBase = 'C';
  bossHome();
  const side = variant('tailVar', ['L', 'R']); // 尾巴甩向王的哪一手
  const s = side === 'R' ? 1 : -1;
  const R = bRight(),
    o = bPos();
  const safeN = { x: R.x * s, z: R.z * s },
    hitN = { x: -safeN.x, z: -safeN.z };
  const safeA = angOfPt(safeN);
  const L = isP2 ? 6.5 : 7.5;
  setTail(0, s * 0.9); // 模型：尾巴擺向安全側
  setArmUp(side === 'R' ? 'L' : 'R'); // 手比較低的那側＝安全
  setCast('回旋鎖刃【龍閃】', `手比較低、尾巴所在的${sideName(safeN)}側安全 → 打另一半；同時全員龍光擴散`, L);
  advice = `去${sideName(safeN)}半場（尾巴那側、手比較低那側）並散開，每人隔 ${SPREAD_R} 公尺以上。`;
  const w = omen(halfMesh(o, hitN, 0, 0xff5a3a, 0.3), L + 0.1);
  spreadOmens(L + 0.1);
  animSweep(side === 'R' ? 'L' : 'R', t + L);
  setPlan((m) => {
    const [a, r] = OURO_SPOTS[m.id];
    return posAt(safeA + a, r);
  });
  at(t + L, () => {
    if (state !== 'running') return;
    removeFx(w);
    strongFlash(halfMesh(o, hitN, 0, 0xff5a3a, 0.5));
    setTail(0, 0);
    setArmUp(null);
    const ok = judge('回旋鎖刃', (m) =>
      inHalf(m, o, hitN, 0) ? `${who(m)} 站在${sideName(hitN)}側：回旋鎖刃打沒有尾巴（手舉高）的那一半。` : '',
    );
    if (!ok || !resolveSpread('龍光擴散')) return;
    next();
  });
}

/* ---------- 甩尾突刺（龍尾突刺）：從王往背後的一條直線（寬 6 公尺） ---------- */
const TAIL_HW = 3;
function steeltail(next) {
  homeBase = 'C';
  bossHome();
  const back = dirOf(bossSt.face + 180);
  setCast('甩尾突刺', `王舉起尾巴 → 打王背後（${sideName(back)}側）的直線`, 4.6);
  advice = '不要站在王的正後方。';
  const mesh = (op) => lineMesh(bPos(), back, 40, TAIL_HW, 0xff5a3a, op);
  const w = omen(mesh(0.35), 4.7);
  setTail(0.4, 0); // 尾巴舉起
  animTailStab(t + 4.6);
  const ids = ROLE_IDS;
  setPlan((m) => local(4 + (ids.indexOf(m.id) % 4) * 2.2, ids.indexOf(m.id) < 4 ? -3 : 3));
  at(t + 4.6, () => {
    if (state !== 'running') return;
    removeFx(w);
    setTail(0, 0);
    strongFlash(mesh(0.55));
    const ok = judge('甩尾突刺', (m) =>
      inLine(m, bPos(), back, 60, TAIL_HW) ? `${who(m)} 站在王的正後方（${where(m)}）：甩尾突刺打王背後的直線，往旁邊或正面站。` : '',
    );
    if (ok) next();
  });
}

/* ---------- 鎖刃下揮：全員分攤。第二階段分攤後原地會再爆一個半徑 12 的大圓圈（第一階段沒有） ---------- */
const CHARGE_R = 12;
function chainCharge(next) {
  homeBase = 'C';
  bossHome();
  const tg = pick(members.filter((m) => !m.tank));
  stackMark(tg);
  animDoubleSlam(t + 8.4);
  setCast('鎖刃下揮', `${tg.id} 點名分攤（全員一起吃）${isP2 ? '→ 之後原地大圓圈爆炸' : ''}`, 8.4);
  advice = `全員到王的正面和 ${tg.id} 一起分攤${isP2 ? '；分攤後馬上跑出大圓圈。' : '。'}`;
  const ids = ROLE_IDS;
  setPlan((m) => add(local(6, 0), dirOf((ids.indexOf(m.id) * 360) / 8), m === tg ? 0 : 1.2));
  at(t + 8.4, () => {
    if (state !== 'running') return;
    if (!resolveStacks('鎖刃下揮', [tg], 8)) return;
    if (!isP2) return next();
    const c = { x: tg.x, z: tg.z };
    const w = omen(circleMesh(c.x, c.z, CHARGE_R, 0xff5a3a, 0.35), 5.1);
    setCast('龍閃', '分攤的位置留下大圓圈', 5);
    animDoubleSlam(t + 5, 0.75);
    advice = `分攤後原地會爆炸：跑出半徑 ${CHARGE_R} 公尺的大圓圈！`;
    const out = angOfPt(P(0, 0), c);
    setPlan((m) => add(c, dirOf(out + (ids.indexOf(m.id) - 3.5) * 16), CHARGE_R + 2), 0.15);
    at(t + 5, () => {
      if (state !== 'running') return;
      removeFx(w);
      strongFlash(circleMesh(c.x, c.z, CHARGE_R, 0xff5a3a, 0.55));
      const ok = judge('鎖刃下揮（原地爆炸）', (m) =>
        dist(m, c) < CHARGE_R ? `${who(m)} 分攤完沒有離開（${where(m)}）：原地會留下半徑 ${CHARGE_R} 公尺的大圓圈爆炸。` : '',
      );
      if (ok) next();
    });
  });
}
