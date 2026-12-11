"use strict";

const canvas = document.getElementById("screen");
const ctx = canvas.getContext("2d");
const COLS = 64;
const ROWS = 30;
const CW = 12;
const CH = 22;
const W = COLS * CW;
const H = ROWS * CH;
const RUN_TIME = 300; // survive 5:00 to win
const MAX_ENEMIES = 400;
const BEST_KEY = "ascii-horde.best";
const FONT = 'bold 19px ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';
const UI_FONT = "15px system-ui, sans-serif";

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fitCanvas();
addEventListener("resize", fitCanvas);

function loadBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY)) || { time: 0, kills: 0 }; } catch { return { time: 0, kills: 0 }; }
}
function saveBest() {
  if (elapsed > best.time || (elapsed >= best.time && kills > best.kills)) best = { time: Math.floor(elapsed), kills };
  try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* ignore */ }
}

// ---------- character buffer ----------
// Every frame the world is rasterised into a COLS x ROWS grid of characters, then drawn in one pass.
const bufCh = new Array(COLS * ROWS).fill(" ");
const bufCol = new Array(COLS * ROWS).fill("");

function clearBuf() { bufCh.fill(" "); bufCol.fill(""); }
function put(cx, cy, ch, col) {
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return;
  const i = cy * COLS + cx;
  bufCh[i] = ch;
  bufCol[i] = col;
}
function putText(cx, cy, str, col) { for (let i = 0; i < str.length; i++) put(cx + i, cy, str[i], col); }

function flush() {
  ctx.font = FONT;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  let last = "";
  for (let i = 0; i < bufCh.length; i++) {
    if (bufCh[i] === " ") continue;
    if (bufCol[i] !== last) { last = bufCol[i]; ctx.fillStyle = last; }
    ctx.fillText(bufCh[i], (i % COLS) * CW + CW / 2, ((i / COLS) | 0) * CH + CH / 2 + 1);
  }
}

function box(x0, y0, w, h, col) {
  ctx.fillStyle = "#07070b";
  ctx.fillRect(x0 * CW, y0 * CH, w * CW, h * CH);
  for (let x = 0; x < w; x++) { put(x0 + x, y0, "-", col); put(x0 + x, y0 + h - 1, "-", col); }
  for (let y = 0; y < h; y++) { put(x0, y0 + y, "|", col); put(x0 + w - 1, y0 + y, "|", col); }
  for (const [x, y] of [[x0, y0], [x0 + w - 1, y0], [x0, y0 + h - 1], [x0 + w - 1, y0 + h - 1]]) put(x, y, "+", col);
}

// ---------- definitions ----------
const ENEMY = {
  zombie: { ch: "z", col: "#9ccc65", hp: 10, speed: 38, dps: 6, xp: 1, r: 8 },
  bat: { ch: "w", col: "#b39ddb", hp: 5, speed: 122, dps: 4, xp: 1, r: 7 },
  ghost: { ch: "&", col: "#80deea", hp: 22, speed: 80, dps: 10, xp: 2, r: 8 },
  brute: { ch: "Z", col: "#ff8a65", hp: 55, speed: 30, dps: 16, xp: 5, r: 10 },
  elite: { ch: "M", col: "#ff1744", hp: 900, speed: 44, dps: 30, xp: 40, r: 16 },
};

const WEAPONS = {
  whip: { icon: "~", name: "채찍", desc: "바라보는 방향을 가로로 휩쓸기 (Lv3부터 양쪽)" },
  bolt: { icon: "/", name: "마법탄", desc: "가까운 적에게 자동 발사 (레벨마다 발수 증가)" },
  knife: { icon: ">", name: "단검", desc: "이동 방향으로 관통 단검 투척" },
  orbit: { icon: "o", name: "위성", desc: "주위를 도는 구체가 닿는 적에게 피해" },
  nova: { icon: "#", name: "충격파", desc: "주기적으로 퍼지는 고리, 적을 밀어냄" },
};
const PASSIVES = {
  vigor: { icon: "V", name: "활력", desc: "최대 체력 +20, 체력 20 회복" },
  swift: { icon: "S", name: "신속", desc: "이동 속도 +10%" },
  might: { icon: "M", name: "완력", desc: "모든 피해 +15%" },
  haste: { icon: "H", name: "가속", desc: "무기 재사용 대기시간 -8%" },
  reach: { icon: "R", name: "자력", desc: "경험치 흡수 범위 +30" },
  regen: { icon: "G", name: "재생", desc: "초당 체력 0.5 회복" },
};
const MAX_LV = 5;

// ---------- state ----------
let state = "title"; // title | play | levelup | paused | over | won
let player, enemies, shots, gems, rings, elapsed, kills, spawnAcc, events, choices, choiceIdx;
let effects = [];
let best = loadBest();
const keys = {};
let joy = null; // touch / drag joystick { ox, oy, dx, dy }

function newGame() {
  player = {
    x: 0, y: 0, hp: 100, maxHp: 100, speed: 110, faceX: 1, dirX: 1, dirY: 0,
    level: 1, xp: 0, xpNext: 5, pending: 0, magnet: 48, might: 1, cd: 1, regen: 0, hurt: 0,
    weapons: { whip: 1 }, passives: {}, timers: { whip: 0.3 }, orbitAngle: 0,
  };
  enemies = [];
  shots = [];
  gems = [];
  effects = [];
  rings = [];
  elapsed = 0;
  kills = 0;
  spawnAcc = 0;
  // Scripted beats on top of the steady spawn ramp.
  events = [
    { t: 60, kind: "swarm" }, { t: 120, kind: "swarm" }, { t: 150, kind: "elite" },
    { t: 180, kind: "swarm" }, { t: 240, kind: "swarm" }, { t: 270, kind: "elite" }, { t: 285, kind: "elite" },
  ];
  state = "play";
}

// ---------- input ----------
addEventListener("keydown", (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys[k] = true;
  if ([" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(k)) e.preventDefault();
  if (state === "title" || state === "over" || state === "won") {
    if (k === " " || k === "Enter") newGame();
  } else if (state === "levelup") {
    if (k >= "1" && k <= "3" && Number(k) <= choices.length) pick(Number(k) - 1);
    else if (k === "ArrowUp" || k === "w") choiceIdx = (choiceIdx + choices.length - 1) % choices.length;
    else if (k === "ArrowDown" || k === "s") choiceIdx = (choiceIdx + 1) % choices.length;
    else if (k === "Enter" || k === " ") pick(choiceIdx);
  } else if (k === "p" || k === "Escape") {
    state = state === "paused" ? "play" : "paused";
  }
});
addEventListener("keyup", (e) => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
addEventListener("blur", () => { for (const k in keys) keys[k] = false; if (state === "play") state = "paused"; });

function toLocal(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}
canvas.addEventListener("pointerdown", (e) => {
  const p = toLocal(e);
  if (state === "title" || state === "over" || state === "won") { newGame(); return; }
  if (state === "paused") { state = "play"; return; }
  if (state === "levelup") {
    const row = Math.floor(p.y / CH);
    const i = choiceRows().findIndex((r) => row >= r && row < r + 3);
    if (i >= 0) pick(i);
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  joy = { ox: p.x, oy: p.y, dx: 0, dy: 0 };
});
canvas.addEventListener("pointermove", (e) => {
  if (!joy) return;
  const p = toLocal(e);
  const dx = p.x - joy.ox, dy = p.y - joy.oy;
  const len = Math.hypot(dx, dy);
  const k = len > 6 ? Math.min(1, len / 40) / len : 0;
  joy.dx = dx * k;
  joy.dy = dy * k;
});
const endJoy = () => { joy = null; };
canvas.addEventListener("pointerup", endJoy);
canvas.addEventListener("pointercancel", endJoy);

// ---------- level-up ----------
function rollChoices() {
  const pool = [];
  for (const k in WEAPONS) if ((player.weapons[k] || 0) < MAX_LV) pool.push({ kind: "weapon", key: k });
  for (const k in PASSIVES) if ((player.passives[k] || 0) < MAX_LV) pool.push({ kind: "passive", key: k });
  for (let i = pool.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  choices = pool.slice(0, 3);
  if (!choices.length) choices = [{ kind: "heal" }];
  choiceIdx = 0;
}

function pick(i) {
  const c = choices[i];
  if (c.kind === "weapon") {
    player.weapons[c.key] = (player.weapons[c.key] || 0) + 1;
    if (!(c.key in player.timers)) player.timers[c.key] = 0.2;
  } else if (c.kind === "passive") {
    player.passives[c.key] = (player.passives[c.key] || 0) + 1;
    if (c.key === "vigor") { player.maxHp += 20; player.hp = Math.min(player.maxHp, player.hp + 20); }
    if (c.key === "swift") player.speed *= 1.1;
    if (c.key === "might") player.might += 0.15;
    if (c.key === "haste") player.cd *= 0.92;
    if (c.key === "reach") player.magnet += 30;
    if (c.key === "regen") player.regen += 0.5;
  } else {
    player.hp = player.maxHp;
  }
  player.pending--;
  if (player.pending > 0) rollChoices();
  else state = "play";
}

// ---------- combat ----------
function hit(e, dmg, kx, ky) {
  if (e.dead) return;
  e.hp -= dmg * player.might;
  e.flash = 0.08;
  e.kx += kx;
  e.ky += ky;
  if (e.hp <= 0) {
    e.dead = true;
    kills++;
    effects.push({ x: e.x, y: e.y, ch: "x", col: "#555", t: 0.25 });
    gems.push({ x: e.x, y: e.y, v: ENEMY[e.type].xp });
    if (Math.random() < 0.012) gems.push({ x: e.x + 6, y: e.y, heal: 25 });
  }
}

function spawnEnemy(type, angle) {
  if (enemies.length >= MAX_ENEMIES && type !== "elite") return;
  let a = angle ?? Math.random() * Math.PI * 2;
  // Bias spawns toward where the player is heading so running in a straight line is not a free win.
  if (angle === undefined && player.moving && Math.random() < 0.6) a = Math.atan2(player.dirY, player.dirX) + (Math.random() - 0.5) * 2.2;
  const d = Math.hypot(W / 2, H / 2) + 24; // always just outside the visible area
  const def = ENEMY[type];
  const hp = def.hp * (1 + elapsed / 75 + (elapsed / 150) ** 2);
  enemies.push({ type, x: player.x + Math.cos(a) * d, y: player.y + Math.sin(a) * d, hp, kx: 0, ky: 0, flash: 0, orbitCd: 0, dead: false });
}

function pickType() {
  const r = Math.random();
  if (elapsed > 150 && r < 0.12) return "brute";
  if (elapsed > 90 && r < 0.3) return "ghost";
  if (elapsed > 30 && r < 0.55) return "bat";
  return "zombie";
}

function nearestEnemies(n, range) {
  return enemies
    .filter((e) => !e.dead && Math.hypot(e.x - player.x, e.y - player.y) < range)
    .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))
    .slice(0, n);
}

const FIRE = {
  whip(l) {
    const reach = 70 + 10 * l;
    const sides = l >= 3 ? [player.faceX, -player.faceX] : [player.faceX];
    for (const dir of sides) {
      for (const e of enemies) {
        const dx = (e.x - player.x) * dir;
        if (dx > -6 && dx < reach && Math.abs(e.y - player.y) < 26) hit(e, 10 + 4 * l, dir * 90, 0);
      }
      for (let x = 10; x < reach; x += CW) effects.push({ x: player.x + dir * x, y: player.y, ch: "~", col: "#e0e0e0", t: 0.14 });
    }
    return 1.3;
  },
  bolt(l) {
    for (const t of nearestEnemies(1 + Math.floor(l / 2), 420)) {
      const a = Math.atan2(t.y - player.y, t.x - player.x);
      shots.push({ kind: "bolt", x: player.x, y: player.y, vx: Math.cos(a) * 280, vy: Math.sin(a) * 280, dmg: 8 + 3 * l, pierce: l >= 5 ? 2 : 1, life: 1.6, hits: new Set() });
    }
    return 1.1 - 0.08 * l;
  },
  knife(l) {
    const n = l >= 5 ? 3 : l >= 3 ? 2 : 1;
    const base = Math.atan2(player.dirY, player.dirX);
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.18;
      shots.push({ kind: "knife", x: player.x, y: player.y, vx: Math.cos(a) * 400, vy: Math.sin(a) * 400, dmg: 6 + 3 * l, pierce: 1 + Math.floor(l / 2), life: 0.9, hits: new Set() });
    }
    return 0.7 - 0.05 * l;
  },
  nova(l) {
    rings.push({ x: player.x, y: player.y, r: 0, max: 90 + 12 * l, dmg: 15 + 6 * l, t: 0, hits: new Set() });
    return 4 - 0.35 * l;
  },
};

// ---------- update ----------
function levelCheck() {
  while (player.xp >= player.xpNext) {
    player.xp -= player.xpNext;
    player.level++;
    player.xpNext = 3 + player.level * 3;
    player.pending++;
  }
  if (player.pending > 0) { rollChoices(); state = "levelup"; }
}

function update(dt) {
  for (const fx of effects) fx.t -= dt;
  effects = effects.filter((fx) => fx.t > 0);
  if (state !== "play") return;

  elapsed += dt;
  while (events.length && elapsed >= events[0].t) {
    const ev = events.shift();
    if (ev.kind === "swarm") {
      const n = Math.round(14 + elapsed / 10);
      for (let i = 0; i < n; i++) spawnEnemy("bat", (i / n) * Math.PI * 2);
    }
    else spawnEnemy("elite");
  }
  spawnAcc += dt * (0.7 + elapsed / 15);
  while (spawnAcc >= 1) { spawnAcc--; spawnEnemy(pickType()); }

  // movement
  let mx = (keys.d || keys.ArrowRight ? 1 : 0) - (keys.a || keys.ArrowLeft ? 1 : 0);
  let my = (keys.s || keys.ArrowDown ? 1 : 0) - (keys.w || keys.ArrowUp ? 1 : 0);
  if (joy && (joy.dx || joy.dy)) { mx = joy.dx; my = joy.dy; }
  const len = Math.hypot(mx, my);
  player.moving = len > 0;
  if (len > 0) {
    const s = Math.min(1, len) / len;
    player.x += mx * s * player.speed * dt;
    player.y += my * s * player.speed * dt;
    player.dirX = mx / len;
    player.dirY = my / len;
    if (Math.abs(mx) > 0.2) player.faceX = Math.sign(mx);
  }
  player.hp = Math.min(player.maxHp, player.hp + player.regen * dt);
  player.hurt = Math.max(0, player.hurt - dt);

  // weapons
  for (const k in player.weapons) {
    if (k === "orbit") continue;
    player.timers[k] -= dt;
    if (player.timers[k] <= 0) player.timers[k] = FIRE[k](player.weapons[k]) * player.cd;
  }
  const orbitLv = player.weapons.orbit || 0;
  if (orbitLv) {
    player.orbitAngle += dt * 3.2;
    for (const b of orbitBalls()) {
      for (const e of enemies) {
        if (e.orbitCd <= 0 && Math.hypot(e.x - b.x, e.y - b.y) < ENEMY[e.type].r + 8) {
          hit(e, 5 + 2 * orbitLv, (e.x - player.x) * 0.8, (e.y - player.y) * 0.8);
          e.orbitCd = 0.4;
        }
      }
    }
  }

  for (const s of shots) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.life -= dt;
    for (const e of enemies) {
      if (e.dead || s.hits.has(e) || Math.hypot(e.x - s.x, e.y - s.y) > ENEMY[e.type].r + 5) continue;
      s.hits.add(e);
      hit(e, s.dmg, s.vx * 0.15, s.vy * 0.15);
      if (--s.pierce <= 0) { s.life = 0; break; }
    }
  }
  shots = shots.filter((s) => s.life > 0);

  for (const ring of rings) {
    ring.t += dt;
    ring.r = ring.max * Math.min(1, ring.t / 0.45);
    for (const e of enemies) {
      if (ring.hits.has(e)) continue;
      const d = Math.hypot(e.x - ring.x, e.y - ring.y);
      if (d < ring.r) {
        ring.hits.add(e);
        hit(e, ring.dmg, ((e.x - ring.x) / (d || 1)) * 220, ((e.y - ring.y) / (d || 1)) * 220);
      }
    }
  }
  rings = rings.filter((r) => r.t < 0.55);

  // enemies: chase, separate, touch damage
  // Enemies start at 80% speed and reach full speed at 4:00, so early fast enemies can still be outrun.
  const speedMul = 0.8 + 0.2 * Math.min(1, elapsed / 240);
  const grid = new Map();
  for (const e of enemies) {
    const key = ((e.x / 16) | 0) * 100003 + ((e.y / 16) | 0);
    const cell = grid.get(key);
    if (cell) cell.push(e); else grid.set(key, [e]);
  }
  for (const e of enemies) {
    if (e.dead) continue;
    const def = ENEMY[e.type];
    const dx = player.x - e.x, dy = player.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    // Wandering too far behind (player outran it): bring it back around the edge.
    if (d > 900) {
      const a = Math.random() * Math.PI * 2, r = Math.hypot(W / 2, H / 2) + 24;
      e.x = player.x + Math.cos(a) * r;
      e.y = player.y + Math.sin(a) * r;
      continue;
    }
    const spd = def.speed * speedMul;
    let vx = (dx / d) * spd, vy = (dy / d) * spd;
    if (e.type === "bat") vy += Math.sin(elapsed * 8 + e.x * 0.05) * 30;
    e.x += (vx + e.kx) * dt;
    e.y += (vy + e.ky) * dt;
    const decay = Math.pow(0.002, dt);
    e.kx *= decay;
    e.ky *= decay;
    e.flash -= dt;
    e.orbitCd -= dt;

    const gx = (e.x / 16) | 0, gy = (e.y / 16) | 0;
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const cell = grid.get((gx + ox) * 100003 + (gy + oy));
      if (!cell) continue;
      for (const o of cell) {
        if (o === e) continue;
        const sx = e.x - o.x, sy = e.y - o.y;
        const sd = Math.hypot(sx, sy);
        const min = def.r + ENEMY[o.type].r - 4;
        if (sd > 0 && sd < min) {
          const push = ((min - sd) / sd) * 0.5;
          e.x += sx * push;
          e.y += sy * push;
        }
      }
    }
    if (d < def.r + 7) {
      player.hp -= def.dps * dt;
      player.hurt = 0.15;
    }
  }
  enemies = enemies.filter((e) => !e.dead);

  // pickups
  for (const g of gems) {
    const dx = player.x - g.x, dy = player.y - g.y;
    const d = Math.hypot(dx, dy);
    if (d < player.magnet || g.pull) {
      g.pull = true;
      g.x += (dx / (d || 1)) * 320 * dt;
      g.y += (dy / (d || 1)) * 320 * dt;
    }
    if (d < 10) {
      g.taken = true;
      if (g.heal) player.hp = Math.min(player.maxHp, player.hp + g.heal);
      else player.xp += g.v;
    }
  }
  gems = gems.filter((g) => !g.taken);
  // Thousands of uncollected gems slow every frame; fold the oldest into one big gem.
  if (gems.length > 500) {
    const old = gems.splice(0, 100).filter((g) => !g.heal);
    if (old.length) gems.push({ x: old[0].x, y: old[0].y, v: old.reduce((s, g) => s + g.v, 0) });
  }

  if (player.hp <= 0) { state = "over"; saveBest(); return; }
  if (elapsed >= RUN_TIME) { state = "won"; saveBest(); return; }
  levelCheck();
}

function orbitBalls() {
  const l = player.weapons.orbit || 0;
  const n = 1 + l;
  const r = 46 + 4 * l;
  return Array.from({ length: n }, (_, i) => {
    const a = player.orbitAngle + (i / n) * Math.PI * 2;
    return { x: player.x + Math.cos(a) * r, y: player.y + Math.sin(a) * r * 0.8 };
  });
}

// ---------- render ----------
let camX = 0, camY = 0;
const cellX = (x) => Math.floor(x / CW) - camX;
const cellY = (y) => Math.floor(y / CH) - camY;

function floorAt(gx, gy) {
  let h = Math.imul(gx, 374761393) + Math.imul(gy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const r = ((h ^ (h >>> 16)) >>> 0) % 1000;
  if (r < 40) return [".", "#2a2a36"];
  if (r < 52) return [",", "#26301f"];
  if (r < 58) return ['"', "#2c3a26"];
  if (r < 60) return ["`", "#34343e"];
  return null;
}

const BOLT_CH = ["-", "\\", "|", "/"];
const KNIFE_CH = [">", "v", "<", "^"];

function drawWorld() {
  camX = Math.floor(player.x / CW) - COLS / 2;
  camY = Math.floor(player.y / CH) - ROWS / 2;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const f = floorAt(x + camX, y + camY);
    if (f) put(x, y, f[0], f[1]);
  }
  for (const g of gems) {
    if (g.heal) put(cellX(g.x), cellY(g.y), "+", "#ff5252");
    else put(cellX(g.x), cellY(g.y), "*", g.v >= 20 ? "#ff5252" : g.v >= 4 ? "#69f0ae" : "#4dd0e1");
  }
  for (const fx of effects) put(cellX(fx.x), cellY(fx.y), fx.ch, fx.col);
  for (const e of enemies) {
    const def = ENEMY[e.type];
    const col = e.flash > 0 ? "#ffffff" : def.col;
    const cx = cellX(e.x), cy = cellY(e.y);
    if (e.type === "elite") { put(cx - 1, cy, "{", col); put(cx + 1, cy, "}", col); put(cx, cy - 1, "^", col); }
    put(cx, cy, def.ch, col);
  }
  for (const ring of rings) {
    const n = Math.max(8, Math.ceil((ring.r * Math.PI * 2) / 10));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      put(cellX(ring.x + Math.cos(a) * ring.r), cellY(ring.y + Math.sin(a) * ring.r), "#", "#ffab40");
    }
  }
  if (player.weapons.orbit) for (const b of orbitBalls()) put(cellX(b.x), cellY(b.y), "o", "#ea80fc");
  for (const s of shots) {
    const a = Math.atan2(s.vy, s.vx);
    if (s.kind === "bolt") put(cellX(s.x), cellY(s.y), BOLT_CH[((Math.round(a / (Math.PI / 4)) % 4) + 4) % 4], "#ffee58");
    else put(cellX(s.x), cellY(s.y), KNIFE_CH[((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4], "#cfd8dc");
  }
  put(cellX(player.x), cellY(player.y), "@", player.hurt > 0 ? "#ff5252" : "#ffffff");
}

function bar(value, max, width) {
  const n = Math.max(0, Math.min(width, Math.round((value / max) * width)));
  return "#".repeat(n) + "-".repeat(width - n);
}
const clock = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function drawHud() {
  ctx.fillStyle = "rgba(5,5,7,0.85)";
  ctx.fillRect(0, 0, W, CH);
  ctx.fillRect(0, H - CH, W, CH);
  putText(1, 0, `HP[${bar(player.hp, player.maxHp, 10)}]`, "#ff5252");
  putText(17, 0, `LV${String(player.level).padStart(2, " ")}[${bar(player.xp, player.xpNext, 12)}]`, "#4dd0e1");
  putText(37, 0, clock(Math.max(0, RUN_TIME - elapsed)), elapsed > RUN_TIME - 30 ? "#ffee58" : "#ffffff");
  putText(46, 0, `KILLS ${kills}`, "#9e9e9e");
  let x = 1;
  for (const k in player.weapons) { putText(x, ROWS - 1, `${WEAPONS[k].icon}${player.weapons[k]}`, "#ffee58"); x += 4; }
  x += 1;
  for (const k in player.passives) { putText(x, ROWS - 1, `${PASSIVES[k].icon}${player.passives[k]}`, "#90a4ae"); x += 4; }
  putText(COLS - 9, ROWS - 1, "P:pause", "#555");
}

// Hand-drawn 5x5 block letters for the title.
const GLYPHS = {
  H: ["#   #", "#   #", "#####", "#   #", "#   #"],
  O: [" ### ", "#   #", "#   #", "#   #", " ### "],
  R: ["#### ", "#   #", "#### ", "#  # ", "#   #"],
  D: ["#### ", "#   #", "#   #", "#   #", "#### "],
  E: ["#####", "#    ", "#### ", "#    ", "#####"],
};

function drawTitle(now) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const f = floorAt(x + Math.floor(now / 400), y);
    if (f) put(x, y, f[0], f[1]);
  }
  const word = "HORDE";
  const left = Math.floor((COLS - word.length * 6 + 1) / 2);
  putText(left + 9, 3, "A  S  C  I  I", "#9e9e9e");
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < word.length; i++) {
      const g = GLYPHS[word[i]][row];
      for (let c = 0; c < 5; c++) if (g[c] === "#") put(left + i * 6 + c, 5 + row, "#", `hsl(${(i * 18 + row * 6 + now / 20) % 40}, 90%, 60%)`);
    }
  }
  // a little scene: the hero surrounded by the horde
  const cx = COLS / 2, cy = 15;
  const t = now / 1000;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + t * 0.4;
    const r = 6 + Math.sin(t * 2 + i) * 1.2;
    const types = ["z", "w", "&", "Z"];
    put(Math.round(cx + Math.cos(a) * r * 1.8), Math.round(cy + Math.sin(a) * r * 0.55), types[i % 4], Object.values(ENEMY)[i % 4].col);
  }
  for (let i = 0; i < 3; i++) {
    const a = t * 3 + (i / 3) * Math.PI * 2;
    put(Math.round(cx + Math.cos(a) * 3), Math.round(cy + Math.sin(a) * 1.2), "o", "#ea80fc");
  }
  put(cx, cy, "@", "#ffffff");
}

function drawTitleText(now) {
  ctx.textAlign = "center";
  ctx.font = UI_FONT;
  ctx.fillStyle = "#cfd8dc";
  ctx.fillText("5분 동안 몰려오는 적에게서 살아남으세요. 공격은 자동입니다.", W / 2, 20 * CH);
  ctx.fillStyle = "#90a4ae";
  ctx.fillText("이동: WASD / 방향키 / 화면 드래그 · 레벨업: 1·2·3 또는 클릭 · 일시정지: P", W / 2, 21.3 * CH);
  if (best.time > 0) ctx.fillText(`최고 기록  ${clock(best.time)} 생존 · ${best.kills} 처치`, W / 2, 23 * CH);
  ctx.globalAlpha = 0.55 + 0.45 * Math.sin(now / 280);
  ctx.font = 'bold 20px ui-monospace, Consolas, monospace';
  ctx.fillStyle = "#ffffff";
  ctx.fillText("[ PRESS ENTER / TAP ]", W / 2, 25.5 * CH);
  ctx.globalAlpha = 1;
}

function choiceRows() { return choices.map((_, i) => 9 + i * 4); }

function drawLevelUp() {
  const bx = 10, bw = COLS - 20;
  box(bx, 6, bw, 4 + choices.length * 4, "#4dd0e1");
  putText(bx + Math.floor((bw - 12) / 2), 6, " LEVEL UP! ", "#ffee58");
  const rows = choiceRows();
  choices.forEach((c, i) => {
    const sel = i === choiceIdx;
    putText(bx + 2, rows[i], sel ? ">" : " ", "#ffee58");
    putText(bx + 4, rows[i], `[${i + 1}]`, sel ? "#ffee58" : "#9e9e9e");
    const def = c.kind === "weapon" ? WEAPONS[c.key] : c.kind === "passive" ? PASSIVES[c.key] : null;
    if (def) putText(bx + 9, rows[i], def.icon, c.kind === "weapon" ? "#ffee58" : "#90a4ae");
  });
}

function drawLevelUpText() {
  const bx = 10;
  ctx.textAlign = "left";
  choiceRows().forEach((row, i) => {
    const c = choices[i];
    const sel = i === choiceIdx;
    let name, desc, tag;
    if (c.kind === "heal") { name = "회복"; desc = "체력을 모두 회복"; tag = ""; }
    else {
      const def = c.kind === "weapon" ? WEAPONS[c.key] : PASSIVES[c.key];
      const lv = (c.kind === "weapon" ? player.weapons : player.passives)[c.key] || 0;
      name = def.name;
      desc = def.desc;
      tag = lv ? `Lv${lv} → ${lv + 1}` : "NEW";
    }
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.fillStyle = sel ? "#ffffff" : "#cfd8dc";
    ctx.fillText(name, (bx + 11) * CW, row * CH + CH / 2 + 1);
    ctx.fillStyle = tag === "NEW" ? "#69f0ae" : "#4dd0e1";
    ctx.fillText(tag, (bx + 11) * CW + ctx.measureText(name).width + 10, row * CH + CH / 2 + 1);
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillStyle = "#90a4ae";
    ctx.fillText(desc, (bx + 11) * CW, (row + 1) * CH + CH / 2);
  });
}

function drawEnd() {
  const won = state === "won";
  box(14, 9, COLS - 28, 11, won ? "#69f0ae" : "#ff5252");
  const title = won ? "S U R V I V E D" : "Y O U   D I E D";
  putText(Math.floor((COLS - title.length) / 2), 11, title, won ? "#69f0ae" : "#ff5252");
  const lines = [`time   ${clock(elapsed)}`, `kills  ${kills}`, `level  ${player.level}`, `best   ${clock(best.time)} / ${best.kills}`];
  lines.forEach((l, i) => putText(22, 13 + i, l, i === 3 ? "#9e9e9e" : "#ffffff"));
  putText(Math.floor((COLS - 24) / 2), 18, "[ ENTER / TAP: RETRY ]", "#ffee58");
}

function render(now) {
  ctx.fillStyle = "#0a0a0f";
  ctx.fillRect(0, 0, W, H);
  clearBuf();
  if (state === "title") {
    drawTitle(now);
    flush();
    drawTitleText(now);
    return;
  }
  drawWorld();
  flush();

  clearBuf();
  drawHud();
  if (state === "paused") putText(Math.floor((COLS - 8) / 2), ROWS / 2 - 1, "PAUSED", "#ffffff");
  if (joy) {
    put(Math.floor(joy.ox / CW), Math.floor(joy.oy / CH), "O", "#555");
    put(Math.floor((joy.ox + joy.dx * 40) / CW), Math.floor((joy.oy + joy.dy * 40) / CH), "+", "#888");
  }
  if (state === "levelup" || state === "over" || state === "won") {
    flush();
    clearBuf();
    ctx.fillStyle = "rgba(5,5,7,0.6)";
    ctx.fillRect(0, CH, W, H - 2 * CH);
    if (state === "levelup") drawLevelUp(); else drawEnd();
  }
  flush();
  if (state === "levelup") drawLevelUpText();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  update(dt);
  render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
