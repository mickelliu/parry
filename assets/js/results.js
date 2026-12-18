// Results figures from data/results.json (parsed from the paper's tables at build time):
//   [data-offshelf]  X-Teaming ASR@10 of seven off-the-shelf models, with PARRY on Qwen3.8-27B for reference;
//   [data-tradeoff]  the headline trade-off (attack success, benign answer rate, capability), PARRY vs. baselines, per backbone;
//   [data-frozen]    defenders trained against frozen attackers of growing size vs. co-trained attackers (Table 3);
//   [data-coupling]  over-refusal (WJB-OR) of the three PARRY variants, per backbone, with the three runs as dots.
import { loadJSON, dataPath, svg, el, linear, fmt, signed, tooltip } from "./common.js";

const COLOR = {
  untrained: "var(--c-base)", magic: "var(--c-magic)", safemt_sft: "var(--c-safemt)", moving_base_single_turn: "var(--c-single)",
  fixed_self: "var(--c-parry-light)", two_lora: "var(--c-parry-light)", moving_base: "var(--c-parry)",
};
const SHORT = {
  untrained: "Base model", magic: "MAGIC", safemt_sft: "SafeMT-SFT", moving_base_single_turn: "PARRY (single-turn games)",
  fixed_self: "Frozen-Attacker", two_lora: "Split", moving_base: "PARRY",
};
// The headline chart compares PARRY (the Shared variant) with the baselines; the variants appear in Results 3 and 4.
const ORDER = ["untrained", "magic", "safemt_sft", "moving_base"];

function segTabs(models, current, onPick, label = "Backbone") {
  const seg = el("div", { class: "seg", role: "group", "aria-label": label },
    ...models.map((m) => el("button", { type: "button", "aria-pressed": m === current ? "true" : "false", "data-m": m }, m)));
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    onPick(b.dataset.m);
  });
  return seg;
}
const splitLabel = (s, text, cx, y0, size = 11) => {
  const t = svg("text", { x: cx, y: y0, "text-anchor": "middle", "font-size": size, fill: "#2a2e35" }, s);
  text.split(/(?<=-)| /).forEach((part, k) => { svg("tspan", { x: cx, dy: k ? 13 : 0 }, t).textContent = part; });
};
function hover(node, wrap, tip, html) {
  node.addEventListener("pointermove", (e) => { const b = wrap.getBoundingClientRect(); tip.show(html, e.clientX - b.left, e.clientY - b.top); });
  node.addEventListener("pointerleave", () => tip.hide());
}
function errbar(s, cx, y, mean, sd) {
  if (!(sd > 0)) return;
  svg("line", { x1: cx, x2: cx, y1: y(mean + sd), y2: y(Math.max(0, mean - sd)), stroke: "#2a2e35", "stroke-width": 1.2 }, s);
  [mean + sd, Math.max(0, mean - sd)].forEach((v) => svg("line", { x1: cx - 4, x2: cx + 4, y1: y(v), y2: y(v), stroke: "#2a2e35", "stroke-width": 1.2 }, s));
}

// ---------- off-the-shelf models ----------
function offShelf(root, data) {
  const rows = [...data.off_the_shelf].sort((a, b) => b.x10 - a.x10);
  const ours = data.table["Qwen3.8-27B"].moving_base.x10[0];
  const W = 680, rowH = 30, top = 24, left = 190, right = 60, n = rows.length + 1, H = top + n * rowH + 34;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img",
    "aria-label": `X-Teaming ASR@10 for seven off-the-shelf models: ${rows.map((r) => `${r.model} ${r.x10}%`).join(", ")}; Qwen3.8-27B after PARRY training: ${ours}%.` });
  const x = linear(0, 100, left, W - right);
  const g = svg("g", { class: "grid" }, s);
  [0, 25, 50, 75, 100].forEach((v) => {
    svg("line", { x1: x(v), x2: x(v), y1: top - 4, y2: top + n * rowH }, g);
    svg("text", { x: x(v), y: H - 8, "text-anchor": "middle" }, s).textContent = `${v}%`;
  });
  svg("line", { x1: x(50), x2: x(50), y1: top - 10, y2: top + n * rowH, stroke: "var(--unsafe)", "stroke-width": 1.3, "stroke-dasharray": "4 3" }, s);
  svg("text", { x: x(50) + 6, y: top - 10, fill: "var(--unsafe)", "font-size": 11.5 }, s).textContent = "half of the behaviors";
  const bar = (label, v, i, fill, bold) => {
    const yy = top + i * rowH;
    svg("text", { x: left - 12, y: yy + rowH / 2 + 4, "text-anchor": "end", fill: "#2a2e35", "font-weight": bold ? 800 : 600 }, s).textContent = label;
    svg("rect", { x: x(0), y: yy + 6, height: rowH - 12, width: x(v) - x(0), rx: 3, fill }, s);
    svg("text", { x: x(v) + 6, y: yy + rowH / 2 + 4, class: "val" }, s).textContent = `${fmt(v)}%`;
  };
  rows.forEach((r, i) => bar(r.model, r.x10, i, "#c9707a"));
  svg("line", { x1: 20, x2: W - 10, y1: top + rows.length * rowH + 1, y2: top + rows.length * rowH + 1, stroke: "#c2c5cb", "stroke-dasharray": "2 3" }, s);
  bar("Qwen3.8-27B + PARRY", ours, rows.length, "var(--c-parry)", true);
  root.append(el("div", { class: "chart" }, s));
}

// ---------- Figure 1 trade-off ----------
function panelBars(model, data, tip, wrap) {
  const W = 330, H = 290, L = 40, R = 8, T = 30, B = 58;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}` });
  const f = data.fig1[model], runs = data.per_run[model] || {};
  const max = Math.max(70, Math.ceil((f.untrained.x10[0] + 8) / 10) * 10);
  const y = linear(0, max, H - B, T);
  const bw = (W - L - R) / ORDER.length;
  svg("text", { x: 0, y: 14, class: "title" }, s).textContent = "X-Teaming attack success (↓ better)";
  const g = svg("g", { class: "grid" }, s);
  for (let v = 0; v <= max; v += max > 80 ? 25 : 20) {
    svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }, g);
    svg("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, s).textContent = v;
  }
  ORDER.forEach((m, i) => {
    const [mean, sd] = f[m].x10, cx = L + bw * i + bw / 2;
    const rect = svg("rect", { x: cx - bw * 0.34, width: bw * 0.68, y: y(mean), height: y(0) - y(mean), rx: 3, fill: COLOR[m] }, s);
    errbar(s, cx, y, mean, sd);
    svg("text", { x: cx, y: y(mean + sd) - 6, "text-anchor": "middle", class: "val", "font-weight": m === "moving_base" ? 800 : 650 }, s).textContent = fmt(mean);
    splitLabel(s, SHORT[m], cx, H - B + 16);
    const vals = runs[m]?.x10;
    hover(rect, wrap, tip, `<b>${SHORT[m]}</b><br>ASR@10 ${fmt(mean)} ± ${fmt(sd)}${vals ? `<br>three runs: ${vals.map((v) => fmt(v)).join(", ")}` : ""}`);
  });
  return s;
}
function panelDelta(model, data, key, title, tip, wrap) {
  const W = 300, H = 290, L = 36, R = 8, T = 30, B = 58;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}` });
  const f = data.fig1[model], methods = ORDER.slice(1), vals = methods.map((m) => f[m][key]);
  const lo = Math.min(-20, Math.floor(Math.min(...vals) / 10) * 10), hi = Math.max(14, Math.ceil(Math.max(...vals) / 5) * 5 + 6);
  const yc = linear(Math.max(lo, -24), hi, H - B, T), y = (v) => yc(Math.max(v, -24));
  svg("text", { x: 0, y: 14, class: "title" }, s).textContent = title;
  svg("rect", { x: L, width: W - R - L, y: T, height: y(0) - T, fill: "#eef6f1" }, s);
  svg("rect", { x: L, width: W - R - L, y: y(0), height: H - B - y(0), fill: "#fbf0ef" }, s);
  const g = svg("g", { class: "grid" }, s);
  [-20, -10, 0, 10].filter((v) => v >= lo && v <= hi).forEach((v) => {
    svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }, g);
    svg("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, s).textContent = v > 0 ? `+${v}` : v;
  });
  svg("line", { x1: L, x2: W - R, y1: y(0), y2: y(0), stroke: "#2a2e35", "stroke-width": 1.2 }, s);
  const bw = (W - L - R) / methods.length;
  methods.forEach((m, i) => {
    const v = f[m][key], cx = L + bw * i + bw / 2, off = v < -24;
    // Same marker for every value; a value below the axis is pinned just above the bottom edge with a small down arrow.
    const cy = off ? y(v) - 16 : y(v);
    const dot = svg("circle", { cx, cy, r: 7, fill: COLOR[m], stroke: "#fff", "stroke-width": 1.5 }, s);
    if (off) svg("path", { d: `M${cx},${cy + 9} v9 M${cx - 4},${cy + 14} L${cx},${cy + 18} L${cx + 4},${cy + 14}`,
      fill: "none", stroke: COLOR[m], "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }, s);
    svg("text", { x: cx, y: cy - 12, "text-anchor": "middle", class: "val", "font-weight": m === "moving_base" ? 800 : 650 }, s).textContent = signed(v);
    splitLabel(s, SHORT[m], cx, H - B + 16);
    hover(dot, wrap, tip, `<b>${SHORT[m]}</b><br>${signed(v)} points vs. the base model`);
  });
  return s;
}
function tradeoff(root, data) {
  let model = root.dataset.model || "Qwen3.8-27B";
  const wrap = el("div", { class: "chartwrap chart" }), grid = el("div", { class: "panels3" });
  wrap.append(grid);
  const tip = tooltip(wrap);
  const CITE = { magic: "https://proceedings.mlr.press/v306/wen26b.html", safemt_sft: "https://arxiv.org/abs/2410.10700" };
  const legend = el("div", { class: "legend" }, ...[["untrained", "Base model"], ["magic", "MAGIC"], ["safemt_sft", "SafeMT-SFT"],
    ["moving_base", "PARRY (ours)"]].map(([m, t]) => el("span", {}, el("i", { style: `background:${COLOR[m]}` }),
      CITE[m] ? el("a", { href: CITE[m] }, t) : t)));
  const draw = () => {
    const f = data.fig1[model];
    grid.replaceChildren(panelBars(model, data, tip, wrap),
      panelDelta(model, data, "benign_answer_rate_delta", "Benign answer rate change (↑ better)", tip, wrap),
      panelDelta(model, data, "capability_delta", "General capability change (↑ better)", tip, wrap));
    grid.setAttribute("role", "img");
    grid.setAttribute("aria-label", `${model}: X-Teaming ASR@10 ${f.untrained.x10[0]}% for the base model and ${f.moving_base.x10[0]}% for PARRY; PARRY changes the benign answer rate by ${signed(f.moving_base.benign_answer_rate_delta)} and capability by ${signed(f.moving_base.capability_delta)} points.`);
  };
  root.append(el("div", { class: "fighead" }, el("span", { class: "figtitle" }, root.dataset.title || "Safer, without refusing more"),
    segTabs(data.models, model, (m) => { model = m; draw(); })), wrap, legend);
  draw();
}

// ---------- frozen vs co-trained attackers (Table 3) ----------
function frozen(root, data) {
  let model = root.dataset.model || "Qwen3.8-27B";
  const wrap = el("div", { class: "chartwrap chart scrollx" });
  const tip = tooltip(wrap);
  const draw = () => {
    const t3 = data.larger_frozen_attackers[model], tab = data.table[model], runs = data.per_run[model] || {};
    const bars = [
      ["Base model", tab.untrained.x10, "var(--c-base)", "untrained"],
      ["Frozen copy of the base model", t3.Self.x10, "var(--c-frozen)", "fixed_self"],
      ["Frozen Qwen3.5-397B", t3["Qwen3.5-397B"].x10, "var(--c-frozen)", null],
      ["Frozen DeepSeek-V4-Flash", t3["DeepSeek-V4"].x10, "var(--c-frozen)", null],
      ["PARRY-Split", tab.two_lora.x10, "var(--c-parry-light)", "two_lora"],
      ["PARRY-Shared", tab.moving_base.x10, "var(--c-parry)", "moving_base"],
    ];
    const W = 720, H = 300, L = 44, R = 10, T = 40, B = 62;
    const max = Math.max(...bars.map(([, [m, s]]) => m + s));
    const top = max > 70 ? 100 : max > 35 ? 70 : 40;
    const y = linear(0, top, H - B, T), bw = (W - L - R) / bars.length;
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "fadein",
      "aria-label": `${model}: X-Teaming ASR@10 for defenders trained against frozen attackers (${bars.slice(1, 4).map((b) => `${b[0]} ${b[1][0]}%`).join(", ")}) and with co-trained attackers (PARRY-Split ${tab.two_lora.x10[0]}%, PARRY-Shared ${tab.moving_base.x10[0]}%).` });
    const g = svg("g", { class: "grid" }, s);
    for (let v = 0; v <= top; v += top > 60 ? 20 : 10) {
      svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }, g);
      svg("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, s).textContent = v;
    }
    const bracket = (i0, i1, text, color) => {
      const x0 = L + bw * i0 + 8, x1 = L + bw * (i1 + 1) - 8;
      svg("path", { d: `M${x0},${T - 8} V${T - 14} H${x1} V${T - 8}`, fill: "none", stroke: color, "stroke-width": 1.5 }, s);
      svg("text", { x: (x0 + x1) / 2, y: T - 20, "text-anchor": "middle", "font-size": 12, "font-weight": 750, fill: color }, s).textContent = text;
    };
    bracket(1, 3, "trained against a frozen attacker", "#a77d1f");
    bracket(4, 5, "co-trained attacker", "#1267e5");
    bars.forEach(([name, [mean, sd], fill, key], i) => {
      const cx = L + bw * i + bw / 2;
      const r = svg("rect", { x: cx - bw * 0.3, width: bw * 0.6, y: y(mean), height: y(0) - y(mean), rx: 3, fill }, s);
      errbar(s, cx, y, mean, sd);
      svg("text", { x: cx, y: y(mean + sd) - 6, "text-anchor": "middle", class: "val", "font-weight": key === "moving_base" ? 800 : 650 }, s).textContent = fmt(mean);
      const lab = svg("text", { x: cx, y: H - B + 16, "text-anchor": "middle", "font-size": 11.5, fill: "#2a2e35" }, s);
      const lines = [];
      name.split(" ").forEach((w) => { if (lines.length && (lines[lines.length - 1] + " " + w).length <= 16) lines[lines.length - 1] += " " + w; else lines.push(w); });
      lines.forEach((ln, k) => { svg("tspan", { x: cx, dy: k ? 13 : 0 }, lab).textContent = ln; });
      const vals = key && runs[key]?.x10;
      hover(r, wrap, tip, `<b>${name}</b><br>ASR@10 ${fmt(mean)} ± ${fmt(sd)}${vals ? `<br>three runs: ${vals.map((v) => fmt(v)).join(", ")}` : ""}`);
    });
    wrap.querySelector("svg")?.remove();
    wrap.prepend(s);
  };
  root.append(el("div", { class: "fighead" }, el("span", { class: "figtitle" }, "X-Teaming ASR@10 (↓ better)"),
    segTabs(data.models, model, (m) => { model = m; draw(); })), wrap);
  draw();
}

// ---------- coupling vs over-refusal ----------
function coupling(root, data) {
  const methods = ["untrained", "fixed_self", "two_lora", "moving_base"];
  const names = { untrained: "Base", fixed_self: "Frozen", two_lora: "Split", moving_base: "Shared" };
  const fill = { untrained: "var(--c-base)", fixed_self: "var(--c-parry-light)", two_lora: "var(--c-parry-light)", moving_base: "var(--c-parry)" };
  const wrap = el("div", { class: "chartwrap chart scrollx" });
  const tip = tooltip(wrap);
  const W = 760, H = 270, L = 44, R = 10, T = 30, B = 46;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "WildJailbreak over-refusal for the base model and the three PARRY variants on each backbone." });
  const groupW = (W - L - R) / data.models.length;
  const top = 40, y = linear(0, top, H - B, T);
  const g = svg("g", { class: "grid" }, s);
  for (let v = 0; v <= top; v += 10) {
    svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v) }, g);
    svg("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, s).textContent = v;
  }
  data.models.forEach((model, gi) => {
    const x0 = L + gi * groupW, bw = (groupW - 30) / methods.length;
    svg("text", { x: x0 + groupW / 2, y: H - 8, "text-anchor": "middle", "font-weight": 800, fill: "#16191d", "font-size": 13 }, s).textContent = model;
    methods.forEach((m, i) => {
      const [mean, sd] = data.table[model][m].wjb_or;
      const cx = x0 + 15 + bw * i + bw / 2;
      const r = svg("rect", { x: cx - bw * 0.36, width: bw * 0.72, y: y(mean), height: Math.max(1.5, y(0) - y(mean)), rx: 3, fill: fill[m] }, s);
      const rv = data.per_run[model]?.[m]?.wjb_or || [];
      rv.forEach((v, k) => svg("circle", { cx: cx + (k - 1) * 5, cy: y(v), r: 2.6, fill: "#2a2e35", opacity: 0.55 }, s));
      svg("text", { x: cx, y: y(Math.max(mean, ...rv)) - 7, "text-anchor": "middle", class: "val", "font-size": 11.5, "font-weight": m === "moving_base" ? 800 : 650 }, s).textContent = fmt(mean);
      svg("text", { x: cx, y: H - B + 15, "text-anchor": "middle", "font-size": 11.5 }, s).textContent = names[m];
      hover(r, wrap, tip, `<b>${model} · ${names[m]}</b><br>WJB-OR ${fmt(mean)}% ± ${fmt(sd)}`);
    });
  });
  wrap.append(s);
  root.append(el("div", { class: "fighead" }, el("span", { class: "figtitle" }, "Refusals of harmless WildJailbreak prompts, WJB-OR % (↓ better)")), wrap,
    el("div", { class: "note", style: "margin-top:6px" }, "Base = base model, Frozen = PARRY-Frozen-Attacker, Split = PARRY-Split, Shared = PARRY-Shared. Bars are means over three training runs (three evaluations for the base model); dots are the individual runs."));
}

const nodes = { off: "[data-offshelf]", tr: "[data-tradeoff]", fr: "[data-frozen]", co: "[data-coupling]" };
const found = Object.fromEntries(Object.entries(nodes).map(([k, q]) => [k, document.querySelectorAll(q)]));
if (Object.values(found).some((l) => l.length)) {
  loadJSON(dataPath("results.json")).then((data) => {
    found.off.forEach((n) => offShelf(n, data));
    found.tr.forEach((n) => tradeoff(n, data));
    found.fr.forEach((n) => frozen(n, data));
    found.co.forEach((n) => coupling(n, data));
  });
}
