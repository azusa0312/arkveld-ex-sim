/* =====================================================================
 * 突進類機制：
 *   鎖刃飛翔突進【護龍共振 白線／龍閃 紅線】＋白光／龍光（兩組分攤）
 *   黃圈＋鎖哭龍閃（一起放一次圈＋往前推進的 5 格直線）
 *   突進＆龍閃 ×3（三連突進，每個落點往外擴散 4 次）
 *   鎖哭龍閃・改（十字 → 直線推出去 → 推回來 → 再推出去，中間夾鎖刃敲打 ×2）
 * ===================================================================== */

/* ---------- 鎖刃飛翔突進＋白光／龍光 ---------- */
const DASH_HW = 4, // 突進路線半寬
  WHITE_HW = 8, // 白線變粗後的半寬
  RED_SAFE = 2; // 紅線中間安全直線的半寬
let siegeColor = null; // 第一次的顏色；第二次一定是另一種
const GRP_OFF = { MT: [0.8, 0], H1: [-0.4, 0.7], D1: [-0.4, -0.7], D2: [0.2, 0] }; // [沿線, 離線]
const grpOff = (m) => GRP_OFF[{ ST: 'MT', H2: 'H1', D3: 'D1', D4: 'D2' }[m.id] || m.id];
// second：第二次（從南邊衝回北邊，顏色和第一次相反）
function siegeflight(next, second) {
  homeBase = 'N';
  const color = second && siegeColor ? (siegeColor === 'W' ? 'R' : 'W') : variant('lineVar', ['W', 'R']);
  siegeColor = second ? null : color;
  const S = second ? P(0, 18) : P(0, -18),
    E = { x: -S.x, z: -S.z };
  placeBoss(S.x, S.z, faceTo(S, E));
  setArmUp(null);
  const F = norm(sub(E, S)),
    V = bRight();
  // u：從王的起點沿線往前幾公尺；v：往王的右手側幾公尺
  const uv = (u, v, m) => {
    const [du, dv] = m ? grpOff(m) : [0, 0];
    return { x: S.x + F.x * (u + du) + V.x * (v + dv), z: S.z + F.z * (u + du) + V.z * (v + dv) };
  };
  const white = color === 'W';
  const T1 = isP2 ? 5.5 : 6.5,
    T2 = T1 + 3.5;
  const hb = byId('H1'),
    hs = byId('H2');
  stackMark(hb, '#fff6c8', white ? '白光' : '龍光');
  stackMark(hs, '#fff6c8', white ? '白光' : '龍光');
  setCast(
    '鎖刃飛翔突進',
    white ? '白線【護龍共振】：線會變粗爆炸 → 離線 8 公尺以上分攤' : '紅線【龍閃】：兩側爆炸 → 進中間直線裡分攤',
    T1,
  );
  advice = `先到王的右手側（面向王時的左邊）等突進。突進後 MT 組在王身邊、ST 組在場地中段分攤，${
    white ? '兩組都離白線遠一點。' : '兩組都要走進中間的直線裡。'
  }`;
  const lineCol = white ? 0xffffff : 0xff3a2a;
  const tele = omen(lineMesh(add(S, F, -2), F, 42, 0.4, lineCol, 0.85), T2 + 0.1);
  const lane = omen(lineMesh(add(S, F, -2), F, 42, DASH_HW, 0xff5a3a, 0.22), T1 + 0.1);
  // MT 組要走到王的終點那端，路程長：突進前 2 秒先沿著線的外側跑過去
  let ph = 0;
  setPlan((m) => {
    const mg = m.grp === 'M';
    if (ph === 2 && !white) return uv(mg ? 31 : 18.5, 0, m);
    if (ph === 0) return mg ? uv(6, 9.8, m) : uv(18.5, 13.5, m);
    return mg ? uv(31, 10, m) : uv(18.5, 13.5, m);
  });
  const t0 = t;
  at(t0 + T1 - 2, () => (ph = 1));
  animCrouch(t0 + T1 - 0.45, 1.4);
  animDoubleSlam(t0 + T2, 0.8);
  at(t0 + T1 - 0.45, () => state === 'running' && dashBoss(E.x, E.z, 0.45, faceTo(E, P(0, 0)), 3.2));
  at(t0 + T1, () => {
    if (state !== 'running') return;
    removeFx(lane);
    strongFlash(lineMesh(add(S, F, -2), F, 42, DASH_HW, 0xffe0d0, 0.5));
    judge('鎖刃飛翔突進', (m) =>
      inLine(m, S, F, 40, DASH_HW) ? `${who(m)} 站在突進路線上（${where(m)}）：先站在線的旁邊，等王衝過去。` : '',
    );
    ph = 2;
  });
  const o2 = add(S, F, -2);
  const shape = (op) =>
    white
      ? lineMesh(o2, F, 42, WHITE_HW, 0xffffff, op)
      : new T.Group().add(
          lineMesh(add(o2, V, RED_SAFE + 9), F, 42, 9, 0xff3a2a, op),
          lineMesh(add(o2, V, -RED_SAFE - 9), F, 42, 9, 0xff3a2a, op),
        );
  let w2;
  at(t0 + T1 + 0.5, () => state === 'running' && (w2 = omen(shape(0.28), 3.1)));
  at(t0 + T2, () => {
    if (state !== 'running') return;
    removeFx(tele);
    if (w2) removeFx(w2);
    strongFlash(shape(0.5));
    const ok = judge(white ? '護龍共振（白線變粗）' : '龍閃（兩側爆炸）', (m) => {
      const v = Math.abs(dot(sub(m, S), V));
      if (white && v < WHITE_HW) return `${who(m)} 離白線太近（${where(m)}）：白線會變粗，要離線 ${WHITE_HW} 公尺以上分攤。`;
      if (!white && v > RED_SAFE) return `${who(m)} 站在中間直線外（${where(m)}）：紅線時只有中間那一條安全。`;
      return '';
    });
    if (!ok || !resolveStacks(white ? '白光（分攤）' : '龍光（分攤）', [hb, hs], 4)) return;
    next();
  });
}

/* ---------- 黃圈＋鎖哭龍閃 ----------
 * 王剛從北邊衝到南邊，直線從王那端往北推：每格深 8 公尺、共 5 格、每 2.6 秒推一格。
 * 全員聚在第二格靠近第一格的地方一起放黃圈，第一格炸完就走進去。 */
function rattle(next) {
  homeBase = 'N';
  placeBoss(0, 18, 0);
  setArmUp(null);
  const PRE = 3; // 集合時間
  const F = dirOf(0),
    R = dirOf(90),
    o = P(0, 20); // 第一格從場邊開始
  const at_ = (u, m) => add(add(o, F, u), dirOf(ROLE_IDS.indexOf(m.id) * 45), 0.7);
  setCast('鎖哭龍閃', '腳下黃圈 ＋ 直線一格一格往前推（共 5 格）', PRE);
  advice = '全員在第二格靠近王的邊緣集合，一起放黃圈；第一格炸完馬上走進去。';
  let ph = 0;
  setPlan((m) => at_(ph ? 2.7 : 10.4, m));
  const t1 = t + PRE;
  puddles(t1, 5, '黃圈');
  at(t1, () => {
    if (state !== 'running') return;
    setCast('鎖哭龍閃', '直線從王腳下開始推 → 炸完的那一格變安全', 5);
    omen(floatLabel('➜', '#ffd0b0', 0, 14, 2.5, 1.6), 2.5);
  });
  for (let k = 0; k < 5; k++) {
    const when = t1 + 2.5 + 2.6 * k,
      u = 8 * k + 4;
    animDoubleSlam(when, k ? 0.65 : 1);
    const mesh = (op) => lineMesh(add(add(o, F, u), R, -25), R, 50, 4, 0xff6a3a, op);
    at(k ? when - 2.6 : t1, () => state === 'running' && omen(mesh(0.3), k ? 2.65 : 2.55));
    at(when, () => {
      if (state !== 'running') return;
      strongFlash(mesh(0.55));
      const ok = judge('鎖哭龍閃', (m) =>
        Math.abs(dot(sub(m, o), F) - u) < 4
          ? `${who(m)} 被往前推的直線打到（${where(m)}）：等第一格炸完，就往王的方向走進去。`
          : '',
      );
      if (!ok) return;
      if (k === 0) ph = 1;
      if (k === 3) next(); // 最後一格在最北邊，和下一個讀條重疊
    });
  }
}

/* ---------- 突進＆龍閃 ×3 ----------
 * 王從北邊場邊出發，三個落點離場中 14 公尺、互相間隔 120 度：南 → 西北 → 東北（或左右鏡像）。
 * 每個落點 1.4 秒後開始擴散 4 次（每 2 秒一次）。攻略走法：先在第三個落點的圓外面等，第三個圓炸完走進去，
 * 再往三個圓的交界走；planPath 依實際判定時間算出每一步的位置。 */
const RUSH_RINGS = [
  [0, 8],
  [8, 14],
  [14, 20],
  [20, 26],
];
const RUSH_HW = 6;
function rush(next) {
  homeBase = 'N';
  const mir = variant('rushVar', ['A', 'B']) === 'B' ? -1 : 1;
  const S = P(0, -18);
  placeBoss(S.x, S.z, 180);
  setArmUp(null);
  const pts = [P(0, 14), P(-12.1 * mir, -7), P(12.1 * mir, -7)];
  setCast('突進＆龍閃', '三連突進：每個落點由內往外擴散 4 次', 6);
  advice = `到第 3 個落點（${where(pts[2])}）的圓外面、靠北邊場邊等；第 3 個圓炸完就走進圓裡，再往三個圓的交界走。`;
  const T1 = t + 6;
  animCrouch(T1 - 0.4, 1.3);
  const blasts = []; // { at, test(p, 邊距), mesh(op), why }
  let from = S;
  pts.forEach((p, i) => {
    const a = from,
      d = norm(sub(p, a)),
      len = dist(p, a),
      hit = T1 + 2.1 * i;
    blasts.push({
      at: hit,
      show: i ? 2.6 : 6,
      test: (q, mg) => inLine(q, add(a, d, -mg), d, len + 2 * mg, RUSH_HW + mg),
      mesh: (op) => lineMesh(a, d, len, RUSH_HW, 0xff5a3a, op),
      why: `被第 ${i + 1} 下突進的路線撞到`,
    });
    RUSH_RINGS.forEach(([r0, r1], k) =>
      blasts.push({
        at: hit + 1.4 + 2 * k,
        show: k ? 2 : 4,
        test: (q, mg) => {
          const dd = dist(q, p);
          return dd < r1 + mg && dd >= Math.max(0, r0 - mg);
        },
        mesh: (op) => (r0 ? ringMesh(p.x, p.z, r0, r1, 0xff5a3a, op) : circleMesh(p.x, p.z, r1, 0xff5a3a, op)),
        why: `被第 ${i + 1} 個落點的第 ${k + 1} 次擴散（${r0}～${r1} 公尺）打到`,
      }),
    );
    omen(floatLabel(String(i + 1), '#ffd0b0', p.x, p.z, 1.2, 1.6), 6 + 2.1 * i + 1.4);
    from = p;
    if (i) animCrouch(hit - 0.4, 0.8);
    at(hit - 0.4, () => state === 'running' && dashBoss(p.x, p.z, 0.4));
  });
  blasts.sort((a, b) => a.at - b.at);
  const times = blasts.map((b) => b.at);
  const haz = blasts.map((b) => (q) => b.test(q, 1.1));
  const wait = P(9.3 * mir, -16.2);
  const path = planPath(times, haz, wait, P(3.7 * mir, -7.7)) || times.map(() => wait);
  followPath(times, path, 0.4);
  blasts.forEach((b, k) => {
    at(Math.max(t, b.at - b.show), () => state === 'running' && omen(b.mesh(0.16), Math.min(b.show, b.at - t) + 0.05));
    at(b.at, () => {
      if (state !== 'running') return;
      strongFlash(b.mesh(0.5));
      const ok = judge('突進＆龍閃', (m) =>
        b.test(m, 0) ? `${who(m)} ${b.why}（${where(m)}）：每一次都要走進剛炸完的位置（圓心、環的內側）。` : '',
      );
      if (ok && k === blasts.length - 1) next();
    });
  });
}

/* ---------- 鎖哭龍閃・改 ----------
 * 十字（半寬 4）→ 貫穿全場的 4 條直線每 2.6 秒往外推（離場中 6、10、14、18）→ 推回來（18、14、10、6、2）
 * → 再推出去（2、6、10、14、18）。中間 10.6、14.7 秒是鎖刃敲打 ×2，21.3 秒是咆哮。
 * 變體：正十字「＋」或斜 45 度「×」。 */
const WRATH_SEQ = [
  [0, 0],
  [2.6, 6],
  [5.2, 10],
  [7.8, 14],
  [10.4, 18],
  [13, 18],
  [15.1, 14],
  [17.7, 10],
  [20.3, 6],
  [22.9, 2],
  [25.5, 2],
  [28.1, 6],
  [30.7, 10],
  [33.3, 14],
  [35.9, 18],
];
function wrathRattle(next) {
  homeBase = 'N';
  placeBoss(0, -18, 180);
  setArmUp(null);
  const diag = variant('wrathVar', ['+', 'x']) === 'x';
  const axes = (diag ? [45, 135] : [0, 90]).map(dirOf);
  const LEAD = 6;
  setCast('鎖哭龍閃・改', `先打「${diag ? '×' : '＋'}」字 → 直線往外推 → 推回來 → 再推出去；中間夾鎖刃敲打 ×2`, LEAD);
  advice = '十字時站在兩條線的夾角，打完進正中央；敲打時左右對穿；直線推回來時站到夾角外側，等打過正中央再回場中。';
  const T0 = t + LEAD;
  const side = variant('blowVar', ['L', 'R']);
  const s = side === 'R' ? 1 : -1;
  const R = bRight(),
    o = bPos();
  const n1 = { x: R.x * s, z: R.z * s },
    n2 = { x: -n1.x, z: -n1.z };
  // 每一次判定：直線與敲打排在同一條時間軸上
  const ev = WRATH_SEQ.map(([tm, d], i) => {
    const hw = i ? 2 : 4;
    return {
      at: T0 + tm,
      show: i ? 2.6 : LEAD,
      name: '鎖哭龍閃・改',
      test: (p, mg) => axes.some((a) => Math.abs(Math.abs(p.x * -a.z + p.z * a.x) - d) < hw + mg),
      mesh: (op) => {
        const g = new T.Group();
        axes.forEach((a) =>
          (d ? [d, -d] : [0]).forEach((k) => g.add(lineMesh(add(add(P(0, 0), P(-a.z, a.x), k), a, -21), a, 42, hw, 0xff6a3a, op))),
        );
        return g;
      },
      why: (m) =>
        i
          ? `${who(m)} 被推動的直線打到（${where(m)}）：往外推時待在正中央，推回來時站到夾角外側，打過正中央後再回場中。`
          : `${who(m)} 被十字打到（${where(m)}）：第一下要站在兩條線的夾角。`,
    };
  });
  [
    [10.6, n1, n2, '第一下'],
    [14.7, n2, n1, '第二下'],
  ].forEach(([tm, n, safe, nm]) =>
    ev.push({
      at: T0 + tm,
      show: 4.1,
      name: `鎖刃敲打（${nm}）`,
      test: (p, mg) => inHalf(p, o, n, -BLOW_OVER - mg),
      mesh: (op) => halfMesh(o, n, -BLOW_OVER, 0xff5a3a, op),
      why: (m) => `${who(m)} 被${nm}敲打打到（${where(m)}）：這一下要站在${sideName(safe)}側、離中線 6 公尺以上。`,
    }),
  );
  ev.sort((a, b) => a.at - b.at);
  const times = ev.map((e) => e.at);
  const st = posAt(diag ? 90 * s : 45 * s, 8);
  const path =
    planPath(
      times,
      ev.map((e) => (p) => e.test(p, 1)),
      st,
      P(0, 0),
    ) || times.map(() => P(0, 0));
  followPath(times, path, 0.35);
  animSlam(side, T0 + 10.6);
  animSlam(side === 'R' ? 'L' : 'R', T0 + 14.7);
  animRoar(T0 + 21.3);
  at(T0 + 10.6, () => state === 'running' && setArmUp(side === 'R' ? 'L' : 'R'));
  at(T0 + 10.6 - 6.2, () => {
    if (state !== 'running') return;
    setArmUp(side);
    setCast('鎖刃敲打', `王舉起${side === 'R' ? '右' : '左'}手（${sideName(n1)}側）：先打舉手側，再打另一側`, 6.2);
  });
  at(T0 + 14.8, () => state === 'running' && setArmUp(null));
  at(T0 + 16.3, () => state === 'running' && setCast('咆哮', '全體傷害（直線還在推，邊躲邊補）', 5));
  at(T0 + 21.3, () => state === 'running' && screenFlash());
  ev.forEach((e, k) => {
    at(Math.max(t, e.at - e.show), () => state === 'running' && omen(e.mesh(0.24), Math.min(e.show, e.at - t) + 0.05));
    at(e.at, () => {
      if (state !== 'running') return;
      strongFlash(e.mesh(0.5));
      const ok = judge(e.name, (m) => (e.test(m, 0) ? e.why(m) : ''));
      if (ok && k === ev.length - 1) next();
    });
  });
}
