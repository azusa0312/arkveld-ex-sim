/* =====================================================================
 * 每幀更新：玩家／NPC 移動、跳躍、讀條與 HUD、隊伍列表、小地圖、技能欄、
 * 提示圈、相機，最後啟動主迴圈
 * ===================================================================== */

let dtRun = 0;
function clampArena(p) {
  const d = Math.hypot(p.x, p.z);
  if (d > WALK_R) {
    p.x *= WALK_R / d;
    p.z *= WALK_R / d;
  }
  return p;
}
function moveToward(m, dt) {
  const dx = m.tx - m.x,
    dz = m.tz - m.z,
    d = Math.hypot(dx, dz);
  if (d < 1e-3) return;
  const s = Math.min(d, SPEED * dt);
  m.x += (dx / d) * s;
  m.z += (dz / d) * s;
}
function jump() {
  if (!player || player.dead || paused || player.y > 0.01) return;
  player.vy = 7.5;
}
function updateJump(m, dt) {
  if (m.y <= 0 && m.vy <= 0) return;
  m.vy -= 24 * dt;
  m.y = Math.max(0, m.y + m.vy * dt);
  if (m.y === 0) m.vy = 0;
}
const autoOn = () => cfg.auto || window.__autopilot;
function updatePlayer(dt) {
  if (player.dead || autoOn()) return;
  let f = 0,
    r = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1;
  if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) r += 1;
  if (keys.KeyA || keys.ArrowLeft) r -= 1;
  f -= touchMove.y;
  r += touchMove.x;
  const l = Math.hypot(f, r);
  if (l < 0.05) return;
  if (l > 1) {
    f /= l;
    r /= l;
  }
  const fx_ = -Math.sin(camYaw),
    fz = -Math.cos(camYaw),
    rx = Math.cos(camYaw),
    rz = -Math.sin(camYaw);
  const speed = SPEED * (sprintLeft() > 0 ? SPRINT.rate : 1);
  player.x += (fx_ * f + rx * r) * speed * dt;
  player.z += (fz * f + rz * r) * speed * dt;
  clampArena(player);
}
function updateNpcs(dt) {
  members.forEach((m) => {
    if ((m.isPlayer && !autoOn()) || m.dead) return;
    if (state === 'running' && planFn && t >= m.reactAt) {
      const p = planFn(m);
      if (p) {
        const c = clampArena({ x: p.x, z: p.z });
        m.tx = c.x;
        m.tz = c.z;
      }
    }
    moveToward(m, dt);
    clampArena(m);
  });
}
function updateCastHud() {
  const c = $('cast');
  if (state !== 'running' || (!cast && !advice)) {
    c.hidden = true;
    return;
  }
  c.hidden = false;
  if (cast) {
    $('castName').innerHTML = `${cast.name}<span>${cast.sub || ''}</span>`;
    $('castFill').style.width = Math.min(100, ((t - cast.start) / cast.len) * 100) + '%';
  } else {
    $('castName').innerHTML = '<span>準備</span>';
    $('castFill').style.width = '0%';
  }
  $('advice').textContent = (cfg.hintMe || cfg.auto) && !player.dead ? advice : '';
}

/* ---------- 隊伍列表 ---------- */
const ROLE_NAMES = {
  MT: '戰士', ST: '暗騎', H1: '白魔', H2: '學者',
  D1: '武僧', D2: '龍騎', D3: '機工', D4: '黑魔',
};
const ROLE_CLASS = { MT: 'tank', ST: 'tank', H1: 'heal', H2: 'heal', D1: 'dps', D2: 'dps', D3: 'dps', D4: 'dps' };
const ROLE_ICON_TEXT = { MT: '劍', ST: '暗', H1: '白', H2: '學', D1: '武', D2: '龍', D3: '機', D4: '黑' };
function buildPartyList() {
  const el = $('partyList');
  if (!el) return;
  el.innerHTML = members.map((m) => {
    const cls = ROLE_CLASS[m.id];
    const me = m.isPlayer ? ' me' : '';
    const tag = m.isPlayer ? '你' : 'NPC';
    return `<div class="party-row${me}" data-id="${m.id}">` +
      `<div class="party-icon ${cls}">${ROLE_ICON_TEXT[m.id]}</div>` +
      `<span class="party-name">${m.id} ${m.isPlayer ? '你' : ROLE_NAMES[m.id]}</span>` +
      `<span class="party-tag">${tag}</span>` +
      `<div class="party-hp"><div class="party-hp-fill"></div></div>` +
      `</div>`;
  }).join('');
}
function showGameHud(show) {
  $('party').hidden = !show;
  $('minimap').hidden = !show;
  $('hotbar').hidden = !show;
  $('panel').hidden = show;
}

// 技能欄：生效中顯示剩餘秒數，冷卻中蓋暗色倒數
function updateSprintHud() {
  const left = sprintLeft(),
    wait = sprintWait();
  $('sprint').classList.toggle('on', left > 0);
  $('sprint').classList.toggle('wait', left <= 0 && wait > 0);
  $('sprintCd').textContent = left > 0 ? Math.ceil(left) : wait > 0 ? Math.ceil(wait) : '';
}

/* ---------- 小地圖 ---------- */
const mmCv = $('minimapCv');
const mmCtx = mmCv ? mmCv.getContext('2d') : null;
const MM_SIZE = 140;
const MM_SCALE = MM_SIZE / (ARENA_R * 2.6);
function drawMinimap() {
  if (!mmCtx || $('minimap').hidden) return;
  const g = mmCtx;
  const cx = MM_SIZE / 2, cy = MM_SIZE / 2;
  g.clearRect(0, 0, MM_SIZE, MM_SIZE);

  // 場地圓
  g.beginPath();
  g.arc(cx, cy, ARENA_R * MM_SCALE, 0, Math.PI * 2);
  g.fillStyle = 'rgba(60, 45, 35, 0.6)';
  g.fill();
  g.strokeStyle = 'rgba(100, 180, 255, 0.5)';
  g.lineWidth = 1.5;
  g.stroke();

  // 十字線
  g.strokeStyle = 'rgba(200, 190, 170, 0.15)';
  g.lineWidth = 0.5;
  g.beginPath();
  g.moveTo(cx, cy - ARENA_R * MM_SCALE);
  g.lineTo(cx, cy + ARENA_R * MM_SCALE);
  g.moveTo(cx - ARENA_R * MM_SCALE, cy);
  g.lineTo(cx + ARENA_R * MM_SCALE, cy);
  g.stroke();

  // 場標
  Object.entries(WAYMARKS).forEach(([l, w]) => {
    const mx = cx + w.x * MM_SCALE;
    const my = cy + w.z * MM_SCALE;
    g.fillStyle = w.col;
    g.font = '700 9px system-ui,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(l, mx, my);
  });

  // BOSS
  g.fillStyle = '#ff6a5a';
  g.beginPath();
  g.arc(cx + bossSt.x * MM_SCALE, cy + bossSt.z * MM_SCALE, 3, 0, Math.PI * 2);
  g.fill();

  // 隊員
  members.forEach((m) => {
    const mx = cx + m.x * MM_SCALE;
    const my = cy + m.z * MM_SCALE;
    if (m.isPlayer) {
      g.fillStyle = '#e9c46a';
      g.beginPath();
      g.arc(mx, my, 3.5, 0, Math.PI * 2);
      g.fill();
      // 朝向箭頭
      g.strokeStyle = '#e9c46a';
      g.lineWidth = 1.5;
      const fwd = 6;
      g.beginPath();
      g.moveTo(mx, my);
      g.lineTo(mx - Math.sin(camYaw) * fwd, my - Math.cos(camYaw) * fwd);
      g.stroke();
    } else {
      const info = ROLE_INFO[m.id];
      g.fillStyle = '#' + info.col.toString(16).padStart(6, '0');
      g.beginPath();
      g.arc(mx, my, 2.5, 0, Math.PI * 2);
      g.fill();
    }
    // 名字
    g.fillStyle = m.isPlayer ? '#e9c46a' : 'rgba(240,230,220,0.7)';
    g.font = '500 7px system-ui,sans-serif';
    g.textAlign = 'center';
    g.fillText(m.id, mx, my - 5);
  });

  // 北向標記
  g.fillStyle = 'rgba(255, 90, 90, 0.8)';
  g.font = '700 10px system-ui,sans-serif';
  g.textAlign = 'center';
  g.fillText('N', cx, 10);
}

/* ---------- 提示圈 ---------- */
const hintRing = new T.Group();
hintRing.add(ringMesh(0, 0, 0.5, 0.75, 0xffd34a, 0.95, 0.12), circleMesh(0, 0, 0.18, 0xffd34a, 0.95, 0.12));
hintRing.renderOrder = 10;
hintRing.children.forEach((c) => (c.renderOrder = 10));
hintRing.visible = false;
scene.add(hintRing);
function updateHint() {
  if (!(cfg.hintMe || cfg.auto) || state !== 'running' || !planFn || window.__autopilot) {
    hintRing.visible = false;
    return;
  }
  const p = planFn(player);
  if (!p) return;
  const c = clampArena({ x: p.x, z: p.z });
  hintRing.visible = true;
  hintRing.position.set(c.x, 0, c.z);
  const s = 1 + Math.sin(performance.now() / 200) * 0.12;
  hintRing.scale.set(s, 1, s);
}
function updateMeHud() {
  if (!player) return;
  $('meRole').textContent = `${player.id}・${GROUP_NAME[player.grp]}${cfg.auto ? '（自動）' : ''}`;
  const left = player.vuln - t;
  $('meDeb').innerHTML =
    left > 0 && state === 'running' ? `<span class="deb">魔法受傷加重 ${left.toFixed(1)}s</span>` : '';
  $('meRec').textContent = `通過 ${stats.clears} / 嘗試 ${stats.tries}`;
}
function updateCamera() {
  const tx = player.x,
    tz = player.z,
    cp = Math.cos(camPitch);
  camera.position.set(
    tx + Math.sin(camYaw) * cp * camDist,
    Math.sin(camPitch) * camDist + 1 + player.y * 0.5,
    tz + Math.cos(camYaw) * cp * camDist,
  );
  camera.lookAt(tx, 1.8 + player.y * 0.5, tz);
  if (bossAnim.shake > 0.02 && !paused) {
    camera.position.x += (Math.random() - 0.5) * bossAnim.shake;
    camera.position.y += (Math.random() - 0.5) * bossAnim.shake;
  }
}

/* ---------- 模擬步進 ---------- */
function simulate(dt) {
  dtRun = state === 'running' ? dt : 0;
  if (state === 'running') {
    t += dt;
    while (state === 'running' && events.length && events[0].at <= t) {
      const e = events.shift();
      e.fn();
    }
    if (state === 'running') ticks = ticks.filter((fn) => !fn());
  }
  updateBossAnim(dt);
  updateScene(dt);
  updatePlayer(dt);
  updateNpcs(dt);
  members.forEach((m) => {
    updateJump(m, dt);
    m.obj.position.set(m.x, m.y, m.z);
    animateMember(m, dt);
  });
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    if (state === 'running' && t > f.until) {
      scene.remove(f.obj);
      fx.splice(i, 1);
      continue;
    }
    if (f.fade && f.obj.material)
      f.obj.material.opacity = (f.op0 || 0.55) * Math.max(0, 1 - (t - f.born) / (f.until - f.born));
  }
}

const bossMats = new Map();
boss.traverse((o) => {
  if (!o.material || !o.material.isMeshStandardMaterial) return;
  const { transparent, opacity } = o.material;
  bossMats.set(o.material, { transparent, opacity });
});
const sight = new T.Raycaster();
const sightTo = new T.Vector3();
let bossFaded = false;
// 只有王真的擋在鏡頭和自己角色之間才淡化
function updateBossFade() {
  let blocked = false;
  if (player) {
    sightTo.set(player.x, player.y + 1, player.z).sub(camera.position);
    const far = sightTo.length();
    sight.set(camera.position, sightTo.normalize());
    sight.far = far;
    boss.updateMatrixWorld();
    blocked = sight.intersectObjects(bossParts.hit, false).length > 0;
  }
  if (blocked === bossFaded) return;
  bossFaded = blocked;
  bossMats.forEach((orig, m) => {
    m.transparent = blocked || orig.transparent;
    m.opacity = blocked ? orig.opacity * 0.5 : orig.opacity;
    m.needsUpdate = true;
  });
}

function render() {
  updateCamera();
  updateBossFade();
  updateHint();
  updateCastHud();
  updateMeHud();
  updateSprintHud();
  updateMissLog();
  drawMinimap();
  renderer.render(scene, camera);
}

const clock = new T.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const steps = window.__substeps || 1;
  if (!paused) for (let i = 0; i < steps; i++) simulate(dt);
  render();
  requestAnimationFrame(frame);
}

readCfg();
placeIdle();
requestAnimationFrame(frame);
