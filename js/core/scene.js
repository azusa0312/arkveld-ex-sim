/* =====================================================================
 * 場景：渲染器、相機、燈光、深褐色乾裂圓形場地、碎岩外圈、峽谷遠景與天空、場標、護鎖刃龍（王）
 * 王的模型：身體、頭、角、翼、左右兩隻帶鎖刃的前臂（可舉起）、尾巴、腳下目標圈。
 * ===================================================================== */

let renderer;
try {
  renderer = new T.WebGLRenderer({ antialias: true, alpha: false, logarithmicDepthBuffer: true });
} catch (e) {
  window.__fatal('無法建立 WebGL，請開啟瀏覽器硬體加速。');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
$('stage').appendChild(renderer.domElement);

const scene = new T.Scene();
scene.background = new T.Color(0xcfae82);
scene.fog = new T.FogExp2(0xcfae82, 0.0058);
const camera = new T.PerspectiveCamera(54, innerWidth / innerHeight, 0.5, 400);

/* ---------- 燈光：荒野午後，暖色斜陽＋天空冷色補光 ---------- */
const hemi = new T.HemisphereLight(0xd6e0f5, 0x6a4a32, 0.62);
scene.add(hemi);
const sun = new T.DirectionalLight(0xffdfb0, 1.25);
sun.position.set(-20, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 90 });
scene.add(sun);
const fillLight = new T.DirectionalLight(0xa8bfe8, 0.45);
fillLight.position.set(18, 16, -14);
scene.add(fillLight);

function canvasTex(cv) {
  const t = new T.CanvasTexture(cv);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 固定亂數：每次開啟場景長得一樣
let sceneSeed = 7;
const srnd = (a = 1, b) => {
  sceneSeed = (sceneSeed * 16807) % 2147483647;
  const v = sceneSeed / 2147483647;
  return b === undefined ? v * a : a + v * (b - a);
};
// 把幾何的頂點隨機推一推，做出岩石的稜角（同一位置的頂點推一樣多，才不會裂開）
function roughen(geo, amount) {
  const p = geo.attributes.position,
    seen = {};
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join();
    const d = seen[key] || (seen[key] = [srnd(-amount, amount), srnd(-amount, amount), srnd(-amount, amount)]);
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

/* ---------- 天空 ---------- */
{
  const cv = document.createElement('canvas');
  cv.width = 4;
  cv.height = 256;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  [
    [0, '#5d7192'],
    [0.3, '#8f9bae'],
    [0.44, '#d8bd93'],
    [0.5, '#cfae82'],
    [1, '#8a6a48'],
  ].forEach(([at_, c]) => grad.addColorStop(at_, c));
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const sky = new T.Mesh(
    new T.SphereGeometry(300, 32, 24),
    new T.MeshBasicMaterial({ map: canvasTex(cv), side: T.BackSide, fog: false, toneMapped: false }),
  );
  scene.add(sky);
}

/* ---------- 遠景：黃土地面、層狀岩壁、散落巨石 ---------- */
{
  const ground = new T.Mesh(
    new T.CircleGeometry(220, 64).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0xa9835a, roughness: 1 }),
  );
  ground.position.y = -6;
  ground.receiveShadow = true;
  scene.add(ground);

  const layers = [0x8f6342, 0xab7c50, 0x99704d, 0xbc9265].map(
    (c) => new T.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }),
  );
  const mesa = (x, z, r, h) => {
    let y = -6;
    const n = 3 + Math.floor(srnd(2.9));
    for (let i = 0; i < n; i++) {
      const lh = (h / n) * srnd(0.75, 1.25),
        rb = r * (1 - (i / n) * 0.45),
        rt = rb * srnd(0.82, 0.96);
      const m = new T.Mesh(roughen(new T.CylinderGeometry(rt, rb, lh, 11, 2), r * 0.09), layers[(i + Math.floor(srnd(4))) % 4]);
      m.position.set(x + srnd(-1, 1), y + lh / 2, z + srnd(-1, 1));
      m.rotation.y = srnd(6);
      scene.add(m);
      y += lh * 0.93;
    }
  };
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + srnd(-0.08, 0.08),
      d = srnd(82, 104);
    mesa(Math.sin(a) * d, Math.cos(a) * d, srnd(7, 13), srnd(9, 23));
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + srnd(-0.12, 0.12),
      d = srnd(135, 175);
    mesa(Math.sin(a) * d, Math.cos(a) * d, srnd(14, 24), srnd(22, 42));
  }
  const boulder = roughen(new T.DodecahedronGeometry(1, 0), 0.28);
  for (let i = 0; i < 90; i++) {
    const a = srnd(Math.PI * 2),
      d = srnd(29, 56),
      s = srnd(0.6, 3.2);
    const m = new T.Mesh(boulder, layers[Math.floor(srnd(4))]);
    m.position.set(Math.sin(a) * d, -6 + s * 0.45, Math.cos(a) * d);
    m.scale.set(s, s * srnd(0.5, 1.4), s);
    m.rotation.set(srnd(-0.3, 0.3), srnd(6), srnd(-0.3, 0.3));
    scene.add(m);
  }
}

/* ---------- 場地台座與外圈碎岩 ---------- */
{
  const side = new T.Mesh(
    roughen(new T.CylinderGeometry(ARENA_R + 2.2, ARENA_R + 4.5, 6, 72, 4, true), 0.55),
    new T.MeshStandardMaterial({ color: 0x7d5539, roughness: 1, flatShading: true }),
  );
  side.position.y = -3.6;
  side.receiveShadow = true;
  scene.add(side);
  const apron = new T.Mesh(
    new T.RingGeometry(ARENA_R - 0.05, ARENA_R + 2.6, 96).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0x776558, roughness: 1 }),
  );
  apron.position.y = -0.05;
  apron.receiveShadow = true;
  scene.add(apron);

  // 灰白碎岩：靠內側的矮（不擋視線），外側的高
  const count = 620;
  const rubble = new T.InstancedMesh(
    roughen(new T.DodecahedronGeometry(1, 0), 0.32),
    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true }),
    count,
  );
  const o = new T.Object3D(),
    c = new T.Color();
  const tones = [0xd9d4cc, 0xbdb5aa, 0x9c9288, 0xe9e6e0, 0x8a7d72];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 * 7 + srnd(0.2),
      k = srnd(),
      s = 0.2 + k * srnd(0.35, 0.8),
      d = ARENA_R + 0.45 + s * 0.6 + k * srnd(0.2, 1.6);
    o.position.set(Math.sin(a) * d, s * 0.2 - k * 0.15, Math.cos(a) * d);
    o.scale.set(s * srnd(0.8, 1.3), s * srnd(0.45, 0.9), s * srnd(0.8, 1.3));
    o.rotation.set(srnd(-0.5, 0.5), srnd(6), srnd(-0.5, 0.5));
    o.updateMatrix();
    rubble.setMatrixAt(i, o.matrix);
    rubble.setColorAt(i, c.setHex(tones[Math.floor(srnd(tones.length))]));
  }
  rubble.castShadow = true;
  rubble.receiveShadow = true;
  scene.add(rubble);
}

/* ---------- 地板：深褐色的乾裂土地 ---------- */
function floorTexture() {
  const W = 2048,
    C = W / 2,
    k = W / (ARENA_R * 2),
    cv = document.createElement('canvas');
  cv.width = cv.height = W;
  const g = cv.getContext('2d');
  g.fillStyle = '#564840';
  g.fillRect(0, 0, W, W);
  // 大片深淺土色
  const blot = (x, y, r, rgb, a) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${rgb},${a})`);
    rg.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const tones = ['112,92,78', '62,48,42', '128,110,94', '82,62,52']; // 刻意壓低紅色，橘色預兆才跳得出來
  for (let i = 0; i < 260; i++) blot(srnd(W), srnd(W), srnd(40, 220), tones[Math.floor(srnd(4))], srnd(0.2, 0.55));
  // 龜裂：抖動格點連成的裂縫網
  const N = 17,
    cell = W / N,
    pts = [];
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) pts.push([i * cell + srnd(-0.36, 0.36) * cell, j * cell + srnd(-0.36, 0.36) * cell]);
  const crack = (p, q) => {
    const seg = 5,
      line = [p];
    for (let s = 1; s < seg; s++) {
      const u = s / seg;
      line.push([p[0] + (q[0] - p[0]) * u + srnd(-9, 9), p[1] + (q[1] - p[1]) * u + srnd(-9, 9)]);
    }
    line.push(q);
    const w = srnd(1.5, 4.5);
    [
      ['rgba(214,176,136,.16)', w * 0.8, 2],
      ['rgba(40,22,14,.34)', w * 0.8, 0],
    ].forEach(([style, width, off]) => {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.beginPath();
      line.forEach(([x, y], i) => (i ? g.lineTo(x + off, y + off) : g.moveTo(x + off, y + off)));
      g.stroke();
    });
  };
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const a = i * (N + 1) + j;
      if (i < N && srnd() < 0.82) crack(pts[a], pts[a + N + 1]);
      if (j < N && srnd() < 0.82) crack(pts[a], pts[a + 1]);
    }
  // 砂礫
  for (let i = 0; i < 9000; i++) {
    const x = srnd(W),
      y = srnd(W),
      r = srnd(1, 4);
    g.fillStyle = 'rgba(30,16,10,.22)';
    g.beginPath();
    g.arc(x + r * 0.5, y + r * 0.5, r, 0, 7);
    g.fill();
    g.fillStyle = `rgba(${srnd() < 0.5 ? '205,180,150' : '150,120,96'},${srnd(0.18, 0.5)})`;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  // 站位參考線（很淡）：四條直徑、半徑 8 與 14
  g.strokeStyle = 'rgba(255,238,214,.13)';
  g.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    g.beginPath();
    g.moveTo(C - Math.cos(a) * C, C - Math.sin(a) * C);
    g.lineTo(C + Math.cos(a) * C, C + Math.sin(a) * C);
    g.stroke();
  }
  [8, 14].forEach((r) => {
    g.beginPath();
    g.arc(C, C, r * k, 0, 7);
    g.stroke();
  });
  // 靠邊緣壓暗，外緣一圈被磨白
  const edge = g.createRadialGradient(C, C, C * 0.62, C, C, C);
  edge.addColorStop(0, 'rgba(30,16,10,0)');
  edge.addColorStop(0.86, 'rgba(30,16,10,.3)');
  edge.addColorStop(0.95, 'rgba(120,104,92,.35)');
  edge.addColorStop(1, 'rgba(215,205,192,.75)');
  g.fillStyle = edge;
  g.fillRect(0, 0, W, W);
  return canvasTex(cv);
}
const floorMap = floorTexture();
const floor = new T.Mesh(
  new T.CircleGeometry(ARENA_R, 128).rotateX(-Math.PI / 2),
  new T.MeshStandardMaterial({
    map: floorMap,
    bumpMap: floorMap,
    bumpScale: 0.06,
    roughness: 0.96,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: T.AlwaysStencilFunc,
    stencilZPass: T.ReplaceStencilOp,
  }),
);
floor.position.y = 0.05;
floor.receiveShadow = true;
floor.renderOrder = -1;
scene.add(floor);

/* ---------- 可走範圍邊界：白色光圈＋淡藍光暈 ---------- */
[
  [ARENA_R - 0.16, ARENA_R + 0.08, 0xf4f8ff, 0.85, 0.12],
  [ARENA_R - 1.1, ARENA_R - 0.16, 0x8fc4ff, 0.13, 0.1],
].forEach(([r0, r1, color, opacity, y]) => {
  const m = new T.Mesh(
    new T.RingGeometry(r0, r1, 128).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
  m.position.y = y;
  m.renderOrder = 2;
  scene.add(m);
});

/* ---------- 風沙 ---------- */
const dustMotes = (() => {
  const n = 500,
    pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([srnd(-45, 45), srnd(0.3, 14), srnd(-45, 45)], i * 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  const pts = new T.Points(
    geo,
    new T.PointsMaterial({ color: 0xffe6c0, size: 0.09, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  scene.add(pts);
  return pts;
})();
function updateScene(dt) {
  const p = dustMotes.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) + dt * (1.6 + (i % 5) * 0.35);
    if (x > 45) x -= 90;
    p.setX(i, x);
  }
  p.needsUpdate = true;
}

/* ---------- 場標：地面圖樣＋光柱＋浮空字牌 ---------- */
function markTex(lbl, col, square, ground) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const shape = (r) => {
    g.beginPath();
    if (square) g.rect(128 - r, 128 - r, r * 2, r * 2);
    else g.arc(128, 128, r, 0, 7);
  };
  g.shadowColor = col;
  g.shadowBlur = 18;
  if (ground) {
    shape(104);
    g.fillStyle = col + '3c';
    g.fill();
    g.lineWidth = 11;
    g.strokeStyle = col;
    g.stroke();
    shape(82);
    g.lineWidth = 3;
    g.stroke();
  } else {
    shape(80);
    g.fillStyle = 'rgba(14,10,16,.72)';
    g.fill();
    g.lineWidth = 12;
    g.strokeStyle = col;
    g.stroke();
  }
  g.font = '900 ' + (ground ? 112 : 104) + 'px system-ui,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = ground ? col : '#fff';
  g.fillText(lbl, 128, 136);
  return canvasTex(cv);
}
// 光柱的漸層：下亮上淡
const beamTex = (() => {
  const cv = document.createElement('canvas');
  cv.width = 4;
  cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,.75)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  return canvasTex(cv);
})();
Object.entries(WAYMARKS).forEach(([l, w]) => {
  const mg = new T.Group();
  const decal = new T.Mesh(
    new T.PlaneGeometry(3, 3).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: markTex(l, w.col, w.sq, true), transparent: true, depthWrite: false }),
  );
  decal.position.y = 0.08;
  decal.renderOrder = 1;
  const beam = new T.Mesh(
    w.sq ? new T.CylinderGeometry(1.3, 1.3, 2.2, 4, 1, true, Math.PI / 4) : new T.CylinderGeometry(1.05, 1.05, 2.2, 32, 1, true),
    new T.MeshBasicMaterial({
      color: w.col, map: beamTex, transparent: true, opacity: 0.45, depthWrite: false,
      side: T.DoubleSide, blending: T.AdditiveBlending,
    }),
  );
  if (w.sq) beam.scale.setScalar(1.04);
  beam.position.y = 1.1;
  const sign = new T.Sprite(new T.SpriteMaterial({ map: markTex(l, w.col, w.sq, false), transparent: true, depthWrite: false }));
  sign.scale.set(1.5, 1.5, 1);
  sign.position.y = 3.3;
  mg.add(decal);
  // 場中的場標只畫地面：大家常疊在中間，浮空字牌會擋到人、也容易和頭上的號碼搞混
  if (w.x || w.z) mg.add(beam, sign);
  mg.position.set(w.x, 0, w.z);
  scene.add(mg);
});

/* =====================================================================
 * 王：護鎖刃龍（Arkveld）— 模型資料在 js/boss_model.js（由 model/body.py 產生）
 * 層次：boss（判定位置與朝向）→ mover（跳起、位移）→ pitcher（俯仰）→ 各部位
 * 動作都在 js/core/anim.js
 * ===================================================================== */
const boss = new T.Group();
const bossParts = { hit: [] };
{
  const M = window.BOSS_MODEL;
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toLinear = Float32Array.from({ length: 256 }, (_, i) => new T.Color().setRGB(i / 255, 0, 0).convertSRGBToLinear().r);

  const groups = {};
  const mats = {};
  ['body', 'head', 'armL', 'armR', 'chainL', 'chainR', 'tail'].forEach((part) => {
    const g = new T.Group();
    if (M.pivot[part]) g.position.fromArray(M.pivot[part]);
    const std = (flat) =>
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, flatShading: flat, side: T.DoubleSide });
    mats[part] = { flat: std(true), smooth: std(false) };
    groups[part] = g;
  });
  const mover = new T.Group(),
    pitcher = new T.Group();
  boss.add(mover);
  mover.add(pitcher);
  pitcher.add(groups.body, groups.head, groups.armL, groups.armR, groups.tail);
  // 鎖鏈掛在手臂上，跟著手動、也能自己甩
  ['L', 'R'].forEach((k) => {
    const c = groups['chain' + k];
    c.position.sub(groups['arm' + k].position);
    c.rotation.order = 'YXZ';
    groups['arm' + k].add(c);
  });
  Object.assign(bossParts, { mover, pitcher, head: groups.head, chainL: groups.chainL, chainR: groups.chainR });

  M.chunks.forEach((c) => {
    const p = new Int16Array(bytes(c.p).buffer);
    const rgb = bytes(c.c);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(Float32Array.from(p, (v) => v / 1000), 3));
    geo.setAttribute('color', new T.BufferAttribute(Float32Array.from(rgb, (v) => toLinear[v]), 3));
    geo.setIndex(new T.BufferAttribute(new Uint16Array(bytes(c.i).buffer), 1));
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, mats[c.part][c.kind]);
    mesh.castShadow = true;
    groups[c.part].add(mesh);
  });

  ['L', 'R'].forEach((k) => {
    bossParts['arm' + k] = {
      g: groups['arm' + k],
      mats: [mats['arm' + k], mats['chain' + k]].flatMap((m) => [m.flat, m.smooth]),
      y: M.pivot['arm' + k][1],
    };
  });
  bossParts.tail = groups.tail;

  // 判斷王有沒有擋住角色用的簡化外框（不顯示），避免每幀掃十幾萬個面
  const proxyMat = new T.MeshBasicMaterial();
  const proxy = (parent, size, pos) => {
    const m = new T.Mesh(new T.BoxGeometry(...size), proxyMat);
    m.position.set(...pos);
    m.visible = false;
    parent.add(m);
    bossParts.hit.push(m);
  };
  proxy(groups.body, [3.8, 3.4, 6], [0, 3.2, -0.5]);
  proxy(groups.head, [4.2, 4.2, 4], [0, -0.8, 2.4]);
  [1, -1].forEach((s) => {
    const g = s > 0 ? groups.armL : groups.armR;
    proxy(g, [3, 2, 1.8], [s * 1.4, 0.2, -0.6]);
    proxy(g, [1.8, 3.6, 2.4], [s * 2.7, -1.8, 0.9]);
  });
  proxy(groups.tail, [1.4, 1.6, 8.5], [0, -1.1, -4.3]);

  // --- 腳下目標圈 ---
  const tr = new T.Mesh(
    new T.RingGeometry(6.25, 6.5, 64).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xff6a5a, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  tr.position.y = 0.08;
  tr.renderOrder = 3;
  boss.add(tr);
}
boss.scale.setScalar(1.2);
scene.add(boss);
