// "Static data goes off-policy" ([data-offpolicy]): the three cards play together, one step every 1.5 s: the opening
// attacker message, the defender's reply, the attacker's follow-up, the verdict (the recorded follow-up is struck out
// in card 2), and the explanation under each card. Uses the shared controls (Replay, Auto replay, progress bar).
// Without JavaScript or with reduced motion, the cards are shown complete.
import { el, loopPlayer } from "./common.js";

const STEP = 1500, LEAD = 250, HOLD = 5000;  // ms; the finished cards stay HOLD ms before replaying

function mount(fig) {
  const cards = [...fig.querySelectorAll(".op")];
  if (!cards.length) return;
  // step k (0-based) of each card: its chat children in order, then the explanation
  const steps = cards.map((c) => [...c.querySelectorAll(".chat > *"), ...c.querySelectorAll(".op-why")]);
  const n = Math.max(...steps.map((s) => s.length));
  steps.forEach((list) => list.forEach((node, k) => {
    // in a card without a verdict line (card 1), the explanation still comes last, with the others
    const at = node.classList.contains("op-why") ? n - 1 : k;
    node.classList.add("opa-in");
    node.style.animationDelay = `${LEAD + at * STEP}ms`;
    node.querySelectorAll("s").forEach((x) => { x.classList.add("opa-strike"); x.style.animationDelay = `${LEAD + (at + 1) * STEP}ms`; });
  }));
  const duration = LEAD + n * STEP;
  const head = el("div", { class: "fighead", style: "justify-content:flex-end" });
  fig.prepend(head);
  const player = loopPlayer(fig, {
    duration, hold: HOLD,
    start: () => { fig.classList.remove("opa-run"); void fig.offsetWidth; fig.classList.add("opa", "opa-run"); },
    pause: (on) => fig.classList.toggle("opa-paused", on),
    final: () => fig.classList.remove("opa", "opa-run"),
  });
  head.append(player.node);
}

document.querySelectorAll("[data-offpolicy]").forEach(mount);
