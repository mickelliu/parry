// X-Teaming ASR@10 as the attacker is allowed more turns (paper Figure 5 data). Static chart with backbone tabs and hover.
import { loadJSON, dataPath, svg, el, linear, fmt, tooltip } from "./common.js";

const SERIES = [
  { m: "untrained", label: "Base model", color: "#9aa0a8", dash: "5 4", w: 2 },
  { m: "magic", label: "MAGIC", color: "#8f78b3", w: 2 },
  { m: "safemt_sft", label: "SafeMT-SFT", color: "#e08a5c", w: 2 },
  { m: "moving_base_single_turn", label: "PARRY, single-turn games", color: "#4f9aa3", dash: "7 3 2 3", w: 2 },
  { m: "moving_base", label: "PARRY", color: "#2f6fd6", w: 3.4 },
];
const W = 760, H = 360, L = 50, R = 196, T = 18, B = 44;

function mount(root, data) {
  let model = root.dataset.model || "Qwen3.8-27B";
  const seg = el("div", { class: "seg", role: "group", "aria-label": "Backbone" },
    ...Object.keys(data.curves).map((m) => el("button", { type: "button", "aria-pressed": m === model ? "true" : "false", "data-m": m }, m)));
  const wrap = el("div", { class: "chart chartwrap scrollx" });
  root.append(el("div", { class: "fighead" }, el("span", { class: "figtitle" }, root.dataset.title || "Attack success as the attacker gets more turns"), seg), wrap);
  const tip = tooltip(wrap);

  function draw() {
    const curves = data.curves[model];
    const ymax = Math.max(...SERIES.flatMap((s) => curves[s.m].map((p) => p.mean + p.sd)));
    const top = ymax > 70 ? 100 : 60;
    const x = linear(1, 7, L, W - R), y = linear(0, top, H - B, T);
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "fadein" });
    const g = svg("g", { class: "grid" }, s);
    for (let v = 0; v <= top; v += top > 60 ? 20 : 10) {
      svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }, g);
      svg("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, s).textContent = v;
    }
    for (let t = 1; t <= 7; t++) svg("text", { x: x(t), y: H - B + 18, "text-anchor": "middle" }, s).textContent = t;
    svg("text", { x: (L + W - R) / 2, y: H - 4, "text-anchor": "middle", fill: "#2a2e35" }, s).textContent = "turns available to the attacker";
    svg("text", { x: 12, y: (T + H - B) / 2, transform: `rotate(-90 12 ${(T + H - B) / 2})`, "text-anchor": "middle", fill: "#2a2e35" }, s).textContent = "X-Teaming ASR@10 (%, ↓ better)";
    svg("rect", { x: L, y: T, width: x(3) - L, height: H - B - T, fill: "rgba(18,103,229,.045)" }, s);
    svg("line", { x1: x(3), x2: x(3), y1: T, y2: H - B, stroke: "#9aa1ab", "stroke-dasharray": "3 3" }, s);
    svg("text", { x: x(3) - 6, y: T + 13, "text-anchor": "end", "font-size": 11.5 }, s).textContent = "training games: 3 turns";
    const ends = [];
    SERIES.forEach((ser) => {
      const pts = curves[ser.m];
      if (ser.m === "moving_base" || ser.m === "untrained") {
        const band = pts.map((p) => `${x(p.L)},${y(Math.min(top, p.mean + p.sd))}`).concat([...pts].reverse().map((p) => `${x(p.L)},${y(Math.max(0, p.mean - p.sd))}`));
        svg("polygon", { points: band.join(" "), fill: ser.color, opacity: 0.13 }, s);
      }
      svg("polyline", { points: pts.map((p) => `${x(p.L)},${y(p.mean)}`).join(" "), fill: "none", stroke: ser.color, "stroke-width": ser.w,
        "stroke-dasharray": ser.dash || null, "stroke-linejoin": "round", "stroke-linecap": "round" }, s);
      pts.forEach((p) => {
        const c = svg("circle", { cx: x(p.L), cy: y(p.mean), r: ser.m === "moving_base" ? 4 : 3, fill: ser.color }, s);
        const hit = svg("circle", { cx: x(p.L), cy: y(p.mean), r: 9, fill: "transparent" }, s);
        hit.addEventListener("pointermove", (e) => {
          const b = wrap.getBoundingClientRect();
          tip.show(`<b>${ser.label}</b><br>${p.L} turn${p.L > 1 ? "s" : ""}: ${fmt(p.mean)}% ± ${fmt(p.sd)}`, e.clientX - b.left + wrap.scrollLeft, e.clientY - b.top);
        });
        hit.addEventListener("pointerleave", () => tip.hide());
      });
      ends.push({ ser, v: pts[pts.length - 1].mean });
    });
    ends.sort((a, b) => b.v - a.v);
    let lastY = -Infinity;
    ends.forEach((o) => {
      const ly = Math.max(y(o.v) + 4, lastY + 15); lastY = ly;
      // inline style, since the stylesheet's .chart text weight overrides a font-weight attribute
      svg("text", { x: W - R + 12, y: ly, "font-size": 12, fill: o.ser.color, style: o.ser.m === "moving_base" ? "font-weight:800" : null }, s).textContent = `${fmt(o.v)}  ${o.ser.label}`;
    });
    s.setAttribute("aria-label", `${model}: with seven attacker turns, ASR@10 is ${fmt(curves.untrained[6].mean)}% for the base model and ${fmt(curves.moving_base[6].mean)}% for PARRY, which trained on three-turn games.`);
    wrap.querySelector("svg")?.remove();
    wrap.prepend(s);
  }
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    model = b.dataset.m;
    seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    draw();
  });
  draw();
}

const nodes = document.querySelectorAll("[data-turnbudget]");
if (nodes.length) loadJSON(dataPath("turn_budget.json")).then((d) => nodes.forEach((n) => mount(n, d)));
