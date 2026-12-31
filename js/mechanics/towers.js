/* =====================================================================
 * 塔與 P2 特殊機制：
 *   護龍共振（踩塔）＋黃圈 ×3
 *   波狀龍閃（第一階段：從場中往四個方向，共 4 輪；第二階段：從場邊推過來，共 3 波）
 *   鎖刃躍動（骰子 1～8 依序撲人＋朝場外的半場）
 *   龍閃炮 ×3（追著點名者掃過場地的光束）＋白光分攤＋龍光擴散
 * ===================================================================== */

/* ---------- 護龍共振（踩塔）＋黃圈 ×3 ----------
 * after：'center' 接第一階段波狀龍閃、'side' 接第二階段波狀龍閃、'weal' 結晶留到龍閃炮 */
const MELEE_IDS = ['MT', 'ST', 'D1', 'D2'];
function towerPhase(next, after) {
  homeBase = 'C';
  bossHome();
  const layout = variant('towerVar', ['NS', 'EW']);
  const towers = towerLayout(layout, after !== 'weal' && rand(2) === 1); // 接龍閃炮的那次只用影片出現的（非鏡像）配置
  drawTowers(towers, 11.2);
  const myTower = (m) => towers.find((tw) => tw.owner === m.id);
  // 遠程與治療第三個黃圈的位置：場邊、離每座塔 7 公尺以上，而且離自己的塔最近
  const ids = ROLE_IDS;
  const edge = {};
  const used = [];
  ['D3', 'D4', 'H1', 'H2'].forEach((id) => {
    const m = byId(id),
      tw = myTower(m);
    let best = null,
      bs = Infinity;
    for (let a = 0; a < 360; a += 5)
      for (const r of [18.4, 17]) {
        const p = posAt(a, r);
        const near = Math.min(...towers.map((q) => dist(p, q)));
        if (near < 6.6) continue;
        const sc = (tw ? dist(p, tw) : angDiff(a, id === 'H1' ? 270 : 90) * 0.1) + used.filter((q) => dist(p, q) < 7).length * 4;
        if (sc < bs) {
          bs = sc;
          best = p;
        }
      }
    edge[id] = best || posAt(id === 'H1' ? 270 : 90, 18);
    used.push(edge[id]);
  });
  const midAng = (m) => angOfPt(myTower(m) || edge[m.id]);
  setCast('護龍共振', `大塔在${layout === 'NS' ? '北／南' : '西／東'}（坦克）＋4 座小塔（D1～D4）＋腳下黃圈 ×3`, 11);
  advice = '全員先在場中放第 1 個黃圈。近戰：中 → 外 → 中；遠程與治療：中 → 外 → 場邊。最後一個黃圈不能蓋到塔。';
  let phase = 0,
    rec3 = null;
  const healSafe = {},
    t0 = t;
  setPlan((m) => {
    if (phase === 0) return posAt(ids.indexOf(m.id) * 45, 0.8);
    if (phase === 1) return posAt(midAng(m), 9);
    if (phase === 2) {
      if (!MELEE_IDS.includes(m.id)) return edge[m.id];
      return posAt(t < t0 + 6.05 ? midAng(m) : ids.indexOf(m.id) * 45, t < t0 + 6.05 ? 9 : 0.8); // 第 1 個圈炸完才回場中
    }
    const tw = myTower(m);
    return tw ? P(tw.x, tw.z) : healSafe[m.id];
  });
  puddles(t0 + 3, 3, '黃圈（第 1 次）');
  at(t0 + 3.05, () => (phase = 1));
  puddles(t0 + 5.5, 3, '黃圈（第 2 次）');
  at(t0 + 5.55, () => (phase = 2));
  rec3 = puddles(t0 + 8, 2.98, '黃圈（第 3 次）');
  at(t0 + 8.05, () => {
    if (state !== 'running') return;
    if (!puddleOnTower(rec3, towers, '黃圈蓋到塔')) return;
    ['H1', 'H2'].forEach((id) => {
      const m = byId(id);
      healSafe[id] = nearestSafe(m, [
        (p) => rec3.spots.some((q) => dist(p, q) < PUDDLE_R + 0.8),
        (p) => towers.some((tw) => dist(p, tw) < (tw.big ? BIG_R : SMALL_R) + 0.5),
      ]);
    });
  });
  // 第 2 個圈 8.5 秒才炸，炸完才能穿過去踩塔
  at(t0 + 8.55, () => {
    phase = 3;
    advice = '黃圈放完了：坦克進大塔、D1～D4 進自己的小塔，治療離開自己的黃圈。';
  });
  animDoubleSlam(t0 + 11);
  at(t0 + 11, () => {
    if (state !== 'running') return;
    if (!resolveTowers('護龍共振', towers)) return;
    if (after === 'center') waveCenter(towers, next);
    else if (after === 'side') waveSide(towers, next);
    else {
      pendingCrystals = makeCrystals(towers, 80); // 結晶留到龍閃炮
      next();
    }
  });
}

/* ---------- 結晶：塔判定後留在原地，被範圍碰到就爆炸（大塔 12 公尺、小塔 6 公尺） ---------- */
const CRY_BIG = 12,
  CRY_SMALL = 6;
let pendingCrystals = null;
function makeCrystals(towers, life) {
  return towers.map((tw) => {
    const r = tw.big ? CRY_BIG : CRY_SMALL;
    const g = new T.Group();
    const c = new T.Mesh(
      new T.OctahedronGeometry(tw.big ? 1.3 : 0.7),
      new T.MeshStandardMaterial({ color: 0xe8f4ff, emissive: 0x6aa8ff, emissiveIntensity: 0.6 }),
    );
    c.position.y = 1;
    g.add(c, ringMesh(0, 0, r - 0.12, r, 0xbfdfff, 0.45, 0.075));
    g.position.set(tw.x, 0, tw.z);
    omen(g, life);
    return { x: tw.x, z: tw.z, big: tw.big, r, mesh: g };
  });
}
function boomCrystal(cr) {
  if (state !== 'running' || cr.done) return;
  cr.done = true;
  removeFx(cr.mesh);
  strongFlash(circleMesh(cr.x, cr.z, cr.r, 0x9fd0ff, 0.55));
  judge('結晶爆炸', (m) =>
    dist(m, cr) < cr.r
      ? `${who(m)} 被${where(cr)}的${cr.big ? '大' : '小'}結晶炸到：${cr.big ? '大' : '小'}結晶的爆炸半徑是 ${cr.r} 公尺，要離遠一點。`
      : '',
  );
}

/* 結晶連鎖（照影片逐格核對）：步進的圓碰到後 1.7 秒爆炸；被別的結晶炸到則再過 1.2 秒爆炸。
 * 小結晶離大結晶約 11～12 公尺，所以多半是大結晶先爆，再把旁邊的小結晶引爆。
 * hits：每一下圓形的 { at, c }。回傳照時間排好的 { at, cr } */
const CRY_BY_EXA = 1.7,
  CRY_BY_CRY = 1.2,
  CRY_BODY = 0.7; // 結晶本身的半徑
function crystalChain(crystals, hits) {
  const when = new Map();
  crystals.forEach((cr) => {
    const h = hits.filter((e) => dist(e.c, cr) < EXA_R).map((e) => e.at);
    when.set(cr, h.length ? Math.min(...h) + CRY_BY_EXA : Infinity);
  });
  const out = [],
    left = new Set(crystals);
  while (left.size) {
    const cr = [...left].sort((p, q) => when.get(p) - when.get(q))[0];
    left.delete(cr);
    const tm = when.get(cr);
    if (tm === Infinity) break; // 沒有被任何東西碰到
    out.push({ at: tm, cr });
    left.forEach((o) => {
      if (dist(o, cr) < cr.r + CRY_BODY) when.set(o, Math.min(when.get(o), tm + CRY_BY_CRY));
    });
  }
  return out;
}
// 排程爆炸；爆炸前 0.8 秒亮出範圍
function crystalBooms(booms) {
  booms.forEach(({ at: tm, cr }) => {
    at(Math.max(t, tm - 0.8), () => state === 'running' && omen(circleMesh(cr.x, cr.z, cr.r, 0xffb347, 0.25), 0.85));
    at(tm, () => boomCrystal(cr));
  });
}
// 把圓形和結晶爆炸排成同一條時間軸，算出安全路線（planPath 用）
function safeRoute(hits, booms, start, prefer, margins = [1, 0.7]) {
  const ev = [...hits.map((e) => ({ at: e.at, c: e.c, r: EXA_R })), ...booms.map((b) => ({ at: b.at, c: b.cr, r: b.cr.r }))];
  const times = [...new Set(ev.map((e) => +e.at.toFixed(2)))].sort((p, q) => p - q);
  for (const mg of margins) {
    const haz = times.map((tm) => {
      const now = ev.filter((e) => Math.abs(e.at - tm) < 0.02);
      return (p) => now.some((e) => dist(p, e.c) < e.r + mg);
    });
    const path = planPath(times, haz, start, prefer);
    if (path) return { times, path };
  }
  return null;
}

/* ---------- 波狀龍閃（第一階段）：從場中往四個方向，十字 → 斜角 → 十字 → 斜角 ----------
 * 每個方向 3 下（離場中 6、14、22）。第一輪會引爆結晶（大的先爆，再引爆小的）；第 3、4 輪同時有龍光擴散（隨機四人）。 */
const WAVE_AT = [5, 12, 20.1, 28.2];
function waveCenter(towers, next) {
  homeBase = 'C';
  bossHome();
  const crystals = makeCrystals(towers, 14);
  const t1 = t;
  setCast('波狀龍閃', '圓形從場中往四個方向推出去：＋ → × → ＋ → ×；大結晶先爆，再引爆小結晶', 5);
  advice = '第 1 輪：站在兩條路線的夾角、離大結晶 12 公尺以上；大結晶爆完就走過去，避開旁邊接著爆的小結晶。';
  const hits = [];
  [0, 90, 180, 270].forEach((a) => [6, 14, 22].forEach((r, n) => hits.push({ at: t1 + WAVE_AT[0] + 1.1 * n, c: posAt(a, r) })));
  const booms = crystalChain(crystals, hits);
  crystalBooms(booms);
  const boomEnd = booms.length ? booms[booms.length - 1].at : t1 + 9;
  // 四個夾角各算一條路線，兩組選不同的夾角，讓走最遠的人路程最短
  const routes = [315, 45, 135, 225]
    .map((a) => ({ a, r: safeRoute(hits, booms, posAt(a, 16), posAt(a + 45, 11)) }))
    .filter((c) => c.r);
  window.__waveNoPath = routes.length < 2;
  if (!routes.length) return next();
  const far = (g, c) => Math.max(...members.filter((m) => m.grp === g).map((m) => dist(m, c.r.path[0])));
  let base = null,
    bestFar = Infinity;
  routes.forEach((cM) =>
    routes.forEach((cS) => {
      if (cM === cS && routes.length > 1) return;
      const f = Math.max(far('M', cM), far('S', cS)) + (angDiff(cM.a, cS.a) < 100 ? 1 : 0);
      if (f < bestFar) {
        bestFar = f;
        base = { M: cM, S: cS };
      }
    }),
  );
  let round = 0,
    marked = [];
  const gapOf = new Map(); // 被點名的人 → 要去的夾角
  setPlan((m) => {
    const b = base[m.grp];
    const jit = dirOf(ROLE_IDS.indexOf(m.id) * 90);
    if (round === 0) {
      let n = b.r.times.findIndex((tm) => t < tm);
      if (n < 0) n = b.r.times.length - 1;
      return add(b.r.path[n], jit, 0.35);
    }
    // 之後每一輪轉 45 度；龍光擴散時，被點名的四人各去一個夾角的場邊，其他人留在夾角內側
    if (gapOf.has(m)) return posAt(gapOf.get(m), 18.3);
    return add(posAt(b.a + 45 * round, marked.length ? 10.3 : 11), jit, marked.length ? 0.35 : 0.6);
  });
  WAVE_AT.forEach((w, i) => {
    animDoubleSlam(t1 + w, i ? 0.7 : 1);
    const off = i % 2 ? 45 : 0;
    at(t1 + Math.max(0, w - 5), () => {
      if (state !== 'running') return;
      if (i) setCast('波狀龍閃', `第 ${i + 1} 輪：${off ? '斜角方向 ×' : '十字方向 ＋'}${i > 1 ? '＋龍光擴散（點名四人）' : ''}`, 5);
      [0, 90, 180, 270].forEach((a) => {
        const d = dirOf(a + off);
        exaflare('波狀龍閃', posAt(a + off, 6), d, 3, 8, 1.1, EXA_R, t1 + w);
      });
    });
    if (i > 1)
      at(t1 + w - 5, () => {
        if (state !== 'running') return;
        marked = shuffle(members).slice(0, 4);
        // 四個夾角分給四個人，讓走最遠的人路程最短
        const gaps = [0, 90, 180, 270].map((a) => a + 45 - off);
        let bestD = Infinity,
          bestG = gaps;
        const tryAll = (left, got) => {
          if (!left.length) {
            const d = Math.max(...got.map((a, n) => dist(marked[n], posAt(a, 18.3))));
            if (d < bestD) {
              bestD = d;
              bestG = got;
            }
            return;
          }
          left.forEach((a) => tryAll(left.filter((x) => x !== a), [...got, a]));
        };
        tryAll(gaps, []);
        gapOf.clear();
        marked.forEach((m, n) => gapOf.set(m, bestG[n]));
        marked.forEach((m) => setTag(m, '擴散', '#ffb07a'));
        spreadOmens(5, marked);
        advice = gapOf.has(player)
          ? `你被點名龍光擴散：去${where(posAt(gapOf.get(player), 18))}夾角的場邊，和其他人隔 ${SPREAD_R} 公尺以上。`
          : `${marked.map((m) => m.id).join('、')} 被點名龍光擴散，各站一個夾角的場邊；你站在夾角內側，離他們 ${SPREAD_R} 公尺以上。`;
      });
    at(i ? t1 + w + 2.3 : Math.max(t1 + w + 2.3, boomEnd + 0.05), () => {
      if (i < 3 && state === 'running') {
        marked = [];
        gapOf.clear();
        round = i + 1;
        if (i < 1) advice = '每一輪轉 45 度：走到剛炸完的路線上（離場中約 11 公尺）。';
      }
    });
    if (i > 1)
      at(t1 + w, () => {
        if (state !== 'running') return;
        marked.forEach((m) => setTag(m, ''));
        resolveSpread('龍光擴散', marked);
      });
  });
  at(t1 + 30.6, () => state === 'running' && next());
}

/* ---------- 波狀龍閃（第二階段）：從場邊推過來，3 波、每波 2 條、每條 6 下 ----------
 * 圓碰到結晶就會引爆（規則同第一階段）。解法「三穿一」：先站第 3 波的路線裡、離前兩波會引爆的結晶遠一點，前面打完再走到已經炸完的空地。 */
function waveSide(towers, next) {
  homeBase = 'C';
  bossHome();
  const crystals = makeCrystals(towers, 24);
  const t1 = t;
  const from = variant('exaVar', ['E', 'W']);
  const a0 = from === 'E' ? 90 : 270;
  const S = dirOf(a0),
    D = dirOf(a0 + 180);
  const build = (mir) => {
    const ev = [];
    const waves = [
      [-12, 12],
      [-20, -4],
      [4, 20],
    ];
    waves.forEach((zs, w) =>
      zs.forEach((z) => {
        for (let k = 0; k < 6; k++) {
          const c = P(S.x * 20 + D.x * 8 * k, z * mir);
          ev.push({ at: t1 + 8 + 3 * w + 1.1 * k, c, r: EXA_R, w, k });
        }
      }),
    );
    const booms = crystalChain(crystals, ev);
    const route = safeRoute(ev, booms, P(0, 0), P(0, 0));
    return route && { ev, booms, ...route };
  };
  const m0 = pick([1, -1]);
  const sol = build(m0) || build(-m0);
  window.__exaNoPath = !sol;
  if (!sol) return next();
  setCast('波狀龍閃', `圓形從${from === 'E' ? '東' : '西'}側場邊推過來，共 3 波；碰到結晶就爆炸`, 8);
  advice = '三穿一：先站在第 3 波的路線裡、離會先爆的結晶遠一點；前兩波打完，馬上走到已經炸完的空地。';
  followPath(sol.times, sol.path, 0.3);
  animRoar(t1 + 3);
  at(t1 + 3, () => state === 'running' && screenFlash()); // 咆哮：全體傷害
  animDoubleSlam(t1 + 8);
  // 起點的箭頭與編號
  sol.ev
    .filter((e) => e.k === 0)
    .forEach((e) => {
      omen(circleMesh(e.c.x, e.c.z, EXA_R, 0xff6a3a, 0.3), e.at - t);
      omen(floatLabel(String(e.w + 1), '#ffd0b0', S.x * 17.5, Math.max(-17, Math.min(17, e.c.z)) * 0.8, 1.5, 1.5), e.at - t);
    });
  crystalBooms(sol.booms);
  sol.ev.forEach((e) => {
    if (e.k) at(e.at - 1.1, () => state === 'running' && omen(circleMesh(e.c.x, e.c.z, EXA_R, 0xff6a3a, 0.22), 1.15));
    at(e.at, () => {
      if (state !== 'running') return;
      strongFlash(circleMesh(e.c.x, e.c.z, EXA_R, 0xff6a3a, 0.5));
      judge('波狀龍閃', (m) =>
        dist(m, e.c) < EXA_R ? `${who(m)} 被第 ${e.w + 1} 波的圓打到（${where(m)}）：前兩波打完再穿過去，第 3 波推過來前離開它的路線。` : '',
      );
    });
  });
  at(sol.times[sol.times.length - 1] + 0.8, () => {
    if (state !== 'running') return;
    crystals.forEach((c) => c.mesh.parent && removeFx(c.mesh));
    next();
  });
}

/* ---------- 鎖刃躍動：骰子 1～8 ----------
 * 一開始看哪隻手較高決定順／逆時針。每 3 秒撲一人；撲完 2 秒後打「以落點為準、朝場外」的半場，場中永遠安全。
 * 半場的邊界剛好通過上一個點和這一個點，所以下一位要用同一個點的人（4、5～8 號）要等它打完才能過去。 */
function clamorousChase(next) {
  homeBase = 'N';
  placeBoss(0, -18, 180);
  const arm = variant('chaseVar', ['L', 'R']);
  setArmUp(arm);
  const cw = arm === 'L';
  const order = cw ? ['B', 'C', 'D', 'A'] : ['D', 'C', 'B', 'A'];
  const SP = { A: P(0, -18), B: P(18, 0), C: P(0, 18), D: P(-18, 0) };
  const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8]);
  const numOf = {};
  members.forEach((m, i) => {
    numOf[m.id] = nums[i];
    setTag(m, String(nums[i]), '#ffe08a');
  });
  const spotOf = (k) => SP[order[(k - 1) % 4]];
  setCast(
    '鎖刃躍動',
    `王${cw ? '左' : '右'}手較高 → ${cw ? '順' : '逆'}時針：1/5 在 ${order[0]}、2/6 在 C、3/7 在 ${order[2]}、4/8 在 A`,
    8.3,
  );
  const me = numOf[player.id];
  advice = `你是 ${me} 號（${order[(me - 1) % 4]} 點）：${
    me > 3 ? `等 ${me - 3} 號那一次的半場打完再過去` : '一開始就可以過去'
  }；被撲完馬上往場中跑。沒輪到的人都待在場中。`;
  const t0 = t,
    GAP = 3,
    CLEAVE = 2;
  const T_ = (k) => t0 + 8.3 + GAP * (k - 1); // 第 k 次撲擊
  const jit = (m) => posAt(ROLE_IDS.indexOf(m.id) * 45, 1.1);
  setPlan((m) => {
    const k = numOf[m.id];
    const go = k <= 3 ? t0 : T_(k - 3) + CLEAVE + 0.1;
    return t >= go && t < T_(k) ? spotOf(k) : jit(m);
  });
  let prev = P(0, -18);
  for (let k = 1; k <= 8; k++) {
    const tg = members.find((m) => numOf[m.id] === k);
    let hitAt, n, w;
    at(T_(k) - 0.4, () => {
      if (state !== 'running') return;
      hitAt = { x: tg.x, z: tg.z };
      omen(circleMesh(hitAt.x, hitAt.z, 6, 0xff5a3a, 0.3), 0.45);
      dashBoss(hitAt.x, hitAt.z, 0.4, undefined, 5, false);
      animSlam(arm, T_(k) + CLEAVE);
    });
    at(T_(k), () => {
      if (state !== 'running') return;
      strongFlash(circleMesh(hitAt.x, hitAt.z, 6, 0xff5a3a, 0.55));
      setTag(tg, '');
      const ok = judge(`鎖刃躍動（${k} 號）`, (m) =>
        m !== tg && dist(m, hitAt) < 6 ? `${who(m)} 離 ${k} 號太近，被撲擊的範圍（半徑 6）打到：沒輪到的人待在場中。` : '',
      );
      if (!ok) return;
      giveVuln(tg, 9);
      n = dirOf(faceTo(prev, hitAt) + (cw ? -90 : 90)); // 撲擊方向的左手側（逆時針時是右手側）
      prev = hitAt;
      w = omen(halfMesh(hitAt, n, 0, 0xff5a3a, 0.3), CLEAVE + 0.05);
      if (k < 8) setCast('鎖刃躍動', `下一個 ${k + 1} 號（${order[k % 4]} 點）；剛撲完的位置朝場外的半場要爆`, GAP);
    });
    at(T_(k) + CLEAVE, () => {
      if (state !== 'running') return;
      if (w) removeFx(w);
      strongFlash(halfMesh(hitAt, n, 0, 0xff5a3a, 0.5));
      const ok = judge(`鎖刃躍動（${k} 號後的半場）`, (m) =>
        inHalf(m, hitAt, n, -0.5)
          ? m === tg
            ? `${who(m)} 被撲完沒有離開：王會打朝場外的半場，被撲完要馬上往場中跑（身上有易傷，會直接倒地）。`
            : dist(hitAt, spotOf(k)) > 5
              ? `${who(m)} 被半場打到：${who(tg)}（${k} 號）沒有去 ${order[(k - 1) % 4]} 點，半場掃到了場中。`
            : `${who(m)} 太早去場邊點（${where(m)}）：上一個半場會掃到這裡，等它打完再過去。`
          : '',
      );
      if (ok && k === 8) {
        setArmUp(null);
        next();
      }
    });
  }
}

/* ---------- 龍閃炮 ×3 ----------
 * 被點名的人在王旁邊的場邊引導，光束鎖定後回到人群；光束會追著點名者慢慢掃過場地約 7 秒，掃到的結晶會爆炸。
 * 順序：東引導（掃向西）→ 西引導（掃向東，途中白光分攤）→ 東引導 → 最後全員龍光擴散。 */
const BEAM_HW = 3,
  BEAM_TURN = 15.5; // 光束每秒轉幾度
const WEAL_BAIT = { E: P(8.5, -16), W: P(-8.5, -16) };
const WEAL_WAIT = P(-8.6, -16.7);
const WEAL_STACK = { M: P(8.4, -16.5), S: P(16.4, -10.9) };
const WEAL_SPREAD = {
  MT: P(-0.9, -18.9),
  D1: P(-9.3, -16.5),
  D2: P(6.7, -17),
  ST: P(-0.8, -11.2),
  H1: P(-10.6, -7.4),
  H2: P(9.3, -9.3),
  D3: P(-17.9, -1.4),
  D4: P(-8.1, 2.2),
};
function wyvernsWeal(next) {
  homeBase = 'N';
  placeBoss(0, -18, 180);
  setArmUp(null);
  const o = P(0, -18);
  const crystals = pendingCrystals || makeCrystals(towerLayout(variant('towerVar', ['NS', 'EW']), false), 80);
  pendingCrystals = null;
  const tgs = shuffle(['MT', 'ST', 'D1', 'D2', 'D3', 'D4']).slice(0, 3).map(byId);
  const SHOTS = [
    { side: 'E', mark: 0, lock: 8.1, a: 10, b: 16.8 },
    { side: 'W', mark: 11, lock: 17.7, a: 19.6, b: 26.4 },
    { side: 'E', mark: 20.5, lock: 27.3, a: 29.2, b: 35.9 },
  ];
  const t0 = t;
  const h1 = byId('H1'),
    h2 = byId('H2');
  const names = { E: '東', W: '西' };
  // 等待位置：預設站位離剩下的結晶太近時，沿著同一側的場邊挪開（不能進到光束會掃到的角度）
  const clear = (pref, side, not) =>
    nearestSafe(pref, [
      (p) => crystals.some((c) => !c.done && dist(p, c) < c.r + 1.1),
      (p) => {
        const a = angOfPt(p, o);
        return side === 'W' ? a < 232 || a > 282 : a < 78 || a > 128;
      },
      (p) => dist(p, o) < 7 || (not && dist(p, not) < 8.8),
    ]);
  const jit = (m) => dirOf(ROLE_IDS.indexOf(m.id) * 45);
  const plan = { W: clear(WEAL_WAIT, 'W'), M: WEAL_STACK.M, S: WEAL_STACK.S };
  let ph = 0; // 0 第一發（西邊等）、1 第二發（東邊分攤）、2 第三發（西邊等）、3 分散
  let baiting = tgs[0],
    gathered = false; // 分攤後全員先靠到王旁邊，等光束結束就能直接跑去西側
  setPlan((m) => {
    if (ph === 3) return WEAL_SPREAD[m.id];
    if (m === baiting) return WEAL_BAIT[gathered ? 'E' : SHOTS[ph].side];
    if (ph === 1) return add(m.grp === 'M' || gathered ? plan.M : plan.S, jit(m), 0.7);
    return add(plan.W, jit(m), 0.7);
  });
  setCast('龍閃炮', `點名 ${tgs[0].id}：追著他掃過場地的光束 ×3（東 → 西 → 東），結晶會被引爆`, 8.1);
  advice = `第 1 發 ${tgs[0].id}：去王的東側場邊引導，光束鎖定後馬上回到西側人群。其他人在王的西側場邊等。`;
  SHOTS.forEach((sh, i) => {
    const tg = tgs[i];
    at(t0 + sh.mark, () => {
      if (state !== 'running') return;
      setTag(tg, '龍閃炮', '#ff9a7a');
      if (!i) return;
      setCast('龍閃炮', `第 ${i + 1} 發點名 ${tg.id}：在${names[sh.side]}側引導${i === 1 ? '，途中白光分攤' : ''}`, sh.lock - sh.mark);
      advice =
        i === 1
          ? `第 2 發 ${tg.id}：等第 1 發打完在西側引導；其他人馬上跑到王的東側分兩組分攤（MT 組靠王、ST 組靠外）。`
          : `第 3 發 ${tg.id}：留在東側引導；其他人等第 2 發打完回到西側。`;
    });
    if (i)
      at(t0 + SHOTS[i - 1].b, () => {
        ph = i;
        baiting = tg;
        if (i === 2) plan.W = clear(WEAL_WAIT, 'W');
        else {
          plan.M = clear(WEAL_STACK.M, 'E');
          plan.S = clear(WEAL_STACK.S, 'E', plan.M);
        }
      });
    let ang = 0,
      mesh,
      nextHit = 0;
    at(t0 + sh.lock, () => {
      if (state !== 'running') return;
      ang = faceTo(o, tg);
      mesh = omen(lineMesh(o, dirOf(ang), 45, BEAM_HW, 0xff9a5a, 0.25), sh.b - sh.lock + 0.05);
      baiting = null;
      placeBoss(o.x, o.z, ang);
    });
    at(t0 + sh.a, () => {
      if (state !== 'running') return;
      mesh.children[0].material.opacity = 0.6;
      animAim(true);
      let last = t;
      tick(() => {
        if (state !== 'running' || t >= t0 + sh.b) {
          if (state === 'running') setTag(tg, '');
          animAim(false);
          return true;
        }
        const dt = t - last;
        last = t;
        let df = ((faceTo(o, tg) - ang + 540) % 360) - 180;
        // 點名者跑到王的正對面時，光束一定從場內那一側掃過去
        if (Math.abs(df) > 120) df = sh.side === 'E' ? Math.abs(df) : -Math.abs(df);
        ang += Math.sign(df) * Math.min(Math.abs(df), BEAM_TURN * dt);
        const d = dirOf(ang);
        mesh.rotation.y = Math.atan2(d.x, d.z);
        placeBoss(o.x, o.z, ang);
        crystals.forEach((c) => {
          if (c.done || c.lit || !inLine(c, o, d, 60, BEAM_HW + 0.6)) return;
          c.lit = true;
          omen(circleMesh(c.x, c.z, c.r, 0x9fd0ff, 0.28), 0.6);
          at(t + 0.6, () => boomCrystal(c));
        });
        if (t >= nextHit) {
          nextHit = t + 0.4;
          judge(`龍閃炮（第 ${i + 1} 發）`, (m) =>
            inLine(m, o, d, 60, BEAM_HW)
              ? m === tg
                ? `${who(m)} 被自己引導的光束掃到：光束鎖定後要馬上回到${sh.side === 'E' ? '西' : '東'}側人群，不要停在場中。`
                : `${who(m)} 被龍閃炮掃到（${where(m)}）：這一發從${names[sh.side]}側掃過來，要待在王的另一側場邊。`
              : '',
          );
        }
        return false;
      });
    });
  });
  at(t0 + 17, () => {
    if (state !== 'running') return;
    stackMark(h1, '#fff6c8', '白光');
    stackMark(h2, '#fff6c8', '白光');
  });
  at(t0 + 25.1, () => state === 'running' && resolveStacks('白光（分攤）', [h1, h2], 4) && ((gathered = true), (baiting = tgs[2])));
  at(t0 + 34.4, () => {
    if (state !== 'running') return;
    spreadOmens(5.05);
    setCast('龍光擴散', `全員點名：光束結束後散開，每人隔 ${SPREAD_R} 公尺以上`, 5);
  });
  at(t0 + 35.95, () => {
    if (state !== 'running') return;
    ph = 3;
    advice = '光束結束：馬上散開到自己的位置。';
  });
  at(t0 + 39.4, () => {
    if (state !== 'running') return;
    if (!resolveSpread('龍光擴散')) return;
    crystals.forEach((c) => c.mesh.parent && removeFx(c.mesh));
    next();
  });
}
