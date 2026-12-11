"use strict";

const canvas = document.getElementById("screen");
const ctx = canvas.getContext("2d");

// The world is measured in units where one character cell is CW x CH.
// How many cells fit (COLS x ROWS) follows the window; see fitCanvas().
const CW = 12;
const CH = 22;
const REF_AREA = 768 * 660; // a window of this area shows cells at scale 1
const MIN_SCALE = 0.85; // below this the letters are too small to read on a phone
const MAX_SCALE = 2.5;
const MIN_COLS = 31; // the title word and the level-up box need this much
const MIN_ROWS = 20;
const RUN_TIME = 300; // survive 5:00 to win
const MAX_ENEMIES = 400;
const MAX_EFFECTS = 400;
const BEST_KEY = "ascii-horde.best";
const FONT = 'bold 19px ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';
const INPUT_LOCK = 0.7; // seconds an end screen ignores input, so a held drag does not skip it
const PICK_LOCK = 0.3;
const HINT_TIME = 7;
const HEX_DAMAGE = 12;
const HEX_SPEED = 90;
const WITCH_CAST = 2.8;
const CHEST_HEAL = 30;

let COLS = 64, ROWS = 30, W = COLS * CW, H = ROWS * CH;
let scale = 1, offX = 0, offY = 0, dpr = 1;
let bufCh = [], bufCol = [];
// The world layer is placed in whole device pixels so it can scroll smoothly and stay sharp.
let pxScale = 1; // device pixels per world unit
let anchorX = 0, anchorY = 0; // device pixel where the player's letter sits
let drawL = 0, drawR = 0, drawT = 0, drawB = 0; // letters centred outside this box are skipped
let cellSeen = new Uint8Array(0), seenCols = 0, seenRows = 0;

// Fills the window: picks a cell size from the window's area, then as many whole cells as fit.
function fitCanvas() {
  const vw = Math.max(1, innerWidth), vh = Math.max(1, innerHeight);
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const want = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.sqrt((vw * vh) / REF_AREA)));
  COLS = Math.max(MIN_COLS, Math.floor(vw / (CW * want)));
  scale = vw / (COLS * CW);
  ROWS = Math.max(MIN_ROWS, Math.floor(vh / (CH * scale)));
  scale = Math.min(scale, vh / (ROWS * CH));
  W = COLS * CW;
  H = ROWS * CH;
  offX = (vw - W * scale) / 2;
  offY = (vh - H * scale) / 2;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  bufCh = new Array(COLS * ROWS).fill(" ");
  bufCol = new Array(COLS * ROWS).fill("");
  pxScale = dpr * scale;
  // The player sits in the middle cell of the HUD's grid (the + 1 matches the baseline nudge in flush()).
  anchorX = Math.round((offX + (Math.floor(COLS / 2) + 0.5) * CW * scale) * dpr);
  anchorY = Math.round((offY + ((Math.floor(ROWS / 2) + 0.5) * CH + 1) * scale) * dpr);
  // The world covers the whole window, or one cell past the grid when the window is far wider or taller than it.
  const cw = CW * pxScale, ch = CH * pxScale;
  drawL = Math.max(-cw / 2 - 1, offX * dpr - cw);
  drawR = Math.min(canvas.width + cw / 2 + 1, (offX + W * scale) * dpr + cw);
  drawT = Math.max(-ch / 2 - 1, offY * dpr - ch);
  drawB = Math.min(canvas.height + ch / 2 + 1, (offY + H * scale) * dpr + ch);
  seenCols = Math.ceil((drawR - drawL) / cw) + 2;
  seenRows = Math.ceil((drawB - drawT) / ch) + 2;
  cellSeen = new Uint8Array(seenCols * seenRows);
}
fitCanvas();
addEventListener("resize", fitCanvas);

function setView(dx, dy) {
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, (offX + dx) * dpr, (offY + dy) * dpr);
}

function loadBest() {
  let b = null;
  try { b = JSON.parse(localStorage.getItem(BEST_KEY)); } catch { /* storage blocked or bad data */ }
  return { time: Number(b?.time) || 0, kills: Number(b?.kills) || 0, wins: Number(b?.wins) || 0 };
}
function recordRun(won) {
  const t = Math.floor(elapsed);
  newBest = t > best.time || (t === best.time && kills > best.kills);
  if (newBest) { best.time = t; best.kills = kills; }
  if (won) best.wins++;
  try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* storage blocked */ }
}

// ---------- character buffer ----------
// Menus and the HUD are written into a COLS x ROWS grid of characters, then drawn in one pass.
// The world does not use it: see drawWorld().
function clearBuf() { bufCh.fill(" "); bufCol.fill(""); }
function put(cx, cy, ch, col) {
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return;
  const i = cy * COLS + cx;
  bufCh[i] = ch;
  bufCol[i] = col;
}
function putText(cx, cy, str, col) { for (let i = 0; i < str.length; i++) put(cx + i, cy, str[i], col); }
function centerText(cy, str, col) { putText(Math.floor((COLS - str.length) / 2), cy, str, col); }
// Centered text on its own dark plate, for HUD lines that sit on top of the world's letters.
function plateText(cy, str, col) {
  const x = Math.floor((COLS - str.length) / 2);
  ctx.fillStyle = "#0a0a0f";
  ctx.fillRect((x - 1) * CW, cy * CH, (str.length + 2) * CW, CH);
  putText(x, cy, str, col);
}

function wrap(str, width) {
  const out = [];
  let line = "";
  for (const word of str.split(" ")) {
    if (line && line.length + 1 + word.length > width) { out.push(line); line = word; }
    else line = line ? line + " " + word : word;
  }
  if (line) out.push(line);
  return out;
}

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
  // Keeps its distance and throws hexes (%) that have to be sidestepped.
  witch: { ch: "Y", col: "#f48fb1", hp: 16, speed: 56, dps: 5, xp: 3, r: 8 },
  elite: { ch: "M", col: "#ff1744", hp: 900, speed: 44, dps: 30, xp: 40, r: 16 },
};
const WITCH_FROM = 105; // seconds before the first witch
const WITCH_EVERY = 40; // one more may be alive for every this many seconds after that
const MAX_WITCHES = 6;

const WEAPONS = {
  whip: { icon: "~", name: "Whip", desc: "Sweeps the side you face. Both sides from Lv3." },
  bolt: { icon: "/", name: "Magic Bolt", desc: "Fires at the nearest enemy. More bolts as it levels." },
  knife: { icon: ">", name: "Knife", desc: "Thrown the way you move. Pierces." },
  orbit: { icon: "o", name: "Orbit", desc: "Orbs circle you, hurt on touch and block hexes." },
  nova: { icon: "#", name: "Shockwave", desc: "A ring bursts out now and then and shoves enemies back." },
};
const PASSIVES = {
  vigor: { icon: "V", name: "Vigor", desc: "Max health +20 and heal 20." },
  swift: { icon: "S", name: "Swift", desc: "Move 10% faster." },
  might: { icon: "M", name: "Might", desc: "All damage +15%." },
  haste: { icon: "H", name: "Haste", desc: "Weapons recharge 8% faster." },
  reach: { icon: "U", name: "Magnet", desc: "Pull in gems from farther away." },
  regen: { icon: "G", name: "Regen", desc: "Recover 0.5 health every second." },
};
const MAX_LV = 5;
const PAUSE_ITEMS = ["resume", "sound", "quit"];

// ---------- state ----------
let state = "title"; // title | play | levelup | paused | over | won
let player, enemies, shots, hexes, gems, rings, elapsed, kills, spawnAcc, events, choices, choiceIdx;
let effects = [];
let best = loadBest();
let newBest = false;
let banner = null; // { text, col, t }
let shake = 0;
let lockT = 0;
let hintT = 0;
let menuIdx = 0;
let touchSeen = matchMedia("(pointer: coarse)").matches;
const keys = {};
let joy = null; // touch / drag joystick { id, ox, oy, dx, dy }

function newGame() {
  player = {
    x: 0, y: 0, hp: 100, maxHp: 100, speed: 110, faceX: 1, dirX: 1, dirY: 0, moving: false,
    level: 1, xp: 0, xpNext: 5, pending: 0, magnet: 48, might: 1, cd: 1, regen: 0, hurt: 0,
    weapons: { whip: 1 }, passives: {}, timers: { whip: 0.3 }, orbitAngle: 0,
  };
  enemies = [];
  shots = [];
  hexes = [];
  gems = [];
  effects = [];
  rings = [];
  elapsed = 0;
  kills = 0;
  spawnAcc = 0;
  banner = null;
  shake = 0;
  joy = null;
  newBest = false;
  hintT = HINT_TIME;
  // Scripted beats on top of the steady spawn ramp.
  events = [
    { t: 60, kind: "swarm" }, { t: 120, kind: "swarm" }, { t: 150, kind: "elite" },
    { t: 180, kind: "swarm" }, { t: 240, kind: "swarm", text: "!! FINAL MINUTE !!" },
    { t: 270, kind: "elite" }, { t: 285, kind: "elite" },
  ];
  state = "play";
}

function setPaused(on) {
  if (on && state === "play") { state = "paused"; menuIdx = 0; joy = null; }
  else if (!on && state === "paused") state = "play";
}

function pauseAction(i) {
  const item = PAUSE_ITEMS[i];
  Sound.play("ui");
  if (item === "resume") setPaused(false);
  else if (item === "sound") { Sound.toggle(); Sound.play("ui"); }
  else state = "title";
}

function endRun(won) {
  recordRun(won);
  state = won ? "won" : "over";
  lockT = INPUT_LOCK;
  joy = null;
  shake = won ? 0 : 10;
  if (won) {
    for (const e of enemies) burst(e.x, e.y, ENEMY[e.type].col, 3);
    enemies = [];
    hexes = [];
  }
  Sound.play(won ? "win" : "lose");
}

// ---------- input ----------
addEventListener("keydown", (e) => {
  Sound.unlock();
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys[k] = true;
  if ([" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(k)) e.preventDefault();
  if (e.repeat && state !== "play") return;
  const up = k === "ArrowUp" || k === "w", down = k === "ArrowDown" || k === "s";
  const ok = k === "Enter" || k === " ";
  if (k === "m") { Sound.toggle(); Sound.play("ui"); return; }
  if (state === "title" || state === "over" || state === "won") {
    if (ok && lockT <= 0) newGame();
  } else if (state === "levelup") {
    if (lockT > 0) return;
    if (k >= "1" && k <= "3" && Number(k) <= choices.length) pick(Number(k) - 1);
    else if (up) choiceIdx = (choiceIdx + choices.length - 1) % choices.length;
    else if (down) choiceIdx = (choiceIdx + 1) % choices.length;
    else if (ok) pick(choiceIdx);
  } else if (state === "paused") {
    if (k === "p" || k === "Escape") setPaused(false);
    else if (up) menuIdx = (menuIdx + PAUSE_ITEMS.length - 1) % PAUSE_ITEMS.length;
    else if (down) menuIdx = (menuIdx + 1) % PAUSE_ITEMS.length;
    else if (ok) pauseAction(menuIdx);
  } else if (k === "p" || k === "Escape") {
    setPaused(true);
  }
});
addEventListener("keyup", (e) => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
function releaseAll() { for (const k in keys) keys[k] = false; joy = null; setPaused(true); }
addEventListener("blur", releaseAll);
document.addEventListener("visibilitychange", () => { if (document.hidden) releaseAll(); });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

function toLocal(e) {
  return { x: (e.clientX - offX) / scale, y: (e.clientY - offY) / scale };
}
// The [II] button is one row of small letters, so the tap area around it is bigger than it looks.
const onPauseButton = (p) => p.x > W - 7 * CW && p.y < 2.5 * CH;

canvas.addEventListener("pointerdown", (e) => {
  Sound.unlock();
  if (e.pointerType === "touch") touchSeen = true;
  const p = toLocal(e);
  const row = Math.floor(p.y / CH);
  if (state === "title" || state === "over" || state === "won") {
    if (lockT <= 0) newGame();
    return;
  }
  if (state === "paused") {
    const i = layoutPause().rows.findIndex((r) => row >= r - 1 && row <= r + 1);
    if (i >= 0) { menuIdx = i; pauseAction(i); }
    return;
  }
  if (state === "levelup") {
    if (lockT > 0) return;
    const i = layoutChoices().items.findIndex((it) => row >= it.row && row < it.row + it.h);
    if (i >= 0) pick(i);
    return;
  }
  if (onPauseButton(p)) { setPaused(true); return; }
  if (joy) return; // a second finger does not steal the stick
  canvas.setPointerCapture(e.pointerId);
  joy = { id: e.pointerId, ox: p.x, oy: p.y, dx: 0, dy: 0 };
});
canvas.addEventListener("pointermove", (e) => {
  if (!joy || e.pointerId !== joy.id) return;
  const p = toLocal(e);
  const dx = p.x - joy.ox, dy = p.y - joy.oy;
  const len = Math.hypot(dx, dy);
  const k = len > 6 ? Math.min(1, len / 40) / len : 0;
  joy.dx = dx * k;
  joy.dy = dy * k;
});
const endJoy = (e) => { if (joy && e.pointerId === joy.id) joy = null; };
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
  lockT = PICK_LOCK;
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
  Sound.play("pick");
  player.pending--;
  if (player.pending > 0) rollChoices();
  else state = "play";
}

// ---------- effects ----------
function addEffect(fx) { if (effects.length < MAX_EFFECTS) effects.push(fx); }

const DEBRIS = [".", "'", ",", "`", "*"];
function burst(x, y, col, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 50 + Math.random() * 90;
    addEffect({ x, y, ch: DEBRIS[(Math.random() * DEBRIS.length) | 0], col, t: 0.25 + Math.random() * 0.2, vx: Math.cos(a) * v, vy: Math.sin(a) * v });
  }
}
function floatText(x, y, str, col, t = 0.6) { addEffect({ x, y, str, col, t, vx: 0, vy: -40 }); }
function announce(text, col) { banner = { text, col, t: 3 }; }

// ---------- combat ----------
function hit(e, dmg, kx, ky) {
  if (e.dead) return;
  const amount = dmg * player.might;
  e.hp -= amount;
  e.flash = 0.08;
  e.kx += kx;
  e.ky += ky;
  Sound.play("hit");
  if (e.type === "elite") floatText(e.x, e.y - CH, String(Math.round(amount)), "#ffee58", 0.45);
  if (e.hp <= 0) {
    e.dead = true;
    kills++;
    const def = ENEMY[e.type];
    Sound.play("kill");
    addEffect({ x: e.x, y: e.y, ch: "x", col: "#777", t: 0.2, vx: 0, vy: 0 });
    burst(e.x, e.y, def.col, e.type === "elite" ? 24 : 2);
    gems.push({ x: e.x, y: e.y, v: def.xp });
    if (e.type === "elite") {
      // An elite leaves a chest: one free upgrade, so chasing it down is worth the risk.
      gems.push({ x: e.x + CW, y: e.y, chest: true });
      shake = 9;
    } else if (Math.random() < 0.012) gems.push({ x: e.x + 6, y: e.y, heal: 25 });
  }
}

function hurtPlayer(amount, jolt) {
  player.hp -= amount;
  player.hurt = 0.15;
  shake = Math.max(shake, jolt);
  Sound.play("hurt");
}

function spawnEnemy(type, angle) {
  if (enemies.length >= MAX_ENEMIES && type !== "elite") return;
  let a = angle ?? Math.random() * Math.PI * 2;
  // Bias spawns toward where the player is heading so running in a straight line is not a free win.
  if (angle === undefined && player.moving && Math.random() < 0.6) a = Math.atan2(player.dirY, player.dirX) + (Math.random() - 0.5) * 2.2;
  // Just outside the nearest edge of the view in that direction, whatever shape the window has.
  const c = Math.abs(Math.cos(a)) || 1e-6, s = Math.abs(Math.sin(a)) || 1e-6;
  const d = Math.min((W / 2 + 2 * CW) / c, (H / 2 + CH) / s);
  const def = ENEMY[type];
  const hp = def.hp * (1 + elapsed / 75 + (elapsed / 150) ** 2);
  enemies.push({
    type, x: player.x + Math.cos(a) * d, y: player.y + Math.sin(a) * d, hp, maxHp: hp,
    kx: 0, ky: 0, flash: 0, orbitCd: 0, dead: false,
    cast: 1.2 + Math.random() * 1.5, side: Math.random() < 0.5 ? 1 : -1,
  });
}

function pickType() {
  if (elapsed > WITCH_FROM && Math.random() < 0.07) {
    const allowed = Math.min(MAX_WITCHES, 2 + Math.floor((elapsed - WITCH_FROM) / WITCH_EVERY));
    if (enemies.filter((e) => e.type === "witch").length < allowed) return "witch";
  }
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
      for (let x = CW; x < reach; x += CW) addEffect({ x: player.x + dir * x, y: player.y, ch: "~", col: "#e0e0e0", t: 0.14, vx: 0, vy: 0 });
    }
    Sound.play("whip");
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
    Sound.play("nova");
    shake = Math.max(shake, 2);
    return 4 - 0.35 * l;
  },
};

// ---------- update ----------
function levelCheck() {
  let gained = false;
  while (player.xp >= player.xpNext) {
    player.xp -= player.xpNext;
    player.level++;
    player.xpNext = 3 + player.level * 3;
    player.pending++;
    gained = true;
  }
  if (player.pending > 0) {
    if (gained) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        addEffect({ x: player.x, y: player.y, ch: "*", col: "#ffee58", t: 0.5, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130 });
      }
    }
    Sound.play("level");
    rollChoices();
    state = "levelup";
  }
}

function update(dt) {
  for (const fx of effects) { fx.t -= dt; fx.x += fx.vx * dt; fx.y += fx.vy * dt; }
  effects = effects.filter((fx) => fx.t > 0);
  shake = Math.max(0, shake - dt * 30);
  lockT = Math.max(0, lockT - dt);
  if (state !== "play") return;

  elapsed += dt;
  hintT -= dt;
  if (banner && (banner.t -= dt) <= 0) banner = null;
  while (events.length && elapsed >= events[0].t) {
    const ev = events.shift();
    if (ev.kind === "swarm") {
      const n = Math.round(14 + elapsed / 10);
      for (let i = 0; i < n; i++) spawnEnemy("bat", (i / n) * Math.PI * 2);
      announce(ev.text || "!! BAT SWARM !!", "#b39ddb");
      Sound.play("swarm");
    } else {
      spawnEnemy("elite");
      announce("!! ELITE {M} !!", "#ff1744");
      Sound.play("elite");
    }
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
  const balls = orbitLv ? orbitBalls() : [];
  if (orbitLv) {
    player.orbitAngle += dt * 3.2;
    for (const b of balls) {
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
  const farAway = Math.hypot(W / 2, H / 2) + 400;
  const witchRing = Math.min(W, H) * 0.38; // witches hover inside the view, also on a narrow phone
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
    if (d > farAway) {
      const a = Math.random() * Math.PI * 2, r = Math.hypot(W / 2, H / 2) + 24;
      e.x = player.x + Math.cos(a) * r;
      e.y = player.y + Math.sin(a) * r;
      continue;
    }
    const spd = def.speed * speedMul;
    let vx = (dx / d) * spd, vy = (dy / d) * spd;
    if (e.type === "bat") vy += Math.sin(elapsed * 8 + e.x * 0.05) * 30;
    if (e.type === "witch") {
      const toward = d > witchRing ? 1 : d < witchRing * 0.75 ? -0.7 : 0;
      vx = (dx / d) * spd * toward - (dy / d) * spd * 0.5 * e.side;
      vy = (dy / d) * spd * toward + (dx / d) * spd * 0.5 * e.side;
      e.cast -= dt;
      const onScreen = Math.abs(dx) < W / 2 - CW && Math.abs(dy) < H / 2 - CH;
      if (e.cast <= 0 && onScreen) {
        // Aimed at where the player is now, not where they will be: keep moving and it misses.
        hexes.push({ x: e.x, y: e.y, vx: (dx / d) * HEX_SPEED, vy: (dy / d) * HEX_SPEED, life: 5 });
        e.cast = WITCH_CAST;
        Sound.play("hex");
      }
    }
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
    if (d < def.r + 7) hurtPlayer(def.dps * dt, 2);
  }
  enemies = enemies.filter((e) => !e.dead);

  for (const h of hexes) {
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.life -= dt;
    if (Math.hypot(h.x - player.x, h.y - player.y) < 9) {
      h.life = 0;
      hurtPlayer(HEX_DAMAGE, 6);
      floatText(player.x, player.y - CH, `-${HEX_DAMAGE}`, "#ff4081");
    } else if (balls.some((b) => Math.hypot(h.x - b.x, h.y - b.y) < 12)) {
      h.life = 0;
      burst(h.x, h.y, "#ea80fc", 2);
    }
  }
  hexes = hexes.filter((h) => h.life > 0);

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
      if (g.chest) {
        player.pending++;
        player.hp = Math.min(player.maxHp, player.hp + CHEST_HEAL);
        floatText(player.x - 4 * CW, player.y - CH, "TREASURE!", "#ffd740", 1);
        Sound.play("chest");
      } else if (g.heal) {
        player.hp = Math.min(player.maxHp, player.hp + g.heal);
        floatText(player.x - CW, player.y - CH, `+${g.heal}`, "#69f0ae");
        Sound.play("heal");
      } else {
        player.xp += g.v;
        Sound.play("gem");
      }
    }
  }
  gems = gems.filter((g) => !g.taken);
  // Thousands of uncollected gems slow every frame; fold the oldest into one big gem.
  if (gems.length > 500) {
    const old = gems.splice(0, 100);
    const xp = old.filter((g) => !g.heal && !g.chest);
    gems.push(...old.filter((g) => g.chest));
    if (xp.length) gems.push({ x: xp[0].x, y: xp[0].y, v: xp.reduce((s, g) => s + g.v, 0) });
  }

  if (player.hp <= 0) { endRun(false); return; }
  if (elapsed >= RUN_TIME) { endRun(true); return; }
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
const FLOOR = [[".", "#2a2a36"], [",", "#26301f"], ['"', "#2c3a26"], ["`", "#34343e"]];
function floorAt(gx, gy) {
  let h = Math.imul(gx, 374761393) + Math.imul(gy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const r = ((h ^ (h >>> 16)) >>> 0) % 1000;
  if (r < 40) return FLOOR[0];
  if (r < 52) return FLOOR[1];
  if (r < 58) return FLOOR[2];
  if (r < 60) return FLOOR[3];
  return null;
}

const BOLT_CH = ["-", "\\", "|", "/"];
const KNIFE_CH = [">", "v", "<", "^"];

// The world is drawn letter by letter at real positions, not through the character buffer, so it
// scrolls by pixels instead of by cells. viewX/viewY is the device pixel of world (0, 0) this frame.
// A letter lands on round(position) + view: the view is a whole number of pixels, so the ground moves
// as one piece, every letter keeps the same sharpness, and the player's letter does not move at all.
let viewX = 0, viewY = 0;
let ink = "";
function glyph(wx, wy, ch, col) {
  const px = Math.round(wx * pxScale) + viewX, py = Math.round(wy * pxScale) + viewY;
  if (px < drawL || px > drawR || py < drawT || py > drawB) return;
  if (col !== ink) { ink = col; ctx.fillStyle = col; }
  ctx.fillText(ch, px / pxScale, py / pxScale);
}

function drawWorld(now, shakeX, shakeY) {
  viewX = anchorX - Math.round(player.x * pxScale) + shakeX;
  viewY = anchorY - Math.round(player.y * pxScale) + shakeY;
  ctx.setTransform(pxScale, 0, 0, pxScale, 0, 0);
  ctx.font = FONT;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ink = "";
  // The ground stays on the world's own cells; one more row and column than fit keeps the edges filled.
  const gx0 = Math.floor((drawL - viewX) / pxScale / CW), gx1 = Math.floor((drawR - viewX) / pxScale / CW);
  const gy0 = Math.floor((drawT - viewY) / pxScale / CH), gy1 = Math.floor((drawB - viewY) / pxScale / CH);
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
    const f = floorAt(gx, gy);
    if (f) glyph(gx * CW + CW / 2, gy * CH + CH / 2, f[0], f[1]);
  }
  for (const g of gems) {
    if (g.chest) glyph(g.x, g.y, "$", Math.floor(now / 150) % 2 ? "#ffd740" : "#fff8e1");
    else if (g.heal) glyph(g.x, g.y, "+", "#69f0ae");
    else glyph(g.x, g.y, "*", g.v >= 20 ? "#ff5252" : g.v >= 4 ? "#69f0ae" : "#4dd0e1");
  }
  for (const fx of effects) if (!fx.str) glyph(fx.x, fx.y, fx.ch, fx.col);
  for (const e of enemies) {
    const def = ENEMY[e.type];
    // A witch turns white just before it throws.
    const col = e.flash > 0 || (e.type === "witch" && e.cast < 0.4) ? "#ffffff" : def.col;
    if (e.type === "elite") { glyph(e.x - CW, e.y, "{", col); glyph(e.x + CW, e.y, "}", col); glyph(e.x, e.y - CH, "^", col); }
    glyph(e.x, e.y, def.ch, col);
  }
  // A ring is the one thing still snapped to the ground's cells: its points are closer together
  // than a letter is tall, so each cell it crosses gets one # instead of a smear of them.
  if (rings.length) {
    cellSeen.fill(0);
    for (const ring of rings) {
      const n = Math.max(8, Math.ceil((ring.r * Math.PI * 2) / 10));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const gx = Math.floor((ring.x + Math.cos(a) * ring.r) / CW), gy = Math.floor((ring.y + Math.sin(a) * ring.r) / CH);
        const sx = gx - gx0 + 1, sy = gy - gy0 + 1;
        if (sx < 0 || sy < 0 || sx >= seenCols || sy >= seenRows || cellSeen[sy * seenCols + sx]) continue;
        cellSeen[sy * seenCols + sx] = 1;
        glyph(gx * CW + CW / 2, gy * CH + CH / 2, "#", "#ffab40");
      }
    }
  }
  if (player.weapons.orbit) for (const b of orbitBalls()) glyph(b.x, b.y, "o", "#ea80fc");
  for (const s of shots) {
    const a = Math.atan2(s.vy, s.vx);
    if (s.kind === "bolt") glyph(s.x, s.y, BOLT_CH[((Math.round(a / (Math.PI / 4)) % 4) + 4) % 4], "#ffee58");
    else glyph(s.x, s.y, KNIFE_CH[((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4], "#cfd8dc");
  }
  for (const h of hexes) glyph(h.x, h.y, "%", "#ff4081");
  glyph(player.x, player.y, "@", player.hurt > 0 ? "#ff5252" : "#ffffff");
  for (const fx of effects) if (fx.str) for (let i = 0; i < fx.str.length; i++) glyph(fx.x + i * CW, fx.y, fx.str[i], fx.col);
}

function bar(value, max, width) {
  const n = Math.max(0, Math.min(width, Math.round((value / max) * width)));
  return "#".repeat(n) + "-".repeat(width - n);
}
const clock = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function drawHud(now) {
  // The strips run past the grid so the leftover pixels at the window's edge are covered too.
  ctx.fillStyle = "#050507";
  ctx.fillRect(-CW, -CH, W + 2 * CW, 3 * CH);
  ctx.fillRect(-CW, H - CH, W + 2 * CW, 2 * CH);
  const blink = Math.floor(now / 200) % 2 === 0;
  const low = player.hp < player.maxHp * 0.3;
  // Narrow windows shorten the bar so it never touches the clock in the middle.
  const hpW = Math.max(6, Math.min(16, Math.floor(COLS / 4), Math.floor((COLS - 5) / 2) - 6));
  putText(1, 0, `HP[${bar(player.hp, player.maxHp, hpW)}]`, low && blink ? "#ffffff" : "#ff5252");
  centerText(0, clock(Math.max(0, RUN_TIME - elapsed)), elapsed > RUN_TIME - 30 ? "#ffee58" : "#ffffff");
  putText(COLS - 5, 0, "[II]", "#b0bec5");
  const k = `x${kills}`;
  const lv = `LV${String(player.level).padStart(2, " ")}[`;
  putText(1, 1, `${lv}${bar(player.xp, player.xpNext, COLS - 4 - lv.length - k.length)}]`, "#4dd0e1");
  putText(COLS - 1 - k.length, 1, k, "#9e9e9e");

  const owned = [
    ...Object.keys(player.weapons).map((key) => [WEAPONS[key].icon + player.weapons[key], "#ffee58"]),
    ...Object.keys(player.passives).map((key) => [PASSIVES[key].icon + player.passives[key], "#90a4ae"]),
  ];
  const step = owned.length * 3 <= COLS - 2 ? 3 : 2;
  owned.forEach(([str, col], i) => putText(1 + i * step, ROWS - 1, str, col));

  const elite = enemies.find((e) => e.type === "elite");
  if (elite) plateText(2, `{M}[${bar(elite.hp, elite.maxHp, Math.min(20, COLS - 12))}]`, "#ff1744");
  if (banner && (banner.t > 2 ? blink : true)) plateText(4, banner.text, banner.col);
  if (hintT > 0 && state === "play") {
    const col = hintT < 1 ? "#555" : "#cfd8dc";
    plateText(ROWS - 5, touchSeen ? "Drag anywhere to move" : "Move: WASD or arrow keys", col);
    plateText(ROWS - 4, "Attacks fire on their own", col);
  }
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
  const left = Math.floor((COLS - (word.length * 6 - 1)) / 2);
  const top = ROWS >= 26 ? 3 : 1;
  centerText(top, "A  S  C  I  I", "#9e9e9e");
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < word.length; i++) {
      const g = GLYPHS[word[i]][row];
      for (let c = 0; c < 5; c++) if (g[c] === "#") put(left + i * 6 + c, top + 2 + row, "#", `hsl(${(i * 18 + row * 6 + now / 20) % 40}, 90%, 60%)`);
    }
  }

  // The text block sits at the bottom; the little scene takes whatever rows are left in between.
  const textW = Math.min(COLS - 4, 66);
  const lines = [];
  for (const l of wrap("Survive the horde for 5:00. Attacks fire on their own.", textW)) lines.push([l, "#cfd8dc"]);
  const controls = touchSeen
    ? "Drag anywhere to move. Tap an upgrade to take it."
    : "Move: WASD / arrows - Upgrade: 1 2 3 - Pause: P - Sound: M";
  for (const l of wrap(controls, textW)) lines.push([l, "#90a4ae"]);
  if (best.time > 0) lines.push([`BEST ${clock(best.time)}  x${best.kills}${best.wins ? `  WINS ${best.wins}` : ""}`, "#ffee58"]);
  lines.push(["", ""]);
  lines.push([touchSeen ? "[ TAP TO START ]" : "[ PRESS ENTER OR CLICK ]", Math.floor(now / 450) % 2 ? "#ffffff" : "#78909c"]);
  const textTop = ROWS - 1 - lines.length;
  lines.forEach(([str, col], i) => centerText(textTop + i, str, col));

  // a little scene: the hero surrounded by the horde
  const sceneTop = top + 8, space = textTop - 1 - sceneTop;
  if (space < 3) return;
  const cx = Math.floor(COLS / 2), cy = sceneTop + Math.floor(space / 2);
  const ry = Math.min(3.3, (space - 1) / 2), rx = Math.min(ry * 3.3, COLS / 2 - 2);
  const t = now / 1000;
  const types = ["zombie", "bat", "ghost", "brute"];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + t * 0.4;
    const wobble = 1 + Math.sin(t * 2 + i) * 0.2;
    const def = ENEMY[types[i % 4]];
    put(Math.round(cx + Math.cos(a) * rx * wobble), Math.round(cy + Math.sin(a) * ry * wobble), def.ch, def.col);
  }
  if (ry >= 2) for (let i = 0; i < 3; i++) {
    const a = t * 3 + (i / 3) * Math.PI * 2;
    put(Math.round(cx + Math.cos(a) * 3), Math.round(cy + Math.sin(a) * 1.2), "o", "#ea80fc");
  }
  put(cx, cy, "@", "#ffffff");
}

function choiceInfo(c) {
  if (c.kind === "heal") return { icon: "+", name: "Rest", desc: "Recover all health.", tag: "", col: "#69f0ae" };
  const def = c.kind === "weapon" ? WEAPONS[c.key] : PASSIVES[c.key];
  const lv = (c.kind === "weapon" ? player.weapons : player.passives)[c.key] || 0;
  return { icon: def.icon, name: def.name, desc: def.desc, tag: lv ? `Lv${lv}>${lv + 1}` : "NEW", col: c.kind === "weapon" ? "#ffee58" : "#90a4ae" };
}

// Where the level-up box and its rows are. Drawing and tapping both use this, so they cannot drift apart.
function layoutChoices() {
  const bw = Math.min(COLS - 2, 50);
  const x0 = Math.floor((COLS - bw) / 2);
  const items = choices.map((c) => {
    const info = choiceInfo(c);
    const lines = wrap(info.desc, bw - 8);
    return { info, lines, row: 0, h: lines.length + 2 }; // name, description, one empty row
  });
  const h = 3 + items.reduce((sum, it) => sum + it.h, 0);
  const y0 = Math.max(0, Math.floor((ROWS - h) / 2));
  let row = y0 + 2;
  for (const it of items) { it.row = row; row += it.h; }
  return { x0, y0, bw, h, items };
}

function drawLevelUp() {
  const { x0, y0, bw, h, items } = layoutChoices();
  box(x0, y0, bw, h, "#4dd0e1");
  centerText(y0, " LEVEL UP! ", "#ffee58");
  items.forEach((it, i) => {
    const sel = i === choiceIdx;
    if (sel) {
      ctx.fillStyle = "#12202a";
      ctx.fillRect((x0 + 1) * CW, it.row * CH, (bw - 2) * CW, (it.h - 1) * CH);
    }
    putText(x0 + 2, it.row, `${sel ? ">" : " "}[${i + 1}]`, sel ? "#ffee58" : "#9e9e9e");
    putText(x0 + 7, it.row, it.info.icon, it.info.col);
    putText(x0 + 9, it.row, it.info.name, sel ? "#ffffff" : "#cfd8dc");
    putText(x0 + bw - 2 - it.info.tag.length, it.row, it.info.tag, it.info.tag === "NEW" ? "#69f0ae" : "#4dd0e1");
    it.lines.forEach((l, j) => putText(x0 + 6, it.row + 1 + j, l, "#90a4ae"));
  });
}

function layoutPause() {
  const bw = Math.min(COLS - 2, 28);
  const x0 = Math.floor((COLS - bw) / 2);
  const h = 3 + PAUSE_ITEMS.length * 3;
  const y0 = Math.max(0, Math.floor((ROWS - h) / 2));
  // Each item is one row of text with an empty row above and below, so a finger can hit it.
  return { x0, y0, bw, h, rows: PAUSE_ITEMS.map((_, i) => y0 + 3 + i * 3) };
}

function drawPause() {
  const { x0, y0, bw, h, rows } = layoutPause();
  box(x0, y0, bw, h, "#b0bec5");
  centerText(y0, " PAUSED ", "#ffffff");
  const labels = { resume: "RESUME", sound: `SOUND: ${Sound.muted ? "OFF" : "ON"}`, quit: "QUIT TO TITLE" };
  PAUSE_ITEMS.forEach((item, i) => {
    const sel = i === menuIdx;
    if (sel) {
      ctx.fillStyle = "#1a1f26";
      ctx.fillRect((x0 + 1) * CW, (rows[i] - 1) * CH, (bw - 2) * CW, 3 * CH);
    }
    centerText(rows[i], sel ? `> ${labels[item]} <` : labels[item], sel ? "#ffee58" : "#cfd8dc");
  });
}

function drawEnd(now) {
  const won = state === "won";
  const col = won ? "#69f0ae" : "#ff5252";
  const bw = Math.min(COLS - 2, 34), h = 13;
  const x0 = Math.floor((COLS - bw) / 2), y0 = Math.max(0, Math.floor((ROWS - h) / 2));
  box(x0, y0, bw, h, col);
  centerText(y0 + 2, won ? "S U R V I V E D" : "Y O U   D I E D", col);
  if (newBest && Math.floor(now / 250) % 2) centerText(y0 + 3, "* NEW BEST *", "#ffee58");
  const stats = [["TIME", clock(elapsed)], ["KILLS", String(kills)], ["LEVEL", String(player.level)], ["BEST", `${clock(best.time)} x${best.kills}`]];
  const sx = Math.floor((COLS - 18) / 2);
  stats.forEach(([label, value], i) => {
    putText(sx, y0 + 5 + i, label, "#9e9e9e");
    putText(sx + 7, y0 + 5 + i, value, i === 3 ? "#9e9e9e" : "#ffffff");
  });
  if (lockT <= 0) centerText(y0 + 10, touchSeen ? "[ TAP TO RETRY ]" : "[ ENTER / CLICK: RETRY ]", "#ffee58");
}

function render(now) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#0a0a0f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  clearBuf();
  if (state === "title") {
    setView(0, 0);
    drawTitle(now);
    flush();
    return;
  }
  // Only the world shakes; the HUD stays put so it can still be read.
  drawWorld(now, Math.round((Math.random() - 0.5) * shake * dpr), Math.round((Math.random() - 0.5) * shake * dpr));

  setView(0, 0);
  if (player.hurt > 0 && state === "play") {
    ctx.fillStyle = "rgba(255,23,68,0.10)";
    ctx.fillRect(-CW, -CH, W + 2 * CW, H + 2 * CH);
  }
  clearBuf();
  drawHud(now);
  if (joy) {
    put(Math.floor(joy.ox / CW), Math.floor(joy.oy / CH), "O", "#555");
    put(Math.floor((joy.ox + joy.dx * 40) / CW), Math.floor((joy.oy + joy.dy * 40) / CH), "+", "#888");
  }
  flush();
  if (state === "play") return;

  clearBuf();
  ctx.fillStyle = "rgba(5,5,7,0.6)";
  ctx.fillRect(-CW, 2 * CH, W + 2 * CW, H - 3 * CH);
  if (state === "levelup") drawLevelUp();
  else if (state === "paused") drawPause();
  else drawEnd(now);
  flush();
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
