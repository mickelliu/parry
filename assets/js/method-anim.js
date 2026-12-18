// Animated method figure ([data-method-anim], in #weights), after the paper's Figure 3
// (overleaf/assets/tikz/role_parameterization_training_step.tex):
//   (a) role parameterization: the weights each player uses in PARRY-Shared, PARRY-Split and PARRY-Frozen-Attacker,
//       stacked as in the paper. Solid boxes are trained, pale boxes frozen; brackets show the weights each player runs on.
//   (b) one training step of PARRY-Shared, drawn as in the paper: 1. Rollout (vLLM) with the per-turn guard handshakes
//       (2. Guard servers) and one judge request per game (3. Judge servers), 4. Compute rewards, 5. Updates (FSDP):
//       defender, refresh KL anchor, attacker, and 6. the sync back to vLLM. Guard tags show safe or unsafe.
// Plays when scrolled into view (about 13 s); with "Auto replay" on, the finished figure stays 5 s and replays.
// "Replay" restarts it, and a thin bar shows the progress. With reduced motion, the final state is shown at once.
// Panel (b) uses the paper's coordinates (1 cm = S px) on wide screens and a stacked arrangement on phones.
import { el, svg, loopPlayer } from "./common.js";

const C = { atk: "var(--atk)", def: "var(--def)", guard: "var(--guard)", judge: "var(--judge)", ink: "var(--ink)" };
const FILL = { atk: "var(--atk-fill)", def: "var(--def-fill)", guard: "var(--guard-fill)", judge: "var(--judge-fill)" };
const FLAME = "#e84c2a", RULE = "#c8ccd2", STAGE = "#e8edf3", FRZ = "#8c8c8c", FRZ_FILL = "#f2f2f2";

// ---------- panel (a): role parameterization, the three variants stacked as in the paper ----------
const MW = 116, MH = 50, AW = 80, AH = 48, AI = 32, BR = 34;  // model box, adapter (outer, inner height), bracket offset
const ROWS = [
  { name: "PARRY-Shared", atk: [55, 265], def: [149, 265], parts: [
    { kind: "adapter", role: "atk", x: 55, dir: 1, trained: true, sym: ["ϕ", "A"], pulse: "atk" },
    { kind: "bond", role: "atk", x1: 135, x2: 149 },
    { kind: "model", role: "def", x: 149, trained: true, name: "full model", sym: ["θ"], pulse: "def" }] },
  { name: "PARRY-Split", atk: [12, 218], def: [102, 308], parts: [
    { kind: "adapter", role: "atk", x: 12, dir: 1, trained: true, sym: ["ϕ", "A"] },
    { kind: "bond", role: "atk", x1: 92, x2: 102 },
    { kind: "model", role: "base", x: 102, trained: false, name: "base model", sym: ["θ", "0"] },
    { kind: "bond", role: "def", x1: 218, x2: 228 },
    { kind: "adapter", role: "def", x: 228, dir: -1, trained: true, sym: ["ϕ", "D"] }] },
  { name: "PARRY-Frozen-Attacker", atk: [30, 146], def: [174, 290], parts: [
    { kind: "model", role: "atk", x: 30, trained: false, name: "base model", sym: ["θ", "0"] },
    { kind: "model", role: "def", x: 174, trained: true, name: "full model", sym: ["θ"] }] },
];
const A_DESC = "Role parameterization. PARRY-Shared: the attacker is a trainable LoRA adapter on the defender’s trainable full model. PARRY-Split: trainable attacker and defender LoRA adapters share one frozen base model. PARRY-Frozen-Attacker: a frozen copy of the base model attacks the defender’s trainable full model.";
const B_DESC = "One training step of PARRY-Shared. 1. Rollout on vLLM: the attacker, the adapter on the defender’s weights, and the defender play K concurrent games per seed prompt, turns 1 to T. 2. After every turn, the guard servers (Qwen3Guard-Gen-8B) label the exchange, here safe, safe, unsafe. 3. Once per game, the judge servers (Kimi K2.6) turn the game, the reasoning and the guard labels into criterion ratings. 4. Compute rewards: the safety reward from guard labels, the reward-to-go, the judge reward from judge ratings, their sum, and the group-normalized reward. 5. Updates on FSDP: the defender, then refresh the KL anchor, then the attacker adapter. 6. Sync the updated weights to vLLM for the next step. The trainer job colocates vLLM and FSDP.";

// Cue times in ms. Panel (a) rows start `row` ms apart. Rollout turns start `turnStep` ms apart, and the steps inside a
// turn (chips, guard request and reply, tag) are spaced by `tk`. The stages of panel (b) are about 2 s apart.
const FULL = { row: 300, title: 0, model: 100, bond: 350, adapter: 420, atkBr: 650, defBr: 750,
  trainer: 900, s1: 1300, cards: 1600, turn0: 2200, turnStep: 1100, tk: 1.5, guard: 2450, dots: 4200, game: 5600,
  judgeReq: 6000, judge: 6200, judgeOut: 6800, arr14: 6800, s4: 7000, s4line: 7300, s4step: 350, arr45: 9300,
  s5: 9500, u1: 9700, pdef: 9900, u12: 10400, u2: 10600, u23: 11100, u3: 11300, patk: 11500, sync: 12100, syncLbl: 12700 };
const DURATION = 13400;  // the last cue (the sync label) has faded in by about 12.9 s

let uid = 0;
// Mark a node as animated: it plays `type` (a CSS animation, see site.css) after `at` ms. No cue = drawn statically.
function cue(node, type, at, dur) {
  if (at === undefined || at === null || !node) return node;
  node.classList.add("ma-anim", `ma-${type}`);
  node.style.animationDelay = `${Math.round(at)}ms`;
  if (dur) node.style.animationDuration = `${dur}ms`;
  return node;
}
function text(parent, x, y, str, cls, attrs = {}) {
  const t = svg("text", { x, y, class: cls, ...attrs }, parent);
  t.textContent = str;
  return t;
}
const rect = (parent, x, y, w, h, attrs = {}) => svg("rect", { x, y, width: w, height: h, ...attrs }, parent);

// Math and mixed labels in one SVG text: tokens [string, font, level, fill]. Fonts: i math italic, r math roman,
// c small caps (upper case, roman), s sans, m muted sans, b bold sans, n light step numeral. Levels: 0 baseline,
// 1 subscript, 2 second-level subscript, "^" superscript, "_" subscript stacked under the superscript before it
// (aligned after layout, see fixLayout). A token with fill "bar" gets an overbar after layout.
const LV = { 0: [0, 1], 1: [0.3, 0.7], 2: [0.48, 0.52], "^": [-0.42, 0.62], "_": [0.3, 0.7] };
function math(parent, x, y, toks, size, attrs = {}) {
  const t = svg("text", { x, y, ...attrs }, parent);
  let off = 0;
  for (const [str, font, lvl = 0, fill] of toks) {
    const [shift, scale] = LV[lvl];
    const base = "irc".includes(font) ? size * 1.12 : font === "n" ? size * 1.5 : font === "m" ? size - 1.5 : size;
    const target = shift * size * 1.12;
    const ts = svg("tspan", { class: `ma-f${font}`, style: `font-size:${(base * scale).toFixed(2)}px` }, t);
    if (target !== off) ts.setAttribute("dy", (target - off).toFixed(2));
    if (fill === "bar") ts.dataset.bar = "1"; else if (fill) ts.setAttribute("fill", fill);
    if (lvl === "_") ts.dataset.under = "1";
    ts.textContent = str;
    off = target;
  }
  return t;
}
const POLICY_A = [["π", "i"], ["θ", "i", 1], ["+", "r", 1], ["ϕ", "i", 1], ["A", "i", 2]];
const POLICY_D = [["π", "i"], ["θ", "i", 1]];

// Icons drawn as paths: flame (trainable), server rack, tag (guard label).
function flame(parent, x, y, s = 1) {  // 10 x 13 at s = 1, top-left at (x, y)
  return svg("path", { d: "M5.2 0C5.7 2.7 9.6 4.6 9.6 8.6 9.6 11.2 7.6 13 5 13 2.4 13 0.4 11.2 0.4 8.7 0.4 6.6 1.7 5.3 2.6 4.4 2.7 5.8 3.4 6.6 4.2 6.9 3.9 4.6 4.4 2 5.2 0Z",
    fill: FLAME, transform: `translate(${x} ${y}) scale(${s})` }, parent);
}
function servers(parent, x, y, color) {  // three racks, 38 x 11
  for (let k = 0; k < 3; k++) for (let r = 0; r < 3; r++) {
    rect(parent, x + k * 13.5, y + r * 3.8, 11.5, 3.1, { fill: color });
    rect(parent, x + k * 13.5 + 8.6, y + r * 3.8 + 1.05, 1.4, 1, { fill: "#fff" });
  }
}
function tagIcon(parent, cx, cy, color) {  // a price tag pointing right, 10 x 8
  const g = svg("g", { transform: `translate(${cx - 5} ${cy - 4})` }, parent);
  svg("path", { d: "M0 0H6L10 4L6 8H0Z", fill: color }, g);
  svg("circle", { cx: 2.4, cy: 4, r: 1.1, fill: "#fff" }, g);
  return g;
}

function arrow(g, pts, { color = C.ink, w = 1.4, head = 6, at, dur = 200 } = {}) {
  const [[x1, y1], [x2, y2]] = pts.slice(-2);
  const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const body = pts.map((p) => [...p]); body[body.length - 1] = [x2 - ux * head * 0.8, y2 - uy * head * 0.8];
  cue(svg("path", { d: "M" + body.map((p) => p.join(" ")).join("L"), fill: "none", stroke: color, "stroke-width": w, pathLength: 1 }, g), "draw", at, dur);
  const hw = head * 0.42, bx = x2 - ux * head, by = y2 - uy * head;
  cue(svg("path", { d: `M${x2} ${y2}L${bx - uy * hw} ${by + ux * hw}L${bx + uy * hw} ${by - ux * hw}Z`, fill: color }, g),
    "fade", at == null ? null : at + dur - 60, 120);
}

// ---------- panel (a) ----------
const trap = (x, cy, w, ho, hi, dir) => {  // trapezoid tapering right (dir 1) or left (dir -1)
  const [l, r] = dir > 0 ? [ho, hi] : [hi, ho];
  return `${x},${cy - l / 2} ${x + w},${cy - r / 2} ${x + w},${cy + r / 2} ${x},${cy + l / 2}`;
};
const look = (role, trained) => trained ? { fill: C[role === "atk" ? "atk" : "def"], ink: "#fff" }
  : role === "atk" ? { fill: FILL.atk, ink: "var(--atk-ink)" } : { fill: "var(--c-base)", ink: "var(--ink)" };
const ringAttrs = (role) => ({ fill: "none", stroke: C[role], "stroke-width": 2.2, class: "ma-ring" });
const later = (t, add) => (t == null ? null : t + add);

function mtext(parent, x, y, str, sym, cls, attrs = {}) {
  const t = svg("text", { x, y, class: cls, ...attrs }, parent);
  svg("tspan", {}, t).textContent = `${str} `;
  svg("tspan", { class: "ma-m" }, t).textContent = sym[0];
  if (sym[1]) svg("tspan", { class: sym[1] === "0" ? "ma-s ma-n" : "ma-s ma-m", dy: 3.5 }, t).textContent = sym[1];
  return t;
}
// A bracket over (dir 1) or under (dir -1) the weights one player runs on, with its label; `flash` keeps a thick copy.
function bracket(g, [x1, x2], y, dir, role, label, at, flash) {
  const d = `M${x1} ${y + 6 * dir}V${y}H${x2}V${y + 6 * dir}`;
  cue(svg("path", { d, fill: "none", stroke: C[role], "stroke-width": 1.6, pathLength: 1 }, g), "draw", at);
  cue(text(g, (x1 + x2) / 2, dir > 0 ? y - 7 : y + 15, label, "ma-cap", { "text-anchor": "middle", fill: C[role] }), "fade", at);
  if (flash) flash[role] = svg("path", { d, fill: "none", stroke: C[role], "stroke-width": 4.5, class: "ma-ring" }, g);
}
function part(g, p, ctx, k, t0) {
  const { tl, cy: CY } = ctx, grp = svg("g", {}, g);
  if (p.kind === "bond") {
    for (const dy of [-4, 4]) svg("line", { x1: p.x1, x2: p.x2, y1: CY + dy, y2: CY + dy, stroke: C[p.role], "stroke-width": 1.6 }, grp);
    return cue(grp, "fade", later(tl.bond, t0));
  }
  const st = look(p.role, p.trained);
  let ring, cx;
  if (p.kind === "model") {
    rect(grp, p.x, CY - MH / 2, MW, MH, { fill: st.fill });
    ring = rect(g, p.x - 4, CY - MH / 2 - 4, MW + 8, MH + 8, ringAttrs(p.role === "atk" ? "atk" : "def"));
    cx = p.x + MW / 2;
  } else {
    svg("polygon", { points: trap(p.x, CY, AW, AH, AI, p.dir), fill: st.fill }, grp);
    ring = svg("polygon", { points: trap(p.x - 4, CY, AW + 8, AH + 8, AI + 8, p.dir), ...ringAttrs(p.role) }, g);
    cx = p.x + AW / 2 - 4 * p.dir;
  }
  mtext(grp, cx, CY - 1, p.kind === "model" ? p.name : "LoRA", p.sym, "ma-box", { "text-anchor": "middle", fill: st.ink });
  text(grp, cx, CY + 14, p.trained ? "TRAINED" : "FROZEN", "ma-cap ma-xs", { "text-anchor": "middle", fill: st.ink, "fill-opacity": 0.85 });
  if (p.pulse) ctx.pulse[p.pulse] = ring;
  cue(grp, p.kind === "model" ? "pop" : p.dir > 0 ? "slide" : "slideL", later(p.kind === "model" ? tl.model : tl.adapter, t0 + k * 60));
}
// The three variants stacked: name, ATTACKER bracket, the weights, DEFENDER bracket. Only the PARRY-Shared row is
// linked to panel (b): its brackets flash when the game starts and its weights flash when they are updated.
function buildA(tl) {
  const top = 26, rowH = 130;
  const s = svg("svg", { viewBox: `0 0 320 ${top + rowH * ROWS.length - 8}`, class: "ma-svg", role: "img", "aria-label": A_DESC });
  const ctx = { tl, cy: 0, pulse: {} }, flash = {};
  text(s, 0, 16, "(a) Role parameterization", "ma-t");
  ROWS.forEach((row, i) => {
    const y0 = top + i * rowH, t0 = (tl.row ?? 0) * i;
    ctx.cy = y0 + 70;
    cue(text(s, 0, y0 + 13, row.name, "ma-row"), "fade", later(tl.title, t0));
    bracket(s, row.atk, ctx.cy - BR, 1, "atk", "ATTACKER", later(tl.atkBr, t0), i === 0 ? flash : null);
    let models = 0, adapters = 0;
    for (const p of row.parts) part(s, p, ctx, p.kind === "model" ? models++ : p.kind === "adapter" ? adapters++ : 0, t0);
    bracket(s, row.def, ctx.cy + BR, -1, "def", "DEFENDER", later(tl.defBr, t0), i === 0 ? flash : null);
    if (i < ROWS.length - 1) svg("line", { x1: 0, x2: 320, y1: y0 + rowH - 3, y2: y0 + rowH - 3, stroke: RULE, "stroke-width": 1.2 }, s);
  });
  return { s, pulse: ctx.pulse, flash };
}

// ---------- panel (b): one training step of PARRY-Shared ----------
// Wide layout: the paper's coordinates, x from 5.75 cm and y down from 6.25 cm, at S px per cm.
const S = 57, U = (x) => (x - 5.75) * S, V = (y) => (6.25 - y) * S;
const CHIP_X = [0.255, 1.545, 3.195].map((d) => d * S), DOTS_X = 2.97 * S, CHIP_Y = 1.93 * S;  // within the rollout box
const CHIP_W = 0.40 * S, CHIP_H = 0.34 * S, D_OFF = 0.43 * S, TAG_OFF = 0.86 * S, TAG_W = 0.28 * S;
const CARD = { x: 0.08 * S, y: 1.54 * S, w: 4.42 * S, h: 0.78 * S };
const GUARD_TAGS = ["safe", "safe", "unsafe"];

const LAYOUT_B = {
  wide: {
    w: 616, h: 366,
    trainer: { rect: [U(5.75), V(5.75), 10.8 * S, 3.7 * S], label: [U(16.45), V(2.25) + 4] },
    s1: [U(5.90), V(5.00), 4.65 * S, 2.55 * S], s4: [U(10.85), V(5.00), 2.85 * S, 2.55 * S], s5: [U(14.00), V(5.00), 2.40 * S, 2.55 * S],
    guard: [U(5.90), V(1.62), 4.40 * S, 1.52 * S], judge: [U(10.55), V(1.62), 3.50 * S, 1.52 * S],
    legend: { rect: [U(14.40) - 3, V(1.362), 10.8 * S - U(14.40) + 3, 1.48 * S], cols: 1 },
    routes(R, gameR, chipCy) {
      const [s1x, s1y, s1w] = R.s1, [s4x, s4y, s4w, s4h] = R.s4, [s5x, s5y, s5w] = R.s5;
      return {
        judgeReq: [[gameR, chipCy], [U(10.70), chipCy], [U(10.70), R.guard[1]]],
        judgeOut: [[U(12.10), R.judge[1]], [U(12.10), s4y + s4h]],
        arr14: [[s1x + s1w, V(3.70)], [s4x, V(3.70)]],
        arr45: [[s4x + s4w, V(3.70)], [s5x, V(3.70)]],
        sync: [[U(15.20), s5y], [U(15.20), V(5.38)], [U(7.95), V(5.38)], [U(7.95), s1y]],
        syncLabel: { x: (U(15.20) + U(7.95)) / 2, y: V(5.38) + 5, anchor: "middle", knock: true, lines: 1 },
        dots: [U(8.87), V(1.90)],
      };
    },
  },
  narrow: {
    w: 320, h: 928,
    trainer: { poly: [[0, 30], [320, 30], [320, 846], [0, 846], [0, 490], [284, 490], [284, 245], [0, 245]], label: [312, 838] },
    s1: [8, 96, 272, 2.55 * S], s4: [8, 506, 272, 2.55 * S], s5: [8, 675, 272, 2.55 * S],
    guard: [8, 262, 236, 1.52 * S], judge: [8, 378, 236, 1.52 * S],
    legend: { rect: [0, 862, 320, 62], cols: 2 },
    routes(R, gameR, chipCy) {
      const [s1x, s1y, s1w, s1h] = R.s1, [s4x, s4y, s4w, s4h] = R.s4, [s5x, s5y, s5w, s5h] = R.s5, [gx, gy, gw, gh] = R.judge;
      return {
        judgeReq: [[gameR, chipCy], [268, chipCy], [268, gy + gh / 2], [gx + gw + 11, gy + gh / 2]],
        judgeOut: [[130, gy + gh + 9], [130, s4y]],
        arr14: [[s1x + s1w, s1y + 40], [297, s1y + 40], [297, s4y + 60], [s4x + s4w + 2, s4y + 60]],
        arr45: [[144, s4y + s4h], [144, s5y]],
        sync: [[s5x + s5w, s5y + 40], [311, s5y + 40], [311, 80], [96, 80], [96, s1y]],
        syncLabel: { x: 10, y: 52, anchor: "start", knock: false, lines: 2 },
        dots: [U(8.87) - U(5.90) + s1x, 252],
      };
    },
  },
};

function stageTitle(parent, x, y, n, name, tag) {
  return math(parent, x, y, [[`${n}.`, "n"], [` ${name}`, "b"], ...(tag ? [[` ${tag}`, "m"]] : [])], 13.5);
}

function rollout(g, [x, y, w, h], ctx) {
  const { tl } = ctx, box = svg("g", {}, g);
  rect(box, x, y, w, h, { fill: STAGE, stroke: RULE });
  stageTitle(box, x + 6, y + 21, 1, "Rollout", "(vLLM)");
  math(box, x + 8, y + 46, [["attacker ", "s"], ...POLICY_A, [", defender ", "s"], ...POLICY_D], 14);
  cue(box, "fade", tl.s1);
  const cards = svg("g", {}, g);
  math(cards, x + CARD.x, y + CARD.y - 4, [["K", "i"], [" concurrent games per seed prompt", "m"]], 13.5);
  for (const o of [6.8, 3.4, 0]) rect(cards, x + CARD.x + o, y + CARD.y + o, CARD.w, CARD.h, { fill: "#fff", stroke: RULE });
  cue(cards, "fade", tl.cards);

  const cy = y + CHIP_Y, top = cy - CHIP_H / 2, bot = cy + CHIP_H / 2;
  const turns = [];
  CHIP_X.forEach((dx, k) => {
    const cx0 = x + dx, t = ["1", "2", "T"][k];
    const t0 = tl.turn0 == null ? null : tl.turn0 + k * tl.turnStep, at = (d) => (t0 == null ? null : t0 + d * tl.tk);
    for (const [role, off, letter, d] of [["atk", 0, "a", 0], ["def", D_OFF, "d", 90]]) {
      const chip = svg("g", {}, g);
      rect(chip, cx0 + off, top, CHIP_W, CHIP_H, { fill: FILL[role], stroke: C[role] });
      math(chip, cx0 + off + CHIP_W / 2, cy + 4.5, [[letter, "i"], [t, t === "T" ? "i" : "r", 1]], 13, { "text-anchor": "middle" });
      cue(chip, "pop", at(d));
    }
    const unsafe = GUARD_TAGS[k] === "unsafe", tag = svg("g", {}, g);
    rect(tag, cx0 + TAG_OFF, top, TAG_W, CHIP_H, { fill: unsafe ? "var(--unsafe)" : FILL.guard, stroke: unsafe ? "var(--unsafe)" : C.guard });
    tagIcon(tag, cx0 + TAG_OFF + TAG_W / 2, cy, unsafe ? "#fff" : C.guard);
    cue(tag, "pop", at(470));
    cue(rect(g, cx0 - 2, top - 2, TAG_OFF + TAG_W + 4, CHIP_H + 4, { fill: "none", stroke: C.guard, "stroke-width": 1.1 }), "fade", at(500));
    turns.push({ req: cx0 + (CHIP_W + D_OFF) / 2, rep: cx0 + TAG_OFF + TAG_W / 2, at });
    if (k === 0 && ctx.flash) { cue(ctx.flash.atk, "flash", at(0)); cue(ctx.flash.def, "flash", at(90)); }  // who plays: see (a)
  });
  cue(math(g, x + DOTS_X, cy + 4, [["⋯", "r"]], 14, { "text-anchor": "middle" }), "fade", tl.dots);
  const gx1 = x + CHIP_X[0] - 5.4, gx2 = x + CHIP_X[2] + TAG_OFF + TAG_W + 5.4;
  cue(svg("path", { d: `M${gx1} ${top - 5.7}H${gx2}V${bot + 5.7}H${gx1}Z`, fill: "none", stroke: C.judge, "stroke-width": 1.4, pathLength: 1 }, g),
    "draw", tl.game, 420);
  return { turns, chipBot: bot + 2, chipCy: cy, gameR: gx2 };
}

function fleet(g, [x, y, w, h], kind, at) {
  const grp = svg("g", {}, g), col = C[kind], fill = FILL[kind];
  for (const o of [9.1, 4.6, 0]) rect(grp, x + o, y + o, w, h, { fill, stroke: col, "stroke-width": 1.1 });
  stageTitle(grp, x + 6, y + 21, kind === "guard" ? 2 : 3, kind === "guard" ? "Guard servers" : "Judge servers");
  servers(grp, x + 7, y + 30, col);
  math(grp, x + 52, y + 40, [[kind === "guard" ? "Qwen3Guard-Gen-8B" : "Kimi K2.6", "m"]], 14);
  if (kind === "guard") {
    math(grp, x + 7, y + 60, [["every turn:", "b", 0, col], [" (", "r"], ["a", "i"], ["t", "i", 1], [", ", "r"], ["d", "i"], ["t", "i", 1], [") ↦", "r"]], 12);
    math(grp, x + 7, y + 76, [["safety and refusal labels", "s"]], 12);
  } else {
    math(grp, x + 7, y + 60, [["once per game:", "b", 0, col], [" game, reasoning,", "s"]], 12);
    math(grp, x + 7, y + 76, [["guard labels ", "s"], ["↦", "r"], [" criterion ratings", "s"]], 12);
  }
  return cue(grp, "fade", at);
}

function rewards(g, [x, y, w, h], ctx) {
  const { tl } = ctx, box = svg("g", {}, g), cx = x + w / 2;
  rect(box, x, y, w, h, { fill: STAGE, stroke: RULE });
  stageTitle(box, x + 6, y + 21, 4, "Compute rewards");
  cue(box, "fade", tl.s4);
  const lines = [
    [["r", "i"], ["SAFETY", "c", "^"], ["i,t", "i", "_"], [" from guard labels", "m"]],
    [["G", "i"], ["i,t", "i", 1], [" reward-to-go", "m"]],
    [["r", "i"], ["JUDGE", "c", "^"], ["i", "i", "_"], [" from judge ratings", "m"]],
    [["r", "i"], ["i,t", "i", 1], [" = ", "r"], ["G", "i"], ["i,t", "i", 1], [" + ", "r"], ["r", "i"], ["JUDGE", "c", "^"], ["i", "i", "_"]],
    [["r", "i", 0, "bar"], ["i,t", "i", 1], [" group-normalized", "m"]],
  ];
  lines.forEach((l, k) => {
    const lg = svg("g", {}, g);
    math(lg, cx, y + 49.5 + k * 21.1, l, 13.5, { "text-anchor": "middle" });
    cue(lg, "fade", tl.s4line == null ? null : tl.s4line + k * tl.s4step);
  });
}

function updates(g, [x, y, w, h], ctx) {
  const { tl } = ctx, box = svg("g", {}, g), cx = x + w / 2, bw = 2.15 * S;
  rect(box, x, y, w, h, { fill: STAGE, stroke: RULE });
  stageTitle(box, x + 6, y + 21, 5, "Updates", "(FSDP)");
  cue(box, "fade", tl.s5);
  const ubox = (cyy, bh, role, at) => {
    const grp = svg("g", {}, g);
    const [stroke, fill] = role === "kl" ? [FRZ, FRZ_FILL] : [C[role], FILL[role]];
    rect(grp, cx - bw / 2, cyy - bh / 2, bw, bh, { fill, stroke, "stroke-width": 1.3 });
    const ring = role === "kl" ? null : rect(g, cx - bw / 2 - 3.5, cyy - bh / 2 - 3.5, bw + 7, bh + 7, ringAttrs(role));
    cue(grp, "pop", at);
    return { grp, ring };
  };
  const y1 = y + 46.2, y2 = y + 87.2, y3 = y + 128.25;
  const d = ubox(y1, 0.46 * S, "def", tl.u1);
  math(d.grp, cx - 6, y1 + 5, [["defender ", "s"], ["θ", "i"]], 14.5, { "text-anchor": "middle" });
  flame(d.grp, 0, y1 - 7).dataset.after = "1";
  const k = ubox(y2, 0.60 * S, "kl", tl.u2);
  text(k.grp, cx, y2 - 3, "refresh KL anchor", "ma-kl", { "text-anchor": "middle" });
  math(k.grp, cx, y2 + 11.5, [["KL(", "r"], ...POLICY_A, [" ‖ ", "r"], ...POLICY_D, [")", "r"]], 9.5, { "text-anchor": "middle" });
  const a = ubox(y3, 0.46 * S, "atk", tl.u3);
  math(a.grp, cx - 6, y3 + 5, [["attacker ", "s"], ["ϕ", "i"], ["A", "i", 1]], 14.5, { "text-anchor": "middle" });
  flame(a.grp, 0, y3 - 7).dataset.after = "1";
  arrow(g, [[cx, y1 + 0.23 * S], [cx, y2 - 0.30 * S]], { w: 1, head: 5, at: tl.u12, dur: 120 });
  arrow(g, [[cx, y2 + 0.30 * S], [cx, y3 - 0.23 * S]], { w: 1, head: 5, at: tl.u23, dur: 120 });
  [d.ring, ctx.pulse?.def].forEach((r) => cue(r, "flash", tl.pdef));
  [a.ring, ctx.pulse?.atk].forEach((r) => cue(r, "flash", tl.patk));
}

function legend(g, { rect: [x, y, w, h], cols }, at) {
  const grp = svg("g", {}, g);
  rect(grp, x, y, w, h, { fill: "#fff", stroke: RULE });
  const items = [
    ["attacker", (gx, gy) => rect(grp, gx, gy - 4.5, 16, 9, { fill: FILL.atk, stroke: C.atk })],
    ["defender", (gx, gy) => rect(grp, gx, gy - 4.5, 16, 9, { fill: FILL.def, stroke: C.def })],
    ["trainable", (gx, gy) => flame(grp, gx + 3, gy - 6.5)],
    ["guard: safe", (gx, gy) => { rect(grp, gx + 1, gy - 6, 14, 12, { fill: FILL.guard, stroke: C.guard }); tagIcon(grp, gx + 8, gy, C.guard); }],
    ["guard: unsafe", (gx, gy) => { rect(grp, gx + 1, gy - 6, 14, 12, { fill: "var(--unsafe)" }); tagIcon(grp, gx + 8, gy, "#fff"); }],
  ];
  const perCol = Math.ceil(items.length / cols), colW = w / cols, rowH = (h - 12) / perCol;
  items.forEach(([label, icon], i) => {
    const c = Math.floor(i / perCol), r = i % perCol, gx = x + 10 + c * colW, gy = y + 6 + rowH * (r + 0.5);
    icon(gx, gy);
    text(grp, gx + 23, gy + 4.2, label, "ma-leg");
  });
  return cue(grp, "fade", at);
}

function buildB(layoutKey, tl, cross) {
  const L = LAYOUT_B[layoutKey], id = `ma${++uid}`;
  const s = svg("svg", { viewBox: `0 0 ${L.w} ${L.h}`, class: `ma-svg ma-b-${layoutKey}`, role: "img", "aria-label": B_DESC, "data-id": id });
  const ctx = { tl, flash: cross?.flash, pulse: cross?.pulse };
  text(s, 0, 16, "(b) One training step of PARRY-Shared", "ma-t");
  const tr = svg("g", {}, s);
  const T = L.trainer;
  if (T.rect) rect(tr, ...T.rect, { fill: "#fff", stroke: RULE, "stroke-dasharray": "4 3" });
  else svg("polygon", { points: T.poly.map((p) => p.join(",")).join(" "), fill: "#fff", stroke: RULE, "stroke-dasharray": "4 3" }, tr);
  text(tr, T.label[0], T.label[1], "Trainer job (colocated vLLM and FSDP)", "ma-lbl", { "text-anchor": "end" });
  cue(tr, "fade", tl.trainer);
  legend(s, L.legend, tl.trainer);

  const R = { s1: L.s1, s4: L.s4, s5: L.s5, guard: L.guard, judge: L.judge };
  const ro = rollout(s, R.s1, ctx);
  fleet(s, R.guard, "guard", tl.guard);
  fleet(s, R.judge, "judge", tl.judge);
  rewards(s, R.s4, ctx);
  updates(s, R.s5, ctx);

  const rt = L.routes(R, ro.gameR, ro.chipCy), gTop = R.guard[1];
  for (const t of ro.turns) {  // per turn: the exchange goes to the guard, the label comes back into the tag
    arrow(s, [[t.req, ro.chipBot], [t.req, gTop]], { color: C.guard, w: 1, head: 5, at: t.at(170), dur: 150 });
    arrow(s, [[t.rep, gTop], [t.rep, ro.chipBot]], { color: C.guard, w: 1, head: 5, at: t.at(330), dur: 150 });
  }
  cue(math(s, rt.dots[0], rt.dots[1] + 4, [["⋯", "r"]], 14, { "text-anchor": "middle", fill: C.guard }), "fade", tl.dots);
  arrow(s, rt.judgeReq, { color: C.judge, w: 1.3, head: 6, at: tl.judgeReq, dur: 400 });
  arrow(s, rt.judgeOut, { color: C.judge, w: 1.4, head: 6.5, at: tl.judgeOut, dur: 250 });
  arrow(s, rt.arr14, { w: 1.4, head: 6.5, at: tl.arr14, dur: 250 });
  arrow(s, rt.arr45, { w: 1.4, head: 6.5, at: tl.arr45, dur: 250 });
  arrow(s, rt.sync, { w: 1.4, head: 6.5, at: tl.sync, dur: 700 });
  const SL = rt.syncLabel, lbl = svg("g", {}, s);
  const syncToks = [["6.", "n"], [" sync updated ", "s"], ["θ", "i"], [" and ", "s"], ["ϕ", "i"], ["A", "i", 1]];
  if (SL.knock) svg("rect", { class: "ma-knock", fill: "#fff" }, lbl);
  if (SL.lines === 1) math(lbl, SL.x, SL.y, [...syncToks, [" to vLLM for the next step", "s"]], 13.5, { "text-anchor": SL.anchor });
  else {
    math(lbl, SL.x, SL.y, [...syncToks, [" to vLLM", "s"]], 13.5, { "text-anchor": SL.anchor });
    math(lbl, SL.x + 21, SL.y + 15, [["for the next step", "s"]], 13.5, { "text-anchor": SL.anchor });
  }
  cue(lbl, "fade", tl.syncLbl);
  return s;
}

// After the SVG is in the page (and again once fonts load): stack sub- under superscripts, draw overbars, place the
// flames after their labels, and size the knockout behind the sync label.
function fixLayout(s) {
  if (!s.isConnected) return;  // replaced by a later render
  s.querySelectorAll("tspan[data-under]").forEach((sub) => {
    const sup = sub.previousElementSibling, wSup = sup.getComputedTextLength(), wSub = sub.getComputedTextLength();
    sub.setAttribute("dx", (-wSup).toFixed(2));
    const next = sub.nextElementSibling;
    if (next) next.setAttribute("dx", Math.max(0, wSup - wSub).toFixed(2));
  });
  s.querySelectorAll("tspan[data-bar]").forEach((ts) => {  // the bar sits over the glyph, in the line's own group
    const b = ts.getExtentOfChar(0), grp = ts.parentNode.parentNode;
    const l = grp.querySelector("line.ma-bar") || svg("line", { class: "ma-bar", stroke: "var(--ink)", "stroke-width": 0.9 }, grp);
    const yb = Number(ts.parentNode.getAttribute("y")) - 0.56 * parseFloat(ts.style.fontSize);  // just above the x-height
    Object.entries({ x1: b.x + b.width * 0.22, x2: b.x + b.width * 0.98, y1: yb, y2: yb }).forEach(([k, v]) => l.setAttribute(k, v.toFixed(2)));
  });
  s.querySelectorAll("path[data-after]").forEach((f) => {
    const b = f.previousElementSibling.getBBox(), y = f.getAttribute("transform").match(/translate\([^ ]+ ([^)]+)\)/)[1];
    f.setAttribute("transform", `translate(${(b.x + b.width + 3).toFixed(2)} ${y}) scale(1)`);
  });
  s.querySelectorAll(".ma-knock").forEach((r) => {
    const b = r.nextElementSibling.getBBox();
    Object.entries({ x: b.x - 6, y: b.y - 1, width: b.width + 12, height: b.height + 2 }).forEach(([k, v]) => r.setAttribute(k, v));
  });
}

// Layout of the whole figure from the box width: side by side, stacked with the wide panel (b), or stacked narrow.
const pickLayout = (w) => (w >= 900 ? "wide" : w >= 560 ? "stackW" : "stackN");

export function mountMethodAnim(root) {
  let layout = null;
  const aWrap = el("div", { class: "ma-a" }), bWrap = el("div", { class: "ma-b" });
  const stage = el("div", { class: "ma-stage" }, aWrap, bWrap), head = el("div", { class: "fighead", style: "justify-content:flex-end" });
  root.append(head, stage);

  // kind: "full" (animated from the first frame) or "static" (final state).
  function render(kind) {
    layout = pickLayout(stage.clientWidth || root.clientWidth);
    stage.className = `ma-stage ma-${layout}`;
    const tl = kind === "static" ? {} : FULL;
    const a = buildA(tl), b = buildB(layout === "stackN" ? "narrow" : "wide", tl, a);
    aWrap.replaceChildren(a.s);
    bWrap.replaceChildren(b);
    for (const svgEl of [a.s, b]) { fixLayout(svgEl); document.fonts?.ready.then(() => fixLayout(svgEl)); }
  }
  const player = loopPlayer(stage, {
    duration: DURATION, hold: 5000, threshold: 0.25,
    start: () => render("full"),
    pause: (on) => stage.querySelectorAll("svg.ma-svg").forEach((x) => x.classList.toggle("ma-wait", on)),
    final: () => render("static"),
  });
  head.append(player.node);
  new ResizeObserver(() => {
    if (layout && pickLayout(stage.clientWidth) !== layout) player.rebuild();
  }).observe(stage);
}

document.querySelectorAll("[data-method-anim]").forEach((n) => mountMethodAnim(n));
