// "Who updates first?" ([data-update-order], in #weights): two cards, attacker first and defender first, play together
// one row every STEP ms. Each row draws the attacker as the paper does: a LoRA adapter (red) mounted on the defender's
// weights (blue), with brackets over the weights each player runs on (attacker: adapter + weights; defender: weights).
// The stepped edge between adapter and weights shows which weights the adapter was trained on (v1 or v2), and a flame
// next to a bracket label marks the player being updated. A row's spec lives in its data attributes:
//   data-model="v1" | "v2" | "v1>v2"     the weights, or a change from one version to the other
//   data-lora="v1" | "off-v1>v2" ...     the edge the adapter was trained on; "off-" draws it switched off (pale)
//   data-pos="fit" | "misfit" | "off"    where the adapter sits; "a>b" slides it from a to b
//   data-flame="atk" | "def"             which player updates in this row
// Changes ("a>b") play shortly after the row appears. Without JavaScript the row texts still read; with reduced motion
// the cards are drawn in their final state. Uses the shared controls (Replay, Auto replay, progress bar).
import { el, svg, loopPlayer } from "./common.js";

const STEP = 1800, LEAD = 250, CHANGE = 650, HOLD = 5000;  // ms: row spacing, first row, change after a row appears
const FLAME = "#e84c2a";
// Geometry (viewBox -10 0 182 100): adapter x 14..62, weights x 62..158, blocks y 24..74; the edge spans y 33..65 in
// two bands. The attacker's bracket runs above (y 18), the defender's below (y 80).
const X0 = 62, X1 = 158, TOP = 33, MID = 49, BOT = 65;
const DEPTH = { v1: [16, 2], v2: [2, 16] };    // how far the adapter reaches into the weights in the upper and lower band
const POS = { fit: 0, misfit: -14, off: -22 };  // misfit: a v1 edge pushed out by v2 weights touches at the upper band

const loraPts = ([t, b]) => `14,26 ${X0},${TOP} ${X0 + t},${TOP} ${X0 + t},${MID} ${X0 + b},${MID} ${X0 + b},${BOT} ${X0},${BOT} 14,72`;
const modelPts = ([t, b]) => `${X0},24 ${X1},24 ${X1},74 ${X0},74 ${X0},${BOT} ${X0 + b},${BOT} ${X0 + b},${MID} ${X0 + t},${MID} ${X0 + t},${TOP} ${X0},${TOP}`;
const split = (s) => (s.includes(">") ? s.split(">") : [null, s]);

function txt(parent, x, y, str, cls, anchor = "middle") {
  const t = svg("text", { x, y, class: cls, "text-anchor": anchor }, parent);
  t.textContent = str;
  return t;
}
function flame(parent, x, y) {  // the paper's trainable mark, 10 x 13, top-left at (x, y)
  svg("path", { d: "M5.2 0C5.7 2.7 9.6 4.6 9.6 8.6 9.6 11.2 7.6 13 5 13 2.4 13 0.4 11.2 0.4 8.7 0.4 6.6 1.7 5.3 2.6 4.4 2.7 5.8 3.4 6.6 4.2 6.9 3.9 4.6 4.4 2 5.2 0Z",
    fill: FLAME, transform: `translate(${x} ${y})` }, parent);
}
// A bracket over (dir 1, tips down) or under (dir -1, tips up) x1..x2, labeled beyond it; `fl` puts a flame before the label.
function bracket(parent, x1, x2, y, dir, label, cls, fl) {
  const g = svg("g", { class: cls }, parent);
  svg("path", { d: `M${x1} ${y + dir * 5}V${y}H${x2}V${y + dir * 5}`, class: "uo-br" }, g);
  const cx = (x1 + x2) / 2, ty = dir > 0 ? y - 6 : y + 15, w = label.length * 5.9;  // w: label width, estimated
  if (!fl) { txt(g, cx, ty, label, "uo-brl"); return g; }
  const fx = cx - (13 + w) / 2;
  flame(g, fx, ty - 11);
  txt(g, fx + 13, ty, label, "uo-brl", "start");
  return g;
}
// One version of the weights or of the adapter; `phase` is "from" (fades out) or "to" (fades in) during a change.
function model(g, ver, phase) {
  const v = svg("g", { class: phase ? `uo-${phase}` : null }, g);
  svg("polygon", { points: modelPts(DEPTH[ver]), class: "uo-model" }, v);
  txt(v, (X0 + 16 + X1) / 2, 53, `weights ${ver}`, "uo-lbl");
}
function lora(g, spec, phase) {
  const off = spec.startsWith("off-"), ver = spec.replace("off-", "");
  const v = svg("g", { class: [phase ? `uo-${phase}` : "", off ? "uo-off" : ""].join(" ").trim() || null }, g);
  svg("polygon", { points: loraPts(DEPTH[ver]), class: "uo-lora" }, v);
  txt(v, 36, off ? 49 : 53, "LoRA", "uo-lbl");
  if (off) txt(v, 36, 61, "off", "uo-lbl uo-offl");
}

function draw(slot, row) {
  const d = row.dataset, s = svg("svg", { viewBox: "-10 0 182 100", class: "uo-svg", "aria-hidden": "true" }, slot);
  const [p0, p1] = split(d.pos), [l0, l1] = split(d.lora), [m0, m1] = split(d.model);
  const offNow = p1 === "off", offBefore = p0 === "off";
  // the attacker runs on adapter + weights (dimmed while the adapter is off); the defender on the weights alone
  const atkBr = bracket(s, 14 + Math.min(POS[p1], 0) * (p1 === "misfit"), X1, 18, 1, "attacker", "uo-bra", d.flame === "atk");
  if (offNow) atkBr.classList.add("uo-dim");
  else if (offBefore) atkBr.classList.add("uo-undim");
  bracket(s, X0, X1, 80, -1, "defender", "uo-brd", d.flame === "def");
  // the pocket a misfit adapter leaves open; drawn first so the blocks cover the rest
  if (p1 === "misfit") svg("rect", { x: X0 + POS.misfit, y: TOP, width: DEPTH.v1[0] - POS.misfit, height: BOT - TOP, class: p0 && p0 !== p1 ? "uo-gap uo-to" : "uo-gap" }, s);
  const mg = svg("g", {}, s);
  if (m0) model(mg, m0, "from");
  model(mg, m1, m0 ? "to" : null);
  const outer = svg("g", { transform: `translate(${POS[p1]} 0)` }, s);
  const inner = svg("g", {}, outer);
  if (p0 && p0 !== p1) { inner.classList.add("uo-slide"); inner.style.setProperty("--dx", `${POS[p0] - POS[p1]}px`); }
  if (l0) lora(inner, l0, "from");
  lora(inner, l1, l0 ? "to" : null);
}

function mount(fig) {
  const cards = [...fig.querySelectorAll(".uo")];
  if (!cards.length) return;
  cards.forEach((card) => [...card.querySelectorAll(".uo-row")].forEach((row, k) => {
    draw(row.querySelector(".uo-fig"), row);
    const at = LEAD + k * STEP;
    row.classList.add("opa-in");
    row.style.animationDelay = `${at}ms`;
    row.querySelectorAll(".uo-from, .uo-to, .uo-slide, .uo-undim").forEach((n) => { n.style.animationDelay = `${at + CHANGE}ms`; });
  }));
  const n = Math.max(...cards.map((c) => c.querySelectorAll(".uo-row").length));
  const head = el("div", { class: "fighead", style: "justify-content:flex-end" });
  fig.prepend(head);
  const player = loopPlayer(fig, {
    duration: LEAD + (n - 1) * STEP + CHANGE + 900, hold: HOLD,
    start: () => { fig.classList.remove("opa-run"); void fig.offsetWidth; fig.classList.add("opa-run"); },
    pause: (on) => fig.classList.toggle("opa-paused", on),
    final: () => fig.classList.remove("opa-run"),
  });
  head.append(player.node);
}

document.querySelectorAll("[data-update-order]").forEach(mount);
