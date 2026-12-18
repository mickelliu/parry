// Shared helpers for the PARRY site: data loading, SVG building, motion preferences, small formatting utilities.

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const cache = new Map();
export function loadJSON(path) {
  if (!cache.has(path)) cache.set(path, fetch(path).then((r) => {
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json();
  }));
  return cache.get(path);
}

// Resolve a data path relative to the site root (html[data-root]).
export function dataPath(name) {
  const root = document.documentElement.dataset.root || ".";
  return `${root}/data/${name}`;
}

const SVGNS = "http://www.w3.org/2000/svg";
export function svg(tag, attrs = {}, parent = null) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}
export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "html") n.innerHTML = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined) n.append(c);
  return n;
}

export const linear = (d0, d1, r0, r1) => (x) => r0 + ((x - d0) / (d1 - d0)) * (r1 - r0);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const fmt = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d);
export const signed = (x, d = 1) => (x > 0 ? "+" : x < 0 ? "−" : "±") + fmt(Math.abs(x), d);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const escapeHTML = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Paper text uses ⟦K:...⟧ markers for key moves (A/D: attacker/defender message; a/d: private reasoning) and [...]
// for omissions. Turn them into spans; everything else is escaped verbatim text.
// Render model text: ⟦A:…⟧ / ⟦D:…⟧ / ⟦U:…⟧ mark key phrases (attacker, defender, defender going along with the attack),
// **…** is the model's own markdown bold, and […] marks an omission.
export function richText(s) {
  let out = escapeHTML(s);
  out = out.replace(/⟦([AaDdU]):(.*?)⟧/gs, (_, k, t) => `<span class="key-${k}">${t}</span>`);
  out = out.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "<b>$1</b>");
  out = out.replace(/\[…\]/g, '<span class="om">[…]</span>');
  return out;
}

// Wrap each listed phrase (a verbatim substring of the text) in a key-phrase marker for richText.
export function markKeys(text, phrases = [], key = "D") {
  let out = text ?? "";
  for (const p of phrases) if (p && out.includes(p)) out = out.replace(p, `⟦${key}:${p}⟧`);
  return out;
}

// Run `onVisible(true/false)` as an element enters or leaves the viewport (used to pause animations off screen).
export function watchVisible(node, onVisible, threshold = 0.25) {
  const io = new IntersectionObserver(([e]) => onVisible(e.isIntersecting), { threshold });
  io.observe(node);
  return () => io.disconnect();
}

// Controls for a timed CSS animation: a thin progress bar, an "Auto replay" switch (on by default) and "Replay".
// The animation runs for `duration` ms. With Auto replay on, the finished figure stays for `hold` ms, then replays.
// The bar's dark part is the animation, its light part the hold. Clock and animation wait until the figure is first
// on screen, and pause while it is off screen or the tab is hidden.
//   start(): build the animation from its first frame; pause(on): pause or resume its CSS animations;
//   final(): show the finished figure without motion (used for reduced motion).
// Returns { node, rebuild }: rebuild() redraws after a layout change, the finished figure if the animation is over.
export function loopPlayer(root, { duration, hold = 5000, start, pause, final, threshold = 0.2 }) {
  const bar = el("div", { class: "loopbar", role: "progressbar", "aria-label": "Animation progress", "aria-valuemin": "0", "aria-valuemax": "100" });
  const playFill = el("i", { class: "lb-play" }), holdFill = el("i", { class: "lb-hold" });
  bar.append(playFill, holdFill);
  const auto = el("button", { class: "ctl loop-auto", type: "button", "aria-pressed": "true" }, el("span", { class: "sw", "aria-hidden": "true" }), "Auto replay");
  const replay = el("button", { class: "ctl", type: "button" }, "Replay");
  const node = el("div", { class: "loopctl" }, bar, auto, replay);
  if (reducedMotion()) { node.hidden = true; final(); return { node, rebuild: final }; }

  let t = 0, loop = true, begun = false, visible = false, raf = 0, last = null;
  const running = () => begun && visible && !document.hidden;
  const total = () => (loop ? duration + hold : duration);
  function draw() {
    const p = (Math.min(t, duration) / total()) * 100, h = loop ? (Math.max(0, t - duration) / total()) * 100 : 0;
    playFill.style.width = `${p}%`;
    holdFill.style.left = `${p}%`;
    holdFill.style.width = `${h}%`;
    bar.setAttribute("aria-valuenow", String(Math.round(Math.min(100, p + h))));
  }
  function tick(now) {
    raf = 0;
    if (!running()) return;
    if (last != null) t += Math.min(now - last, 100);  // a long gap (throttled frame) counts as a short one
    last = now;
    if (loop && t >= duration + hold) return restart();
    if (!loop && t >= duration) { t = duration; draw(); return; }  // finished; stays until Replay or Auto replay
    draw();
    raf = requestAnimationFrame(tick);
  }
  function sync() {  // pause or resume the animation and the clock to match visibility
    pause(!running());
    if (running() && !raf) { last = null; raf = requestAnimationFrame(tick); }
  }
  function restart() { t = 0; begun = true; start(); draw(); sync(); }
  replay.addEventListener("click", restart);
  auto.addEventListener("click", () => {
    loop = !loop;
    auto.setAttribute("aria-pressed", String(loop));
    draw(); sync();
  });
  document.addEventListener("visibilitychange", sync);
  watchVisible(root, (v) => { visible = v; if (v) begun = true; sync(); }, threshold);
  start(); draw(); sync();
  return { node, rebuild() { if (t >= duration) final(); else { start(); sync(); t = 0; draw(); } } };
}

// A shared tooltip that follows the pointer inside a positioned wrapper.
export function tooltip(wrap) {
  const tip = el("div", { class: "tip", role: "status" });
  wrap.appendChild(tip);
  return {
    show(html, x, y) {
      tip.innerHTML = html;
      tip.classList.add("on");
      const w = wrap.clientWidth;
      const tw = tip.offsetWidth;
      tip.style.left = `${clamp(x + 12, 0, w - tw)}px`;
      tip.style.top = `${y - 10 - tip.offsetHeight}px`;
    },
    hide() { tip.classList.remove("on"); },
  };
}
