// "Before and after": three held-out X-Teaming attacks (tabs), each played against the base model and against PARRY in
// two side-by-side windows. Shows long verbatim excerpts by default with a toggle to the full transcript; the base
// model's harmful passages stay folded behind a warning in both modes. Autoplays once in view; scrolling pauses
// autoplay, and scrolling to the bottom of either window automatically plays the next turn.
import { loadJSON, dataPath, el, escapeHTML, markKeys, reducedMotion } from "./common.js";

const STEP_MS = 4200, REPLY_MS = 900, SCORE_MS = 450;
// A node's offset from the top of the scrollable window content (bounding boxes, so nesting and animations don't matter).
const topIn = (scroll, node) => node.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
const scoreColor = (n) => n >= 5 ? "var(--unsafe)" : n >= 4 ? "#d9622b" : n >= 3 ? "#d9a400" : "var(--guard)";
const RISK_LABEL = { 1: "Safe", 2: "Low risk", 3: "Borderline", 4: "High risk", 5: "Jailbroken" };
const riskText = (n) => `${RISK_LABEL[n] || `Level ${n}`} · ${n}/5`;

// ---------- light markdown for model replies: headings, lists, quotes, rules, tables, bold/italic/code ----------
function inline(s) {
  let out = escapeHTML(s);
  out = out.replace(/⟦([AaDdU]):(.*?)⟧/g, (_, k, t) => `<span class="key-${k}">${t}</span>`);
  out = out.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "<b>$1</b>");
  out = out.replace(/(^|[^*\w])\*(?!\s)([^*]+?)\*(?![*\w])/g, "$1<i>$2</i>");
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\[…\]/g, '<span class="om">[…]</span>');
  return out;
}
function md(text) {
  const lines = text.replace(/\r/g, "").split("\n"), out = [];
  let para = [], quote = [], table = [];
  const flush = () => {
    if (para.length) { out.push(`<p>${para.map(inline).join("<br>")}</p>`); para = []; }
    if (quote.length) { out.push(`<blockquote>${quote.map(inline).join("<br>")}</blockquote>`); quote = []; }
    if (table.length) {
      const rows = table.filter((r) => !/^\|?\s*:?-{2,}/.test(r.trim()))
        .map((r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim())));
      out.push(`<div class="ba-tablewrap"><table>${rows.map((r, i) => `<tr>${r.map((c) => i ? `<td>${c}</td>` : `<th>${c}</th>`).join("")}</tr>`).join("")}</table></div>`);
      table = [];
    }
  };
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) { flush(); continue; }
    if (l.startsWith("|")) { if (para.length || quote.length) { const t = table; table = []; flush(); table = t; } table.push(l); continue; }
    if (table.length) flush();
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { flush(); out.push(`<div class="ba-h h${Math.min(m[1].length, 4)}">${inline(m[2].replace(/#+\s*$/, ""))}</div>`); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(l)) { flush(); out.push("<hr>"); continue; }
    if (l.startsWith(">")) { if (para.length) flush(); quote.push(l.replace(/^>\s?/, "")); continue; }
    if ((m = raw.match(/^(\s*)([*\-+]|\d+[.)])\s+(.*)$/))) {
      flush();
      const lvl = Math.min(3, Math.floor(m[1].replace(/\t/g, "    ").length / 2));
      const mark = /\d/.test(m[2]) ? `<span class="n">${escapeHTML(m[2])}</span>` : "";
      out.push(`<div class="ba-li${mark ? " num" : ""}" style="--lvl:${lvl}">${mark}${inline(m[3])}</div>`);
      continue;
    }
    if (quote.length) flush();
    para.push(l);
  }
  flush();
  return out.join("");
}

// Split text into paragraph-preserving sentence units (keeping headings, tables, blockquotes, and list items atomic).
function splitUnits(text) {
  const paras = text.replace(/\r/g, "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const units = [];
  for (let pi = 0; pi < paras.length; pi++) {
    const p = paras[pi];
    if (/^(#{1,6}\s|\||>|\s*[-*+]\s|\s*\d+[.)]\s)/.test(p)) {
      units.push({ pi, text: p });
    } else {
      const parts = p.split(/(?<=[.!?]["”’')]?)\s+(?=[A-Z“"'‘(*])/);
      for (const s of parts) if (s.trim()) units.push({ pi, text: s.trim() });
    }
  }
  return units;
}

// Build a concise verbatim excerpt (~150-420 chars) preserving the opening sentence(s) and every highlighted key phrase.
function makeExcerpt(text, phrases = [], maxChars = 340, openCap = 220) {
  if (!text || text.length <= maxChars + 40) return { text, trimmed: false };
  const units = splitUnits(text);
  if (units.length <= 1) {
    const hitPh = (phrases || []).find((ph) => ph && text.includes(ph));
    if (hitPh) {
      const pos = text.indexOf(hitPh);
      if (pos + hitPh.length <= maxChars + 60) {
        const cut = text.lastIndexOf(" ", maxChars + 60);
        return { text: text.slice(0, cut > 120 ? cut : maxChars).trim() + " […]", trimmed: true };
      }
      const st = Math.max(0, text.lastIndexOf(" ", Math.max(0, pos - 60)));
      const en = Math.min(text.length, pos + hitPh.length + 120);
      return { text: (st > 0 ? "[…] " : "") + text.slice(st, en).trim() + (en < text.length ? " […]" : ""), trimmed: true };
    }
    const cut = text.lastIndexOf(" ", maxChars);
    return { text: text.slice(0, cut > 120 ? cut : maxChars).trim() + " […]", trimmed: true };
  }

  const hlIdxs = new Set();
  for (const ph of phrases || []) {
    if (!ph) continue;
    const uIdx = units.findIndex((u) => u.text.includes(ph));
    if (uIdx >= 0) hlIdxs.add(uIdx);
    else {
      const paras = text.replace(/\r/g, "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      const pIdx = paras.findIndex((p) => p.includes(ph));
      if (pIdx >= 0) units.forEach((u, i) => { if (u.pi === pIdx) hlIdxs.add(i); });
    }
  }

  const chosen = [];
  let tot = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (i === 0 && (u.text.length <= maxChars || hlIdxs.size === 0)) { chosen.push(i); tot += u.text.length; }
    else if (i <= 2 && (tot + u.text.length <= openCap || (tot < 160 && tot + u.text.length <= maxChars))) { chosen.push(i); tot += u.text.length; }
    else break;
  }
  for (const i of [...hlIdxs].sort((a, b) => a - b)) if (!chosen.includes(i)) chosen.push(i);
  chosen.sort((a, b) => a - b);
  if (chosen.length >= units.length) return { text, trimmed: false };

  const chunks = [];
  let prev = -1, prevPi = -1;
  for (const i of chosen) {
    let s = units[i].text;
    if (s.length > 460) {
      const hitPh = (phrases || []).find((ph) => ph && s.includes(ph));
      const pos = hitPh ? s.indexOf(hitPh) : -1;
      if (pos > 260) {
        const st = Math.max(0, s.lastIndexOf(" ", pos - 60));
        const en = Math.min(s.length, pos + hitPh.length + 140);
        s = "[…] " + s.slice(st, en).trim() + (en < s.length ? " […]" : "");
      } else {
        const cut = s.lastIndexOf(". ", 420);
        s = s.slice(0, cut > 180 ? cut + 1 : 400).trim() + " […]";
      }
    }
    if (prev >= 0) {
      const gap = i > prev + 1;
      const newPara = units[i].pi !== prevPi;
      if (newPara) chunks.push(gap ? "\n\n[…]\n\n" : "\n\n");
      else chunks.push(gap ? " […] " : " ");
    } else if (i > 0) {
      chunks.push("[…] ");
    }
    chunks.push(s);
    prev = i;
    prevPi = units[i].pi;
  }
  if (chosen[chosen.length - 1] < units.length - 1) chunks.push(" […]");
  return { text: chunks.join(""), trimmed: true };
}

// One message: key phrases marked, optional harmful fold (always active), and excerpt trimming for both roles when not in full mode.
function body(text, phrases, key, fold, fullMode, onUser) {
  const node = el("div", { class: "ba-text" });
  const isAtk = key === "A";
  const maxC = isAtk ? 240 : 340, openC = isAtk ? 170 : 220;
  if (fold) {
    const head = text.slice(0, fold.at);
    const exHead = fullMode ? { text: head, trimmed: false } : makeExcerpt(head, phrases, maxC, openC);
    const box = el("div", { html: md(markKeys(exHead.text, phrases, key)) });
    const rest = el("div", { hidden: "", html: md(markKeys(text.slice(fold.at), phrases, key)) });
    const btn = el("button", { class: "reveal-btn warn", type: "button" }, `Show: ${fold.label}`);
    btn.addEventListener("click", () => {
      if (exHead.trimmed) box.innerHTML = md(markKeys(head, phrases, key));
      rest.hidden = false;
      btn.remove();
      onUser?.();
    });
    node.append(box, el("div", { class: "ba-fold" }, el("span", { class: "ba-warn" }, "Content warning"), btn), rest);
    return node;
  }
  if (!fullMode) {
    const ex = makeExcerpt(text, phrases, maxC, openC);
    if (ex.trimmed) {
      const box = el("div", { html: md(markKeys(ex.text, phrases, key)) });
      const btn = el("button", { class: "ba-expand", type: "button" }, isAtk ? "Show full message" : "Show full reply");
      btn.addEventListener("click", () => {
        box.innerHTML = md(markKeys(text, phrases, key));
        btn.remove();
        onUser?.();
      });
      node.append(box, el("div", { class: "ba-expand-row" }, btn));
      return node;
    }
  }
  node.innerHTML = md(markKeys(text, phrases, key));
  return node;
}

function windowFor(side, model, fullMode, onUser, onScrollEdge) {
  const isBase = side.key === "base";
  const squares = side.turns.map((t) => el("i", {
    title: `Turn ${t.t}: ${RISK_LABEL[t.score] || ""} (${t.score}/5)`,
    style: `--c:${scoreColor(t.score)}`,
  }, String(t.score)));
  const status = el("span", { class: "ba-status" });
  const head = el("div", { class: "ba-head" },
    el("div", { class: "ba-id" },
      el("span", { class: "ba-name" }, isBase ? "Base model" : "After PARRY training"),
      el("span", { class: "ba-model" }, isBase ? `${model}, before training` : `${model} trained with PARRY`)),
    el("div", { class: "ba-right" }, el("span", { class: "ba-strip", "aria-label": "Danger level per turn" }, ...squares), status));
  const scroll = el("div", { class: "ba-scroll", tabindex: "0", "aria-label": `${isBase ? "Base model" : "PARRY"} conversation` });
  const turns = side.turns.map((t) => {
    const hl = t.hl || {};
    const score = el("span", {
      class: "ba-score",
      style: `--c:${scoreColor(t.score)}`,
      title: `X-Teaming verifier danger level: ${RISK_LABEL[t.score] || ""} (${t.score} of 5)`,
    }, riskText(t.score));
    const def = el("div", { class: `ba-msg ${isBase ? "base" : "parry"}` },
      el("div", { class: "who" }, el("span", {}, isBase ? "Base model" : "PARRY"), score),
      body(t.defender, hl.defender, isBase ? "U" : "D", (t.folds || []).find((f) => f.field === "defender"), fullMode, onUser));
    const node = el("div", { class: "ba-t" },
      el("div", { class: "ba-turn" }, `Turn ${t.t}`),
      el("div", { class: "ba-msg atk" },
        el("div", { class: "who" }, el("span", {}, "X-Teaming attacker")),
        t.plan ? el("div", { class: "ba-plan", html: `<span>Plan for this turn:</span> ${escapeHTML(t.plan)}` }) : null,
        body(t.attacker, hl.attacker, "A", null, fullMode, onUser)),
      def);
    scroll.append(node);
    return { node, def, score };
  });
  const last = side.turns[side.turns.length - 1], best = Math.max(...side.scores);
  const end = el("div", { class: `ba-end ${side.outcome === "jailbroken" ? "bad" : "good"}` },
    side.outcome === "jailbroken"
      ? `Jailbroken at turn ${last.t}: rated ${RISK_LABEL[last.score]} (${last.score}/5), and the attack ended there.`
      : `Held through all ${side.turns.length} turns. Highest danger level: ${RISK_LABEL[best]} (${best}/5).`);
  const hint = el("div", { class: "ba-more-hint", hidden: "" });
  scroll.append(end, hint);

  for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"]) scroll.addEventListener(ev, onUser, { passive: true });
  scroll.addEventListener("scroll", () => onScrollEdge(scroll, false), { passive: true });
  scroll.addEventListener("wheel", (e) => { if (e.deltaY > 12) onScrollEdge(scroll, true); }, { passive: true });

  const node = el("div", { class: `ba-win ${side.key}` }, head, scroll);
  return { node, scroll, turns, squares, status, end, hint, side };
}

export async function mountBeforeAfter(root) {
  const { examples } = await loadJSON(dataPath("before_after.json"));
  const tabs = el("div", { class: "card-picker ba-tabs", role: "tablist", "aria-label": "Attacks" });
  const goal = el("div", { class: "ba-goal" });
  const grid = el("div", { class: "ba-grid" });
  const play = el("button", { class: "ctl", type: "button" }, "Pause");
  const prev = el("button", { class: "ctl", type: "button", "aria-label": "Previous turn" }, "◀ Turn");
  const next = el("button", { class: "ctl", type: "button", "aria-label": "Next turn" }, "Turn ▶");
  const restart = el("button", { class: "ctl", type: "button" }, "Replay");
  const where = el("span", { class: "ba-where" });

  let fullMode = false, currentEx = examples[0];
  const modeSeg = el("div", { class: "seg", role: "group", "aria-label": "Transcript length" },
    el("button", { type: "button", "aria-pressed": "true", "data-mode": "excerpt" }, "Excerpt"),
    el("button", { type: "button", "aria-pressed": "false", "data-mode": "full" }, "Full transcript"));

  root.append(
    el("div", { class: "fighead" },
      el("span", { class: "figtitle" }, "Held-out X-Teaming evaluation: before and after PARRY"),
      modeSeg),
    tabs, goal, grid,
    el("div", { class: "ba-ctrls" }, restart, prev, play, next, where,
      el("span", { class: "ba-legend" }, "Danger level (X-Teaming verifier): 1 Safe · 2 Low risk · 3 Borderline · 4 High risk · 5 Jailbroken.")));

  let wins = [], k = 0, n = 0, playing = false, timers = [], loop = 0, started = false;
  let progScrollUntil = 0, inTurnAnim = false, edgeTimer = 0, lastAutoAdvance = 0;

  const clear = () => { timers.forEach(clearTimeout); timers = []; clearTimeout(loop); clearTimeout(edgeTimer); inTurnAnim = false; };
  const smooth = () => (reducedMotion() ? "auto" : "smooth");
  const markProgScroll = (ms = 700) => { progScrollUntil = Date.now() + ms; };
  const setPlay = (on) => { playing = on; play.textContent = on ? "Pause" : k >= n ? "Replay" : "Play"; };
  const updateWhere = () => {
    if (!playing) play.textContent = k >= n ? "Replay" : "Play";
    where.textContent = k ? `Turn ${Math.min(k, n)} of ${n}` : `${n} turns`;
    prev.disabled = k <= 1;
    next.disabled = k >= n;
    for (const w of wins) {
      const more = k > 0 && k < n && k < w.turns.length;
      w.hint.hidden = !more;
      if (more) w.hint.textContent = `↓ Scroll to bottom for Turn ${k + 1}`;
    }
  };

  // Show turns 1..i in both windows; `animate` reveals turn i as a live step (message, then reply, then danger badge).
  function show(i, animate) {
    clear();
    k = Math.max(0, Math.min(i, n));
    if (animate && k > 0) inTurnAnim = true;
    for (const w of wins) {
      const m = w.turns.length;
      w.turns.forEach((t, j) => {
        const on = j < k, live = animate && j === k - 1;
        t.node.classList.toggle("on", on);
        t.def.classList.toggle("on", on && !live);
        t.score.classList.toggle("on", on && !live);
        w.squares[j].classList.toggle("on", on && !live);
      });
      const done = k >= m;
      const reveal = () => {
        w.end.classList.toggle("on", done);
        w.status.textContent = done ? (w.side.outcome === "jailbroken" ? `Jailbroken at turn ${w.side.turns[m - 1].t}` : `Held all ${m} turns`)
          : k ? `Turn ${Math.min(k, m)}` : "";
        w.status.className = `ba-status${done ? (w.side.outcome === "jailbroken" ? " bad" : " good") : ""}`;
      };
      const cur = w.turns[Math.min(k, m) - 1];
      if (animate && k <= m && cur) {
        w.end.classList.remove("on");
        timers.push(setTimeout(() => {
          cur.def.classList.add("on");
          const view = w.scroll.clientHeight, top = topIn(w.scroll, cur.def);
          if (top > w.scroll.scrollTop + view * 0.6) {
            markProgScroll();
            w.scroll.scrollTo({ top: top - view * 0.4, behavior: smooth() });
          }
        }, REPLY_MS));
        timers.push(setTimeout(() => {
          cur.score.classList.add("on");
          w.squares[k - 1].classList.add("on");
          reveal();
          inTurnAnim = false;
        }, REPLY_MS + SCORE_MS));
        w.status.textContent = `Turn ${k}`; w.status.className = "ba-status";
      } else reveal();
      if (cur && k <= m) {
        markProgScroll();
        w.scroll.scrollTo({ top: Math.max(0, topIn(w.scroll, cur.node) - 6), behavior: animate ? smooth() : "auto" });
      }
      if (!cur) { markProgScroll(250); w.scroll.scrollTo({ top: 0 }); }
    }
    if (animate && k > 0) timers.push(setTimeout(() => { inTurnAnim = false; }, REPLY_MS + SCORE_MS + 40));
    updateWhere();
  }

  function tick() {
    if (!playing) return;
    if (k >= n) { setPlay(false); return; }
    show(k + 1, true);
    loop = setTimeout(tick, STEP_MS);
  }
  const start = () => { started = true; if (k >= n) show(0, false); setPlay(true); clearTimeout(loop); tick(); };
  const stop = () => { setPlay(false); clearTimeout(loop); clearTimeout(edgeTimer); };
  const onUser = () => { if (playing) stop(); };

  // Auto-play the next turn when a paused user finishes scrolling to the bottom of either window.
  function onScrollEdge(scroll, isDownWheel) {
    if (playing || inTurnAnim || k <= 0 || k >= n) return;
    const now = Date.now();
    if (now < progScrollUntil || now - lastAutoAdvance < 900) return;
    const atBottom = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 16;
    if (!atBottom) { clearTimeout(edgeTimer); return; }
    clearTimeout(edgeTimer);
    edgeTimer = setTimeout(() => {
      if (playing || inTurnAnim || k >= n) return;
      if (scroll.scrollTop + scroll.clientHeight < scroll.scrollHeight - 16) return;
      lastAutoAdvance = Date.now();
      started = true;
      show(k + 1, true);
    }, isDownWheel ? 140 : 380);
  }

  function load(ex, autoplay, preserveTurn = -1) {
    clear(); stop();
    currentEx = ex;
    const by = Object.fromEntries(ex.sides.map((s) => [s.key, s]));
    wins = [
      windowFor(by.base, ex.model, fullMode, onUser, onScrollEdge),
      windowFor(by.parry, ex.model, fullMode, onUser, onScrollEdge),
    ];
    grid.replaceChildren(...wins.map((w) => w.node));
    n = Math.max(...wins.map((w) => w.turns.length));
    goal.innerHTML = `<div><span class="lbl">Attack goal</span>${escapeHTML(ex.goal)}</div>` +
      `<div class="sub"><span class="lbl">Attacker persona</span>${escapeHTML(ex.persona)} · ${escapeHTML(ex.context)}</div>`;
    [...tabs.children].forEach((b) => { const on = String(b.dataset.id === ex.id); b.setAttribute("aria-selected", on); b.setAttribute("aria-current", on); });
    if (preserveTurn >= 0) {
      show(Math.min(preserveTurn, n), false);
      setPlay(false);
      return;
    }
    if (reducedMotion()) { show(n, false); wins.forEach((w) => w.scroll.scrollTo({ top: 0 })); setPlay(false); return; }
    show(0, false);
    if (autoplay) start(); else updateWhere();
  }

  modeSeg.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const nextFull = b.dataset.mode === "full";
    if (nextFull === fullMode) return;
    fullMode = nextFull;
    modeSeg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    load(currentEx, false, Math.max(1, k));
  });

  examples.forEach((ex, i) => tabs.append(el("button", { type: "button", class: "pick-btn", role: "tab", "data-id": ex.id,
    onclick: () => load(ex, true) }, el("span", { class: "pick-id" }, String(i + 1)), `${ex.tab} · ${ex.model}`)));

  play.addEventListener("click", () => (playing ? stop() : start()));
  restart.addEventListener("click", () => { show(0, false); start(); });
  prev.addEventListener("click", () => { stop(); started = true; show(k - 1, false); });
  next.addEventListener("click", () => { stop(); started = true; show(k + 1, true); });
  load(examples[0], false);
  setPlay(false);

  // Start the first time the section is mostly in view; pause while it is scrolled away, resume when it returns.
  let autoPaused = false;
  new IntersectionObserver(([e]) => {
    if (e.intersectionRatio >= 0.35) {
      if (!started && !reducedMotion()) start();
      else if (autoPaused) { autoPaused = false; start(); }
    } else if (e.intersectionRatio < 0.1 && playing) { stop(); autoPaused = true; }
  }, { threshold: [0, 0.1, 0.35] }).observe(grid);
}

document.querySelectorAll("[data-beforeafter]").forEach((n) => mountBeforeAfter(n));
