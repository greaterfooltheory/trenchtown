// Trenchtown: a shared mining town for the trenches.
// Demo build: everything runs in the browser. Other trenchers are simulated until the live server is switched on.
(() => {
"use strict";
const CFG = Object.assign({ TICKER: "$TOWN", CA: "", MIN_HOLD_USD: 25, RUSH_EVERY_S: 900, FIRST_RUSH_S: 45, POT_SOL: null, UNLOCK_X: 330, SEED: 1337 }, window.TOWN || {});
const PROMO = /[?&]promo/.test(location.search), BOTS = PROMO || /[?&]bots/.test(location.search);
const SB = CFG.SUPABASE_URL, SBK = CFG.SUPABASE_KEY, SBH = { apikey: SBK, Authorization: `Bearer ${SBK}`, "Content-Type": "application/json" };
const rpc = (fn, body) => fetch(`${SB}/rest/v1/rpc/${fn}`, { method: "POST", headers: SBH, body: JSON.stringify(body) }).then(r => r.json());
const getv = (view, q = "") => fetch(`${SB}/rest/v1/${view}?${q}`, { headers: SBH }).then(r => r.json());
let roundInfo = null, roundTotal = 0, board = [], payouts = [];
const T = 16, WW = 400, WH = 150;
const $ = id => document.getElementById(id);
const cv = $("game"), g = cv.getContext("2d");
let VW = 480, VH = 270, SCALE = 3;

// ---------- tiny bitmap font (drawn on canvas so it looks the same everywhere) ----------
function textW(s, sz = 1) { return s.length * 6 * sz - sz; }
function text(s, x, y, color = "#fff", sz = 1, align = "left", shadow = true) {
  s = String(s).toUpperCase();
  if (align === "center") x -= textW(s, sz) / 2; else if (align === "right") x -= textW(s, sz);
  x = Math.round(x); y = Math.round(y);
  const draw = (ox, oy, c) => { g.fillStyle = c; for (let i = 0; i < s.length; i++) { const gl = FONT[s[i]]; if (!gl) continue; for (let r = 0; r < 7; r++) { const row = gl[r]; for (let b = 0; b < 5; b++) if (row & (16 >> b)) g.fillRect(ox + i * 6 * sz + b * sz, oy + r * sz, sz, sz); } } };
  if (shadow) { const o = "rgba(6,6,12,.92)"; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) draw(x + dx * sz, y + dy * sz, o); }
  draw(x, y, color);
}

// ---------- rng + noise ----------
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash2 = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = t => t * t * (3 - 2 * t);
function noise1(x, s) { const i = Math.floor(x), f = x - i; return hash2(i, 0, s) * (1 - smooth(f)) + hash2(i + 1, 0, s) * smooth(f); }
function noise2(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return (a * (1 - xf) + b * xf) * (1 - yf) + (c * (1 - xf) + d * xf) * yf; }

// ---------- tiles ----------
const A = 0, GRASS = 1, DIRT = 2, STONE = 3, DEEP = 4, BED = 5, COAL = 6, IRON = 7, GOLD = 8, SOL = 9, RELIC = 10, COBBLE = 11, PLANK = 12, LADDER = 13, RUG = 14, GAS = 15, TORCH = 16, RUSH = 17, FOG = 18, BLOCK = 19;
const TI = {
  [GRASS]: { hard: .3, solid: 1 }, [DIRT]: { hard: .25, solid: 1 }, [STONE]: { hard: .55, solid: 1 }, [DEEP]: { hard: .85, solid: 1 },
  [BED]: { hard: 0, solid: 1, fixed: 1 }, [COAL]: { hard: .6, solid: 1, ore: "coal", val: 1 }, [IRON]: { hard: .8, solid: 1, ore: "iron", val: 3 },
  [GOLD]: { hard: 1, solid: 1, ore: "gold", val: 8 }, [SOL]: { hard: 1.25, solid: 1, ore: "sol", val: 25, glow: 2.5 }, [RELIC]: { hard: 1.6, solid: 1, ore: "relic", val: 100, glow: 2 },
  [COBBLE]: { hard: 0, solid: 1, fixed: 1 }, [PLANK]: { hard: .3, solid: 1 }, [LADDER]: { hard: .15, solid: 0, climb: 1 }, [RUG]: { hard: .4, solid: 1, trap: "rug" },
  [GAS]: { hard: .6, solid: 1, trap: "gas" }, [TORCH]: { hard: .1, solid: 0, glow: 6 }, [RUSH]: { hard: .5, solid: 1, ore: "rush", val: 15, glow: 3 }, [FOG]: { hard: 0, solid: 1, fixed: 1 }, [BLOCK]: { hard: .3, solid: 1 }
};
const ORE_NAME = { coal: "Coal", iron: "Iron", gold: "Gold", sol: "SOL crystal", relic: "Relic", rush: "Rush gold" };
const ORE_INFO = [
  { k: "coal", tile: 6, val: 1, where: "From 2m down. Everywhere.", col: "#c2c7da" },
  { k: "iron", tile: 7, val: 3, where: "From 14m down.", col: "#ead2bf" },
  { k: "gold", tile: 8, val: 8, where: "From 25m down. Look for yellow sparkles.", col: "#ffd75e" },
  { k: "sol", tile: 9, val: 25, where: "From 55m down. Purple and green glow.", col: "#14f195" },
  { k: "relic", tile: 10, val: 100, where: "From 82m down. Very rare.", col: "#ff5a6e" },
  { k: "rush", tile: 17, val: 15, where: "Only during a Gold Rush.", col: "#ffd54a" },
];
const ORE_COL = Object.fromEntries(ORE_INFO.map(o => [o.k, o.col]));

// procedural 16x16 pixel textures
const TEX = {};
function makeTex(id, seed, base, spec, opts = {}) {
  const c = document.createElement("canvas"); c.width = c.height = T; const x = c.getContext("2d"); const r = mulberry(seed);
  x.fillStyle = base; x.fillRect(0, 0, T, T);
  for (let i = 0; i < (opts.n || 26); i++) { x.fillStyle = spec[Math.floor(r() * spec.length)]; const s = r() < .2 ? 2 : 1; x.fillRect(Math.floor(r() * T), Math.floor(r() * T), s, s); }
  if (opts.after) opts.after(x, r);
  if (!opts.noEdge) { x.fillStyle = "rgba(0,0,0,.18)"; x.fillRect(0, T - 1, T, 1); x.fillRect(T - 1, 0, 1, T); x.fillStyle = "rgba(255,255,255,.07)"; x.fillRect(0, 0, T, 1); x.fillRect(0, 0, 1, T); }
  TEX[id] = c;
}
const nug = (cols, n, big) => (x, r) => { for (let i = 0; i < n; i++) { const px = 2 + Math.floor(r() * 11), py = 2 + Math.floor(r() * 11); x.fillStyle = cols[0]; x.fillRect(px, py, big, big); x.fillStyle = cols[1]; x.fillRect(px, py, 1, 1); x.fillStyle = cols[2] || "rgba(0,0,0,.35)"; x.fillRect(px + big - 1, py + big - 1, 1, 1); } };
function buildTextures() {
  makeTex(DIRT, 2, "#7a4e2c", ["#6a4224", "#8a5a34", "#5c381d", "#94643c"]);
  makeTex(GRASS, 1, "#7a4e2c", ["#6a4224", "#8a5a34", "#5c381d"], { after: x => { x.fillStyle = "#4f9a3c"; x.fillRect(0, 0, T, 4); x.fillStyle = "#68b84c"; for (let i = 0; i < T; i += 2) x.fillRect(i, 0, 1, 2 + (i * 7 % 3)); x.fillStyle = "#3d7a2f"; x.fillRect(0, 4, T, 1); } });
  makeTex(STONE, 3, "#6b6e78", ["#5d6069", "#7a7d87", "#555761", "#83868f"]);
  makeTex(DEEP, 4, "#3e3f4f", ["#353644", "#484a5b", "#2e2f3b", "#52546a"]);
  makeTex(BED, 5, "#1c1b22", ["#141318", "#26252d"], { n: 40 });
  makeTex(COAL, 6, "#6b6e78", ["#5d6069", "#7a7d87"], { after: nug(["#1d1d22", "#3a3a44"], 5, 3) });
  makeTex(IRON, 7, "#6b6e78", ["#5d6069", "#7a7d87"], { after: nug(["#c9a58a", "#ead2bf"], 4, 3) });
  makeTex(GOLD, 8, "#565866", ["#4a4c58", "#62647a"], { after: nug(["#f2c14e", "#fff1b0", "#a8781e"], 5, 3) });
  makeTex(SOL, 9, "#3e3f4f", ["#353644", "#484a5b"], { after: (x, r) => { const cs = ["#9945ff", "#14f195", "#19d3c5"]; for (let i = 0; i < 4; i++) { const px = 2 + Math.floor(r() * 10), py = 3 + Math.floor(r() * 9); x.fillStyle = cs[i % 3]; x.fillRect(px + 1, py, 2, 5); x.fillRect(px, py + 1, 4, 3); x.fillStyle = "#fff"; x.fillRect(px + 1, py + 1, 1, 1); } } });
  makeTex(RELIC, 10, "#3e3f4f", ["#353644", "#484a5b"], { after: x => { x.fillStyle = "#f2c14e"; x.fillRect(4, 3, 8, 2); x.fillRect(5, 5, 6, 3); x.fillRect(7, 8, 2, 3); x.fillRect(5, 11, 6, 2); x.fillStyle = "#fff1b0"; x.fillRect(5, 3, 2, 1); x.fillStyle = "#e0485c"; x.fillRect(7, 5, 2, 2); } });
  makeTex(COBBLE, 11, "#8a8790", ["#77747d", "#9a97a0", "#6a6770"], { after: x => { x.fillStyle = "rgba(0,0,0,.25)"; x.fillRect(0, 7, T, 1); x.fillRect(7, 0, 1, 7); x.fillRect(3, 8, 1, 8); x.fillRect(11, 8, 1, 8); } });
  makeTex(PLANK, 12, "#a8743f", ["#97663a", "#b8834a"], { after: x => { x.fillStyle = "#7a5229"; x.fillRect(0, 5, T, 1); x.fillRect(0, 10, T, 1); x.fillRect(4, 0, 1, 5); x.fillRect(11, 6, 1, 4); x.fillRect(6, 11, 1, 5); } });
  makeTex(BLOCK, 13, "#7a4e2c", ["#6a4224", "#8a5a34", "#5c381d"], { after: x => { x.fillStyle = "rgba(0,0,0,.25)"; x.fillRect(0, 0, T, 1); x.fillRect(0, 0, 1, T); } });
  makeTex(RUG, 14, "#6b6e78", ["#5d6069", "#7a7d87", "#555761"], { after: x => { x.fillStyle = "rgba(160,40,50,.55)"; x.fillRect(4, 6, 1, 1); x.fillRect(10, 11, 1, 1); x.fillRect(12, 3, 1, 1); } });
  makeTex(GAS, 15, "#6b6e78", ["#5d6069", "#7a7d87", "#555761"], { after: x => { x.fillStyle = "rgba(110,200,80,.6)"; x.fillRect(5, 4, 1, 1); x.fillRect(9, 9, 1, 1); x.fillRect(3, 12, 1, 1); } });
  makeTex(RUSH, 17, "#565866", ["#4a4c58"], { after: nug(["#ffd54a", "#ffffff", "#c88a10"], 8, 3) });
  // ladder + torch on transparent
  let c = document.createElement("canvas"); c.width = c.height = T; let x = c.getContext("2d");
  x.fillStyle = "#8a5a2b"; x.fillRect(2, 0, 2, T); x.fillRect(12, 0, 2, T); x.fillStyle = "#b07a3e"; for (let i = 1; i < T; i += 5) x.fillRect(2, i, 12, 2); TEX[LADDER] = c;
  c = document.createElement("canvas"); c.width = c.height = T; x = c.getContext("2d");
  x.fillStyle = "#6a4224"; x.fillRect(7, 6, 2, 9); x.fillStyle = "#ffb43a"; x.fillRect(6, 3, 4, 4); x.fillStyle = "#fff1b0"; x.fillRect(7, 4, 2, 2); TEX[TORCH] = c;
  // background walls (behind dug-out tiles)
  makeTex("wd", 21, "#3d2716", ["#33200f", "#47301c"], { noEdge: 1 }); makeTex("ws", 22, "#33353d", ["#2b2d34", "#3b3d46"], { noEdge: 1 }); makeTex("wx", 23, "#1f2029", ["#1a1a22", "#25262f"], { noEdge: 1 });
}

// ---------- world ----------
const world = new Uint8Array(WW * WH), surf = new Int16Array(WW), dug = new Uint8Array(WW * WH);
const idx = (x, y) => y * WW + x;
const at = (x, y) => (x < 0 || x >= WW || y >= WH) ? BED : y < 0 ? A : world[idx(x, y)];
const solidAt = (x, y) => { const t = at(x, y); return t !== A && TI[t] && TI[t].solid; };
const TOWN_END = 66, SHAFT = 69, GROUND = 30;
const changes = new Map(); // tile edits made by players (what the live server will store)
function setTile(x, y, t, byPlayer) { if (x < 0 || x >= WW || y < 0 || y >= WH) return; world[idx(x, y)] = t; if (t === A && y > surf[x]) dug[idx(x, y)] = 1; if (byPlayer) changes.set(idx(x, y), t); }
function genWorld() {
  const s = CFG.SEED;
  for (let x = 0; x < WW; x++) {
    let h = GROUND;
    if (x > TOWN_END + 6) h = Math.round(GROUND + (noise1(x * 0.035, s) - .5) * 14 + (noise1(x * 0.12, s + 1) - .5) * 4);
    else if (x > TOWN_END) h = GROUND + Math.round((x - TOWN_END) / 6 * ((noise1((TOWN_END + 6) * 0.035, s) - .5) * 14));
    h = Math.max(20, Math.min(40, h)); surf[x] = h;
    const deepAt = 82 + Math.round((noise1(x * 0.05, s + 2) - .5) * 12);
    for (let y = 0; y < WH; y++) {
      let t = A;
      if (y === WH - 1) t = BED;
      else if (y === h) t = x < TOWN_END ? COBBLE : GRASS;
      else if (y > h) t = y <= h + 5 + Math.round(noise1(x * .3, s + 3) * 2) ? DIRT : y < deepAt ? STONE : DEEP;
      if (x < TOWN_END && y > h && y <= h + 3) t = COBBLE;
      world[idx(x, y)] = t;
    }
  }
  const r = mulberry(s + 9);
  // caves
  for (let x = TOWN_END + 2; x < WW; x++) for (let y = 0; y < WH - 2; y++) {
    if (y < surf[x] + 9) continue;
    const n = noise2(x * .075, y * .11, s + 4) * .65 + noise2(x * .2, y * .2, s + 5) * .35;
    const thr = .66 - Math.min(.06, (y - 40) / 1500);
    if (n > thr) world[idx(x, y)] = A, dug[idx(x, y)] = 1;
  }
  // ores in clusters
  const vein = (tile, count, y0, y1, size) => { for (let i = 0; i < count; i++) { let x = TOWN_END + 4 + Math.floor(r() * (WW - TOWN_END - 6)), y = y0 + Math.floor(r() * (y1 - y0)); const n = 1 + Math.floor(r() * size);
    for (let k = 0; k < n; k++) { const tt = at(x, y); if (tt === STONE || tt === DEEP || tt === DIRT) world[idx(x, y)] = tile; x += Math.floor(r() * 3) - 1; y += Math.floor(r() * 3) - 1; } } };
  vein(COAL, 300, 33, 95, 6); vein(IRON, 200, 44, 120, 5); vein(GOLD, 70, 55, 80, 3); vein(GOLD, 120, 70, 147, 4); vein(SOL, 70, 85, 147, 3); vein(RELIC, 16, 112, 147, 1);
  // hazards: rugs hide in plain sight, gas sits deeper
  for (let x = TOWN_END + 4; x < WW; x++) for (let y = 0; y < WH - 1; y++) { const t = world[idx(x, y)]; if (t !== STONE && t !== DEEP) continue;
    if (y > surf[x] + 12 && r() < .004 + Math.max(0, y - 60) * .00008) world[idx(x, y)] = RUG;
    else if (y > 58 && r() < .003 + Math.max(0, y - 80) * .00005) world[idx(x, y)] = GAS; }
  // the mine shaft by town
  for (let y = surf[SHAFT]; y < surf[SHAFT] + 16; y++) { world[idx(SHAFT, y)] = LADDER; dug[idx(SHAFT, y)] = 1; world[idx(SHAFT + 1, y)] = y < surf[SHAFT] + 2 ? A : world[idx(SHAFT + 1, y)]; }
  for (let y = surf[SHAFT] + 3; y < surf[SHAFT] + 16; y += 4) world[idx(SHAFT - 1, y)] = TORCH, dug[idx(SHAFT - 1, y)] = 1;
  world[idx(SHAFT, surf[SHAFT] - 1)] = A; for (let y = surf[SHAFT]; y < surf[SHAFT] + 2; y++) { world[idx(SHAFT - 1, y)] = A; dug[idx(SHAFT - 1, y)] = 1; world[idx(SHAFT + 1, y)] = A; dug[idx(SHAFT + 1, y)] = 1; }
  // tomorrow's land
  for (let x = CFG.UNLOCK_X; x < WW; x++) for (let y = 0; y < WH; y++) world[idx(x, y)] = FOG;
}

// ---------- town ----------
const BUILD = [
  { id: "vault", x: 6, w: 11, h: 7, label: "VAULT", act: "Bank your gold", wall: "#5d5a66", roof: "#2f2c38", sign: "#f2c14e" },
  { id: "shop", x: 20, w: 9, h: 6, label: "SHOP", act: "Open the shop", wall: "#a8743f", roof: "#6a2f2f", sign: "#fbefd6" },
  { id: "quests", x: 32, w: 4, h: 4, label: "QUESTS", act: "Read today's quests", board: 1, sign: "#14f195" },
  { id: "notice", x: 38, w: 4, h: 4, label: "NEWS", act: "Read the update notes", board: 1, sign: "#9945ff" },
  { id: "house1", x: 45, w: 7, h: 5, wall: "#c49a6c", roof: "#3d5a8a" },
  { id: "house2", x: 55, w: 6, h: 5, wall: "#b98a5a", roof: "#5a3d8a" },
];
const SPAWN_X = 34 * T, SPAWN_Y = (GROUND - 2) * T;

// ---------- player + others ----------
const LOOK = {
  skin: ["#f6dcc0", "#f1d3b1", "#e0b48c", "#c68a5c", "#8d5a3b", "#5c3a24"],
  hairCol: ["#2b1d12", "#6a3d1c", "#c9882e", "#e8d27a", "#d6d6d6", "#e0485c", "#3d7ae0", "#14f195"],
  hatCol: ["#f2c14e", "#e0485c", "#3d7ae0", "#14f195", "#9945ff", "#eeeeee", "#2b2b33", "#d97a2b"],
  shirt: ["#3d5a8a", "#a33b3b", "#3f7a3a", "#6a2f8a", "#d97a2b", "#2b2b33", "#e8e2d0", "#1f8a8a", "#d94f8a", "#c9a227"],
  pants: ["#2b3550", "#4a3a2a", "#333333", "#5a5a70", "#6b5a3a", "#7a2f2f"],
  packCol: ["#6a4224", "#2e5a3a", "#3d3d4a", "#7a2f2f", "#9945ff"],
  hair: ["None", "Short", "Long", "Mohawk", "Curly"],
  face: ["Clean", "Beard", "Shades", "Moustache", "Bandana", "Laser eyes"],
  outfit: ["T-shirt", "Overalls", "Hoodie", "Suit", "Jersey"],
  hat: ["Lamp helmet", "Beanie", "Cap", "Top hat", "Cowboy", "Viking", "No hat", "Crown"],
  tool: ["Wooden pick", "Iron pick", "Gold pick", "Diamond pick", "SOL pick"],
};
// holder perks. "usd" = must hold that much of the coin, "pct" = must hold that % of the total supply
const PERKS = { "hat:7": { usd: 25, label: "holders" }, "tool:1": { pct: 1, label: "hold 1%" }, "tool:2": { pct: 2, label: "hold 2%" }, "tool:3": { pct: 3, label: "hold 3%" }, "tool:4": { usd: 25, label: "holders" } };
const TOOL_SPEED = [1, 1.15, 1.3, 1.5, 1.1];
const perkFor = (k, i) => PERKS[k + ":" + i];
const unlocked = (k, i) => { const p = perkFor(k, i); if (!p) return true; if (p.pct) return (save.holdPct || 0) >= p.pct; return (save.holdUsd || 0) >= p.usd; };
const HOLDER_ONLY = {};
const LOOK_DEFAULT = { skin: 1, hair: 1, hairCol: 0, face: 0, outfit: 0, shirt: 0, pants: 0, packCol: 0, hat: 0, hatCol: 0, tool: 0 };
const fixLook = l => { const o = Object.assign({}, LOOK_DEFAULT, l || {}); if (l && l.helmet != null && l.hatCol == null) o.hatCol = l.helmet; for (const k in LOOK_DEFAULT) { const n = LOOK[k].length; o[k] = Math.max(0, Math.min(n - 1, o[k] | 0)); } return o; };
const TOOLCOL = [["#a8743f", "#7a5229"], ["#c0c4cc", "#8a8e98"], ["#f2c14e", "#a8781e"], ["#9ff0ff", "#3fb8d8"], ["#9945ff", "#14f195"]];
// One sprite for the world, the creator preview and the trailer. Drawn facing right, then mirrored.
function sprite(ctx, L, x, y, o = {}) {
  const face = o.face || 1, walk = o.walk || 0, swing = o.swing, full = o.full || 0;
  const skin = LOOK.skin[L.skin], shirt = LOOK.shirt[L.shirt], pants = LOOK.pants[L.pants], hc = LOOK.hatCol[L.hatCol], hair = LOOK.hairCol[L.hairCol];
  const R = (c, a, b, w, h) => { ctx.fillStyle = c; ctx.fillRect(x + a, y + b, w, h); };
  ctx.save(); if (face < 0) { ctx.translate(2 * x + 10, 0); ctx.scale(-1, 1); }
  const step = Math.sin(walk) * 2;
  // backpack (fills with gold)
  R(LOOK.packCol[L.packCol], -3, 9, 4, 8); R("rgba(0,0,0,.25)", -3, 16, 4, 1);
  if (full > 0) R("#f2c14e", -2, 9 + Math.round(6 * (1 - full)), 2, Math.max(1, Math.round(6 * full)));
  if (L.hair === 2) R(hair, 0, 2, 3, 9); // long hair behind
  if (L.outfit === 2) R(shade(shirt, -25), 0, 5, 3, 5); // hood
  // legs + boots
  R(pants, 1, 16, 3, 7 + (step > 0 ? 0 : -1)); R(pants, 6, 16, 3, 7 + (step > 0 ? -1 : 0));
  R("#2b1d12", step > 0 ? 0 : 1, 22, 4, 2); R("#2b1d12", step > 0 ? 6 : 5, 22, 4, 2);
  // body by outfit
  if (L.outfit === 1) { R("#e9e2cf", 0, 8, 10, 9); R(shirt, 2, 11, 7, 6); R(shirt, 2, 8, 1, 3); R(shirt, 7, 8, 1, 3); R("#f2c14e", 3, 12, 1, 1); R("#f2c14e", 6, 12, 1, 1); }
  else if (L.outfit === 2) { R(shirt, 0, 8, 10, 9); R(shade(shirt, -20), 3, 13, 5, 3); R("#fbefd6", 4, 9, 1, 3); R("#fbefd6", 6, 9, 1, 3); }
  else if (L.outfit === 3) { R("#22222a", 0, 8, 10, 9); R("#fbefd6", 3, 8, 4, 3); R(shirt, 4, 9, 2, 5); R("#3a3a46", 0, 16, 10, 1); }
  else if (L.outfit === 4) { R(shirt, 0, 8, 10, 9); R("#fbefd6", 0, 11, 10, 1); R("#fbefd6", 4, 13, 1, 3); R("#fbefd6", 6, 13, 1, 3); R("#fbefd6", 5, 13, 1, 1); }
  else { R(shirt, 0, 8, 10, 9); R("rgba(0,0,0,.2)", 0, 15, 10, 1); }
  // head + face
  R(skin, 1, 1, 8, 7); R(shade(skin, -18), 1, 7, 8, 1);
  if (L.face === 5) { R("#ff3b3b", 6, 4, 4, 1); R("#ffd0d0", 7, 4, 1, 1); }
  else if (L.face === 2) { R("#111", 4, 3, 5, 2); R("#5a5a70", 5, 3, 1, 1); }
  else R("#2b1d12", 6, 4, 1, 1);
  if (L.face === 1) { R(hair, 2, 6, 7, 2); R(hair, 3, 8, 5, 1); }
  if (L.face === 3) R(hair, 5, 6, 4, 1);
  if (L.face === 4) { R("#a33b3b", 3, 5, 7, 3); R("#7a2424", 3, 5, 7, 1); }
  // hair on top (hats cover most of it)
  const hatName = LOOK.hat[L.hat], bare = hatName === "No hat";
  if (L.hair === 1 || L.hair === 2) { R(hair, 1, 0, 8, bare ? 2 : 1); R(hair, 1, 1, 2, 3); }
  if (L.hair === 4) { R(hair, 1, -1, 8, 3); R(hair, 0, 0, 2, 4); }
  if (L.hair === 3 && bare) { R(hair, 4, -3, 2, 4); R(hair, 3, -1, 4, 1); }
  // hats
  if (hatName === "Lamp helmet") { R(hc, 0, -1, 10, 3); R(hc, 1, -3, 8, 2); R(shade(hc, -25), 0, 1, 10, 1); R("#fff6c0", 8, -2, 2, 2); }
  else if (hatName === "Beanie") { R(hc, 0, -2, 10, 4); R(shade(hc, -25), 0, 1, 10, 1); R(hc, 4, -4, 2, 2); }
  else if (hatName === "Cap") { R(hc, 1, -1, 8, 3); R(shade(hc, -25), 7, 1, 5, 1); }
  else if (hatName === "Top hat") { R("#1d1d22", -1, 0, 12, 2); R("#1d1d22", 2, -7, 6, 7); R(hc, 2, -2, 6, 1); }
  else if (hatName === "Cowboy") { R(shade(hc, -10), -2, 0, 14, 2); R(hc, 2, -4, 6, 4); R(shade(hc, -30), 2, -1, 6, 1); }
  else if (hatName === "Viking") { R("#8a8e98", 1, -2, 8, 3); R("#c0c4cc", 1, -2, 8, 1); R("#fbefd6", -1, -5, 2, 4); R("#fbefd6", 9, -5, 2, 4); R("#fbefd6", -2, -6, 1, 2); R("#fbefd6", 11, -6, 1, 2); }
  else if (hatName === "Crown") { R("#f2c14e", 1, -2, 8, 3); R("#f2c14e", 1, -4, 2, 2); R("#f2c14e", 4, -5, 2, 3); R("#f2c14e", 7, -4, 2, 2); R("#e0485c", 4, -1, 2, 1); R("#14f195", 1, -1, 1, 1); R("#9945ff", 8, -1, 1, 1); }
  // arm + pickaxe
  const [tc, tc2] = TOOLCOL[L.tool];
  ctx.save(); ctx.translate(x + 10, y + 10); ctx.rotate(swing != null ? -.6 + Math.sin(swing) * .9 : -.6);
  ctx.fillStyle = L.outfit === 3 ? "#22222a" : shirt; ctx.fillRect(-1, -1, 3, 3);
  ctx.fillStyle = skin; ctx.fillRect(-1, 2, 3, 4); ctx.fillStyle = "#8a5a2b"; ctx.fillRect(-1, 4, 2, 9);
  ctx.fillStyle = tc; ctx.fillRect(-3, 11, 8, 2); ctx.fillRect(4, 12, 2, 2); ctx.fillStyle = tc2; ctx.fillRect(-3, 12, 8, 1);
  if (L.tool === 4) { ctx.fillStyle = "#14f195"; ctx.fillRect(1, 11, 4, 1); }
  if (L.tool === 3) { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 11, 1, 1); ctx.fillRect(4, 12, 1, 1); }
  ctx.restore();
  ctx.restore();
}
function shade(hex, pct) { const n = parseInt(hex.slice(1), 16); const f = v => Math.max(0, Math.min(255, Math.round(v + (pct / 100) * (pct < 0 ? v : 255 - v)))); return "#" + [n >> 16 & 255, n >> 8 & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, "0")).join(""); }
function hatTop(L) { const h = LOOK.hat[L.hat]; return h === "Top hat" ? 9 : h === "Viking" ? 8 : h === "Cowboy" ? 6 : h === "Crown" ? 7 : 5; }

function newChar(name, look, isNpc) {
  return { name, look, x: SPAWN_X, y: SPAWN_Y, vx: 0, vy: 0, w: 10, h: 24, face: 1, onGround: false, climbing: false, carried: 0, carryCount: 0, ores: {}, banked: 0, walk: 0, swing: 0, mineT: 0, mineTile: null, npc: isNpc, stun: 0, recall: 0, fade: 1, emote: null };
}
let save = null;
function defaultSave() { return { name: "", look: Object.assign({}, LOOK_DEFAULT), lifetime: 0, today: 0, day: dayKey(), pick: 1, pack: 1, lamp: 1, ladders: 30, torches: 12, blocks: 20, quests: null, best: 0, raffle: 0 }; }
function dayKey() { return new Date().toLocaleDateString("en-GB", { timeZone: "Europe/London" }); }
if (/[?&]reset\b/.test(location.search)) { try { localStorage.removeItem("trenchtown_save"); } catch {} history.replaceState(null, "", location.pathname); }
try { save = JSON.parse(localStorage.getItem("trenchtown_save") || "null"); } catch {}
if (!save) save = defaultSave();
save = Object.assign(defaultSave(), save); save.look = fixLook(save.look);
const persist = () => { if (PROMO) return; try { localStorage.setItem("trenchtown_save", JSON.stringify(save)); } catch {} };
const PACK = [0, 30, 50, 80, 120], PICK = [0, 1, 1.45, 2, 2.7], LAMP = [0, 4.5, 6, 7.5, 9];
const SHOP = [
  { id: "pick", icon: "sharpen", name: "Sharpen your pickaxe", desc: "Each level digs faster", cost: lv => [0, 150, 600, 2000][lv], max: 4 },
  { id: "pack", icon: "pack", name: "Bigger backpack", desc: "Carry more ore per trip", cost: lv => [0, 120, 500, 1600][lv], max: 4 },
  { id: "lamp", icon: "lamp", name: "Brighter lamp", desc: "See further in the dark", cost: lv => [0, 80, 300, 900][lv], max: 4 },
  { id: "ladders", icon: "ladder", name: "20 ladders", desc: "Climb back out of deep holes", cost: () => 20, stack: 20 },
  { id: "torches", icon: "torch", name: "10 torches", desc: "Light up the tunnels for everyone", cost: () => 25, stack: 10 },
];
function newQuests() {
  const pool = [
    { id: "bank", text: "Bank 60 gold", goal: 60, bonus: 25 }, { id: "iron", text: "Mine 5 iron", goal: 5, bonus: 20 }, { id: "deep", text: "Reach 70m deep", goal: 70, bonus: 20 },
    { id: "gold", text: "Mine 3 gold", goal: 3, bonus: 30 }, { id: "torch", text: "Place 5 torches", goal: 5, bonus: 15 }, { id: "sol", text: "Find a SOL crystal", goal: 1, bonus: 50 }, { id: "bag", text: "Grab a dropped bag", goal: 1, bonus: 30 },
  ];
  const r = mulberry(hashStr(dayKey())); const out = []; while (out.length < 3) { const q = pool[Math.floor(r() * pool.length)]; if (!out.find(o => o.id === q.id)) out.push({ ...q, prog: 0, done: false }); }
  return out;
}
function hashStr(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
if (save.day !== dayKey()) { save.day = dayKey(); save.today = 0; save.quests = null; }
if (!save.quests) save.quests = newQuests();

let me = null; const npcs = []; const bags = []; const parts = []; const floats = []; const gas = [];
const NPC_NAMES = PROMO ? ["Cented", "Ansem", "Chairman", "Dior", "Alon", "Doc", "Cap", "Elon", "Trump", "Cented", "Ansem", "Dior"] : ["Alon", "Ansem", "CZ"];

// ---------- sound ----------
let AC = null, muted = false; try { muted = localStorage.getItem("trenchtown_muted") === "1"; } catch {}
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { AC = null; } } if (AC && AC.state === "suspended") AC.resume(); return AC; }
function tone(f, d, type = "square", v = .06, slide = 0, delay = 0) { const a = ac(); if (!a || muted) return; const t0 = a.currentTime + delay, o = a.createOscillator(), gn = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t0 + d); gn.gain.setValueAtTime(v, t0); gn.gain.exponentialRampToValueAtTime(.0001, t0 + d); o.connect(gn).connect(a.destination); o.start(t0); o.stop(t0 + d + .02); }
function noise(d, v = .15, lp = 1200, delay = 0) { const a = ac(); if (!a || muted) return; const b = a.createBuffer(1, a.sampleRate * d, a.sampleRate), dd = b.getChannelData(0); for (let i = 0; i < dd.length; i++) dd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / dd.length, 2); const s = a.createBufferSource(), f = a.createBiquadFilter(), gn = a.createGain(); f.type = "lowpass"; f.frequency.value = lp; gn.gain.value = v; s.buffer = b; s.connect(f).connect(gn).connect(a.destination); s.start(a.currentTime + delay); }
const SFX = {
  tick: t => { const f = t === DIRT || t === GRASS || t === BLOCK ? 220 : 420; noise(.05, .08, f * 3); },
  brk: t => { noise(.12, .14, t === DIRT || t === GRASS ? 700 : 1600); tone(t === DIRT ? 120 : 180, .08, "triangle", .06, .6); },
  ore: v => { const f = v >= 25 ? 1320 : v >= 8 ? 1046 : 784; tone(f, .1, "square", .05); tone(f * 1.5, .16, "square", .04, 0, .07); if (v >= 25) tone(f * 2, .3, "triangle", .05, 0, .14); },
  bank: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, .14, "square", .05, 0, i * .07)); },
  rug: () => { tone(400, .6, "sawtooth", .07, .2); noise(.4, .2, 500); },
  gas: () => { noise(.8, .12, 400); tone(90, .7, "triangle", .07, .7); },
  rush: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, .16, "square", .055, 0, i * .1)); },
  pick: () => { tone(660, .08, "square", .05); tone(990, .12, "square", .05, 0, .06); },
  place: () => tone(300, .06, "triangle", .07, .8),
  no: () => tone(160, .15, "square", .05, .8),
  jump: () => tone(330, .08, "square", .03, 1.6),
};
// background music: a small looping chiptune made in code
let musicOn = false, musicTimer = 0, musicStep = 0;
const BASS = [45, 45, 52, 52, 48, 48, 43, 47], LEAD = [69, 72, 76, 72, 74, 72, 69, 67, 69, 72, 76, 79, 77, 76, 72, 74];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function musicTick(dt) { if (!musicOn || muted || !AC) return; musicTimer -= dt; if (musicTimer > 0) return; musicTimer += .2;
  const s = musicStep++; if (s % 4 === 0) tone(mtof(BASS[(s >> 2) % 8] - 12), .35, "triangle", .07);
  if (s % 2 === 0 && (s >> 1) % 8 !== 7) tone(mtof(LEAD[(s >> 1) % 16]), .16, "square", .022);
  if (s % 4 === 2) noise(.03, .03, 6000); }

// ---------- messages ----------
let banner = null, feed = [];
let bannerTimer = 0;
function announce(textStr, color = "#f2c14e", life = 180, sub = "") {
  if (PROMO) { banner = { text: textStr, sub, color, life, max: life }; return; }
  const el = $("banner"); if (!textStr) { el.classList.remove("show"); return; }
  el.innerHTML = `<b style="color:${color}">${esc(textStr)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}`; el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => el.classList.remove("show"), life / 60 * 1000);
}
function pushFeed(s, color = "#fbefd6") {
  if (PROMO) { feed.unshift({ s, color, life: 600 }); feed = feed.slice(0, 5); return; }
  const el = $("feed"), li = document.createElement("li"); li.textContent = s; li.style.borderColor = color; el.prepend(li);
  while (el.children.length > 5) el.lastChild.remove(); setTimeout(() => li.classList.add("old"), 9000); setTimeout(() => li.remove(), 10000);
}
function floatText(x, y, s, color) { floats.push({ x, y, s, color, life: 60 }); }
function burst(x, y, n, colors, pow = 2) { for (let i = 0; i < n; i++) parts.push({ x, y, vx: (Math.random() - .5) * pow * 2, vy: -Math.random() * pow - .5, life: 25 + Math.random() * 20, c: colors[Math.floor(Math.random() * colors.length)], s: Math.random() < .3 ? 2 : 1 }); }
const TILE_COL = { [DIRT]: ["#7a4e2c", "#5c381d"], [GRASS]: ["#4f9a3c", "#7a4e2c"], [STONE]: ["#6b6e78", "#555761"], [DEEP]: ["#3e3f4f", "#2e2f3b"], [COAL]: ["#1d1d22", "#6b6e78"], [IRON]: ["#c9a58a", "#6b6e78"], [GOLD]: ["#f2c14e", "#fff1b0"], [SOL]: ["#9945ff", "#14f195"], [RELIC]: ["#f2c14e", "#e0485c"], [RUSH]: ["#ffd54a", "#fff"], [RUG]: ["#a33b3b", "#6b6e78"], [GAS]: ["#6ec850", "#6b6e78"], [PLANK]: ["#a8743f"], [LADDER]: ["#8a5a2b"], [TORCH]: ["#ffb43a"], [BLOCK]: ["#7a4e2c"] };

// ---------- physics ----------
function collides(c, nx, ny) {
  const x0 = Math.floor(nx / T), x1 = Math.floor((nx + c.w - 1) / T), y0 = Math.floor(ny / T), y1 = Math.floor((ny + c.h - 1) / T);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (solidAt(x, y)) return true;
  return false;
}
function onLadder(c) { const cx = Math.floor((c.x + c.w / 2) / T); for (const yy of [Math.floor((c.y + 4) / T), Math.floor((c.y + c.h - 2) / T)]) if (at(cx, yy) === LADDER) return true; return false; }
function moveChar(c, inp) {
  if (c.stun > 0) { c.stun--; inp = {}; }
  const speed = 1.55;
  c.vx = (inp.left ? -speed : 0) + (inp.right ? speed : 0);
  if (c.vx) c.face = c.vx > 0 ? 1 : -1;
  const lad = onLadder(c);
  c.climbing = lad && (inp.up || inp.down || (c.climbing && !c.onGround));
  if (c.climbing) { c.vy = inp.up ? -1.5 : inp.down ? 1.5 : 0; }
  else { const resting = c.onGround && c.vy >= 0 && collides(c, c.x, c.y + 1); c.vy = resting ? 0 : Math.min(7, c.vy + .32); if (inp.jump && c.onGround) { c.vy = -5.3; if (c === me) SFX.jump(); } }
  // horizontal, with a small auto step-up so walking over 1-tile bumps is easy
  if (c.vx) { if (!collides(c, c.x + c.vx, c.y)) c.x += c.vx; else if (c.onGround && !collides(c, c.x + c.vx, c.y - T - 1) && !collides(c, c.x, c.y - T - 1)) { c.y -= T; c.x += c.vx; } }
  if (c.vy === 0 && c.onGround && !c.climbing && collides(c, c.x, c.y + 1)) { /* standing still on the ground: don't let gravity nudge us a pixel up and down */ }
  else if (!collides(c, c.x, c.y + c.vy)) { c.y += c.vy; c.onGround = false; }
  else { if (c.vy > 0) { c.y = Math.floor((c.y + c.h + c.vy) / T) * T - c.h; c.onGround = true; } else c.y = Math.ceil((c.y + c.vy) / T) * T; c.vy = 0; }
  if (c.vx && c.onGround) c.walk += .25; else if (!c.vx) c.walk = 0;
  c.x = Math.max(0, Math.min(WW * T - c.w, c.x));
}

// ---------- mining ----------
// you can only dig what's touching you: the column either side of your body, or the block above your head / under your feet
const reachOK = (c, tx, ty) => { const x0 = Math.floor(c.x / T), x1 = Math.floor((c.x + c.w - 1) / T), y0 = Math.floor(c.y / T), y1 = Math.floor((c.y + c.h - 1) / T);
  if (ty >= y0 && ty <= y1) return tx === x0 - 1 || tx === x1 + 1;
  if (ty === y0 - 1 || ty === y1 + 1) return tx >= x0 - 1 && tx <= x1 + 1;
  return false; };
const placeReach = (c, tx, ty) => { const cx = c.x + c.w / 2, cy = c.y + c.h / 2; return Math.hypot(tx * T + T / 2 - cx, ty * T + T / 2 - cy) <= 3 * T; };
// a block has to have an open side to be dug (no mining through walls)
const exposed = (tx, ty) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !solidAt(tx + dx, ty + dy));
// turn a click or tap anywhere into the block next to you in that direction
function aimTile(c, px, py) {
  const x0 = Math.floor(c.x / T), x1 = Math.floor((c.x + c.w - 1) / T), y0 = Math.floor(c.y / T), y1 = Math.floor((c.y + c.h - 1) / T);
  const ccx = c.x + c.w / 2, ccy = c.y + c.h / 2, dx = px - ccx, dy = py - ccy, ang = Math.atan2(dy, dx);
  const hx = Math.abs(Math.cos(ang)) > .38 ? Math.sign(dx) : 0, vy = Math.abs(Math.sin(ang)) > .38 ? Math.sign(dy) : 0;
  const col = hx > 0 ? x1 + 1 : hx < 0 ? x0 - 1 : Math.floor(ccx / T);
  if (vy < 0) return [col, y0 - 1];
  if (vy > 0) return [col, y1 + 1];
  // straight sideways: dig the row the pointer is on, head first if both are solid
  const row = Math.max(y0, Math.min(y1, Math.floor(py / T)));
  return [col, solidAt(col, row) ? row : solidAt(col, y0) ? y0 : y1];
}
function inTown(tx, ty) { return tx < TOWN_END && ty <= GROUND + 3; }
function canMine(tx, ty) { const t = at(tx, ty); return t !== A && TI[t] && !TI[t].fixed && !inTown(tx, ty); }
function mineStep(c, tx, ty, dt) {
  if (!canMine(tx, ty) || !reachOK(c, tx, ty) || (c === me && !exposed(tx, ty))) { c.mineT = 0; c.mineTile = null; return; }
  const t = at(tx, ty), info = TI[t];
  if (info.ore && c.carryCount >= packCap(c)) { if (c === me && (!c.fullWarned || c.fullWarned < now - 120)) { c.fullWarned = now; floatText(c.x, c.y - 10, "BACKPACK FULL", "#e0485c"); SFX.no(); if (!me.toldFull) { me.toldFull = 1; announce("Backpack full", "#e0485c", 150, "Head back up and bank it at the Vault"); } } return; }
  const key = tx + "," + ty; if (c.mineTile !== key) { c.mineTile = key; c.mineT = 0; }
  const speed = c === me ? PICK[save.pick] * (TOOL_SPEED[save.look.tool] || 1) : (c.pick || 1.2);
  c.mineT += dt * speed; c.swing += .35; c.face = tx * T + T / 2 > c.x + c.w / 2 ? 1 : -1;
  if (Math.random() < .25) burst(tx * T + 8, ty * T + 8, 1, TILE_COL[t] || ["#888"], 1);
  if (c === me && Math.floor(c.mineT * 6) !== Math.floor((c.mineT - dt * speed) * 6)) SFX.tick(t);
  if (c.mineT >= info.hard) { c.mineT = 0; c.mineTile = null; breakTile(c, tx, ty, t); }
}
function packCap(c) { return c === me ? PACK[save.pack] : 40; }
function breakTile(c, tx, ty, t) {
  const info = TI[t];
  setTile(tx, ty, A, true);
  burst(tx * T + 8, ty * T + 8, 10, TILE_COL[t] || ["#888"], 2);
  if (c === me) SFX.brk(t);
  if (info.ore) {
    c.carried += info.val; c.carryCount++; c.ores[info.ore] = (c.ores[info.ore] || 0) + 1;
    floatText(tx * T + 8, ty * T - 4, c === me ? `+${info.val} ${ORE_NAME[info.ore].toUpperCase()}` : `+${info.val}`, ORE_COL[info.ore] || "#f2c14e");
    if (c === me && !save.seen) save.seen = {};
    if (c === me && !save.seen[info.ore]) { save.seen[info.ore] = 1; persist(); const o = ORE_INFO.find(z => z.k === info.ore);
      announce(`First ${ORE_NAME[info.ore].toLowerCase()}!`, o.col, 230, `Worth ${o.val} gold each. It's in your backpack. Bank it at the Vault to make it count`); }
    if (c === me) { SFX.ore(info.val); questProg(info.ore, 1); if (info.ore === "sol" || info.ore === "relic") pushFeed(`You found a ${ORE_NAME[info.ore]}!`, "#14f195"); }
    else if (info.val >= 25 && Math.random() < .7) pushFeed(`${c.name} found a ${ORE_NAME[info.ore]}`, "#14f195");
  } else if (info.trap === "rug") { rugged(c, tx, ty); }
  else if (info.trap === "gas") { gas.push({ x: tx * T + 8, y: ty * T + 8, r: 2.8 * T, life: 60 * 7 }); if (c === me) { SFX.gas(); announce("Gas pocket!", "#6ec850", 120, "Get out before you pass out"); } }
  else if (t === LADDER) { if (c === me) save.ladders++; }
  else if (t === TORCH) { if (c === me) save.torches++; }
  else if (t === DIRT || t === GRASS || t === STONE || t === DEEP || t === BLOCK || t === PLANK) { if (c === me) save.blocks = Math.min(99, save.blocks + 1); }
}
function dropBag(c, reason) {
  if (c.carried <= 0) return;
  bags.push({ x: c.x + c.w / 2, y: c.y + c.h - 8, vy: -3.5, vx: (Math.random() < .5 ? -1 : 1) * (1.6 + Math.random()), value: c.carried, count: c.carryCount, owner: c.name, ownerWait: 100, life: 60 * 60 * 10 });
  if (c === me) pushFeed(`You dropped a bag worth ${c.carried} gold`, "#e0485c");
  else pushFeed(`${c.name} ${reason} and dropped ${c.carried} gold!`, "#e0485c");
  c.carried = 0; c.carryCount = 0; c.ores = {};
}
function rugged(c, tx, ty) {
  if (c === me) { SFX.rug(); announce("RUGGED!", "#e0485c", 150, me.carried > 0 ? "Your bag fell. Grab it before someone else does" : "Lucky you weren't carrying anything"); shakeT = 20; }
  burst(tx * T + 8, ty * T + 8, 24, ["#e0485c", "#a33b3b", "#fbefd6"], 3);
  dropBag(c, "got rugged"); c.stun = 50; c.vy = -4;
  // the floor gives way a little
  for (let k = 1; k <= 2; k++) { const yy = ty + k; if (canMine(tx, yy) && !TI[at(tx, yy)].ore) setTile(tx, yy, A, true); }
}
function questProg(id, n, setTo) {
  for (const q of save.quests) { if (q.done || q.id !== id) continue; q.prog = setTo != null ? Math.max(q.prog, setTo) : q.prog + n;
    if (q.prog >= q.goal) { q.done = true; q.prog = q.goal; save.lifetime += q.bonus; sendBank(q.bonus, 1, 0); SFX.bank(); announce("Quest complete", "#14f195", 140, `${q.text}: +${q.bonus} gold`);
      if (save.quests.every(z => z.done)) { save.raffle = (save.raffle || 0) + 1; setTimeout(() => announce("Raffle ticket earned", "#9945ff", 160, "Every holder who finishes all 3 quests is in today's draw"), 2500); } } }
  persist(); updateHud();
}
let banking = false;
async function rejoin() { if (!save.name || !save.wallet) return false; try { const r = await rpc("town_join", { p_handle: save.name, p_wallet: save.wallet }); if (r && r.token) { save.token = r.token; persist(); return true; } } catch {} return false; }
async function sendBank(amount, count, depth) {
  if (PROMO || !save.token) return { round: "local", total: roundTotal + amount };
  let res = await rpc("town_bank", { p_token: save.token, p_amount: amount, p_count: count, p_depth: depth });
  if (res && res.err === "no_player" && await rejoin()) res = await rpc("town_bank", { p_token: save.token, p_amount: amount, p_count: count, p_depth: depth });
  if (res && res.total != null) { roundTotal = res.total; if (roundInfo && res.round !== roundInfo.round) loadRound(); }
  return res;
}
async function bank() {
  if (me.carried <= 0) { floatText(me.x, me.y - 12, "NOTHING TO BANK", "#fbefd6"); SFX.no(); return; }
  if (banking) return; banking = true;
  const v = me.carried, cnt = me.carryCount;
  let res; try { res = await sendBank(v, cnt, Math.max(0, Math.floor((me.y + me.h) / T) - GROUND)); } catch { res = { err: "net" }; }
  banking = false;
  if (!res || res.err) {
    const why = { slow: "Give it a few seconds, then bank again", cap: "That's the most anyone can bank in 30 minutes", no_player: "Your session expired. Reload and sign back in", net: "Couldn't reach the Vault. Check your connection and try again" }[res && res.err] || "The Vault said no. Try again";
    announce("Not banked yet", "#ff5a6e", 220, why); SFX.no(); if (res && res.err === "no_player") { save.token = null; persist(); } return;
  }
  save.lifetime += v; save.today = roundTotal; save.best = Math.max(save.best, roundTotal);
  floatText(me.x, me.y - 12, `+${v} BANKED`, "#f2c14e"); burst(me.x + 5, me.y, 30, ["#f2c14e", "#fff1b0"], 3); SFX.bank();
  pushFeed(`You banked ${v} gold. Your ${res.round} total: ${roundTotal}`, "#f2c14e");
  me.carried = 0; me.carryCount = 0; me.ores = {}; questProg("bank", v); persist(); updateHud(); loadBoard();
}
// ---------- chat ----------
let chatLast = 0, chatSeen = new Set(), chatBusy = false;
async function loadChat() {
  if (PROMO) return;
  try { const r = await getv("town_chat_public", "select=id,handle,msg,at&order=id.desc&limit=40"); if (!Array.isArray(r)) return;
    const list = $("chatList"), atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 10;
    for (const m of r.reverse()) { if (chatSeen.has(m.id)) continue; chatSeen.add(m.id);
      const li = document.createElement("li"); li.innerHTML = `<b>${esc(m.handle)}</b> ${esc(m.msg)}`; if (save.name && m.handle.toLowerCase() === save.name.toLowerCase()) li.className = "me"; list.append(li);
      if (chatLast && m.id > chatLast && !$("chat").classList.contains("open") && isTouch) $("chatToggle").classList.add("new"); chatLast = Math.max(chatLast, m.id); }
    while (list.children.length > 60) list.firstChild.remove();
    if (atBottom) list.scrollTop = list.scrollHeight; } catch {}
}
$("chatForm").addEventListener("submit", async e => {
  e.preventDefault(); const inp = $("chatIn"), msg = inp.value.trim().slice(0, 120); if (!msg) { inp.blur(); return; } if (chatBusy) return;
  inp.blur(); // hand the keyboard straight back to the game
  if (!save.token) { $("chatNote").textContent = "Sign in with your X handle and wallet to chat."; return; }
  chatBusy = true; let res; try { res = await rpc("town_say", { p_token: save.token, p_msg: msg }); if (res && res.err === "no_player" && await rejoin()) res = await rpc("town_say", { p_token: save.token, p_msg: msg }); } catch { res = { err: "net" }; } chatBusy = false;
  if (res && res.err) { $("chatNote").textContent = { slow: "Slow down a bit.", bad: "That message can't be sent.", no_player: "Reload and sign back in to chat.", net: "Couldn't send. Check your connection." }[res.err] || "Couldn't send."; return; }
  $("chatNote").textContent = ""; inp.value = ""; if (me) me.emote = { s: msg.slice(0, 26).toUpperCase(), life: 300 }; loadChat();
});
$("chatIn").addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); e.target.blur(); } e.stopPropagation(); });
$("chatIn").addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
$("chatToggle").addEventListener("click", () => { $("chat").classList.toggle("open"); $("chatToggle").classList.remove("new"); if ($("chat").classList.contains("open")) { $("chatIn").focus(); $("chatList").scrollTop = $("chatList").scrollHeight; } });
async function loadRound() { if (PROMO) return; try { const r = await getv("town_round_public", "select=*"); if (r && r[0]) { const prev = roundInfo && roundInfo.round; roundInfo = r[0]; if (prev && prev !== roundInfo.round) { roundTotal = 0; save.today = 0; persist(); announce(`${roundInfo.round} has started`, "#14f195", 240, "The leaderboard has reset. Everyone starts from zero"); loadPayouts(); } } } catch {} }
async function loadBoard() { if (PROMO) return; try { const r = await getv("town_board", "select=handle,total"); if (Array.isArray(r)) { board = r; const mine = save.name && r.find(x => x.handle.toLowerCase() === save.name.toLowerCase()); roundTotal = mine ? mine.total : 0; save.today = roundTotal; if ($("p_board").classList.contains("open")) renderBoard(); updateHud(); } } catch {} }
async function loadPayouts() { if (PROMO) return; try { const r = await getv("town_payouts_public", "select=round,sig,total_sol,paid_at"); if (Array.isArray(r)) payouts = r; } catch {} }
function roundLeft() { if (!roundInfo || !roundInfo.ends_at) return null; return Math.max(0, Math.floor((Date.parse(roundInfo.ends_at) - Date.now()) / 1000)); }
const fmtT = s => s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
function place(c, tx, ty, item) {
  if (at(tx, ty) !== A || inTown(tx, ty) || !placeReach(c, tx, ty)) return false;
  const tile = item === "ladder" ? LADDER : item === "torch" ? TORCH : BLOCK;
  if (tile === BLOCK) { // don't place a block inside a character
    const bx = tx * T, by = ty * T; for (const o of [me, ...npcs]) if (o && bx < o.x + o.w && bx + T > o.x && by < o.y + o.h && by + T > o.y) return false; }
  if (c === me) { const key = item === "ladder" ? "ladders" : item === "torch" ? "torches" : "blocks"; if (save[key] <= 0) { SFX.no(); floatText(me.x, me.y - 10, "NONE LEFT", "#e0485c"); return false; } save[key]--; if (item === "torch") questProg("torch", 1); SFX.place(); persist(); }
  setTile(tx, ty, tile, true); dug[idx(tx, ty)] = 1; return true;
}

// ---------- gold rush ----------
let rush = null, nextRush = CFG.FIRST_RUSH_S * 60, now = 0;
function startRush(fx, fy) {
  const r = mulberry((Date.now() & 0xffff) + now);
  const x = fx || 100 + Math.floor(r() * (CFG.UNLOCK_X - 120)), y = fy || 52 + Math.floor(r() * 55);
  let n = 0; for (let dx = -3; dx <= 3; dx++) for (let dy = -2; dy <= 2; dy++) { if (Math.abs(dx) + Math.abs(dy) > 4) continue; const t = at(x + dx, y + dy); if (t !== A && TI[t] && !TI[t].fixed) { setTile(x + dx, y + dy, RUSH, false); n++; } }
  rush = { x, y, life: 60 * 150, left: n };
  const depth = y - GROUND, dist = x - SHAFT;
  announce("GOLD RUSH!", "#ffd54a", 260, `${depth}m deep, ${dist} blocks east of the shaft. Go go go`);
  pushFeed(`Gold Rush at ${depth}m deep!`, "#ffd54a"); SFX.rush();
  nextRush = CFG.RUSH_EVERY_S * 60;
}

// ---------- npc trenchers (stand-ins for real players in this demo) ----------
function makeNpc(i, r) {
  const look = randLook(r); if (r() < .5) look.hat = 0;
  const n = newChar(NPC_NAMES[i % NPC_NAMES.length], look, true);
  const FIX = { Ansem: { skin: 5, hairCol: 0 }, Alon: { skin: 0, hairCol: 1 }, CZ: { skin: 1, hairCol: 0, hair: 1 } }; if (FIX[n.name]) Object.assign(n.look, FIX[n.name]);
  n.x = (8 + Math.floor(r() * 50)) * T; n.y = (GROUND - 2) * T; n.pick = 1 + r() * .8; n.brain = { state: "town", t: Math.floor(r() * 400), goal: null }; n.today = Math.floor(r() * 120);
  return n;
}
function npcThink(n, dt) {
  const b = n.brain, cx = Math.floor((n.x + n.w / 2) / T), feet = Math.floor((n.y + n.h - 1) / T), head = Math.floor(n.y / T);
  const inp = {};
  if (n.recall > 0) { n.recall--; n.fade = n.recall / 90; if (n.recall === 0) { n.x = (8 + Math.random() * 6) * T; n.y = (GROUND - 2) * T; n.fade = 1; n.today += n.carried; if (n.carried > 20) pushFeed(`${n.name} banked ${n.carried} gold`, "#f2c14e"); n.carried = 0; n.carryCount = 0; b.state = "town"; b.t = 100 + Math.random() * 200; } return inp; }
  if (b.state === "idle") { moveChar(n, {}); return inp; }
  if (b.state === "town") { b.t -= 1; const tgt = b.t > 0 ? (b.wander || (b.wander = (8 + Math.random() * 50) * T)) : SHAFT * T + 3;
    if (Math.abs(n.x - tgt) > 4) { inp[n.x < tgt ? "right" : "left"] = 1; } else if (b.t > 0) { b.wander = null; if (Math.random() < .01) n.emote = { s: ["GM", "LFG", "WAGMI", "DIG"][Math.floor(Math.random() * 4)], life: 90 }; }
    if (b.t <= 0 && Math.abs(n.x - tgt) <= 4) { b.state = "descend"; }
    moveChar(n, inp); return; }
  if (b.state === "descend") { inp.down = 1; n.x += ((SHAFT * T + 3) - n.x) * .2; moveChar(n, inp); if (feet >= surf[SHAFT] + 14 || (n.onGround && !onLadder(n))) { b.state = "dig"; b.goal = null; } return; }
  // pick a goal: a gold rush, a dropped bag nearby, or just somewhere promising
  if (!b.goal || b.goalT-- <= 0) {
    const bag = BOTS && bags.find(bg => Math.abs(bg.x / T - cx) < 22 && Math.abs(bg.y / T - feet) < 14);
    if (bag) b.goal = { x: Math.floor(bag.x / T), y: Math.floor(bag.y / T), bag: 1 };
    else if (rush && BOTS && Math.random() < .8) b.goal = { x: rush.x, y: rush.y };
    else b.goal = { x: Math.max(TOWN_END + 4, Math.min(CFG.UNLOCK_X - 3, cx + Math.floor((Math.random() - .3) * 40))), y: Math.max(feet + 2, Math.min(WH - 4, feet + Math.floor(Math.random() * 30) - 6)) };
    b.goalT = 60 * 20;
  }
  if (n.carryCount >= 40 || (n.carried > 60 && Math.random() < .002)) { n.recall = 90; return inp; }
  const g = b.goal, dx = g.x - cx, dy = g.y - feet;
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) { b.goal = null; return inp; }
  if (n.climbing && dy >= -2) n.climbing = false;
  // grab ore next to us first
  for (const [ox, oy] of [[cx + n.face, feet], [cx + n.face, head], [cx, feet + 1], [cx - n.face, feet]]) { const t = at(ox, oy); if (TI[t] && TI[t].ore && t !== A && (BOTS || t !== RUSH)) { mineStep(n, ox, oy, dt); moveChar(n, {}); return inp; } }
  if (dy > 1 && Math.abs(dx) < 3) { if (solidAt(cx, feet + 1)) { n.x += ((cx * T + 3) - n.x) * .3; mineStep(n, cx, feet + 1, dt); } moveChar(n, {}); return inp; }
  if (dy < -2 && Math.abs(dx) < 2) { if (solidAt(cx, head - 1)) mineStep(n, cx, head - 1, dt); else if (at(cx, feet) !== LADDER) place(n, cx, feet, "ladder"); else if (at(cx, head) !== LADDER && at(cx, head) === A) place(n, cx, head, "ladder"); inp.up = 1; moveChar(n, inp); return inp; }
  const dir = dx > 0 ? 1 : -1, fx = Math.floor((dir > 0 ? n.x + n.w + 1 : n.x - 2) / T);
  for (let ry = Math.floor(n.y / T); ry < feet; ry++) if (solidAt(fx, ry)) { mineStep(n, fx, ry, dt); moveChar(n, {}); return inp; }
  if (solidAt(fx, feet)) { if (!solidAt(fx, feet - 1) && !solidAt(cx, head - 1) && n.onGround && Math.random() < .5) { inp.jump = 1; inp[dir > 0 ? "right" : "left"] = 1; } else { mineStep(n, fx, feet, dt); moveChar(n, {}); return inp; } }
  if (n.climbing && !solidAt(cx, feet + 1)) n.climbing = false;
  inp[dir > 0 ? "right" : "left"] = 1; moveChar(n, inp);
  if (Math.random() < .0015) place(n, cx, head, "torch");
  return inp;
}

// ---------- input ----------
const keys = {}; let mouse = { x: 0, y: 0, down: false, right: false, inside: false }, mode = "dig", slot = 0;
const SLOTS = ["pick", "ladder", "torch", "block"];
addEventListener("keydown", e => {
  if (e.target instanceof HTMLInputElement) return;
  keys[e.code] = true;
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  if (e.code === "Digit1") setSlot(0); if (e.code === "Digit2") setSlot(1); if (e.code === "Digit3") setSlot(2); if (e.code === "Digit4") setSlot(3);
  if (e.code === "Enter" || e.code === "KeyT") { e.preventDefault(); $("chat").classList.add("open"); $("chatIn").focus(); return; }
  if (e.code === "KeyQ") scan();
  if (e.code === "KeyE") interact(); if (e.code === "KeyR") startRecall(); if (e.code === "KeyM") setMute(!muted);
  if (e.code === "Escape") { if (document.querySelector(".panel.open")) togglePanel(null); else if (!$("tut").classList.contains("hidden")) closeTut(); else if (started) togglePause(); }
});
addEventListener("keyup", e => { keys[e.code] = false; });
function screenToPx(sx, sy) { const r = cv.getBoundingClientRect(); return [(sx - r.left) * VW / r.width + cam.x, (sy - r.top) * VH / r.height + cam.y]; }
function screenToTile(sx, sy) { const r = cv.getBoundingClientRect(); const px = (sx - r.left) * VW / r.width + cam.x, py = (sy - r.top) * VH / r.height + cam.y; return [Math.floor(px / T), Math.floor(py / T)]; }
cv.addEventListener("contextmenu", e => e.preventDefault());
cv.addEventListener("pointerdown", e => { ac(); startMusic(); mouse.down = true; mouse.right = e.button === 2; mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true; mouse.touch = e.pointerType === "touch"; cv.setPointerCapture(e.pointerId); if (mouse.right || slot > 0) doPlace(); });
cv.addEventListener("pointermove", e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true; });
cv.addEventListener("pointerup", () => { mouse.down = false; if (mouse.touch) mouse.inside = false; });
cv.addEventListener("pointerleave", () => { if (!mouse.down) mouse.inside = false; });
function doPlace() { const [tx, ty] = screenToTile(mouse.x, mouse.y); const item = mouse.right && slot === 0 ? "ladder" : SLOTS[slot]; if (item === "pick") return; if (!place(me, tx, ty, item)) { if (at(tx, ty) !== A) {} } updateHud(); }
// phone buttons
const pad = { left: 0, right: 0, jump: 0, up: 0, down: 0 };
document.querySelectorAll("[data-pad]").forEach(b => { const k = b.dataset.pad;
  const on = e => { e.preventDefault(); ac(); startMusic(); pad[k] = 1; b.classList.add("on"); }, off = e => { e.preventDefault(); pad[k] = 0; b.classList.remove("on"); };
  b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("pointerleave", off); });
document.addEventListener("touchmove", e => { if (e.target.closest("#game,.pad")) e.preventDefault(); }, { passive: false });
function setSlot(i) { slot = i; document.querySelectorAll(".slot").forEach((s, k) => s.classList.toggle("sel", k === i)); }
document.querySelectorAll(".slot").forEach((s, k) => s.addEventListener("click", () => setSlot(k)));

// ---------- scanning for ore ----------
let scanT = 0, scanCd = 0, scanList = [];
const SCAN_R = 13, SCAN_CD = 60 * 12;
function scan() {
  if (!me) return; if (scanCd > 0) { floatText(me.x, me.y - 10, `SCAN IN ${Math.ceil(scanCd / 60)}S`, "#9aa0b4"); SFX.no(); return; }
  const cx = Math.floor((me.x + me.w / 2) / T), cy = Math.floor((me.y + me.h / 2) / T); scanList = []; const count = {};
  for (let y = cy - SCAN_R; y <= cy + SCAN_R; y++) for (let x = cx - SCAN_R; x <= cx + SCAN_R; x++) { if (Math.hypot(x - cx, y - cy) > SCAN_R) continue; const t = at(x, y); if (TI[t] && TI[t].ore) { scanList.push([x, y, t]); count[TI[t].ore] = (count[TI[t].ore] || 0) + 1; } }
  scanT = 60 * 5; scanCd = SCAN_CD; tone(880, .4, "sine", .06, 1.5); tone(1320, .5, "sine", .04, 1.2, .15);
  const parts_ = ["relic", "sol", "rush", "gold", "iron", "coal"].filter(k => count[k]).map(k => `${count[k]} ${ORE_NAME[k].toLowerCase()}`);
  announce(parts_.length ? "Scan" : "Nothing nearby", parts_.length ? "#9ff0ff" : "#9aa0b4", 200, parts_.length ? parts_.join(", ") + " within " + SCAN_R + " blocks" : "Dig deeper or move along. Gold starts around 25m down");
  if (!save.scanned) { save.scanned = 1; persist(); }
}
$("scanBtn").addEventListener("click", () => { ac(); scan(); });

// ---------- interaction with town buildings ----------
function nearBuilding() { if (!me) return null; const cx = (me.x + me.w / 2) / T; if (Math.floor((me.y + me.h) / T) > GROUND + 1) return null; return BUILD.find(b => b.act && cx >= b.x - 1 && cx <= b.x + b.w + 1) || null; }
function interact() { const b = nearBuilding(); if (!b) return; if (b.id === "vault") bank(); else togglePanel(b.id); }
$("actBtn").addEventListener("click", () => { ac(); interact(); });
function startRecall() { if (!me || me.recall > 0 || Math.floor((me.y + me.h) / T) <= GROUND + 1) return; me.recall = 150; me.recallFrom = { x: me.x, y: me.y }; announce("Climbing out...", "#fbefd6", 150, "Stand still. Moving cancels it"); }
$("recallBtn").addEventListener("click", () => { ac(); startRecall(); });

// ---------- panels ----------
function togglePause(force) {
  const open = force != null ? force : $("pauseMenu").classList.contains("hidden");
  $("pauseMenu").classList.toggle("hidden", !open); paused = open; if (open) $("resumeBtn").focus();
}
$("resumeBtn").addEventListener("click", () => togglePause(false));
$("pauseHelp").addEventListener("click", () => { togglePause(false); openTut(0); });
$("pauseLook").addEventListener("click", () => { togglePause(false); started = false; document.body.classList.remove("ingame"); $("creator").classList.remove("hidden"); buildCreator(); });
$("pauseBtn").addEventListener("click", () => togglePause(true));
$("menuBtn").addEventListener("click", () => { $("pauseLook").click(); });
function togglePanel(id) {
  document.querySelectorAll(".panel").forEach(p => p.classList.toggle("open", p.id === "p_" + id && !p.classList.contains("open")));
  if (id === "quests") { save.questsSeen = 1; persist(); $("questTip").classList.add("hidden"); }
  if (id === "guide") renderGuide();
  if (id === "shop") renderShop(); if (id === "quests") renderQuests(); if (id === "board") renderBoard();
}
document.querySelectorAll("[data-panel]").forEach(b => b.addEventListener("click", () => togglePanel(b.dataset.panel)));
document.querySelectorAll(".panel .x").forEach(b => b.addEventListener("click", () => togglePanel(null)));
const iconCache = {};
function itemIcon(kind) {
  if (iconCache[kind]) return iconCache[kind];
  const c = document.createElement("canvas"); c.width = c.height = 16; const x = c.getContext("2d"); const P = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
  const pick = (head, head2) => { x.save(); x.translate(8, 8); x.rotate(-.75); P("#8a5a2b", -1, -2, 2, 10); P(head, -6, -4, 12, 2); P(head2, -6, -3, 12, 1); P(head, 5, -3, 2, 2); P(head, -7, -3, 2, 2); x.restore(); };
  if (kind === "sharpen") { pick("#c0c4cc", "#8a8e98"); P("#fff6c0", 12, 2, 1, 3); P("#fff6c0", 11, 3, 3, 1); P("#fff6c0", 2, 11, 1, 1); }
  else if (kind === "pack") { P("#6a4224", 4, 4, 8, 10); P("#8a5a2b", 5, 5, 6, 8); P("#6a4224", 6, 2, 4, 2); P("#f2c14e", 6, 8, 4, 3); P("#2b1d12", 4, 7, 8, 1); }
  else if (kind === "lamp") { P("#f2c14e", 3, 6, 10, 4); P("#f2c14e", 4, 4, 8, 2); P("#c9952e", 3, 9, 10, 1); P("#fff6c0", 11, 5, 3, 3); P("rgba(255,246,192,.5)", 13, 4, 3, 5); }
  else if (kind === "ladder") x.drawImage(TEX[LADDER], 0, 0);
  else if (kind === "torch") x.drawImage(TEX[TORCH], 0, 0);
  else if (kind.startsWith("tool")) { const [a, b] = TOOLCOL[+kind.slice(4)]; pick(a, b); if (kind === "tool3") { P("#fff", 4, 5, 1, 1); P("#fff", 11, 9, 1, 1); } if (kind === "tool4") P("#14f195", 6, 6, 3, 1); }
  return iconCache[kind] = c.toDataURL();
}
function renderShop() {
  $("shopList").innerHTML = SHOP.map(it => { const lv = save[it.id]; const maxed = it.max && lv >= it.max; const cost = maxed ? 0 : it.cost(lv);
    return `<li><div class="ore"><img src="${itemIcon(it.icon)}" alt=""><div><b>${it.name}</b>${it.max ? ` <span class="lv">Lv ${lv}/${it.max}</span>` : ` <span class="lv">You have ${lv}</span>`}<br><small>${it.desc}</small></div></div><button data-buy="${it.id}" ${maxed || save.lifetime < cost ? "disabled" : ""}>${maxed ? "Max" : cost + " gold"}</button></li>`; }).join("");
  const pct = save.holdPct || 0;
  $("holderPicks").innerHTML = [1, 2, 3].map(i => { const need = PERKS["tool:" + i].pct, have = pct >= need, on = save.look.tool === i;
    return `<li><div class="ore"><img src="${itemIcon("tool" + i)}" alt=""><div><b>${LOOK.tool[i]}</b> <span class="lv">digs ${Math.round((TOOL_SPEED[i] - 1) * 100)}% faster</span><br><small>Hold ${need}% of the supply to unlock</small></div></div><button data-equip="${i}" ${have && !on ? "" : "disabled"}>${on ? "Using" : have ? "Use" : "Locked"}</button></li>`; }).join("");
  $("holderPicks").querySelectorAll("[data-equip]").forEach(b => b.onclick = () => { save.look.tool = +b.dataset.equip; if (me) me.look = save.look; persist(); renderShop(); });
  $("holdNow").textContent = CFG.CA ? `You hold ${pct.toFixed(2)}% of the supply.` : "Unlocks once the coin is live.";
  $("shopGold").textContent = save.lifetime.toLocaleString("en-GB");
  $("shopList").querySelectorAll("[data-buy]").forEach(b => b.onclick = () => { const it = SHOP.find(s => s.id === b.dataset.buy), lv = save[it.id], cost = it.cost(lv); if (save.lifetime < cost) return;
    save.lifetime -= cost; if (it.stack) save[it.id] += it.stack; else save[it.id]++; SFX.bank(); persist(); renderShop(); updateHud(); });
}
function renderQuests() {
  $("questList").innerHTML = save.quests.map(q => `<li class="${q.done ? "done" : ""}"><div><b>${q.text}</b><br><small>${q.done ? "Done" : `${q.prog} / ${q.goal}`} · +${q.bonus} gold</small><div class="qbar"><i style="width:${Math.round(q.prog / q.goal * 100)}%"></i></div></div><span class="tick">${q.done ? "✓" : ""}</span></li>`).join("");
  $("raffleNote").textContent = save.quests.every(q => q.done) ? "You're in today's raffle." : "Finish all 3 for a ticket in today's raffle.";
}
function renderGuide() {
  $("guideList").innerHTML = ORE_INFO.map(o => `<li><div class="ore"><img src="${oreIcon(o.tile)}" alt=""><div><b style="color:${o.col}">${ORE_NAME[o.k]}</b><br><small>${o.where}</small></div></div><b class="worth">${o.val}<small> gold</small></b></li>`).join("");
}
const TUT = [
  { t: "How it works", b: "Walk right to the mine and climb down. Dig for ore. It goes in your backpack. Then bring it back up and bank it at the Vault. Only banked gold counts. The more you bank, the higher you go on the top 10.", img: "loop" },
  { t: "Ore and traps", b: "Deeper ore is worth more. Press Scan to see what's around you. Rugs and gas make you drop your bag, and anyone can grab it. So bank often.", img: "oresdanger" },
  { t: "Gold Rush and pickaxes", b: "Every 15 minutes a big gold vein appears underground. An arrow points to it, so get there first. Big holders get better pickaxes that dig faster.", img: "picks" },
  { t: "How you get paid", b: () => `The top 10 diggers share half of the coin's trading fees. It's paid in SOL straight to your wallet. Today: first payout 5 minutes after launch, then every 10 minutes for 2 hours. From tomorrow: one big payout every day at 6pm GMT. It's free to play. You just need to hold $${CFG.MIN_HOLD_USD} of the coin to get paid.`, img: "board" },
  { t: "Controls", b: "You can open this guide any time with the ? button.", img: "controls" },
];
let tutStep = 0;
function openTut(i = 0) { tutStep = i; paused = true; $("tut").classList.remove("hidden"); renderTut(); }
function renderTut() {
  const s = TUT[tutStep], body = typeof s.b === "function" ? s.b() : s.b;
  let art = "";
  if (s.img === "ores") art = `<ul class="oregrid">${ORE_INFO.slice(0, 5).map(o => `<li><img src="${oreIcon(o.tile)}" alt=""><b style="color:${o.col}">${ORE_NAME[o.k]}</b><span>${o.val} gold</span></li>`).join("")}</ul>`;
  else if (s.img === "picks") art = `<ul class="oregrid four">${[0, 1, 2, 3].map(i => `<li><img src="${itemIcon("tool" + i)}" alt=""><b>${LOOK.tool[i].replace(" pick", "")}</b><span>${i ? "hold " + PERKS["tool:" + i].pct + "%" : "everyone"}</span></li>`).join("")}</ul>`;
  else if (s.img === "loop") art = `<ul class="oregrid three"><li><img src="${itemIcon("tool0")}" alt=""><b>1. Dig</b><span>down in the mine</span></li><li><img src="${itemIcon("pack")}" alt=""><b>2. Carry</b><span>in your backpack</span></li><li><img src="${oreIcon(8)}" alt=""><b>3. Bank</b><span>at the Vault in town</span></li></ul>`;
  else if (s.img === "controls") art = `<dl class="ctrlkeys">${(isTouch ? [["Move", "Left and right arrows"], ["Climb", "Up and down arrows"], ["Dig", "Tap and hold next to you"], ["Ladder", "Pick it on the bar, then tap"], ["Back to town", "The Climb out button"], ["Bank or shop", "Walk up to it and tap the gold button"]] : [["Move", "A and D, or the arrow keys"], ["Climb and jump", "W and S, or up and down"], ["Dig", "Hold the mouse next to you, or F"], ["Place a ladder", "Right click"], ["Scan", "Q"], ["Climb out to town", "R"], ["Use a building", "E"], ["Chat", "Enter"], ["Pause", "Esc"]]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`;
  else if (s.img === "oresdanger") art = `<ul class="oregrid seven">${ORE_INFO.slice(0, 5).map(o => `<li><img src="${oreIcon(o.tile)}" alt=""><b style="color:${o.col}">${ORE_NAME[o.k]}</b><span>${o.val}</span></li>`).join("")}<li><img src="${oreIcon(14)}" alt=""><b style="color:#ff5a6e">Rug</b><span>drop bag</span></li><li><img src="${oreIcon(15)}" alt=""><b style="color:#6ec850">Gas</b><span>drop bag</span></li></ul>`;
  else if (s.img === "danger") art = `<ul class="oregrid two"><li><img src="${oreIcon(14)}" alt=""><b style="color:#ff5a6e">Rug trap</b><span>Drops your bag</span></li><li><img src="${oreIcon(15)}" alt=""><b style="color:#6ec850">Gas pocket</b><span>Knocks you out</span></li></ul>`;
  else art = `<div class="tutpic tp-${s.img}"></div>`;
  $("tutBody").innerHTML = `<small>${tutStep + 1} of ${TUT.length}</small><h2>${s.t}</h2>${art}<p>${body}</p>`;
  $("tutBack").style.visibility = tutStep ? "visible" : "hidden"; $("tutNext").textContent = tutStep === TUT.length - 1 ? "Start digging" : "Next";
  $("tutDots").innerHTML = TUT.map((_, i) => `<i class="${i === tutStep ? "on" : ""}"></i>`).join("");
}
function closeTut() { const first = !save.tutDone; $("tut").classList.add("hidden"); save.tutDone = 1; persist(); paused = false; if (!started) $("nameIn").focus(); else if (first) announce("Off you go", "#f2c14e", 200, "Walk right to the mine shaft. Gold starts around 25m down"); }
$("tutNext").addEventListener("click", () => { if (tutStep < TUT.length - 1) { tutStep++; renderTut(); } else closeTut(); });
$("tutBack").addEventListener("click", () => { if (tutStep > 0) { tutStep--; renderTut(); } });
$("tutSkip").addEventListener("click", closeTut);
$("helpBtn").addEventListener("click", () => openTut(0));
const SPLIT = [25, 18, 13, 10, 8, 7, 6, 5, 4, 4];
function renderBoard() {
  const left = roundLeft(), rn = roundInfo ? roundInfo.round : "Round";
  $("boardTitle").textContent = rn === "Warm-up" ? "Top 10" : rn.startsWith("Day") ? "Today's top 10" : `${rn} top 10`;
  $("boardRank").textContent = rn === "Warm-up" ? "Payouts start at launch. You can dig and practise now." : left != null ? `Ends in ${fmtT(left)}. Top 10 holders get paid.` : "";
  const rows = board.slice(0, 10);
  $("boardList").innerHTML = rows.length ? rows.map((r, i) => `<li class="${save.name && r.handle.toLowerCase() === save.name.toLowerCase() ? "you" : ""}"><span>${i + 1}. ${esc(r.handle)}</span><span class="share">${SPLIT[i]}% of pot</span><b>${r.total.toLocaleString("en-GB")}</b></li>`).join("") : `<li><span>No gold banked yet this round. Be first.</span></li>`;
  const mine = save.name ? board.findIndex(r => r.handle.toLowerCase() === save.name.toLowerCase()) : -1;
  if (mine >= 0) $("boardRank").textContent += ` You're #${mine + 1}.`;
  $("paidList").innerHTML = payouts.length ? payouts.slice(0, 8).map(p => `<li><span>${esc(p.round)}</span><a href="https://solscan.io/tx/${esc(p.sig)}" target="_blank" rel="noopener">${p.total_sol ? (+p.total_sol).toFixed(2) + " SOL · " : ""}view on Solscan</a></li>`).join("") : "<li><span>First payout coming up.</span></li>";
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- HUD ----------
let oreIcons = {};
function oreIcon(tile) { if (oreIcons[tile]) return oreIcons[tile]; const c = document.createElement("canvas"); c.width = c.height = T; c.getContext("2d").drawImage(TEX[tile], 0, 0); return oreIcons[tile] = c.toDataURL(); }
function updateHud() {
  if (!me) return;
  const chips = ORE_INFO.filter(o => me.ores[o.k]).map(o => `<span title="${ORE_NAME[o.k]}: ${o.val} gold each"><img src="${oreIcon(o.tile)}" alt="">${me.ores[o.k]}</span>`).join("");
  if ($("hOres").innerHTML !== chips) $("hOres").innerHTML = chips || '<em>Empty. Go dig</em>';
  const left = roundLeft(); $("hRound").textContent = !roundInfo ? "…" : roundInfo.round === "Warm-up" ? "At launch" : left != null ? fmtT(left) : "…"; $("hRoundName").textContent = roundInfo && roundInfo.round !== "Warm-up" ? "Next payout in" : "First payout";
  $("hToday").textContent = roundTotal.toLocaleString("en-GB");
  const rs = rush ? -1 : Math.ceil(nextRush / 60); $("hRush").textContent = rush ? "Now!" : `${Math.floor(rs / 60)}:${String(rs % 60).padStart(2, "0")}`; $("rushBox").classList.toggle("live", !!rush);
  $("hCarry").textContent = me.carried; $("hCap").textContent = `${me.carryCount}/${packCap(me)}`;
  $("hCarryBar").style.width = Math.min(100, me.carryCount / packCap(me) * 100) + "%"; $("carryBox").classList.toggle("full", me.carryCount >= packCap(me));
  $("hLife").textContent = save.lifetime.toLocaleString("en-GB");
  $("cLad").textContent = save.ladders; $("cTor").textContent = save.torches; $("cBlk").textContent = save.blocks;
  const dm = Math.max(0, Math.floor((me.y + me.h) / T) - GROUND); $("hDepth").textContent = dm + "m";
  document.querySelectorAll("#layers li").forEach(li => li.classList.toggle("here", dm >= +li.dataset.m));
  $("youMark").style.top = Math.min(100, dm / 118 * 100) + "%";
  $("scanBtn").classList.toggle("cool", scanCd > 0); $("scanBtn").querySelector("small").textContent = scanCd > 0 ? Math.ceil(scanCd / 60) + "s" : "Q";
  $("hPot").textContent = CFG.POT_SOL != null ? `${CFG.POT_SOL} SOL` : "50% of fees";
}
function resetIn() { const d = new Date(), uk = new Date(d.toLocaleString("en-US", { timeZone: "Europe/London" })); const ms = (24 * 3600e3) - ((uk.getHours() * 3600 + uk.getMinutes() * 60 + uk.getSeconds()) * 1000); const h = Math.floor(ms / 3600e3), m = Math.floor(ms % 3600e3 / 6e4); return `${h}h ${m}m`; }

// ---------- camera + rendering ----------
const cam = { x: 0, y: 0 }; let shakeT = 0;
const skyGrad = (y) => { const k = Math.max(0, Math.min(1, y / (GROUND * T))); return k; };
function drawSky() {
  const gr = g.createLinearGradient(0, 0, 0, VH); const d = Math.max(0, Math.min(1, (cam.y - GROUND * T * .4) / (GROUND * T)));
  gr.addColorStop(0, d > 0 ? mix("#7cc4ff", "#0b0c14", d) : "#7cc4ff"); gr.addColorStop(1, mix("#cfe8ff", "#0b0c14", d)); g.fillStyle = gr; g.fillRect(0, 0, VW, VH);
  // sun, hills and clouds with parallax
  g.fillStyle = "#fff3b0"; g.fillRect(Math.round(VW * .8 - cam.x * .02), Math.round(30 - cam.y * .05), 18, 18);
  for (const [k, col, amp, lift] of [[.25, "#8fb7d8", 22, 70], [.5, "#6f9e6a", 14, 34]]) {
    const groundY = GROUND * T - cam.y, top = groundY - lift + (cam.y - (GROUND * T - VH * .6)) * k * .5;
    g.fillStyle = col; g.beginPath(); g.moveTo(0, VH);
    for (let sx = 0; sx <= VW; sx += 4) { const wx = sx + cam.x * k; g.lineTo(sx, top + Math.sin(wx * .012) * amp + Math.sin(wx * .031) * amp * .4); }
    g.lineTo(VW, VH); g.fill();
  }
  g.fillStyle = "rgba(255,255,255,.85)";
  for (let i = 0; i < 6; i++) { const cx = ((i * 173 + now * .08 - cam.x * .1) % (VW + 120) + VW + 120) % (VW + 120) - 60, cy = 20 + i * 13 - cam.y * .08; g.fillRect(cx, cy, 34, 6); g.fillRect(cx + 6, cy - 4, 20, 5); }
}
function mix(a, b, k) { const p = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16)); const A_ = p(a), B_ = p(b); return `rgb(${A_.map((v, i) => Math.round(v + (B_[i] - v) * k)).join(",")})`; }
function drawBuildings() {
  for (const b of BUILD) {
    const x = b.x * T - cam.x, base = GROUND * T - cam.y, w = b.w * T, h = b.h * T;
    if (x > VW || x + w < 0) continue;
    if (b.board) { g.fillStyle = "#6a4224"; g.fillRect(x + 6, base - h, 4, h); g.fillRect(x + w - 10, base - h, 4, h); g.fillStyle = "#a8743f"; g.fillRect(x, base - h + 4, w, h * .55); g.fillStyle = "#fbefd6"; for (let i = 0; i < 3; i++) g.fillRect(x + 6 + i * 16, base - h + 10, 12, 14); g.fillStyle = b.sign; g.fillRect(x, base - h + 4, w, 3); text(b.label, x + w / 2, base - h - 6, b.sign, 1, "center"); continue; }
    g.fillStyle = b.wall; g.fillRect(x, base - h, w, h);
    g.fillStyle = "rgba(0,0,0,.18)"; for (let yy = base - h + 6; yy < base; yy += 8) g.fillRect(x, yy, w, 1);
    g.fillStyle = b.roof; g.beginPath(); g.moveTo(x - 6, base - h); g.lineTo(x + w / 2, base - h - 22); g.lineTo(x + w + 6, base - h); g.fill();
    g.fillStyle = "#2b1d12"; g.fillRect(x + w / 2 - 8, base - 26, 16, 26); g.fillStyle = "#f2c14e"; g.fillRect(x + w / 2 + 4, base - 14, 2, 2);
    g.fillStyle = "#ffe6a0"; g.fillRect(x + 8, base - h + 12, 12, 10); g.fillRect(x + w - 20, base - h + 12, 12, 10);
    if (b.id === "vault") { g.fillStyle = "#f2c14e"; for (let i = 0; i < 4; i++) g.fillRect(x + 14 + i * 34, base - h - 4, 10, 4); g.fillStyle = "#2b2838"; g.fillRect(x + 10, base - h - 4, w - 20, 2); }
    if (b.label) { g.fillStyle = "#2b1d12"; g.fillRect(x + w / 2 - textW(b.label) / 2 - 4, base - h - 40, textW(b.label) + 8, 13); text(b.label, x + w / 2, base - h - 37, b.sign, 1, "center", false); }
  }
  // lamp posts, flag and the mine sign
  for (const lx of [18, 30, 43, 53, 62]) { const x = lx * T - cam.x, base = GROUND * T - cam.y; g.fillStyle = "#2b2b33"; g.fillRect(x, base - 34, 2, 34); g.fillStyle = "#ffd27a"; g.fillRect(x - 2, base - 38, 6, 5); }
  const sx = (SHAFT - 4) * T - cam.x, sb = GROUND * T - cam.y; g.fillStyle = "#6a4224"; g.fillRect(sx + 6, sb - 26, 3, 26); g.fillStyle = "#a8743f"; g.fillRect(sx - 6, sb - 30, 40, 12); text("MINES >", sx + 14, sb - 27, "#2b1d12", 1, "center", false);
  const fx = 1 * T - cam.x; g.fillStyle = "#ddd"; g.fillRect(fx, sb - 80, 2, 80); g.fillStyle = "#14f195"; g.fillRect(fx + 2, sb - 80, 18, 6); g.fillStyle = "#9945ff"; g.fillRect(fx + 2, sb - 74, 18, 6);
}
function drawChar(c) {
  const L = c.look, x = Math.round(c.x - cam.x), y = Math.round(c.y - cam.y);
  if (x < -30 || x > VW + 30 || y < -40 || y > VH + 40) return;
  g.globalAlpha = c.fade != null ? c.fade : 1;
  sprite(g, L, x, y, { face: c.face, walk: c.walk, swing: c.mineTile ? c.swing : null, full: c.carryCount / (c === me ? packCap(me) : 40) });
  g.globalAlpha = 1;
  const nm = c === me ? (save.name || "You") : (c.npc && !BOTS ? c.name + " (NPC)" : c.name);
  if (c !== me && me && !PROMO && Math.abs(c.x - me.x) > 14 * T) return;
  const ty0 = y - hatTop(L) - 9, tw = textW(nm);
  if (c !== me && tagRects.some(r => Math.abs(r[0] - (x + 5)) < (r[1] + tw) / 2 + 2 && Math.abs(r[2] - ty0) < 9)) return;
  tagRects.push([x + 5, tw, ty0]);
  text(nm, x + 5, ty0, c === me ? "#ffd75e" : "#ffffff", 1, "center");
  if (c.emote && c.emote.life > 0) { c.emote.life--; const w = textW(c.emote.s) + 6; g.fillStyle = "#fbefd6"; g.fillRect(x + 5 - w / 2, ty0 - 14, w, 11); g.fillRect(x + 3, ty0 - 3, 3, 2); text(c.emote.s, x + 5, ty0 - 12, "#2b1d12", 1, "center", false); }
}
function drawBag(b) { const x = Math.round(b.x - cam.x), y = Math.round(b.y - cam.y); const bob = Math.sin(now * .1 + b.x) * 1.5;
  g.fillStyle = "rgba(242,193,78,.25)"; g.fillRect(x - 9, y - 10 + bob, 18, 18);
  g.fillStyle = "#a9773f"; g.fillRect(x - 6, y - 4 + bob, 12, 10); g.fillRect(x - 4, y - 7 + bob, 8, 3); g.fillStyle = "#f2c14e"; g.fillRect(x - 3, y - 8 + bob, 6, 2); g.fillStyle = "#2b1d12"; g.fillRect(x - 5, y - 4 + bob, 10, 1);
  text(`${b.value}`, x, y - 18 + bob, "#f2c14e", 1, "center"); }
let tagRects = [];
const light = document.createElement("canvas"), lg = light.getContext("2d");
function render() { const rx = cam.x, ry = cam.y; cam.x = Math.round(rx); cam.y = Math.round(ry); try { renderFrame(); } finally { cam.x = rx; cam.y = ry; } }
function renderFrame() {
  const sx = shakeT > 0 ? (Math.random() - .5) * shakeT * .4 : 0, sy = shakeT > 0 ? (Math.random() - .5) * shakeT * .4 : 0; if (shakeT > 0) shakeT--;
  g.save(); g.translate(sx, sy);
  drawSky();
  const x0 = Math.max(0, Math.floor(cam.x / T)), x1 = Math.min(WW - 1, Math.ceil((cam.x + VW) / T)), y0 = Math.max(0, Math.floor(cam.y / T)), y1 = Math.min(WH - 1, Math.ceil((cam.y + VH) / T));
  // back walls where the ground has been dug out
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (!dug[idx(x, y)] || y <= surf[x]) continue; const t = world[idx(x, y)]; if (t !== A && TI[t] && TI[t].solid) continue; g.drawImage(y < surf[x] + 6 ? TEX.wd : y < 82 ? TEX.ws : TEX.wx, x * T - cam.x, y * T - cam.y); }
  drawBuildings();
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = world[idx(x, y)]; if (t === A || t === FOG) continue; g.drawImage(TEX[t], x * T - cam.x, y * T - cam.y);
    if (t === RUSH && (now + x * 7 + y * 3) % 40 < 6) { g.fillStyle = "#fff"; g.fillRect(x * T - cam.x + 4 + (x * 5 % 8), y * T - cam.y + 3 + (y * 3 % 8), 2, 2); } }
  // tomorrow's land: a wall of fog
  const fx = CFG.UNLOCK_X * T - cam.x; if (fx < VW) { const gr = g.createLinearGradient(fx - 30, 0, fx + 40, 0); gr.addColorStop(0, "rgba(120,90,200,0)"); gr.addColorStop(1, "rgba(60,40,110,.96)"); g.fillStyle = gr; g.fillRect(fx - 30, 0, VW - fx + 30, VH);
    for (let i = 0; i < 5; i++) text("NEW LAND OPENS TOMORROW", fx + 50, (i * 90 + 40) - (cam.y % 90), "#c9b6ff", 1, "left"); }
  // mining crack overlay
  for (const c of [me, ...npcs]) { if (!c || !c.mineTile) continue; const [tx, ty] = c.mineTile.split(",").map(Number); const t = at(tx, ty); if (!TI[t]) continue; const k = c.mineT / TI[t].hard; g.fillStyle = `rgba(0,0,0,${.15 + k * .45})`; const px = tx * T - cam.x, py = ty * T - cam.y; for (let i = 0; i < 6 * k; i++) g.fillRect(px + (i * 5 % 13) + 1, py + (i * 9 % 13) + 1, 3, 1); }
  bags.forEach(drawBag);
  tagRects = []; if (me) drawChar(me); npcs.forEach(drawChar);
  for (const p of parts) { g.fillStyle = p.c; g.fillRect(Math.round(p.x - cam.x), Math.round(p.y - cam.y), p.s, p.s); }
  for (const gz of gas) { g.globalAlpha = Math.min(.55, gz.life / 120); for (let i = 0; i < 10; i++) { const a = i * .63 + now * .02, rr = gz.r * (.4 + .5 * ((i * 37) % 10) / 10); g.fillStyle = i % 2 ? "#6ec850" : "#9be07a"; g.fillRect(gz.x + Math.cos(a) * rr - cam.x - 6, gz.y + Math.sin(a) * rr * .6 - cam.y - 4, 12, 8); } g.globalAlpha = 1; }
  // lighting: one pixel per tile, scaled up smoothly so the dark feels soft
  const lw = x1 - x0 + 3, lh = y1 - y0 + 3; if (light.width !== lw || light.height !== lh) { light.width = lw; light.height = lh; }
  const img = lg.createImageData(lw, lh), D = img.data;
  const lamps = [];
  for (const c of [me, ...npcs]) if (c) lamps.push([(c.x + c.w / 2) / T, (c.y + 6) / T, c === me ? LAMP[save.lamp] : 4.2]);
  for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) { const t = at(x, y); if (t === TORCH) lamps.push([x + .5, y + .5, 6.5]); else if (TI[t] && TI[t].glow && t !== TORCH) lamps.push([x + .5, y + .5, TI[t].glow]); }
  if (rush) lamps.push([rush.x + .5, rush.y + .5, 5]);
  for (const b of bags) lamps.push([b.x / T, b.y / T, 2.5]);
  for (let ly = 0; ly < lh; ly++) for (let lx = 0; lx < lw; lx++) {
    const x = x0 - 1 + lx, y = y0 - 1 + ly; let L = 0;
    const s = x >= 0 && x < WW ? surf[x] : GROUND; L = y <= s ? 1 : Math.max(0, 1 - (y - s) / 7);
    for (const [ax, ay, ar] of lamps) { if (L >= 1) break; const d = Math.hypot(x + .5 - ax, y + .5 - ay); if (d < ar) L = Math.max(L, 1 - d / ar); }
    const o = (ly * lw + lx) * 4; D[o] = 6; D[o + 1] = 5; D[o + 2] = 12; D[o + 3] = Math.round((1 - Math.min(1, L * 1.15)) * 238);
  }
  lg.putImageData(img, 0, 0); g.imageSmoothingEnabled = true;
  g.drawImage(light, 0, 0, lw, lh, (x0 - 1) * T - cam.x - T / 2, (y0 - 1) * T - cam.y - T / 2, lw * T, lh * T); g.imageSmoothingEnabled = false;
  // ore glints: a little sparkle that shows through the dark so you know where to dig
  if (me) { const cx = Math.floor((me.x + me.w / 2) / T), cy = Math.floor((me.y + me.h / 2) / T);
    for (let y = Math.max(y0, cy - 11); y <= Math.min(y1, cy + 11); y++) for (let x = Math.max(x0, cx - 16); x <= Math.min(x1, cx + 16); x++) {
      const t = world[idx(x, y)]; if (!TI[t] || !TI[t].ore || t === COAL) continue; const ph = (now + x * 37 + y * 91) % 150; if (ph > 10) continue;
      const col = t === SOL ? "#14f195" : t === IRON ? "#ead2bf" : "#ffe27a", px = x * T - cam.x + 4 + (x * 7 % 8), py = y * T - cam.y + 4 + (y * 5 % 8), k = ph < 5 ? ph : 10 - ph;
      g.fillStyle = col; g.fillRect(px, py - k / 2, 1, k + 1); g.fillRect(px - k / 2, py, k + 1, 1); } }
  if (scanT > 0) { scanT--; const a = Math.min(1, scanT / 40); for (const [x, y, t] of scanList) { if (at(x, y) !== t) continue; const col = t === SOL ? "20,241,149" : t === RELIC || t === GOLD || t === RUSH ? "255,210,80" : t === IRON ? "234,210,191" : "170,170,190";
      g.strokeStyle = `rgba(${col},${a * (.55 + .35 * Math.sin(now * .2))})`; g.lineWidth = 1; g.strokeRect(x * T - cam.x + 1.5, y * T - cam.y + 1.5, T - 3, T - 3); }
    if (me) { const r = (1 - scanT / 300) * SCAN_R * T * 1.4; if (r < SCAN_R * T) { g.strokeStyle = `rgba(159,240,255,${.5 * (1 - r / (SCAN_R * T))})`; g.beginPath(); g.arc(me.x + 5 - cam.x, me.y + 12 - cam.y, r, 0, 7); g.stroke(); } } }
  for (const f of floats) text(f.s, f.x - cam.x, f.y - cam.y, f.color, 1, "center");
  // target outline under the cursor
  if (me && mouse.inside && !PROMO && !isTouch) {
    if (slot === 0) { const [px, py] = screenToPx(mouse.x, mouse.y), [tx, ty] = aimTile(me, px, py); const ok = canMine(tx, ty) && exposed(tx, ty); if (at(tx, ty) !== A) { g.strokeStyle = ok ? "rgba(255,255,255,.85)" : "rgba(255,80,80,.6)"; g.lineWidth = 1; g.strokeRect(tx * T - cam.x + .5, ty * T - cam.y + .5, T - 1, T - 1); } }
    else { const [tx, ty] = screenToTile(mouse.x, mouse.y); if (placeReach(me, tx, ty) && at(tx, ty) === A) { g.strokeStyle = "rgba(20,241,149,.85)"; g.lineWidth = 1; g.strokeRect(tx * T - cam.x + .5, ty * T - cam.y + .5, T - 1, T - 1); } } }
  g.restore();
  drawOverlayHud();
}
function drawOverlayHud() {
  // depth + reset timer

  // rush arrow
  if (rush && me) { const rx = rush.x * T + 8 - cam.x, ry = rush.y * T + 8 - cam.y; if (rx < 0 || rx > VW || ry < 0 || ry > VH) { const a = Math.atan2(ry - VH / 2, rx - VW / 2), ex = VW / 2 + Math.cos(a) * (VW / 2 - 22), ey = VH / 2 + Math.sin(a) * (VH / 2 - 22);
    g.save(); g.translate(ex, ey); g.rotate(a); g.fillStyle = (now >> 3) % 2 ? "#ffd54a" : "#fff1b0"; g.beginPath(); g.moveTo(10, 0); g.lineTo(-6, -7); g.lineTo(-6, 7); g.fill(); g.restore();
    text("RUSH", ex, ey + 10, "#ffd54a", 1, "center"); } }
  // feed (trailer only; the game uses the html feed)
  if (PROMO) feed.forEach((f, i) => { f.life--; if (f.life <= 0) return; g.globalAlpha = Math.min(1, f.life / 60); text(f.s, 6, VH - 14 - i * 10 - (isTouch ? 74 : (keysShown ? 56 : 14)), f.color); g.globalAlpha = 1; }); feed = feed.filter(f => f.life > 0);
  // banner (trailer only)
  if (PROMO && banner && banner.life > 0) { const k = banner.life / banner.max, a = Math.min(1, banner.life / 25, (banner.max - banner.life) / 12 + .01); g.globalAlpha = a;
    const sz = VW >= 560 || PROMO ? 2 : 1; text(banner.text, VW / 2, VH * .26, banner.color, sz, "center"); if (banner.sub) text(banner.sub, VW / 2, VH * .26 + 8 * sz + 4, "#fbefd6", 1, "center"); g.globalAlpha = 1; banner.life--; }
  // interaction prompt in the world, over the door
  { const nb = nearBuilding(); if (nb) { const bx = (nb.x + nb.w / 2) * T - cam.x, by = GROUND * T - cam.y - nb.h * T - (nb.board ? 22 : 62) + Math.sin(now * .12) * 2; const label = (isTouch ? "TAP " : "PRESS E ") + "TO " + (nb.id === "vault" ? "BANK" : nb.id === "shop" ? "SHOP" : nb.id === "quests" ? "SEE QUESTS" : "READ NEWS"); const w = textW(label) + 10;
    g.fillStyle = "#f2c14e"; g.fillRect(Math.round(bx - w / 2), Math.round(by - 3), w, 13); g.fillRect(Math.round(bx - 2), Math.round(by + 10), 4, 3); text(label, bx, by, "#2b1d12", 1, "center", false); } }
  // interaction prompt
  const b = nearBuilding(); $("actBtn").classList.toggle("show", !!b); if (b) $("actBtn").textContent = (isTouch ? "" : "Press E: ") + b.act;
  $("recallBtn").classList.toggle("show", !!me && Math.floor((me.y + me.h) / T) > GROUND + 1);
  if (promoCaption) promoCaption();
}

// ---------- main loop ----------
let keysShown = true;
let last = performance.now(), acc = 0, started = false, isTouch = matchMedia("(pointer: coarse)").matches;
function update() {
  now++;
  // player
  if (me) {
    const inp = { left: keys.ArrowLeft || keys.KeyA || pad.left, right: keys.ArrowRight || keys.KeyD || pad.right, jump: keys.Space || keys.KeyW || keys.ArrowUp || pad.jump || pad.up, up: keys.KeyW || keys.ArrowUp || pad.up || pad.jump, down: keys.KeyS || keys.ArrowDown || pad.down };
    if (me.recall > 0) { if (inp.left || inp.right || inp.jump || inp.down || Math.hypot(me.x - me.recallFrom.x, me.y - me.recallFrom.y) > 6) { me.recall = 0; floatText(me.x, me.y - 10, "CANCELLED", "#e0485c"); } else if (--me.recall === 0) { me.x = SHAFT * T - 40; me.y = (GROUND - 2) * T; announce("Back in town", "#fbefd6", 90, "Bank your gold at the Vault"); } }
    moveChar(me, inp);
    // mining with the mouse, a finger, or the keyboard (F digs in front, S+F digs down)
    let target = null;
    if (mouse.down && mouse.inside && slot === 0 && !mouse.right) { const [px, py] = screenToPx(mouse.x, mouse.y); target = aimTile(me, px, py); }
    if (keys.KeyF) { const cx = Math.floor((me.x + me.w / 2) / T), fy = Math.floor((me.y + me.h - 1) / T); target = inp.down ? [cx, fy + 1] : inp.up ? [cx, Math.floor(me.y / T) - 1] : (solidAt(cx + me.face, fy - 1) ? [cx + me.face, fy - 1] : [cx + me.face, fy]); }
    if (target) mineStep(me, target[0], target[1], 1 / 60); else { me.mineTile = null; me.mineT = 0; }
    // pick up bags
    for (const bg of bags) if (!bg.gone && !(bg.owner === me.name && bg.ownerWait > 0) && Math.abs(bg.x - (me.x + me.w / 2)) < 12 && Math.abs(bg.y - (me.y + me.h - 6)) < 16) {
      const room = packCap(me) - me.carryCount; if (room <= 0) { if (now % 60 === 0) floatText(me.x, me.y - 10, "BACKPACK FULL", "#e0485c"); continue; }
      me.carried += bg.value; me.carryCount = Math.min(packCap(me), me.carryCount + Math.min(room, bg.count)); bg.gone = true; SFX.pick(); floatText(me.x, me.y - 14, `+${bg.value} BAG`, "#f2c14e");
      pushFeed(bg.owner === (save.name || "You") || bg.owner === me.name ? `You got your bag back` : `You grabbed ${bg.owner}'s bag: ${bg.value} gold`, "#f2c14e"); if (bg.owner !== me.name) questProg("bag", 1); }
    const depth = Math.floor((me.y + me.h) / T) - GROUND; questProg("deep", 0, depth);
    // gas
    let inGas = false; for (const gz of gas) if (Math.hypot(me.x + 5 - gz.x, me.y + 12 - gz.y) < gz.r) inGas = true;
    me.gasT = inGas ? (me.gasT || 0) + 1 : 0;
    if (me.gasT > 90) { me.gasT = 0; SFX.gas(); dropBag(me, "passed out in gas"); announce("You passed out", "#6ec850", 160, "You woke up in town. Your bag is still down there"); me.x = SHAFT * T - 40; me.y = (GROUND - 2) * T; me.vy = 0; }
  }
  // others
  for (const n of npcs) { npcThink(n, 1 / 60);
    if (BOTS) for (const bg of bags) if (!bg.gone && bg.owner !== n.name && Math.abs(bg.x - (n.x + n.w / 2)) < 12 && Math.abs(bg.y - (n.y + n.h - 6)) < 16) { n.carried += bg.value; n.carryCount += bg.count; bg.gone = true; pushFeed(`${n.name} grabbed ${bg.owner === me?.name || bg.owner === save.name ? "YOUR" : bg.owner + "'s"} bag!`, "#e0485c"); }
    for (const gz of gas) if (Math.hypot(n.x + 5 - gz.x, n.y + 12 - gz.y) < gz.r && Math.random() < .01) { dropBag(n, "passed out in gas"); n.recall = 1; }
  }
  for (let i = bags.length - 1; i >= 0; i--) { const bg = bags[i]; if (bg.gone || --bg.life <= 0) { bags.splice(i, 1); continue; } if (bg.ownerWait > 0) bg.ownerWait--;
    if (bg.vx) { const nx = bg.x + bg.vx; if (solidAt(Math.floor((nx + Math.sign(bg.vx) * 5) / T), Math.floor(bg.y / T))) bg.vx = 0; else bg.x = nx; bg.vx *= .96; if (Math.abs(bg.vx) < .05) bg.vx = 0; }
    bg.vy = Math.min(4, bg.vy + .25); const ny = bg.y + bg.vy; if (solidAt(Math.floor(bg.x / T), Math.floor((ny + 6) / T))) { bg.vy = 0; bg.vx *= .7; } else bg.y = ny; }
  for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += .15; p.life--; } for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
  for (const f of floats) { f.y -= .4; f.life--; } for (let i = floats.length - 1; i >= 0; i--) if (floats[i].life <= 0) floats.splice(i, 1);
  for (let i = gas.length - 1; i >= 0; i--) if (--gas[i].life <= 0) gas.splice(i, 1);
  // gold rush timer
  if (!PROMO) { if (--nextRush <= 0) startRush(); }
  if (rush) { rush.life--; let left = 0; for (let dx = -3; dx <= 3; dx++) for (let dy = -2; dy <= 2; dy++) if (at(rush.x + dx, rush.y + dy) === RUSH) left++; if (left === 0 || rush.life <= 0) { if (left === 0) pushFeed("The Gold Rush has been mined out", "#ffd54a"); rush = null; } }
  // camera
  if (me && !camLock) { const tx = me.x + me.w / 2 - VW / 2, ty = me.y + me.h / 2 - VH / 2; cam.x += (tx - cam.x) * .12; cam.y += (ty - cam.y) * .12; }
  cam.x = Math.max(0, Math.min(WW * T - VW, cam.x)); cam.y = Math.max(-40, Math.min(WH * T - VH, cam.y));
  if (scanCd > 0) scanCd--;
  if (me && !save.tipOre && Math.floor((me.y + me.h) / T) > GROUND + 4) { save.tipOre = 1; persist(); announce("Look for sparkles", "#9ff0ff", 300, isTouch ? "Ore glints in the dark. Tap SCAN to show what's near you" : "Ore glints in the dark. Press Q to scan for what's near you"); }
  if (now % 15 === 0) updateHud();
}
let camLock = false, promoCaption = null;
setTimeout(() => { keysShown = false; const k = document.querySelector('.keys'); if (k) k.style.display = 'none'; }, 45000);
function loop(t) {
  acc += Math.min(200, t - last); last = t;
  if (started && !paused) while (acc >= 1000 / 60) { update(); musicTick(1 / 60); acc -= 1000 / 60; } else acc = 0;
  if (!PROMO) render(); requestAnimationFrame(loop);
}
let paused = false;
document.addEventListener("visibilitychange", () => { if (document.hidden) last = performance.now(); });
function resize() {
  const w = innerWidth, h = innerHeight; SCALE = Math.max(2, Math.round(Math.min(w / 640, h / 360)));
  if (PROMO) SCALE = 4;
  VW = Math.ceil(w / SCALE); VH = Math.ceil(h / SCALE); if (PROMO) { VW = 480; VH = 270; }
  cv.width = VW; cv.height = VH; cv.style.width = (PROMO ? 1920 : w) + "px"; cv.style.height = (PROMO ? 1080 : h) + "px"; g.imageSmoothingEnabled = false;
  isTouch = matchMedia("(pointer: coarse)").matches; document.body.classList.toggle("touch", isTouch);
}
addEventListener("resize", resize);

// ---------- character creator ----------
const pv = $("preview"), pg = pv.getContext("2d");
let pvT = 0;
function drawPreview() {
  pvT++; const L = save.look; pg.clearRect(0, 0, pv.width, pv.height); pg.imageSmoothingEnabled = false;
  pg.save(); pg.scale(6, 6);
  // little patch of ground to stand on
  pg.fillStyle = "#4f9a3c"; pg.fillRect(0, 33, 26, 2); pg.fillStyle = "#7a4e2c"; pg.fillRect(0, 35, 26, 2);
  const phase = Math.floor(pvT / 150) % 3; // stand, walk, dig
  sprite(pg, L, 8, 9, { face: 1, walk: phase === 1 ? pvT / 7 : 0, swing: phase === 2 ? pvT / 5 : null, full: .6 });
  pg.restore();
  requestAnimationFrame(drawPreview);
}
const GROUPS = [
  ["Body", [["skin", "Skin", "sw"], ["hair", "Hair", "step"], ["hairCol", "Hair colour", "sw"], ["face", "Face", "step"]]],
  ["Outfit", [["outfit", "Outfit", "step"], ["shirt", "Outfit colour", "sw"], ["pants", "Trousers", "sw"], ["packCol", "Backpack", "sw"]]],
  ["Gear", [["hat", "Hat", "step"], ["hatCol", "Hat colour", "sw"], ["tool", "Pickaxe", "step"]]],
];
let creatorTab = 0;
function fitCreator() { const f = $("createForm"); if (!f) return; f.style.zoom = 1; const avail = innerHeight - 36, hh = f.offsetHeight, ww = innerWidth - 24, fw = f.offsetWidth; const z = Math.min(1, avail / hh, ww / fw); f.style.zoom = z < 1 ? Math.max(.55, z) : ""; }
addEventListener("resize", () => fitCreator());
function buildCreator() {
  save.look = fixLook(save.look);
  $("tabs").innerHTML = GROUPS.map(([n], i) => `<button type="button" class="tab ${i === creatorTab ? "sel" : ""}" data-tab="${i}">${n}</button>`).join("");
  $("tabs").querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { creatorTab = +b.dataset.tab; buildCreator(); });
  $("pickers").innerHTML = GROUPS[creatorTab][1].map(([k, label, kind]) => {
    if (kind === "sw") return `<div class="pick"><span>${label}</span><div>${LOOK[k].map((v, i) => `<button type="button" data-k="${k}" data-i="${i}" class="sw ${save.look[k] === i ? "sel" : ""}" style="background:${v}" aria-label="${label} ${i + 1}"></button>`).join("")}</div></div>`;
    const i = save.look[k], perk = perkFor(k, i), open = unlocked(k, i);
    const extra = "";
    const under = k === "tool" ? `<small class="speed">${TOOL_SPEED[i] > 1 ? `Digs ${Math.round((TOOL_SPEED[i] - 1) * 100)}% faster` : "Normal speed"}${perk && perk.pct ? `. Unlocks when you hold ${perk.pct}% of the supply` : ""}</small>` : "";
    return `<div class="pick"><span>${label}</span><div class="stepper"><button type="button" data-step="${k}" data-d="-1" aria-label="Previous ${label}">◀</button><b>${LOOK[k][i]}${perk ? ` <em class="${open ? "ok" : ""}">${open ? "unlocked" : perk.label}</em>` : ""}${extra}</b><button type="button" data-step="${k}" data-d="1" aria-label="Next ${label}">▶</button></div>${under}</div>`;
  }).join("");
  $("pickers").querySelectorAll("[data-k]").forEach(b => b.onclick = () => { save.look[b.dataset.k] = +b.dataset.i; buildCreator(); });
  $("pickers").querySelectorAll("[data-step]").forEach(b => b.onclick = () => { const k = b.dataset.step, n = LOOK[k].length; save.look[k] = (save.look[k] + +b.dataset.d + n) % n; buildCreator(); });
  const lockedOn = Object.keys(LOOK_DEFAULT).some(k => !unlocked(k, save.look[k]));
  $("createNote").textContent = lockedOn ? (save.look.tool && !unlocked("tool", save.look.tool) ? `Better pickaxes dig faster. Hold ${perkFor("tool", save.look.tool).pct}% of the supply to unlock this one. You can preview it now.` : "Holder items unlock once your wallet holds the coin. You can preview them now.") : "";
  if (document.activeElement !== $("nameIn")) $("nameIn").value = save.name || "";
  showWalletLock();
  $("prevName").textContent = save.name ? "@" + save.name : "";
  fitCreator();
}
$("nameIn").addEventListener("input", () => { const v = $("nameIn").value.trim().replace(/^@+/, "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 15); $("prevName").textContent = v ? "@" + v : ""; });
const RPCS = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
async function solRpc(method, params) { let last; for (const url of RPCS) { try { const j = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then(r => r.json()); if (j.error) throw new Error(j.error.message); return j.result; } catch (e) { last = e; } } throw last; }
async function holdingUsd(wallet) {
  if (!CFG.CA) return null;
  const w3 = await import("https://cdn.jsdelivr.net/npm/@solana/web3.js@1.95.3/+esm"); const { PublicKey } = w3;
  const mint = await solRpc("getAccountInfo", [CFG.CA, { encoding: "base64" }]);
  const ata = PublicKey.findProgramAddressSync([new PublicKey(wallet).toBuffer(), new PublicKey(mint.value.owner).toBuffer(), new PublicKey(CFG.CA).toBuffer()], new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"))[0].toBase58();
  const acc = await solRpc("getAccountInfo", [ata, { encoding: "jsonParsed" }]); const bal = acc.value ? acc.value.data.parsed.info.tokenAmount.uiAmount || 0 : 0;
  try { const sup = await solRpc("getTokenSupply", [CFG.CA]); const total = sup.value.uiAmount || 1e9; save.holdPct = bal / total * 100; } catch { save.holdPct = bal / 1e9 * 100; }
  const j = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${CFG.CA}`).then(r => r.json()); const pr = (j.pairs || []).sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  return bal * (pr.length ? parseFloat(pr[0].priceUsd) : 0);
}
// drop anything the wallet doesn't unlock (it can be previewed in the creator, not used)
function applyPerks() { for (const k of Object.keys(LOOK_DEFAULT)) if (!unlocked(k, save.look[k])) { if (k === "tool") { let t = save.look.tool; while (t > 0 && !unlocked("tool", t)) t--; save.look.tool = t; } else save.look[k] = 0; } if (me) me.look = save.look; persist(); }
async function refreshHoldings(announceIt) {
  if (!save.wallet || !CFG.CA) return; const before = save.look.tool;
  try { const usd = await holdingUsd(save.wallet); if (usd == null) return; save.holdUsd = usd; applyPerks(); buildCreator();
    if (announceIt) announce(usd >= CFG.MIN_HOLD_USD ? "You qualify for payouts" : `Hold $${CFG.MIN_HOLD_USD} to get paid`, usd >= CFG.MIN_HOLD_USD ? "#14f195" : "#ffd75e", 300, usd >= CFG.MIN_HOLD_USD ? `You hold $${usd.toFixed(0)} of ${CFG.TICKER} (${(save.holdPct || 0).toFixed(2)}% of supply)` : `Your wallet holds $${usd.toFixed(2)} of ${CFG.TICKER}. You can still play and climb the board`);
  } catch {} }
function showWalletLock() { const locked = !!(save.token && save.wallet); $("walletIn").value = save.wallet || ""; $("walletIn").disabled = locked; $("walletNote").textContent = locked ? `Locked to ${save.wallet.slice(0, 4)}…${save.wallet.slice(-4)}. Payouts go here.` : "Payouts go to this wallet. It's locked once you enter."; }
$("createForm").addEventListener("submit", async e => {
  e.preventDefault(); save.pendingLook = Object.assign({}, save.look); applyPerks();
  const nm = ($("nameIn").value || "").trim().replace(/^@+/, "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 15), wl = ($("walletIn").value || "").trim(), note = $("createNote");
  if (!nm) { note.textContent = "Enter your X handle. That's how we find you on the board."; return; }
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wl)) { note.textContent = "Paste your Solana wallet address. That's where payouts go."; return; }
  if (save.token && save.wallet === wl && save.name.toLowerCase() === nm.toLowerCase()) { persist(); enter(); return; }
  $("enterBtn").disabled = true; note.textContent = "Signing you in…";
  let res; try { res = await rpc("town_join", { p_handle: nm, p_wallet: wl }); } catch { res = { err: "net" }; }
  $("enterBtn").disabled = false;
  if (!res || res.err) { note.textContent = { handle_taken: "That X handle is already locked to a different wallet.", wallet_taken: "That wallet is already locked to a different X handle.", bad_handle: "That doesn't look like an X handle.", bad_wallet: "That doesn't look like a Solana wallet.", net: "Couldn't reach the server. Try again." }[res && res.err] || "Something went wrong. Try again."; return; }
  save.name = res.handle; save.wallet = res.wallet; save.token = res.token; persist(); note.textContent = ""; enter();
  // check holdings, then give back any holder items they picked that their wallet unlocks
  const wanted = save.pendingLook; refreshHoldings(false).then(() => { if (wanted) { for (const k of Object.keys(LOOK_DEFAULT)) if (unlocked(k, wanted[k])) save.look[k] = wanted[k]; if (me) me.look = save.look; persist(); } setTimeout(() => refreshHoldings(true), 600); });
});
const randLook = (r = Math.random) => { const l = {}; for (const k in LOOK_DEFAULT) { let i = Math.floor(r() * LOOK[k].length); if (perkFor(k, i)) i = 0; l[k] = i; } return l; };
$("randBtn").addEventListener("click", () => { save.look = randLook(); buildCreator(); });
function enter() {
  ac(); startMusic(); $("creator").classList.add("hidden"); document.body.classList.add("ingame");
  if (me) { me.look = save.look; me.name = save.name; } else { me = newChar(save.name, save.look, false); me.name = save.name; } started = true; updateHud();
  if (!save.questsSeen) { const tip = $("questTip"); tip.classList.remove("hidden"); const place = () => { const b = document.querySelector("[data-panel=quests]").getBoundingClientRect(); tip.style.right = "auto"; tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, b.left + b.width / 2 - 18)) + "px"; tip.style.top = (b.bottom + 10) + "px"; }; place(); addEventListener("resize", place); }
  if (!save.tutDone) setTimeout(() => openTut(0), 250);
  else setTimeout(() => announce("Welcome back", "#f2c14e", 200, "Walk right to the mine shaft. Gold starts around 25m down"), 400);
}
function startMusic() { if (musicOn) return; musicOn = true; }
function setMute(m) { muted = m; try { localStorage.setItem("trenchtown_muted", m ? "1" : ""); } catch {} $("muteBtn").textContent = m ? "Sound off" : "Sound on"; }
$("muteBtn").addEventListener("click", () => setMute(!muted)); setMute(muted);

// ---------- loading screen: a wall of blocks, Cupsey breaks two, the whole wall comes down ----------
function runLoader() {
  const el = $("loader"); if (!el) return;
  const c = el.getContext("2d"), w = innerWidth, h = innerHeight;
  el.width = w; el.height = h; c.imageSmoothingEnabled = false;
  const S = Math.max(2, Math.round(Math.min(w / 320, h / 200))), TS = 16 * S;
  const cols = Math.ceil(w / TS) + 1, rows = Math.ceil(h / TS) + 1;
  const ox = Math.floor((w - cols * TS) / 2), oy = Math.floor((h - rows * TS) / 2);
  const mc = Math.floor(cols / 2), mr = Math.floor(rows / 2) + 1; // Cupsey stands on row mr, in column mc
  const rr = mulberry(4242), tiles = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    let t = y < 2 ? DIRT : y < rows * .5 ? (rr() < .45 ? STONE : DIRT) : (rr() < .7 ? STONE : DEEP);
    const o = rr(); if (o < .06) t = COAL; else if (o < .1) t = IRON; else if (o < .13) t = GOLD; else if (o < .145) t = SOL;
    const ledge = y === mr && Math.abs(x - mc) <= 1, pocket = x === mc && (y === mr - 1 || y === mr - 2);
    tiles.push({ x, y, t: ledge ? STONE : t, ledge, gone: pocket ? 1 : 0, pocket, dmg: 0, fy: 0, vy: 0, vx: 0, rot: 0, delay: rr() * .45 + (rows - y) * .012 });
  }
  const at = (x, y) => tiles[y * cols + x];
  const A = at(mc + 1, mr - 1), B = at(mc - 1, mr - 1);
  const look = Object.assign({}, LOOK_DEFAULT), bits = [];
  let started = false, t0 = 0, fast = false, face = 1, swing = 0, last = 0, shake = 0, done = false;
  const hit = (b, breakIt) => { swing = 12; face = b.x > mc ? 1 : -1; b.dmg++; const cx = ox + b.x * TS + TS / 2, cy = oy + b.y * TS + TS / 2;
    for (let i = 0; i < (breakIt ? 14 : 5); i++) bits.push({ x: cx - face * TS / 3, y: cy, vx: (Math.random() - .5) * 3 * S, vy: -Math.random() * 3 * S, life: 26, c: b.t === DIRT ? "#7a4e2c" : "#8b8e98" });
    if (breakIt) { b.gone = 1; b.vy = -2; b.vx = face * 2; SFX.brk(b.t); } else noise(.05, .12, 2400); };
  // the script, in seconds after the tap
  const steps = [[.15, () => hit(A)], [.45, () => hit(A)], [.75, () => hit(A, 1)], [1.0, () => hit(B)], [1.25, () => hit(B)], [1.5, () => hit(B, 1)],
    [1.75, () => { shake = 30; noise(.9, .22, 260); tone(62, .9, "triangle", .09, .7); }],
    [2.15, () => { tiles.forEach(b => { if (!b.ledge && !b.gone) b.fall = 1; }); [0, .12, .26, .4, .55].forEach(d => noise(.25, .14, 900 + Math.random() * 800, d)); }],
    [2.75, () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, .2, "square", .05, 0, i * .09)); swing = 0; face = 1; }]];
  let si = 0;
  const begin = () => { if (started) { fast = true; return; } started = true; t0 = performance.now(); ac(); };
  el.addEventListener("pointerdown", begin); const kd = () => begin(); addEventListener("keydown", kd);
  try { const a = ac(); if (a && a.state === "running") begin(); } catch {}
  const lt = (str, x, y, col, sz, alpha = 1) => { str = str.toUpperCase(); x = Math.round(x - (str.length * 6 * sz - sz) / 2); y = Math.round(y); c.globalAlpha = alpha;
    const draw = (dx, dy, cc) => { c.fillStyle = cc; for (let i = 0; i < str.length; i++) { const gl = FONT[str[i]]; if (!gl) continue; for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (gl[r] & (16 >> q)) c.fillRect(dx + i * 6 * sz + q * sz, dy + r * sz, sz, sz); } };
    for (const [a2, b2] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) draw(x + a2 * sz, y + b2 * sz, "rgba(6,6,12,.95)"); draw(x, y, col); c.globalAlpha = 1; };
  const crack = (X, Y, n) => { c.fillStyle = "rgba(10,10,16,.85)"; const P = [[7, 2], [7, 3], [8, 4], [8, 5], [7, 6], [6, 7], [9, 6], [10, 7], [11, 8], [5, 8], [4, 9], [8, 9], [8, 10], [9, 11], [3, 10], [12, 9]];
    P.slice(0, n === 1 ? 7 : 16).forEach(([a2, b2]) => c.fillRect(X + a2 * S, Y + b2 * S, S, S)); };
  function frame(now) {
    if (done) return;
    const T = started ? (now - t0) / 1000 : 0, dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    if (fast && T < 3.2) t0 -= (3.2 - T) * 1000;
    while (started && si < steps.length && T >= steps[si][0]) steps[si++][1]();
    const fade = Math.max(0, Math.min(1, (T - 3.35) / .45));
    c.clearRect(0, 0, w, h);
    const sx = shake > 0 ? (Math.random() - .5) * S * 2 : 0, sy = shake > 0 ? (Math.random() - .5) * S * 2 : 0; if (shake > 0) shake--;
    c.globalAlpha = 1 - fade;
    c.fillStyle = "#0b0c14"; c.fillRect(0, 0, w, h);
    const gx = ox + mc * TS + TS / 2, gy = oy + (mr - 1) * TS; const gr = c.createRadialGradient(gx, gy, 0, gx, gy, TS * 5); gr.addColorStop(0, "rgba(255,190,90,.25)"); gr.addColorStop(1, "rgba(255,190,90,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    for (const b of tiles) {
      if (b.pocket) continue;
      if (b.fall && T - 2.15 > b.delay) { b.vy += 60 * dt * S; b.fy += b.vy; b.rot += (b.x - mc) * .002; }
      if (b.gone && !b.fall) { if (b.dmg < 9) { b.dmg += .3; b.vy += 60 * dt * S; b.fy += b.vy; b.vxo = (b.vxo || 0) + b.vx * S; c.globalAlpha = (1 - fade) * Math.max(0, 1 - (b.dmg - 3) / 6); c.drawImage(TEX[b.t], ox + b.x * TS + b.vxo + sx, oy + b.y * TS + b.fy + sy, TS * .6, TS * .6); c.globalAlpha = 1 - fade; } continue; }
      const X = ox + b.x * TS + sx, Y = oy + b.y * TS + b.fy + sy; if (Y > h + TS) continue;
      if (b.rot) { c.save(); c.translate(X + TS / 2, Y + TS / 2); c.rotate(b.rot); c.drawImage(TEX[b.t], -TS / 2, -TS / 2, TS, TS); c.restore(); } else c.drawImage(TEX[b.t], X, Y, TS, TS);
      if (b.dmg) crack(X, Y, b.dmg);
    }
    for (let i = bits.length - 1; i >= 0; i--) { const p2 = bits[i]; p2.x += p2.vx; p2.y += p2.vy; p2.vy += .35 * S; if (--p2.life <= 0) { bits.splice(i, 1); continue; } c.fillStyle = p2.c; c.fillRect(p2.x, p2.y, S * 2, S * 2); }
    if (swing > 0) swing--;
    const hop = T > 2.85 && T < 3.25 ? Math.sin((T - 2.85) / .4 * Math.PI) * 8 * S : 0;
    const px = ox + mc * TS + 3 * S + sx, py = oy + mr * TS - 24 * S + sy - hop;
    c.save(); c.translate(px, py); c.scale(S, S); sprite(c, look, 0, 0, { face, swing: swing > 0 ? (12 - swing) * .5 : null }); c.restore();
    lt("Cupsey", px + 5 * S, py - 11 * S, "#ffd75e", S, 1 - fade);
    if (!started) { const pulse = .8 + .2 * Math.sin(now / 260); c.fillStyle = "rgba(8,9,16,.82)"; const bw = Math.min(w - 20, 150 * S), by = oy + (mr + 1) * TS + 6 * S; c.fillRect(w / 2 - bw / 2, by - 6 * S, bw, 19 * S); lt(isTouch ? "Tap to dig in" : "Click or press any key", w / 2, by, "#f2c14e", S, pulse); }
    if (T > 2.5) lt("Trenchtown", w / 2, Math.max(10 * S, py - 3 * TS), "#f2c14e", Math.min(S * 3, Math.floor(w * .9 / 60)), Math.min(1, (T - 2.5) / .3) * (1 - fade));
    c.globalAlpha = 1;
    if (T >= 3.8) { done = true; el.remove(); removeEventListener("keydown", kd); return; }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// ---------- boot ----------
buildTextures(); genWorld(); resize();
if (PROMO) { document.body.classList.add("promo"); keysShown = false; save.name = "Cupsey"; save.seen = { coal: 1, iron: 1, gold: 1, sol: 1, relic: 1, rush: 1 }; save.tipOre = 1; save.tutDone = 1; }
const r0 = mulberry(CFG.SEED + 77); for (let i = 0; i < (PROMO ? 0 : 3); i++) npcs.push(makeNpc(i, r0));
if (!PROMO) { setInterval(() => refreshHoldings(false), 5 * 60 * 1000); if (save.token) refreshHoldings(false);
  loadChat(); setInterval(loadChat, 3000); loadRound(); loadBoard(); loadPayouts(); setInterval(() => { loadRound(); loadBoard(); }, 15000); setInterval(loadPayouts, 60000); setInterval(() => { const l = roundLeft(); if (l === 0) setTimeout(() => { loadRound(); loadBoard(); }, 2500); }, 1000); }
buildCreator(); drawPreview(); if (document.fonts) document.fonts.ready.then(fitCreator);
if (!PROMO) runLoader();
cam.x = 0; cam.y = (GROUND - 12) * T;
requestAnimationFrame(loop);

// ---------- hooks for testing and for filming the trailer ----------
window.__town = { mine: (c, x, y) => mineStep(c, x, y, 1 / 60), scan: () => { scanCd = 0; scan(); }, TEX, ORE_INFO, oreIcon, clear: () => { scanT = 0; feed = []; banner = null; floats.length = 0; parts.length = 0; gas.length = 0; rush = null; bags.length = 0; }, get me() { return me; }, npcs, bags, save, world: { at, setTile, surf, WW, WH, T, GROUND, SHAFT }, cam, startRush, enter, announce, pushFeed, makeNpc, newChar, LOOK, mulberry, dropBag, rugged, update: () => update(), render: () => render(), setCamLock: v => camLock = v, setCaption: f => promoCaption = f, text, g: () => g, VW: () => VW, VH: () => VH, keys, mouse, pad, breakTile, place, bank, setStarted: v => started = v, get rush() { return rush; } };
})();
