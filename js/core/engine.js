/* =====================================================================
 * 時間軸引擎與結果
 * at(時間, fn) 排程事件；setCast 顯示讀條；setPlan 指定 NPC 目標位置；
 * fail／finish 結束這一輪並顯示結果。
 * ===================================================================== */

/* ---------- 設定 ---------- */
let cfg = {};
const VAR_IDS = ['blowVar', 'lineVar', 'rushVar', 'tailVar', 'towerVar', 'chaseVar', 'wrathVar', 'exaVar'];
function readCfg() {
  cfg = { mode: $('mode').value, role: $('role').value, hintMe: $('hintMe').checked, auto: $('autoMe').checked, noStop: $('noStop').checked };
  VAR_IDS.forEach((id) => (cfg[id] = $(id).value));
}
// 依設定（或測試掛鉤 window.__forceX）決定變體
function variant(id, opts) {
  const forced = window['__force_' + id];
  if (forced !== undefined) return forced;
  const v = cfg[id];
  return v && v !== 'rand' ? v : pick(opts);
}
document.querySelectorAll('#panel select,#panel input').forEach((el) =>
  el.addEventListener('change', () => {
    el.blur();
    if (state !== 'running') {
      readCfg();
      placeIdle();
    }
  }),
);
if (innerWidth < 720) $('panel').open = false;

let stats = { tries: 0, clears: 0 };
try {
  const s = JSON.parse(localStorage.getItem('arkveld-stats') || 'null');
  if (s) stats = s;
} catch (e) {}
function saveStats() {
  try {
    localStorage.setItem('arkveld-stats', JSON.stringify(stats));
  } catch (e) {}
}

/* ---------- 時間軸引擎 ---------- */
let state = 'idle',
  t = 0,
  events = [],
  ticks = [],
  cast = null,
  advice = '',
  planFn = null,
  finishNote = '',
  tl = [],
  paused = false,
  misses = []; // 「不中斷」模式記下的失誤：{ at, title, reasons, step }
function at(time, fn) {
  events.push({ at: time, fn });
  events.sort((a, b) => a.at - b.at);
}
function setCast(name, sub, len) {
  cast = { name, sub, start: t, len };
}
function setPlan(fn, delay = 0.3) {
  planFn = fn;
  members.forEach((m) => (m.reactAt = t + delay + Math.random() * 0.3));
}
// 每幀檢查（回傳 true 就移除）
function tick(fn) {
  ticks.push(fn);
}
function tlMark(i, cls) {
  tl.forEach((e, j) => {
    if (j === i) e.cls = cls;
    else if (cls === 'now' && e.cls === 'now') e.cls = 'ok';
  });
  renderTl();
}
function renderTl() {
  $('tlList').innerHTML = tl
    .map((e, i) => `<div class="ev ${e.cls || ''}"><i>${i + 1}</i><span>${e.name}</span></div>`)
    .join('');
}

/* ---------- 衝刺 ---------- */
// 數值同遊戲內戰鬥中：移動速度 +30%、持續 10 秒、冷卻 60 秒
const SPRINT = { rate: 1.3, len: 10, cd: 60 };
let sprintAt = -Infinity; // 上次發動的時間（跟著 t 走）
const sprintLeft = () => (state === 'running' ? Math.max(0, sprintAt + SPRINT.len - t) : 0);
const sprintWait = () => (state === 'running' ? Math.max(0, sprintAt + SPRINT.cd - t) : 0);
function useSprint() {
  // 自動模式由程式走位，不能用衝刺
  if (state !== 'running' || !player || player.dead || paused || autoOn() || sprintWait() > 0) return;
  sprintAt = t;
}

/* ---------- 暫停：時間、走位、王的動作全部停住，鏡頭還能轉 ---------- */
function setPause(on) {
  paused = on && state === 'running';
  $('pauseBox').hidden = !paused;
  $('pause').classList.toggle('on', paused);
}
const togglePause = () => setPause(!paused);
// 中途放棄，回到設定面板
function quitRun() {
  setPause(false);
  events = [];
  ticks = [];
  state = 'done';
  members.forEach((m) => setTag(m, ''));
  $('cast').hidden = true;
  $('timeline').hidden = true;
  showGameHud(false);
  $('panel').hidden = false;
  $('panel').open = true;
  updateMeHud();
}

/* ---------- 不中斷模式的失誤紀錄 ---------- */
function addMiss(title, reasons) {
  // 光束這類每 0.4 秒判定一次的，同一招連續被打到只算一次
  const last = misses[misses.length - 1];
  const same = last && last.title === title && t - last.seen < 1;
  const i = tl.findIndex((e) => e.cls === 'now');
  if (same) last.seen = t;
  else misses.push({ at: t, seen: t, title, reasons, step: i });
  if (i >= 0) tl[i].miss = true;
  if (!same) showMiss(misses[misses.length - 1]);
}
function showMiss(m) {
  const el = document.createElement('div');
  el.className = 'miss';
  const more = m.reasons.length > 2 ? `<p>…等 ${m.reasons.length} 項</p>` : '';
  el.innerHTML = `<b>${m.title}</b>${m.reasons.slice(0, 2).map((r) => `<p>${r}</p>`).join('')}${more}`;
  m.el = el;
  $('missLog').prepend(el);
  while ($('missLog').children.length > 3) $('missLog').lastChild.remove();
  $('missCount').textContent = `失誤 ${misses.length} 次`;
}
// 提示留 6 秒（跟著遊戲時間，暫停時不會消失）
function updateMissLog() {
  misses.forEach((m) => {
    if (m.el && t - m.at > 6) {
      m.el.remove();
      m.el = null;
    }
  });
}

function placeIdle() {
  buildMembers(cfg.role);
  members.forEach((m) => {
    const p = IDLE[m.id];
    m.x = m.tx = p.x;
    m.z = m.tz = p.z;
  });
  camYaw = 0;
  updateMeHud();
}

function resetWorld() {
  clearFx();
  homeBase = 'N';
  isP2 = false;
  siegeColor = null;
  bossHome();
  animReset();
  pendingCrystals = null;
}

function start() {
  readCfg();
  resetWorld();
  setPause(false);
  misses = [];
  $('missLog').innerHTML = '';
  $('missCount').textContent = '';
  events = [];
  ticks = [];
  cast = null;
  advice = '';
  finishNote = '';
  planFn = null;
  t = 0;
  sprintAt = -Infinity;
  state = 'running';
  placeIdle();
  buildPartyList();
  showGameHud(true);
  $('banner').hidden = true;
  $('cast').hidden = true;
  $('panel').open = false;
  const list = cfg.mode === 'all' ? STEPS : STEPS.filter((x) => x.id === cfg.mode || x.grp === cfg.mode);
  tl = list.map((x) => ({ name: x.name }));
  $('timeline').hidden = list.length < 2;
  let i = 0;
  const go = () => {
    if (state !== 'running') return;
    if (i >= list.length) return finish(list.length > 1 ? '全部完成' : list[0].name + ' 完成');
    tlMark(i, 'now');
    isP2 = list[i].grp === 'p2';
    list[i].fn(() => {
      tlMark(i, tl[i].miss ? 'ng' : 'ok');
      i++;
      cast = null;
      at(t + 1.2, go);
    });
  };
  at(0.8, go);
  renderTl();
}

/* ---------- 結果 ---------- */
// 回傳 true 代表「不中斷」模式：記下失誤後機制照常往下走
function fail(title, reasons) {
  if (state !== 'running') return false;
  if (cfg.noStop) {
    addMiss(title, reasons);
    return true;
  }
  state = 'done';
  stats.tries++;
  saveStats();
  fx.forEach((f) => (f.fade = false));
  const i = tl.findIndex((e) => e.cls === 'now');
  if (i >= 0) tlMark(i, 'ng');
  const b = $('banner');
  b.className = 'hud box ng';
  b.hidden = false;
  b.innerHTML = `<h2>${title} 失敗</h2>${reasons.map((r) => `<p>${r}</p>`).join('')}` +
    `<div class="banner-actions"><button class="primary" onclick="start()">再來一次</button>` +
    `<button onclick="$('panel').hidden=false;$('panel').open=true;$('banner').hidden=true;">回設定</button></div>` +
    `<p class="sub">或按 Enter 重來</p>`;
  $('cast').hidden = true;
  showGameHud(false);
  updateMeHud();
  return false;
}
function finish(title) {
  if (state !== 'running') return;
  state = 'done';
  stats.tries++;
  if (!misses.length) stats.clears++;
  saveStats();
  const b = $('banner');
  b.className = 'hud box ' + (misses.length ? 'ng' : 'ok');
  b.hidden = false;
  const list = misses
    .map((m) => {
      const step = tl.length > 1 && m.step >= 0 ? `${m.step + 1}. ` : '';
      return `<li><b>${step}${m.title}</b>${m.reasons.map((r) => `<p>${r}</p>`).join('')}</li>`;
    })
    .join('');
  $('missLog').innerHTML = '';
  b.innerHTML = `<h2>${title}${misses.length ? `，失誤 ${misses.length} 次` : ''}</h2>${finishNote ? `<p>${finishNote}</p>` : ''}` +
    (list ? `<ul class="miss-list">${list}</ul>` : '') +
    `<div class="banner-actions"><button class="primary" onclick="start()">再來一次</button>` +
    `<button onclick="$('panel').hidden=false;$('panel').open=true;$('banner').hidden=true;">回設定</button></div>` +
    `<p class="sub">或按 Enter 重來</p>`;
  $('cast').hidden = true;
  showGameHud(false);
  members.forEach((m) => setTag(m, ''));
  updateMeHud();
}


/* ---------- 共用判定小工具 ---------- */
// 判定：對每個隊員跑 test(m) → 回傳失敗原因字串或空。回傳 true 代表機制可以繼續
function judge(title, test) {
  if (state !== 'running') return false;
  const reasons = [];
  members.forEach((m) => {
    const r = test(m);
    if (r) reasons.push(r);
  });
  return reasons.length ? fail(title, reasons) : true;
}
// 易傷（魔法受傷加重）：給 sec 秒
function giveVuln(m, sec) {
  m.vuln = Math.max(m.vuln, t + sec);
}
const hasVuln = (m) => m.vuln > t;
