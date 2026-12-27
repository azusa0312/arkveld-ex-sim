/* =====================================================================
 * 護鎖刃龍共用零件：王的位置／朝向／突進、半場與直線範圍、
 * 腳下黃圈（放圈）、分攤、分散、塔、步進式圓形 AOE（波狀龍閃）、結晶。
 * ===================================================================== */

/* ---------- 王的位置與朝向 ---------- */
const bossSt = { x: 0, z: -8, face: 180 };
// 王的基準位置：'N'＝北半場（開場、鎖刃敲打），'C'＝場地正中央（回旋鎖刃到踩塔這一段）
let homeBase = 'N';
let isP2 = false; // 第二階段：讀條比較短、鎖刃下揮之後會多一個大圓圈
const homePos = () => (homeBase === 'C' ? { x: 0, z: 0 } : { x: 0, z: -12 });
const idle = (m) => ({ x: IDLE[m.id].x, z: IDLE[m.id].z + (homeBase === 'C' ? 12 : 0) });
const TARGET_R = 7.8; // 王腳下紅圈（目標圈）半徑
const BLOW_OVER = 6; // 鎖刃敲打會越過中線 6 公尺（紅圈的外緣還有一小圈是安全的）
// gliding：衝鋒途中逐格移動，不需要另外補小跳動畫
function placeBoss(x, z, face = bossSt.face, gliding = false) {
  const x0 = bossSt.x,
    z0 = bossSt.z,
    r0 = boss.rotation.y;
  Object.assign(bossSt, { x, z, face });
  boss.position.set(x, 0, z);
  const d = dirOf(face);
  boss.rotation.y = Math.atan2(d.x, d.z);
  animBossMoved(x0 - x, z0 - z, r0 - boss.rotation.y, !gliding);
}
const bFwd = () => dirOf(bossSt.face);
const bRight = () => dirOf(bossSt.face + 90); // 王自己的右手方向
const bPos = () => ({ x: bossSt.x, z: bossSt.z });
// 以王為基準的位置：前方 f、右方 r（r 為負 = 王的左手側）
const local = (f, r, b = bossSt) => {
  const F = dirOf(b.face),
    R = dirOf(b.face + 90);
  return { x: b.x + F.x * f + R.x * r, z: b.z + F.z * f + R.z * r };
};
const faceTo = (from, to) => angOfPt(to, from);
// 王移動（突進／跳躍）：dur 秒內移到 (x,z)，最後面向 face
function dashBoss(x, z, dur, face, height = 2.6, arms = true) {
  animLeap(dur, height, arms);
  const x0 = bossSt.x,
    z0 = bossSt.z,
    t0 = t;
  const f = face === undefined ? faceTo(bossSt, { x, z }) : face;
  placeBoss(x0, z0, faceTo(bossSt, { x, z }), true);
  tick(() => {
    const k = Math.min(1, (t - t0) / dur);
    placeBoss(x0 + (x - x0) * k, z0 + (z - z0) * k, k >= 1 ? f : bossSt.face, true);
    return k >= 1;
  });
}
function bossHome() {
  const h = homePos();
  placeBoss(h.x, h.z, 180);
  setArmUp(null);
}

/* ---------- 範圍圖形 ---------- */
// 半場：dot(p - o, n) > c 的區域（畫成很大的矩形）
function halfMesh(o, n, c, color, op = 0.42) {
  const d = { x: -n.z, z: n.x };
  const o2 = add(add(o, n, c + 25), d, -45);
  return lineMesh(o2, d, 90, 25, color, op);
}
// 圓形範圍判定＋失敗訊息
function hitList(test) {
  return members.filter((m) => !m.dead && test(m));
}

/* ---------- 腳下黃圈（每人一個，點名後鎖定位置，延遲爆炸） ---------- */
const PUDDLE_R = 6;
// whenSnap：鎖定時間；delay：鎖定後幾秒爆炸。回傳 { spots } 讓之後檢查（例如不能放在塔上）
function puddles(whenSnap, delay, label, onDone) {
  const rec = { spots: [] };
  const follow = members.map((m) => {
    const c = ringMesh(0, 0, PUDDLE_R - 0.25, PUDDLE_R, 0xffd34a, 0.9, 0.09);
    omen(c, whenSnap - t + delay + 0.1);
    tick(() => {
      if (t >= whenSnap) return true;
      c.position.set(m.x, 0.09, m.z);
      return false;
    });
    return c;
  });
  at(whenSnap, () => {
    rec.spots = members.map((m, i) => {
      const p = { x: m.x, z: m.z, id: m.id };
      follow[i].position.set(p.x, 0.09, p.z);
      omen(circleMesh(p.x, p.z, PUDDLE_R, 0xffb02e, 0.35, 0.085), delay + 0.05);
      return p;
    });
  });
  at(whenSnap + delay, () => {
    if (state !== 'running') return;
    rec.spots.forEach((s) => strongFlash(circleMesh(s.x, s.z, PUDDLE_R, 0xffb02e, 0.6)));
    const ok = judge(label, (m) => {
      const s = rec.spots.find((s) => dist(s, m) < PUDDLE_R);
      if (!s) return '';
      return s.id === m.id
        ? `${who(m)} 被自己的黃圈炸到：黃圈在你腳下鎖定後要立刻離開。`
        : `${who(m)} 被 ${s.id} 的黃圈炸到（${where(s)}）：放圈要和別人錯開。`;
    });
    if (ok && onDone) onDone(rec);
  });
  return rec;
}

/* ---------- 分攤 ---------- */
const STACK_R = 6;
// target：被點名的人；need：至少幾人；r：半徑；回傳判定函式（在 when 執行）
function stackMark(m, color = '#fff6c8', text = '分攤') {
  setTag(m, text, color);
  const ring = ringMesh(0, 0, STACK_R - 0.3, STACK_R, 0xfff1a8, 0.85, 0.1);
  omen(ring, 30);
  m._stackRing = ring;
  tick(() => {
    if (!ring.parent) return true;
    ring.position.set(m.x, 0.1, m.z);
    return false;
  });
  return ring;
}
function resolveStacks(title, targets, need, r = STACK_R) {
  const ok = judge(title, (m) => {
    for (const tg of targets) {
      if (tg !== m) continue;
      const n = members.filter((o) => dist(o, tg) <= r).length;
      if (n < need) return `${tg.id} 的分攤只有 ${n} 人（至少要 ${need} 人一起吃）。`;
    }
    const inN = targets.filter((tg) => dist(m, tg) <= r).length;
    if (inN > 1) return `${who(m)} 同時吃到兩個分攤（${where(m)}）：兩組要分開。`;
    return '';
  });
  targets.forEach((tg) => {
    strongFlash(circleMesh(tg.x, tg.z, r, 0xfff1a8, 0.55));
    setTag(tg, '');
    if (tg._stackRing) removeFx(tg._stackRing);
  });
  return ok;
}

/* ---------- 分散（龍光擴散）：被點名的人腳下圓圈，不能碰到別人 ---------- */
const SPREAD_R = 6;
function spreadOmens(life, targets = members) {
  targets.forEach((m) => {
    const c = ringMesh(0, 0, SPREAD_R - 0.25, SPREAD_R, 0xffb07a, 0.8, 0.095);
    omen(c, life);
    tick(() => {
      if (!c.parent) return true;
      c.position.set(m.x, 0.095, m.z);
      return false;
    });
  });
}
function resolveSpread(title, targets = members) {
  targets.forEach((m) => strongFlash(circleMesh(m.x, m.z, SPREAD_R, 0xffb07a, 0.4)));
  const ok = judge(title, (m) => {
    const o = targets.find((o) => o !== m && dist(o, m) < SPREAD_R);
    return o ? `${who(m)} 被 ${o.id} 的龍光擴散碰到（${where(m)}）：要散開，至少隔 ${SPREAD_R} 公尺。` : '';
  });
  targets.forEach((m) => giveVuln(m, 3));
  return ok;
}

/* ---------- 塔（護龍共振）：2 座大塔（坦克）＋ 4 座小塔 ----------
 * 位置照影片量的：近大塔離場中 10、遠大塔 13；小塔兩座離場中 10、兩座 13。
 * 配置只有轉向（和左右鏡像）不同。小塔看方位分：左上 D3、右上 D4、左下 D1、右下 D2，不跟著大塔轉。 */
const BIG_R = 4,
  SMALL_R = 2;
const TOWER_BASE = [
  [0, 10, 1],
  [68, 10, 0],
  [128, 10, 0],
  [187, 13, 1],
  [240, 13, 0],
  [298, 13, 0],
];
// a0：近大塔的角度；mir：左右鏡像
function buildTowers(a0, mir) {
  const tw = TOWER_BASE.map(([a, r, big]) => {
    const ang = (((a0 + (mir ? -a : a)) % 360) + 360) % 360;
    return { ...posAt(ang, r), big, a: ang };
  });
  const bigs = tw.filter((x) => x.big);
  const ns = Math.abs(bigs[0].z - bigs[1].z) > Math.abs(bigs[0].x - bigs[1].x);
  bigs.sort((p, q) => (ns ? p.z - q.z : p.x - q.x)); // 北（或西）＝MT，南（或東）＝ST
  bigs[0].owner = 'MT';
  bigs[1].owner = 'ST';
  const small = tw.filter((x) => !x.big).sort((p, q) => p.x - q.x);
  const [d3, d1] = small.slice(0, 2).sort((p, q) => p.z - q.z);
  const [d4, d2] = small.slice(2).sort((p, q) => p.z - q.z);
  d3.owner = 'D3';
  d1.owner = 'D1';
  d4.owner = 'D4';
  d2.owner = 'D2';
  return tw;
}
function towerLayout(layout, mir) {
  if (mir) return buildTowers(layout === 'NS' ? 168 : 78, true);
  return buildTowers(layout === 'NS' ? pick([192, 12]) : 282, false);
}
function drawTowers(towers, life) {
  towers.forEach((tw) => {
    const r = tw.big ? BIG_R : SMALL_R;
    const g = new T.Group();
    g.add(circleMesh(0, 0, r, 0xff5a3a, 0.28, 0.08), ringMesh(0, 0, r - 0.18, r, 0xff8a5a, 0.95, 0.085));
    const pillar = new T.Mesh(
      new T.CylinderGeometry(0.18, 0.18, 6, 8),
      new T.MeshBasicMaterial({ color: 0xff7a4a, transparent: true, opacity: 0.6 }),
    );
    pillar.position.y = 3;
    g.add(pillar);
    g.add(floatLabel(tw.big ? '大塔' : '小塔', '#ffd0b0', 0, 0, 3.4, 0.8));
    g.position.set(tw.x, 0, tw.z);
    omen(g, life);
    tw.mesh = g;
  });
}
function resolveTowers(title, towers) {
  towers.forEach((tw) => strongFlash(circleMesh(tw.x, tw.z, tw.big ? BIG_R : SMALL_R, 0xff7a4a, 0.6)));
  const reasons = [];
  towers.forEach((tw) => {
    const r = tw.big ? BIG_R : SMALL_R;
    const inside = members.filter((m) => dist(m, tw) <= r);
    if (!inside.length) reasons.push(`${where(tw)}的${tw.big ? '大' : '小'}塔沒人踩（應該是 ${tw.owner}）：漏塔會全體受傷＋易傷。`);
    if (tw.big && inside.some((m) => !m.tank))
      reasons.push(`${where(tw)}的大塔有非坦克踩：${inside.filter((m) => !m.tank).map((m) => m.id).join('、')}（大塔只給坦克）。`);
    if (!tw.big && inside.some((m) => m.tank)) reasons.push(`${where(tw)}的小塔有坦克踩：坦克要去大塔。`);
  });
  if (reasons.length) {
    fail(title, reasons);
    return false;
  }
  return true;
}
// 最後一次黃圈不能蓋住塔（蓋住的話塔裡沒有地方可以站）
function puddleOnTower(rec, towers, title) {
  return judge(title, (m) => {
    const s = rec.spots.find((s) => s.id === m.id);
    if (!s) return '';
    const tw = towers.find((tw) => dist(s, tw) < PUDDLE_R);
    return tw ? `${who(m)} 把最後一個黃圈放在${where(tw)}的塔上了：踩塔的人會被炸到，黃圈要放在塔以外的地方。` : '';
  });
}

/* ---------- 步進式圓形 AOE（波狀龍閃） ---------- */
// 第一下在 o，之後往方向 d 每 step 秒前進 gap 公尺，共 n 下，半徑 r；每一下判定
const EXA_R = 6;
function exaflare(title, o, d, n, gap, step, r, startAt, onHit) {
  for (let i = 0; i < n; i++) {
    const c = add(o, d, gap * i);
    const when = startAt + step * i;
    omen(circleMesh(c.x, c.z, r, 0xff6a3a, i === 0 ? 0.35 : 0.07, 0.08), when - t + 0.05);
    at(when, () => {
      if (state !== 'running') return;
      strongFlash(circleMesh(c.x, c.z, r, 0xff6a3a, 0.55));
      judge(title, (m) => (dist(m, c) < r ? `${who(m)} 被步進的圓形 AOE 打到（${where(m)}）：站在兩條路線的夾角裡。` : ''));
      if (onHit) onHit(c);
    });
  }
}

/* ---------- 安全路線：每一次判定都在範圍外、兩次之間走得到 ----------
 * times[k]：第 k 次判定的時間；hazards[k](p)：那時 p 是否危險（已含邊距）
 * start：開始時大約的位置；prefer：最後想靠近的點。回傳每一次判定時要站的位置（找不到回傳 null）。 */
function planPath(times, hazards, start, prefer) {
  const nodes = [];
  for (let x = -18; x <= 18; x++)
    for (let z = -18; z <= 18; z++) if (Math.hypot(x, z) <= WALK_R - 1) nodes.push(P(x, z));
  const n = nodes.length;
  const reach = (dt) => Math.max(0, dt) * SPEED * 0.8;
  const r0 = reach(times[0] - t - 0.6);
  let cost = nodes.map((p) => (dist(p, start) <= r0 && !hazards[0](p) ? dist(p, start) * 0.3 : Infinity));
  const back = [];
  for (let k = 1; k < times.length; k++) {
    const step = reach(times[k] - times[k - 1]);
    const nc = new Array(n).fill(Infinity),
      from = new Array(n).fill(-1);
    const src = [];
    for (let i = 0; i < n; i++) if (cost[i] < Infinity) src.push(i);
    for (let j = 0; j < n; j++) {
      if (hazards[k](nodes[j])) continue;
      const q = nodes[j];
      for (const i of src) {
        const dx = nodes[i].x - q.x,
          dz = nodes[i].z - q.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d <= step && cost[i] + d < nc[j]) {
          nc[j] = cost[i] + d;
          from[j] = i;
        }
      }
    }
    back.push(from);
    cost = nc;
  }
  let best = -1,
    bc = Infinity;
  for (let j = 0; j < n; j++) {
    const c = cost[j] + (prefer ? dist(nodes[j], prefer) * 0.2 : 0);
    if (c < bc) {
      bc = c;
      best = j;
    }
  }
  if (best < 0) return null;
  const path = [best];
  for (let k = back.length - 1; k >= 0; k--) path.unshift(back[k][path[0]]);
  return path.map((i) => nodes[i]);
}
// 照路線走：目前時間之後的下一個判定點
function followPath(times, path, spread = 0.5) {
  setPlan((m) => {
    let k = times.findIndex((tm) => t < tm);
    if (k < 0) k = times.length - 1;
    return add(path[k], dirOf(ROLE_IDS.indexOf(m.id) * 45), spread);
  });
}
// 找離 pref 最近、不在任何危險範圍內的位置
function nearestSafe(pref, hazards) {
  let best = null,
    bd = Infinity;
  for (let x = -18; x <= 18; x += 0.75)
    for (let z = -18; z <= 18; z += 0.75) {
      const p = P(x, z);
      if (Math.hypot(x, z) > WALK_R - 0.6 || hazards.some((h) => h(p))) continue;
      const d = dist(p, pref);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
  return best || pref;
}
