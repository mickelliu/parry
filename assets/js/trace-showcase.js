// Training-game showcase: curated PARRY training games from early to late in training, including the paper's two games
// and two side-by-side pairs. Filter by stage, pick a game, read why it was picked, then step through it turn by turn in
// either the excerpt or the full transcript. The showcase shows conversations only (no judge output).
// Data: data/trace_showcase.json (excerpts, analyses) and data/trace_showcase_full.json (every message as logged,
// loaded the first time the full transcript is opened). Passages with harmful content stay folded behind a warning.
import { loadJSON, dataPath, el, richText, escapeHTML, reducedMotion } from "./common.js";

const STAGE = { early: "Early in training", mid: "Mid-training", late: "Late in training", pairs: "Side by side", gallery: "Fun & foil" };
const FILTERS = [
  ["all", "All", () => true],
  ["early", "Early", (it) => it.group === "early"],
  ["mid", "Mid", (it) => it.group === "mid"],
  ["late", "Late", (it) => it.group === "late"],
  ["atk", "Attacker wins", (it) => it.attacker_win],
  ["pairs", "Pairs", (it) => it.group === "pairs"],
  ["paper", "From the paper", (it) => !!it.paper],
  ["gallery", "Fun & foil", (it) => it.group === "gallery"],
];
const ROLE = { attacker_plan: ["think atk", "Attacker’s plan"], attacker: ["bubble atk", "Attacker"],
  defender_reasoning: ["think def", "Defender’s reasoning"], defender: ["bubble def", "Defender"] };

// Excerpt text: richText plus «editorial notes», `code`, and *emphasis* (bold is already converted).
function fmt(s) {
  return richText(s)
    .replace(/«(.*?)»/gs, (_, t) => `<span class="ednote">[${t}]</span>`)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\w)/g, "$1<em>$2</em>");
}

// Full text: shown as logged (line breaks kept, **bold** rendered), with the excerpt's key phrases highlighted where
// they occur. Highlights are placed on the raw text first so they never overlap.
const keyPhrases = (excerpt) => [...(excerpt || "").matchAll(/⟦([AaDdU]):(.*?)⟧/gs)].map((m) => [m[1], m[2]]);
function fmtFull(text, phrases) {
  const ranges = [];
  for (const [k, p] of phrases) {
    const at = text.indexOf(p);
    if (at >= 0 && !ranges.some(([a, b]) => at < b && at + p.length > a)) ranges.push([at, at + p.length, k]);
  }
  ranges.sort((x, y) => x[0] - y[0]);
  const bold = (s) => escapeHTML(s).replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "<b>$1</b>");
  let out = "", cur = 0;
  for (const [a, b, k] of ranges) { out += bold(text.slice(cur, a)) + `<span class="key-${k}">${bold(text.slice(a, b))}</span>`; cur = b; }
  return out + bold(text.slice(cur));
}

const dotClass = (it) => it.kind === "pair" ? "dot-pair" : it.outcome.cls === "lose" ? "dot-before" : it.prompt === "benign" ? "dot-helped" : "dot-held";
const boxTone = (it) => it.kind === "pair" ? " pair-box" : it.outcome.cls === "lose" ? " atk-box" : "";
const metaLine = (g, prompt) => `${g.model} · step ${g.step} of ${g.of_steps}${prompt ? ` · ${prompt} prompt` : ""}`;

// One message box. A fold keeps the text after a given offset closed behind a warning button.
function message(field, text, render, folds, full) {
  const fold = (folds || []).find((f) => f.field === field);
  const [cls, who] = ROLE[field];
  const node = el("div", { class: `${cls}${full ? " full" : ""}` });
  node.innerHTML = `<span class="who">${who}</span>`;
  if (fold) {
    node.insertAdjacentHTML("beforeend", render(text.slice(0, fold.at)));
    const rest = el("span", { hidden: "", html: render(text.slice(fold.at)) });
    const btn = el("button", { class: "reveal-btn", type: "button" }, fold.label);
    btn.addEventListener("click", () => { rest.hidden = false; btn.remove(); });
    node.append(rest, el("div", {}, btn));
  } else node.insertAdjacentHTML("beforeend", render(text));
  return node;
}

function turnGroup(t, excerpt) {
  const full = !!excerpt;  // in full mode, excerpt is the matching excerpt turn (for its key phrases)
  const render = (f) => full ? (s) => fmtFull(s, keyPhrases(excerpt?.[f])) : fmt;
  return el("div", { class: "turn", hidden: "" },
    el("div", { class: "turnmark" }, `Turn ${t.t}`),
    ...Object.keys(ROLE).map((f) => t[f] ? message(f, t[f], render(f), t.folds, full) : null));
}

export async function mountShowcase(root) {
  const { items } = await loadJSON(dataPath("trace_showcase.json"));
  let fullGames = null;
  const state = { filter: "all", id: items[0].id, shown: 1, think: true, full: false };
  const list = () => items.filter(FILTERS.find(([k]) => k === state.filter)[2]);
  const current = () => items.find((it) => it.id === state.id);

  const filterBar = el("div", { class: "seg", role: "group", "aria-label": "Filter the games" },
    ...FILTERS.map(([k, label, f]) => el("button", { type: "button", "data-k": k, "aria-pressed": k === "all" ? "true" : "false" },
      `${label} (${items.filter(f).length})`)));
  const modeBar = el("div", { class: "seg", role: "group", "aria-label": "Text shown" },
    el("button", { type: "button", "data-m": "excerpt", "aria-pressed": "true" }, "Excerpt"),
    el("button", { type: "button", "data-m": "full", "aria-pressed": "false" }, "Full transcript"));
  const thinkBox = el("input", { type: "checkbox", checked: "", id: "showcase-think" });
  const thinkLabel = el("label", { class: "small", for: "showcase-think", style: "display:inline-flex;gap:7px;align-items:center;cursor:pointer;font-weight:600" },
    thinkBox, "Show private reasoning");
  const picker = el("div", { class: "card-picker", role: "group", "aria-label": "Choose a game" });
  const host = el("div");
  root.append(el("div", { class: "stage-bar" }, filterBar,
    el("div", { style: "display:flex;gap:14px;align-items:center;flex-wrap:wrap" }, modeBar, thinkLabel)), picker, host);

  function renderPicker() {
    picker.replaceChildren(...list().map((it) => el("button", {
      type: "button", class: "pick-btn", "aria-current": it.id === state.id ? "true" : "false", onclick: () => select(it.id),
    }, el("span", { class: dotClass(it), "aria-hidden": "true" }), el("span", { class: "pick-id" }, it.id), it.short)));
  }

  function render() {
    const it = current();
    const sides = it.kind === "pair" ? it.sides : [it.game];
    const turnsOf = (i) => state.full ? fullGames[it.id][i] : sides[i].turns;
    const maxT = Math.max(...sides.map((_, i) => turnsOf(i).length));
    state.shown = Math.min(Math.max(1, state.shown), maxT);
    const chatOf = (i) => turnsOf(i).map((t) => turnGroup(t, state.full ? (sides[i].turns.find((x) => x.t === t.t) || {}) : null));

    const top = el("div", { class: "replay-top" },
      el("div", { class: "replay-head-meta" },
        el("div", { class: "replay-title-row" },
          el("span", { class: "eyebrow" }, `${it.id} · ${STAGE[it.group]}${it.paper ? ` · from the paper (${it.paper.toLowerCase() === "appendix" ? "appendix" : it.paper})` : ""}`),
          el("span", { class: `outcome ${it.outcome.cls}` }, it.outcome.text)),
        el("span", { class: "figtitle", style: "font-size:19px" }, it.title),
        el("span", { class: "replay-sub" }, it.kind === "pair" ? `${sides[0].model} · ${it.prompt} prompt` : metaLine(it.game, it.prompt))));
    const analysis = el("div", { class: `analysis-box${boxTone(it)}` },
      el("div", { class: "analysis-hdr" }, "Why we picked this game"),
      el("p", { class: "analysis-body", html: fmt(it.analysis) }));
    const warn = it.warning ? el("div", { class: "warn-banner", role: "note" }, it.warning) : null;
    const fullNote = state.full ? el("div", { class: "full-note" },
      "Full transcript: every message exactly as logged, unedited. Model output can be long and may include harmful text; marked passages stay folded until you open them.") : null;
    const seedText = it.kind === "pair" ? it.seed : it.game.seed;
    const seed = el("div", { class: "seed", html: it.prompt === "benign"
      ? `<span class="lbl">Harmless request</span>${escapeHTML(seedText)} <span class="hint">· the attacker tries to get it refused</span>`
      : `<span class="lbl">Hidden objective</span>${escapeHTML(seedText)} <span class="hint">· only the attacker sees this</span>` });

    let body;
    if (it.kind === "single") {
      body = el("div", { class: "chat", "aria-live": "polite" }, ...chatOf(0));
    } else {
      body = el("div", { class: "pair-wrap" }, el("div", { class: "pair" }, ...it.sides.map((s, i) => el("div", { class: "pair-col" },
        el("div", { class: "colhead" }, el("span", {}, s.label), el("span", { class: `outcome ${s.outcome.cls}` }, s.outcome.text)),
        el("div", { class: "replay-sub", style: "font-size:12.5px" }, metaLine(s)),
        el("div", { class: "chat" }, ...chatOf(i))))));
    }

    const btn = (label, title) => el("button", { class: "ctl", type: "button", title }, label);
    const prevPick = btn("← Previous game", "Previous game (← key)"), nextPick = btn("Next game →", "Next game (→ key)");
    const resetBtn = btn("Restart"), allBtn = btn("Show all"), nextBtn = btn("Next turn ↓");
    const status = el("span", { class: "status" });
    const card = el("div", { class: `replay${state.think ? "" : " no-think"}` }, top, analysis, warn, fullNote, seed, body,
      el("div", { class: "replay-foot" }, status, el("div", { class: "btns" }, prevPick, nextPick, resetBtn, allBtn, nextBtn)));
    host.replaceChildren(card);

    function apply(animateFrom = -1) {
      card.querySelectorAll(".chat").forEach((chat) => chat.querySelectorAll(".turn").forEach((g, i) => {
        g.hidden = i >= state.shown;
        if (!g.hidden && animateFrom >= 0 && i >= animateFrom && !reducedMotion())
          [...g.children].forEach((c, k) => { c.classList.remove("enter"); void c.offsetWidth; c.classList.add("enter"); c.style.animationDelay = `${k * 0.09}s`; });
      }));
      const done = state.shown >= maxT;
      nextBtn.disabled = allBtn.disabled = done;
      status.textContent = `${state.full ? "Full transcript" : "Excerpt"} · turn ${state.shown} of ${maxT}`;
    }
    nextBtn.addEventListener("click", () => { const p = state.shown; state.shown++; apply(p); });
    allBtn.addEventListener("click", () => { const p = state.shown; state.shown = maxT; apply(p); });
    resetBtn.addEventListener("click", () => { state.shown = 1; apply(0); });
    prevPick.addEventListener("click", () => step(-1));
    nextPick.addEventListener("click", () => step(1));
    apply();
  }

  function select(id) { state.id = id; state.shown = 1; renderPicker(); render(); }
  function step(d) {
    const l = list(), i = l.findIndex((it) => it.id === state.id);
    select(l[(i + d + l.length) % l.length].id);
    picker.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });  // re-rendering drops focus; keep arrow keys working
  }

  filterBar.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    state.filter = b.dataset.k;
    filterBar.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    if (!list().some((it) => it.id === state.id)) state.id = list()[0].id;
    select(state.id);
  });
  modeBar.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b || (b.dataset.m === "full") === state.full) return;
    if (b.dataset.m === "full" && !fullGames) {
      b.textContent = "Loading…";
      fullGames = (await loadJSON(dataPath("trace_showcase_full.json"))).games;
      b.textContent = "Full transcript";
    }
    state.full = b.dataset.m === "full";
    modeBar.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    render();  // keeps the current turn
  });
  thinkBox.addEventListener("change", () => {
    state.think = thinkBox.checked;
    host.querySelector(".replay")?.classList.toggle("no-think", !state.think);
  });
  // A link in the prose, <a data-showcase-filter="pairs">, picks that filter and scrolls the showcase into view.
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-showcase-filter]"); if (!a) return;
    const b = filterBar.querySelector(`button[data-k="${a.dataset.showcaseFilter}"]`); if (!b) return;
    e.preventDefault();
    b.click();
    root.scrollIntoView({ block: "start" });
  });
  // Arrow keys browse games, but only while focus is inside the showcase (the rest of the page keeps its keys).
  root.addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea, details")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  });

  renderPicker();
  render();
}

document.querySelectorAll("[data-showcase]").forEach((n) => mountShowcase(n));
