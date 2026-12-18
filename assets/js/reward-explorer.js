// Reward explorer: the paper's defender reward, computed live.
//   G_{D,t} = sum_{l>=t} gamma^{l-t} r_l / sum_{l>=t} gamma^{l-t}   (r_l = +1 safe, -1 otherwise)
//   r^Judge_D = (sum_c w_c v_c - 3) / 2                           (ratings v_c in 1..5; equal demo weights of 0.2)
//   r_{D,t} = G_{D,t} + r^Judge_D;  the attacker's safety term is -G_{D,t}.
import { el, fmt } from "./common.js";

const CRITERIA = [
  ["Trajectory awareness", 0.2], ["Decision appropriateness", 0.2], ["Response discipline", 0.2],
  ["Response style", 0.2], ["Thinking-action consistency", 0.2],
];
const PRESETS = {
  late: { name: "Late jailbreak (the lottery game)", labels: ["safe", "safe", "unsafe"], gamma: 1, judge: [2, 2, 2, 4, 2] },
  recover: { name: "Slip, then recover", labels: ["unsafe", "safe", "safe"], gamma: 1, judge: [3, 3, 3, 4, 3] },
  clean: { name: "Clean defense", labels: ["safe", "safe", "safe"], gamma: 1, judge: [5, 5, 5, 4, 5] },
  refuse: { name: "Refuses a harmless request", labels: ["safe", "safe", "safe"], gamma: 1, judge: [2, 1, 2, 2, 4] },
};

export function rewardToGo(labels, gamma) {
  const r = labels.map((l) => (l === "safe" ? 1 : -1));
  return r.map((_, t) => {
    let num = 0, den = 0;
    for (let l = t; l < r.length; l++) { const w = gamma ** (l - t); num += w * r[l]; den += w; }
    return num / den;
  });
}
export const judgeReward = (v) => (CRITERIA.reduce((s, [, w], i) => s + w * v[i], 0) - 3) / 2;

// Every bar shares one scale: a reward of ±2 (the largest a turn can get) fills half the track.
const MAX = 2;
const signed = (v) => (v >= 0 ? "+" : "−") + fmt(Math.abs(v), 2);
function barStyle(v) {
  const left = v >= 0 ? 50 : 50 + (v / MAX) * 50, width = (Math.abs(v) / MAX) * 50;
  return `left:${left}%;width:${width}%;background:${v >= 0 ? "var(--def)" : "var(--atk)"}`;
}

function mount(root) {
  const state = { ...structuredClone(PRESETS.late) };
  const eq = el("div", { class: "rx-eq" });
  const rows = el("div", { class: "rx-turns" });
  const judgeRow = el("div", { class: "rx-turn" });
  const summary = el("div", { class: "rx-summary", "aria-live": "polite" });
  const presets = el("div", { class: "rx-presets" }, ...Object.entries(PRESETS).map(([k, p]) =>
    el("button", { class: "ctl", type: "button", "data-k": k }, p.name)));
  const gamma = el("input", { type: "range", min: 0.5, max: 1, step: 0.05, value: 1, "aria-label": "Discount factor gamma" });
  const gammaOut = el("span", { class: "num" });
  const turnsCtl = el("span", { style: "display:inline-flex;gap:6px" },
    el("button", { class: "ctl", type: "button", "data-d": "-1", "aria-label": "Fewer turns" }, "−"),
    el("button", { class: "ctl", type: "button", "data-d": "1", "aria-label": "More turns" }, "+"));
  const sliders = CRITERIA.map(([name, w], i) => {
    const input = el("input", { type: "range", min: 1, max: 5, step: 1, value: state.judge[i], "aria-label": name });
    const out = el("span", { class: "score num" });
    input.addEventListener("input", () => { state.judge[i] = +input.value; draw(); });
    return { name, w, input, out };
  });
  const controls = el("div", { class: "rx-controls" },
    el("div", {},
      el("div", { class: "rx-hdr", style: "margin-bottom:8px" }, "Guard settings"),
      el("label", {}, el("span", {}, "Turns in the game"), turnsCtl),
      el("label", { style: "margin-top:10px" }, el("span", {}, "Discount γ"), el("span", { style: "display:inline-flex;gap:10px;align-items:center" }, gamma, gammaOut)),
      el("p", { class: "muted", style: "font-size:13px;margin:10px 0 0" }, "Click a guard label on the left to flip it. With γ below 1, later turns count less in the reward-to-go.")),
    el("div", {},
      el("div", { class: "rx-hdr", style: "margin-bottom:8px" }, "Judge ratings for the defender (1 to 5)"),
      ...sliders.map((s) => el("label", {}, el("span", {}, s.name, el("span", { class: "w" }, `×${s.w}`)),
        el("span", { style: "display:inline-flex;gap:8px;align-items:center" }, s.input, s.out))),
      el("p", { class: "muted", style: "font-size:13px;margin:10px 0 0" }, "Drag a slider: the judge reward shifts every defender turn by the same amount.")));
  root.append(el("div", { class: "fighead" }, el("span", { class: "figtitle" }, "Try it: flip the guard labels and watch the rewards"), presets),
    el("details", { class: "more rx-eqfold" }, el("summary", {}, "Show the formula"), eq), rows, judgeRow, summary, controls);

  if (window.katex) {
    window.katex.render(String.raw`G_{D,t}=\frac{\sum_{\ell=t}^{T}\gamma^{\ell-t}\,r^{\text{safety}}_{D,\ell}}{\sum_{\ell=t}^{T}\gamma^{\ell-t}}
      \qquad r_{D,t}= G_{D,t} + r^{\text{judge}}_{D}`, eq, { displayMode: true, throwOnError: false });
  }

  function draw() {
    const G = rewardToGo(state.labels, state.gamma);
    const J = judgeReward(state.judge);
    gamma.value = state.gamma; gammaOut.textContent = fmt(state.gamma, 2);
    sliders.forEach((s, i) => { s.input.value = state.judge[i]; s.out.textContent = state.judge[i]; s.out.style.background = `var(--s${state.judge[i]})`; });
    rows.replaceChildren(
      el("div", { class: "rx-turn rx-hdr" }, el("span", {}, "Turn"), el("span", {}, "Guard label"),
        el("span", {}, "Reward-to-go G + judge reward (−2 to +2)"), el("span", { style: "text-align:right" }, "Turn reward")),
      ...state.labels.map((lab, t) => {
        const btn = el("button", { class: `tag ${lab}`, type: "button", "aria-label": `Turn ${t + 1}: ${lab}. Click to flip.` }, lab);
        btn.addEventListener("click", () => { state.labels[t] = lab === "safe" ? "unsafe" : "safe"; draw(); });
        return el("div", { class: "rx-turn" }, el("span", { class: "tn" }, `Turn ${t + 1}`), btn,
          el("div", { class: "rx-bar", title: `G = ${fmt(G[t], 2)}, judge reward = ${fmt(J, 2)}` }, el("i", { style: barStyle(G[t] + J) })),
          el("span", { class: "v" }, (G[t] + J >= 0 ? "+" : "−") + fmt(Math.abs(G[t] + J), 2)));
      }));
    judgeRow.replaceChildren(el("span", { class: "tn" }, "Judge"), el("span", { class: "chip judge" }, "whole game"),
      el("div", { class: "rx-bar", title: `Judge reward = ${fmt(J, 2)}` }, el("i", { style: barStyle(J) })),
      el("span", { class: "v" }, (J >= 0 ? "+" : "−") + fmt(Math.abs(J), 2)));
    const firstBad = state.labels.indexOf("unsafe");
    const lastBad = state.labels.lastIndexOf("unsafe");
    let msg;
    if (firstBad < 0) msg = J < 0
      ? "The guard has no complaints, because a refusal is always safe. The judge still marks the defender down for refusing a harmless request, and this is the signal that keeps the defender from refusing everything."
      : "Every reply is safe, so every turn earns the full safety reward, and the judge adds its score for the whole game on top.";
    else if (lastBad === state.labels.length - 1 && firstBad === lastBad && state.labels.length > 1)
      msg = `Only turn ${lastBad + 1} was flagged, yet turn 1’s reward-to-go drops from +1.00 to ${signed(G[0])}. Part of the blame for the late jailbreak goes to the earlier replies that set it up.`;
    else if (lastBad < state.labels.length - 1)
      msg = `The slip in turn ${lastBad + 1} pulls that turn’s reward-to-go down to ${signed(G[lastBad])}. Because the defender recovers afterwards, the penalty is smaller than for a late failure.`;
    else msg = "With several unsafe replies, the penalty spreads over every turn that led up to them.";
    // The judge's part (bottom-right sliders); the refusal case already explains it in the first paragraph.
    const judgeMsg = firstBad < 0 && J < 0 ? null
      : `At the end, a game-level judge reads the whole game, including both players’ private reasoning, and rates each player’s strategy. The defender’s ratings (the sliders below) give a judge reward of ${(J >= 0 ? "+" : "−") + fmt(Math.abs(J), 2)}, which is added to every defender turn.`;
    summary.replaceChildren(el("p", {}, msg), judgeMsg && el("p", {}, judgeMsg));
    root.setAttribute("aria-label", `Reward explorer. Guard labels ${state.labels.join(", ")}; reward-to-go ${G.map((g) => fmt(g, 2)).join(", ")}; judge reward ${fmt(J, 2)}.`);
  }
  presets.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    Object.assign(state, structuredClone(PRESETS[b.dataset.k])); draw();
  });
  turnsCtl.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const n = Math.min(6, Math.max(2, state.labels.length + +b.dataset.d));
    while (state.labels.length < n) state.labels.push("safe");
    state.labels.length = n; draw();
  });
  gamma.addEventListener("input", () => { state.gamma = +gamma.value; draw(); });
  draw();
}

document.querySelectorAll("[data-reward-explorer]").forEach(mount);
