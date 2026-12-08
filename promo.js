// Director for the launch trailer: sets up each shot and steps the real game frame by frame.
(() => {
const Tn = window.__town, W = Tn.world, T = 16;
document.getElementById("creator").classList.add("hidden");
Tn.enter(); Tn.setStarted(false); setTimeout(() => Tn.announce("", "#fff", 1), 600);
const g = Tn.g();
let cap = null, capT = 0, overlay = null;
const VW = 480, VH = 270;
function caption(lines, opts = {}) { cap = { lines, ...opts }; capT = 0; }
Tn.setCaption(() => {
  capT++;
  if (overlay) overlay(capT);
  if (!cap) return;
  const a = Math.min(1, capT / 8);
  g.globalAlpha = a;
  const y0 = cap.y != null ? cap.y : VH - 58;
  if (cap.band !== false) { g.fillStyle = "rgba(8,9,16,.72)"; g.fillRect(0, y0 - 10, VW, cap.lines.length * 22 + 14); }
  cap.lines.forEach((l, i) => { const [s, col, sz] = Array.isArray(l) ? l : [l, "#fbefd6", 2]; Tn.text(s, VW / 2, y0 + i * 22, col, sz || 2, "center"); });
  g.globalAlpha = 1;
});
function staged(lines, gap = 34, y0 = 70, dark = .62) { overlay = t => { g.fillStyle = `rgba(4,4,10,${Math.max(dark, 1 - t / 50)})`; g.fillRect(0, 0, VW, VH);
  let y = y0; lines.forEach(([s, col, sz], i) => { const k = Math.min(1, Math.max(0, (t - i * gap) / 10)); if (k) { g.globalAlpha = k; Tn.text(s, VW / 2, y - (1 - k) * 6, col, sz, "center"); g.globalAlpha = 1; } y += sz * 7 + (sz >= 3 ? 16 : 12); }); }; }
function makeMe(look) { const m = Tn.newChar("you", look, false); m.name = "Cupsey"; Tn.save.name = "Cupsey"; return m; }
const r = Tn.mulberry(99);
function addNpcs(n) { Tn.npcs.length = 0; for (let i = 0; i < n; i++) Tn.npcs.push(Tn.makeNpc(i, r)); }
function setMe(m) { Object.defineProperty(Tn, "_me", { value: m, writable: true, configurable: true }); }
let player = null;
window.director = {
  setup(name) {
    cap = null; overlay = null; capT = 0; Tn.setCamLock(false); if (name !== "intro2" && name !== "rushCap") Tn.clear();
    const S = window.__townScene;
    S[name]();
  },
  frame(steps = 2) { for (let i = 0; i < steps; i++) Tn.update(); Tn.render(); return document.getElementById("game").toDataURL("image/jpeg", .92); },
};
const K = Tn.keys;
function clearKeys() { for (const k in K) K[k] = false; }
window.__townScene = {
  intro() {
    clearKeys(); addNpcs(0); Tn.bags.length = 0;
    const m = Tn.me; m.x = 120 * T; m.y = 70 * T; m.carried = 0; m.carryCount = 0;
    Tn.cam.x = m.x - VW / 2; Tn.cam.y = m.y - VH / 2; Tn.setCamLock(true);
    overlay = t => { g.fillStyle = `rgba(4,4,10,${Math.max(.55, 1 - t / 60)})`; g.fillRect(0, 0, VW, VH); };
    staged([["WE'RE IN A BEAR MARKET.", "#fbefd6", 3], ["THERE'S NOTHING TO BUY.", "#fbefd6", 3], ["THERE ARE NO RUNNERS.", "#ff5a6e", 3]], 38, 72);
    window.__introT = 0;
  },
  pitch() {
    clearKeys(); addNpcs(6); Tn.npcs.forEach((n, i) => { n.x = (8 + i * 8) * T; n.y = (W.GROUND - 2) * T; n.brain.state = "town"; n.brain.t = 9999; });
    const m = Tn.me; m.x = 30 * T; m.y = (W.GROUND - 2) * T; Tn.cam.x = 2 * T; Tn.cam.y = (W.GROUND - 12) * T; Tn.setCamLock(true);
    staged([["SO HOW ABOUT A P2E GAME", "#f2c14e", 2], ["WHERE WE ALL MAKE MONEY", "#f2c14e", 2], ["AND HAVE FUN IN THE BEAR?", "#14f195", 2]], 30, 92);
  },
  town() {
    clearKeys(); addNpcs(9);
    Tn.npcs.forEach((n, i) => { n.x = (6 + i * 6) * T; n.y = (W.GROUND - 2) * T; n.brain.state = "town"; n.brain.t = 9999; n.brain.wander = (6 + ((i * 13) % 52)) * T; if (i % 3 === 0) n.emote = { s: ["GM", "LFG", "WAGMI"][i % 3], life: 200 }; });
    const m = Tn.me; m.x = 30 * T; m.y = (W.GROUND - 2) * T;
    Tn.cam.x = 0; Tn.cam.y = (W.GROUND - 12) * T; Tn.setCamLock(true); window.__pan = 0.9;
    caption([["WELCOME TO TRENCHTOWN", "#f2c14e", 3]], { y: 34 });
  },
  pan() { Tn.cam.x += window.__pan; },
  chatShot() {
    clearKeys(); addNpcs(5);
    const lines = ["GM DIGGERS", "WHERE IS THE GOLD", "RUSH SOON", "GOT RUGGED LOL", "LFG"];
    Tn.npcs.forEach((n, i) => { n.x = (14 + i * 6) * T; n.y = (W.GROUND - 2) * T; n.brain = { state: "town", t: 9999, wander: (12 + ((i * 11) % 30)) * T }; n.face = i % 2 ? -1 : 1; n.emote = null; });
    const m = Tn.me; m.x = 150 * T; m.y = (W.GROUND - 2) * T; m.face = 1;
    Tn.cam.x = 9 * T; Tn.cam.y = (W.GROUND - 11) * T; Tn.setCamLock(true); window.__chatT = 0; window.__chatLines = lines;
    caption([["CHAT WITH OTHER DIGGERS", "#f2c14e", 3]], { y: VH - 46 });
  },
  chatTick() { const t = ++window.__chatT; const i = Math.floor(t / 18); if (t % 18 === 1 && i < Tn.npcs.length) Tn.npcs[i].emote = { s: window.__chatLines[i], life: 52 }; },
  picks() {
    clearKeys(); addNpcs(0);
    const x0 = 230, y = 64;
    for (let xx = x0 - 3; xx <= x0 + 27; xx++) { for (let yy = y - 3; yy < y; yy++) W.setTile(xx, yy, 0); W.setTile(xx, y, 3); W.setTile(xx, y - 4, 3); }
    for (let i = 0; i < 5; i++) W.setTile(x0 - 2 + i * 7, y - 3, 16);
    for (let i = 0; i < 4; i++) { const n = Tn.makeNpc(i, r); n.name = ["WOODEN", "IRON 1%", "GOLD 2%", "DIAMOND 3%"][i]; n.look = Object.assign({}, n.look, { tool: i, hat: 0 }); n.x = (x0 + i * 7) * T + 3; n.y = y * T - 24; n.face = 1;
      W.setTile(x0 + i * 7 + 1, y - 1, 3); W.setTile(x0 + i * 7 + 1, y - 2, 3); n.brain = { state: "idle" }; n.pick = [1, 1.15, 1.3, 1.5][i] * 3; n.broke = 0; n.mineFx = 1; Tn.npcs.push(n); }
    const m = Tn.me; m.x = 10 * T;
    Tn.cam.x = (x0 + 11) * T - VW / 2; Tn.cam.y = y * T - VH / 2 - 10; Tn.setCamLock(true);
    caption([["BIG HOLDERS DIG FASTER", "#9ff0ff", 3], ["HOLD 1%, 2% OR 3% FOR A BETTER PICK", "#fbefd6", 2]], { y: 22 });
  },
  picksTick() { Tn.npcs.forEach((n, i) => { const tx = Math.floor((n.x + n.w - 1) / T) + 1, ty = Math.floor((n.y + 4) / T); if (W.at(tx, ty)) { Tn.mine(n, tx, ty); if (!W.at(tx, ty)) n.broke++; } else if (W.at(tx, ty + 1)) { Tn.mine(n, tx, ty + 1); if (!W.at(tx, ty + 1)) n.broke++; } else { W.setTile(tx, ty, 3); W.setTile(tx, ty + 1, 3); } });
    overlay = () => Tn.npcs.forEach(n => Tn.text((n.broke || 0) + " BLOCKS", n.x - Tn.cam.x + 5, n.y - Tn.cam.y + 40, "#ffd75e", 1, "center")); },
  chars() {
    clearKeys(); addNpcs(0);
    const looks = [{ skin: 1, hair: 1, face: 0, outfit: 1, shirt: 0, hat: 0, hatCol: 0, tool: 0 }, { skin: 3, hair: 4, face: 1, outfit: 2, shirt: 1, hat: 1, hatCol: 2, tool: 1 }, { skin: 4, hair: 3, face: 2, outfit: 4, shirt: 2, hat: 6, hairCol: 5, tool: 2 }, { skin: 2, hair: 2, face: 3, outfit: 3, shirt: 9, hat: 3, hatCol: 4, tool: 0 }, { skin: 5, hair: 1, face: 4, outfit: 0, shirt: 7, hat: 4, hatCol: 7, tool: 1 }, { skin: 0, hair: 2, hairCol: 3, face: 5, outfit: 1, shirt: 3, hat: 7, tool: 4 }];
    looks.forEach((l, i) => { const n = Tn.makeNpc(i, r); n.look = Object.assign({ skin: 1, hair: 1, hairCol: 0, face: 0, outfit: 0, shirt: 0, pants: 0, packCol: 0, hat: 0, hatCol: 0, tool: 0 }, l); n.x = (23 + i * 2.6) * T; n.y = (W.GROUND - 2) * T; n.brain = { state: "idle" }; n.emote = i === 5 ? { s: "HOLDER", life: 999 } : null; Tn.npcs.push(n); });
    const m = Tn.me; m.x = 10 * T;
    Tn.cam.x = 23 * T - 60; Tn.cam.y = (W.GROUND - 9) * T; Tn.setCamLock(true);
    caption([["MAKE YOUR TRENCHER", "#f2c14e", 3], ["HATS, OUTFITS, PICKAXES", "#fbefd6", 2]], { y: 30 });
  },
  shaft() {
    clearKeys(); addNpcs(0);
    const m = Tn.me; m.x = W.SHAFT * T + 3; m.y = (W.surf[W.SHAFT] - 2) * T; m.carried = 0; m.carryCount = 0; m.face = 1;
    Tn.cam.x = m.x - VW / 2; Tn.cam.y = m.y - VH / 2; Tn.setCamLock(false);
    window.__shaftT = 0;
    caption([["CLIMB DOWN THE MINE SHAFT", "#f2c14e", 3], ["AND START DIGGING", "#fbefd6", 2]], { y: 24 });
  },
  shaftTick() { window.__shaftT++; if (window.__shaftT === 10) K.KeyD = true; if (window.__shaftT === 26) { K.KeyD = false; K.KeyS = true; } if (window.__shaftT > 34 && Tn.me.onGround && !K.KeyF) { K.KeyS = true; K.KeyF = true; Tn.save.pick = 3; const m = Tn.me, cx = Math.floor((m.x + m.w / 2) / T), fy = Math.floor((m.y + m.h - 1) / T); [7, 8, 6, 8, 9].forEach((t, i) => W.setTile(cx, fy + 1 + i, t)); } },
  dig() {
    clearKeys(); addNpcs(0);
    const m = Tn.me, x = 150; m.x = x * T + 3; m.y = 54 * T - 24; m.carried = 0; m.carryCount = 0; Tn.save.pick = 3; Tn.save.lamp = 3;
    for (let y = 50; y < 54; y++) { W.setTile(x, y, 0); W.setTile(x + 1, y, 0); }
    W.setTile(x, 54, 3); W.setTile(x, 55, 8); W.setTile(x, 56, 3); W.setTile(x, 57, 7); W.setTile(x, 58, 8); W.setTile(x, 59, 3); W.setTile(x, 60, 9); W.setTile(x, 61, 8); W.setTile(x, 62, 3); W.setTile(x + 1, 58, 8); W.setTile(x - 1, 60, 9);
    for (let y = 54; y < 64; y++) { if (W.at(x, y) === 14 || W.at(x, y) === 15) W.setTile(x, y, 3); }
    K.KeyS = true; K.KeyF = true; Tn.setCamLock(false);
    Tn.cam.x = m.x - VW / 2; Tn.cam.y = m.y - VH / 2;
    caption([["EVERY ORE IS WORTH GOLD", "#f2c14e", 3], ["DEEPER ORE IS WORTH MORE", "#fbefd6", 2]], { y: 22 });
    const tiles = Tn.TEX; window.__digT = 0;
    overlay = t => { const x0 = VW - 116, y0 = 64; g.fillStyle = "rgba(8,9,16,.82)"; g.fillRect(x0 - 6, y0 - 8, 116, 116); g.strokeStyle = "#353b55"; g.strokeRect(x0 - 5.5, y0 - 7.5, 115, 115);
      Tn.ORE_INFO.slice(0, 5).forEach((o, i) => { const y = y0 + i * 21, k = Math.min(1, Math.max(0, (t - 10 - i * 6) / 8)); g.globalAlpha = k; g.drawImage(tiles[o.tile], x0, y); Tn.text(o.k === "sol" ? "SOL" : o.k.toUpperCase(), x0 + 22, y + 4, o.col, 1); Tn.text(`${o.val}`, x0 + 100, y + 4, "#ffd75e", 1, "right"); g.globalAlpha = 1; }); };
  },
  scanShot() {
    clearKeys(); addNpcs(0);
    const m = Tn.me, x = 175, y = 96; m.x = x * T + 3; m.y = y * T - 24; m.carried = 0; m.carryCount = 0;
    for (let yy = y - 3; yy < y; yy++) for (let xx = x - 4; xx <= x + 4; xx++) W.setTile(xx, yy, 0);
    for (let xx = x - 4; xx <= x + 4; xx++) W.setTile(xx, y, 3);
    [[x + 6, y - 4, 8], [x + 7, y - 4, 8], [x - 7, y + 3, 9], [x + 3, y + 5, 8], [x - 3, y - 7, 7], [x + 9, y + 2, 9], [x - 9, y - 2, 8], [x + 1, y + 8, 10]].forEach(([a, b, t]) => W.setTile(a, b, t));
    Tn.cam.x = m.x - VW / 2; Tn.cam.y = m.y - VH / 2; Tn.setCamLock(true); window.__scanT = 0;
    caption([["CAN'T SEE? PRESS SCAN", "#9ff0ff", 3], ["IT SHOWS THE ORE AROUND YOU", "#fbefd6", 2]], { y: 22 });
  },
  scanTick() { if (++window.__scanT === 18) Tn.scan(); },
  rug() {
    clearKeys(); addNpcs(0); Tn.bags.length = 0;
    const m = Tn.me, x = 200, y = 80; m.x = x * T + 3; m.y = y * T - 24; m.carried = 86; m.carryCount = 14; m.face = 1;
    for (let yy = y - 4; yy < y; yy++) for (let xx = x - 9; xx <= x + 4; xx++) W.setTile(xx, yy, 0);
    for (let xx = x - 9; xx <= x + 4; xx++) W.setTile(xx, y, 3);
    W.setTile(x + 1, y - 1, 14); W.setTile(x + 1, y - 2, 0); W.setTile(x + 1, y - 3, 0);
    const thief = Tn.makeNpc(3, r); thief.name = "Cented"; thief.x = (x - 8) * T; thief.y = y * T - 24; thief.brain = { state: "idle" }; thief.face = 1; Tn.npcs.push(thief); window.__rug = { x, y, thief };
    Tn.cam.x = (x - 3) * T - VW / 2; Tn.cam.y = m.y - VH / 2 + 10; Tn.setCamLock(true);
    window.__rugT = 0;
    caption([["WATCH OUT FOR RUGS", "#ff5a6e", 3], ["YOU DROP YOUR BAG. ANYONE CAN GRAB IT", "#fbefd6", 2]], { y: 22 });
  },
  rugTick() { const t = ++window.__rugT, R = window.__rug, m = Tn.me; K.KeyF = t > 12 && m.carried > 0 && !Tn.bags.length; const bg = Tn.bags[0], th = R.thief; if (bg && !bg.gone) { if (!R.seenT) R.seenT = t; if (t - R.seenT > 14) { const d = bg.x - (th.x + th.w / 2); if (Math.abs(d) > 2) { th.x += Math.sign(d) * Math.min(2.2, Math.abs(d)); th.face = Math.sign(d); th.walk = (th.walk || 0) + .35; } } if (t - R.seenT === 10) th.emote = { s: "MINE NOW", life: 80 }; } },
  rush() {
    clearKeys(); addNpcs(0); Tn.bags.length = 0;
    const cx = 260, cy = 70;
    for (let xx = cx - 14; xx <= cx + 14; xx++) for (let yy = cy - 3; yy <= cy + 1; yy++) if (Math.abs(xx - cx) > 4) W.setTile(xx, yy, 0);
    for (let xx = cx - 14; xx <= cx + 14; xx++) W.setTile(xx, cy + 2, 3);
    Tn.startRush(cx, cy);
    for (let i = 0; i < 5; i++) { const n = Tn.makeNpc(i + 4, r); n.x = (cx + (i < 3 ? -13 + i * 2 : 9 + i)) * T; n.y = (cy + 2) * T - 24; n.brain = { state: "dig", goal: { x: cx, y: cy + 1 }, goalT: 9999 }; n.pick = 2.2; Tn.npcs.push(n); }
    const m = Tn.me; m.x = (cx - 9) * T; m.y = (cy + 2) * T - 24; K.KeyD = true;
    Tn.cam.x = cx * T - VW / 2; Tn.cam.y = cy * T - VH / 2; Tn.setCamLock(true);
    window.__rushCap = 0;
  },
  rushCap() { caption([["GOLD RUSH EVERY 15 MINUTES", "#ffd54a", 3], ["GET THERE FIRST", "#fbefd6", 2]], { y: VH - 56 }); },
  bank() {
    clearKeys(); addNpcs(4); Tn.npcs.forEach((n, i) => { n.x = (40 + i * 5) * T; n.y = (W.GROUND - 2) * T; n.brain.state = "town"; n.brain.t = 9999; });
    const m = Tn.me; m.x = 13 * T; m.y = (W.GROUND - 2) * T; m.carried = 124; m.carryCount = 20; m.face = -1;
    Tn.cam.x = 0; Tn.cam.y = (W.GROUND - 10) * T; Tn.setCamLock(true);
    caption([["BANK IT AT THE VAULT", "#f2c14e", 3], ["ONLY BANKED GOLD COUNTS", "#fbefd6", 2]], { y: 22 });
    window.__bankT = 0;
  },
  bankTick() { if (++window.__bankT === 30) Tn.bank(); },
  board() {
    clearKeys();
    const names = [["Cupsey", 1840], ["Cented", 1622], ["Ansem", 1410], ["Chairman", 1288], ["Dior", 1103], ["Doc", 990], ["Cap", 874], ["Alon", 760], ["Elon", 702], ["Trump", 655]];
    overlay = t => {
      g.fillStyle = "rgba(6,6,14,.86)"; g.fillRect(0, 0, VW, VH);
      Tn.text("ROUND 1 TOP 10", VW / 2, 22, "#f2c14e", 3, "center");
      names.forEach(([nm, v], i) => { const show = Math.min(1, Math.max(0, (t - i * 4) / 8)); if (!show) return; g.globalAlpha = show; const y = 56 + i * 15, x = 150;
        g.fillStyle = i === 0 ? "rgba(242,193,78,.25)" : "rgba(255,255,255,.05)"; g.fillRect(x - 10, y - 3, 200, 13);
        Tn.text(`${i + 1}. ${nm}`, x, y, i < 3 ? "#f2c14e" : "#fbefd6", 1); Tn.text(`${v}`, x + 182, y, "#14f195", 1, "right");
        Tn.text(`${[25, 18, 13, 10, 8, 7, 6, 5, 4, 4][i]}%`, x + 236, y, "#9945ff", 1); g.globalAlpha = 1; });
    };
    caption([["50% OF CREATOR FEES", "#14f195", 3], ["GO TO THE TOP 10 DIGGERS", "#fbefd6", 2]], { y: VH - 56 });
  },
  payouts() {
    clearKeys(); addNpcs(0); const m = Tn.me; m.x = 34 * T; m.y = (W.GROUND - 2) * T; Tn.cam.x = 4 * T; Tn.cam.y = (W.GROUND - 12) * T; Tn.setCamLock(true);
    staged([["LAUNCH DAY", "#f2c14e", 4], ["FIRST PAYOUT: 5 MINUTES AFTER LAUNCH", "#14f195", 2], ["THEN EVERY 10 MINUTES FOR 2 HOURS", "#fbefd6", 2], ["FROM TOMORROW: ONE BIG PAYOUT", "#ffd75e", 2], ["EVERY DAY AT 6PM GMT", "#ffd75e", 2]], 26, 30, .86);
  },
  land() {
    overlay = null; clearKeys(); addNpcs(3);
    const fx = 330; Tn.npcs.forEach((n, i) => { n.x = (fx - 12 + i * 3) * T; n.y = (W.surf[fx - 12 + i * 3] - 2) * T; n.brain = { state: "dig", goal: { x: fx - 2, y: W.surf[fx - 2] + 3 }, goalT: 9999 }; });
    Tn.cam.x = (fx - 16) * T; Tn.cam.y = (W.surf[fx - 10] - 8) * T; Tn.setCamLock(true); window.__pan = .5;
    caption([["NEW LAND OPENS EVERY DAY", "#c9b6ff", 3], ["PLUS DAILY UPDATES. TELL US WHAT TO BUILD NEXT", "#fbefd6", 1]], { y: 26 });
  },
  end() {
    clearKeys(); addNpcs(0);
    const m = Tn.me; m.x = 34 * T; m.y = (W.GROUND - 2) * T;
    Tn.cam.x = 4 * T; Tn.cam.y = (W.GROUND - 12) * T; Tn.setCamLock(true);
    overlay = t => { g.fillStyle = `rgba(6,6,14,${Math.min(.82, t / 20)})`; g.fillRect(0, 0, VW, VH);
      const k = Math.min(1, t / 14); g.globalAlpha = k;
      Tn.text("TRENCHTOWN", VW / 2 + 2, 92 + 2, "#6a3d10", 6, "center", false); Tn.text("TRENCHTOWN", VW / 2, 92, "#f2c14e", 6, "center", false);
      Tn.text("DIG THE BEAR MARKET", VW / 2, 146, "#fbefd6", 2, "center");
      if (t > 16) Tn.text("FREE TO PLAY. HOLD $25 TO GET PAID.", VW / 2, 178, "#14f195", 2, "center"); if (t > 30) Tn.text("PLAY NOW. LINK IN BIO", VW / 2, 206, "#ffd75e", 2, "center");
      g.globalAlpha = 1; };
  },
};
})();
