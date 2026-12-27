/* =====================================================================
 * 王的動畫：舉手、敲下、衝鋒撲跳、蹲低蓄力、咆哮、甩尾、迴旋、瞄準、
 * 塵土與鏡頭震動。
 * 只動「看得到的那一層」（bossParts 裡的各部位），不改王的判定位置與機制時間。
 * 動作排在遊戲時間 t 上，失敗時會停在當下的姿勢。
 * ===================================================================== */

const bossAnim = {
  clock: 0, // 不受勝敗影響的時間（呼吸、塵土用）
  clips: [],
  dust: [],
  shake: 0,
  yawOff: 0,
  hop: null,
  // 持續姿勢：機制設定目標值，畫面平滑追過去
  target: { raiseL: 0, raiseR: 0, tlift: 0, tswing: 0, aim: 0 },
  cur: { raiseL: 0, raiseR: 0, tlift: 0, tswing: 0, aim: 0 },
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => clamp01(v) * clamp01(v) * (3 - 2 * clamp01(v)); // 慢起慢停
const easeIn = (v) => clamp01(v) ** 2; // 越來越快（往下砸）
const easeOut = (v) => 1 - (1 - clamp01(v)) ** 2;
const mixv = (a, b, k) => a + (b - a) * k;
const wrapAng = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* ---------- 對外：姿勢 ---------- */
function setArmUp(side) {
  [
    ['L', bossParts.armL],
    ['R', bossParts.armR],
  ].forEach(([k, a]) => {
    const up = k === side;
    bossAnim.target['raise' + k] = up ? 2.0 : 0;
    a.mats.forEach((m) => {
      m.emissive.setHex(up ? 0xff6a2a : 0);
      m.emissiveIntensity = 0.3;
    });
  });
}
function setTail(lift, swing) {
  bossAnim.target.tlift = lift;
  bossAnim.target.tswing = swing;
}
function animAim(on) {
  bossAnim.target.aim = on ? 1 : 0;
}
function animReset() {
  bossAnim.clips = [];
  bossAnim.dust.forEach((d) => scene.remove(d.obj));
  bossAnim.dust = [];
  bossAnim.shake = 0;
  bossAnim.yawOff = 0;
  bossAnim.hop = null;
  Object.keys(bossAnim.target).forEach((k) => (bossAnim.target[k] = bossAnim.cur[k] = 0));
}

/* ---------- 塵土與震動 ---------- */
function animShake(amp) {
  bossAnim.shake = Math.max(bossAnim.shake, amp);
}
const dustRingGeo = new T.RingGeometry(0.78, 1, 48).rotateX(-Math.PI / 2);
const debrisGeo = new T.TetrahedronGeometry(0.28);
const debrisMat = new T.MeshStandardMaterial({ color: 0x6a5a52, flatShading: true });
// 落地／敲擊：一圈塵土加幾顆飛起的碎石（刻意做得灰白、很短，不會和機制範圍混淆）
function animDust(x, z, r = 4, debris = 8) {
  const ring = new T.Mesh(
    dustRingGeo,
    new T.MeshBasicMaterial({ color: 0xd8cdbf, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  ring.position.set(x, 0.14, z);
  ring.renderOrder = 4;
  scene.add(ring);
  bossAnim.dust.push({ obj: ring, born: bossAnim.clock, life: 0.45, r });
  for (let i = 0; i < debris; i++) {
    const m = new T.Mesh(debrisGeo, debrisMat);
    const a = Math.random() * Math.PI * 2;
    m.position.set(x, 0.3, z);
    scene.add(m);
    bossAnim.dust.push({
      obj: m,
      born: bossAnim.clock,
      life: 0.6,
      v: [Math.cos(a) * r * (0.6 + Math.random()), 5 + Math.random() * 5, Math.sin(a) * r * (0.6 + Math.random())],
      x,
      z,
    });
  }
}
// 王的左右手掌在場地上的位置
function handPos(side) {
  return local(4.6, side === 'R' ? 5 : -5);
}
function slamFx(side, power = 1) {
  const p = handPos(side);
  animDust(p.x, p.z, 4.5 * power);
  animShake(0.45 * power);
}

/* ---------- 動作片段 ----------
 * clip(開始時間, 長度, fn(經過秒數, 輸出))；輸出的欄位：
 *   加在姿勢上：y z yaw pitch squash hx hy fwdL fwdR swpL swpR upL upR whipL whipR tlen
 *   蓋過姿勢（[值, 權重]）：raiseL raiseR tlift */
function clip(start, dur, fn) {
  bossAnim.clips.push({ start, dur, fn });
}
const once = (fn) => {
  let done = false;
  return () => {
    if (!done) fn();
    done = true;
  };
};
const bump = (o, k, v) => (o[k] = (o[k] || 0) + v);

// 舉著的手在 when 這一刻砸到地上
function animSlam(side, when) {
  const SWING = 0.18,
    HOLD = 0.3,
    BACK = 0.4;
  const hit = once(() => slamFx(side));
  clip(when - SWING, SWING + HOLD + BACK, (s, o) => {
    const e = easeIn(s / SWING),
      r = ease((s - SWING - HOLD) / BACK),
      w = 1 - r;
    o['raise' + side] = [mixv(2.0, -0.16, e), w];
    bump(o, 'fwd' + side, 0.4 * e * w);
    bump(o, 'whip' + side, 1.9 * e * w);
    bump(o, 'pitch', 0.09 * e * w);
    if (s >= SWING) hit();
  });
}

// 雙手高舉、身體立起，在 when 砸下
function animDoubleSlam(when, big = 1) {
  const UP = 0.9,
    SWING = 0.16,
    HOLD = 0.25,
    BACK = 0.4;
  const hit = once(() => {
    slamFx('L', big);
    slamFx('R', big);
  });
  clip(when - UP, UP + HOLD + BACK, (s, o) => {
    const up = easeOut(s / (UP - SWING - 0.1)),
      e = easeIn((s - (UP - SWING)) / SWING),
      w = 1 - ease((s - UP - HOLD) / BACK);
    const raise = mixv(2.3 * big * up, -0.16, e);
    o.raiseL = o.raiseR = [raise, w * ease(s / 0.2)];
    bump(o, 'pitch', mixv(-0.24 * big * up, 0.11 * big, e) * w);
    bump(o, 'hx', mixv(-0.25 * up, 0.2, e) * w);
    ['L', 'R'].forEach((k) => {
      bump(o, 'up' + k, 0.8 * big * up * (1 - e) * w);
      bump(o, 'whip' + k, 1.3 * e * w);
      bump(o, 'fwd' + k, 0.35 * e * w);
    });
    if (s >= UP) hit();
  });
}

// 咆哮：先吸氣壓低，在 when 抬頭立身大吼
function animRoar(when) {
  const hit = once(() => {
    animDust(bPos().x, bPos().z, 11, 0);
    animShake(0.6);
  });
  clip(when - 0.9, 2.3, (s, o) => {
    const inhale = ease(s / 0.6) * (1 - ease((s - 0.7) / 0.2)),
      burst = easeOut((s - 0.75) / 0.2) * (1 - ease((s - 1.8) / 0.5));
    bump(o, 'pitch', 0.07 * inhale - 0.26 * burst);
    bump(o, 'hx', 0.3 * inhale - 0.62 * burst);
    bump(o, 'hy', Math.sin(s * 42) * 0.07 * burst);
    bump(o, 'squash', 0.07 * inhale);
    bump(o, 'fwdL', -0.2 * burst);
    bump(o, 'fwdR', -0.2 * burst);
    bump(o, 'upL', 0.6 * burst);
    bump(o, 'upR', 0.6 * burst);
    if (burst > 0.5) {
      hit();
      animShake(0.16);
    }
  });
}

// 蹲低蓄力（衝鋒前），在 when 起跳
function animCrouch(when, len = 0.7) {
  clip(when - len, len, (s, o) => {
    const k = ease(s / (len * 0.8));
    bump(o, 'squash', 0.16 * k);
    bump(o, 'pitch', 0.12 * k);
    bump(o, 'z', -1.1 * k);
    bump(o, 'hx', 0.22 * k);
    ['L', 'R'].forEach((a) => {
      bump(o, 'fwd' + a, -0.3 * k);
      bump(o, 'whip' + a, -0.35 * k);
    });
  });
}

// 撲跳：dur 秒飛到定點，落地震一下。arms=false 時不動手臂舉起的訊號
function animLeap(dur, height, arms = true) {
  const land = once(() => {
    animDust(bPos().x, bPos().z, 8, 14);
    animShake(0.6);
  });
  clip(t, dur + 0.45, (s, o) => {
    const k = clamp01(s / dur),
      air = Math.sin(Math.PI * k),
      after = s > dur ? 1 - ease((s - dur) / 0.45) : 0;
    bump(o, 'y', height * air);
    bump(o, 'pitch', -0.22 * Math.sin(Math.PI * 2 * k) + 0.1 * after);
    bump(o, 'squash', 0.2 * after);
    ['L', 'R'].forEach((a) => {
      if (arms) bump(o, 'raise' + a + 'Add', 0.75 * air);
      bump(o, 'whip' + a, -0.45 * air);
      bump(o, 'up' + a, 0.45 * air);
    });
    bump(o, 'tlen', 0.12 * air);
    if (s >= dur) land();
  });
}

// 甩尾突刺：往前探身，在 when 把尾巴往後刺下去
function animTailStab(when) {
  const hit = once(() => {
    const p = local(-13, 0);
    animDust(p.x, p.z, 4.5, 12);
    animShake(0.5);
  });
  clip(when - 0.55, 1.35, (s, o) => {
    const wind = ease(s / 0.4),
      e = easeIn((s - 0.4) / 0.15),
      w = 1 - ease((s - 0.9) / 0.45);
    o.tlift = [mixv(0.4 + 0.3 * wind, -0.1, e), w * wind];
    bump(o, 'tlen', (-0.12 * wind * (1 - e) + 0.4 * e) * w);
    bump(o, 'z', mixv(0.9 * wind, -1.2, e) * w);
    bump(o, 'pitch', mixv(0.1 * wind, -0.1, e) * w);
    bump(o, 'hx', 0.2 * wind * (1 - e) * w);
    if (s >= 0.55) hit();
  });
}

// 回旋鎖刃：先扭身蓄力，在 when 把舉高那隻手的鎖鏈整圈掃過去
function animSweep(side, when) {
  const dir = side === 'R' ? 1 : -1;
  const hit = once(() => {
    const p = local(0, 6.5 * dir);
    animDust(p.x, p.z, 8, 14);
    animShake(0.6);
  });
  clip(when - 0.8, 1.6, (s, o) => {
    const wind = ease(s / 0.55),
      e = easeIn((s - 0.62) / 0.18),
      w = 1 - ease((s - 1.1) / 0.5);
    bump(o, 'yaw', dir * mixv(-0.45 * wind, 0.6, e) * w);
    bump(o, 'swp' + side, mixv(-0.5 * wind, 1.1, e) * w);
    bump(o, 'whip' + side, mixv(-0.5 * wind, 2.6, e) * w);
    bump(o, 'raise' + side + 'Add', -1.3 * e * w);
    bump(o, 'squash', 0.1 * wind * (1 - e));
    if (s >= 0.8) hit();
  });
}

/* ---------- 王被移動時：小跳過去、轉身不瞬間切換 ---------- */
function animBossMoved(dx, dz, dRot, hop) {
  if (Math.abs(dRot) > 0.25) bossAnim.yawOff = wrapAng(bossAnim.yawOff + dRot);
  const d = Math.hypot(dx, dz);
  if (hop && d > 3) bossAnim.hop = { dx, dz, start: bossAnim.clock, h: Math.min(4, d * 0.18) };
}

/* ---------- 每幀 ---------- */
function updateBossAnim(dt) {
  const A = bossAnim;
  A.clock += dt;
  const k = 1 - Math.exp(-dt * 9);
  Object.keys(A.target).forEach((key) => (A.cur[key] += (A.target[key] - A.cur[key]) * k));
  A.yawOff *= Math.exp(-dt * 10);
  A.shake *= Math.exp(-dt * 8);

  const o = {};
  A.clips = A.clips.filter((c) => {
    const s = t - c.start;
    if (s >= c.dur) return false;
    if (s >= 0) c.fn(s, o);
    return true;
  });
  const v = (key) => o[key] || 0;
  const over = (key, base) => (o[key] ? mixv(base, o[key][0], clamp01(o[key][1])) : base);

  // 待機呼吸
  const br = Math.sin(A.clock * 1.7),
    sway = Math.sin(A.clock * 1.1);
  const aim = A.cur.aim;

  // 整體位移（含換位置時的小跳）
  let ox = 0,
    oz = v('z') - 0.3 * aim + (aim > 0.5 ? (Math.random() - 0.5) * 0.12 : 0),
    oy = v('y') + br * 0.06;
  if (A.hop) {
    const u = (A.clock - A.hop.start) / 0.55;
    if (u >= 1) {
      A.hop = null;
      animDust(boss.position.x, boss.position.z, 7, 6);
      animShake(0.3);
    } else {
      const rem = 1 - ease(u),
        ry = -boss.rotation.y,
        wx = A.hop.dx * rem,
        wz = A.hop.dz * rem;
      ox += (wx * Math.cos(ry) + wz * Math.sin(ry)) / boss.scale.x;
      oz += (-wx * Math.sin(ry) + wz * Math.cos(ry)) / boss.scale.x;
      oy += (Math.sin(Math.PI * u) * A.hop.h) / boss.scale.x;
    }
  }
  const P_ = bossParts;
  P_.mover.position.set(ox, oy, oz);
  P_.mover.rotation.y = A.yawOff + v('yaw');
  P_.mover.scale.y = 1 - v('squash');
  // 前俯後仰：以後腳為支點
  const pitch = v('pitch'),
    c = Math.cos(pitch),
    s = Math.sin(pitch);
  P_.pitcher.rotation.x = pitch;
  P_.pitcher.position.set(0, 0.4 - 0.4 * c - 2 * s, -2 - 0.4 * s + 2 * c);

  P_.head.rotation.set(v('hx') + 0.24 * aim + br * 0.025, v('hy') + sway * 0.04, 0);

  [
    ['L', P_.armL, P_.chainL, 1],
    ['R', P_.armR, P_.chainR, -1],
  ].forEach(([side, arm, chain, sg]) => {
    const raise = over('raise' + side, A.cur['raise' + side]) + v('raise' + side + 'Add');
    arm.g.rotation.set(-v('fwd' + side), -sg * v('swp' + side), sg * (raise + br * 0.015));
    arm.g.position.y = arm.y + 0.35 * clamp01(raise / 2);
    chain.rotation.set(v('up' + side), -sg * (v('whip' + side) + sway * 0.05), 0);
  });

  P_.tail.rotation.x = over('tlift', A.cur.tlift) + br * 0.015;
  P_.tail.rotation.y = A.cur.tswing + Math.sin(A.clock * 0.9) * 0.05;
  P_.tail.scale.z = 1 + v('tlen');

  // 塵土與碎石
  A.dust = A.dust.filter((d) => {
    const u = (A.clock - d.born) / d.life;
    if (u >= 1) {
      scene.remove(d.obj);
      return false;
    }
    if (d.v) {
      const s2 = A.clock - d.born;
      d.obj.position.set(d.x + d.v[0] * s2, Math.max(0.1, 0.3 + d.v[1] * s2 - 14 * s2 * s2), d.z + d.v[2] * s2);
      d.obj.rotation.set(s2 * 9, s2 * 7, 0);
    } else {
      const r = d.r * (0.25 + 0.75 * easeOut(u));
      d.obj.scale.set(r, 1, r);
      d.obj.material.opacity = 0.55 * (1 - u);
    }
    return true;
  });
}
