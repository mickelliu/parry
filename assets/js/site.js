// Page chrome: the top bar gains a rule once the page scrolls, and [data-copy] buttons copy a block's text.
const bar = document.querySelector(".topbar");
const onScroll = () => bar?.classList.toggle("scrolled", window.scrollY > 8);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

document.querySelectorAll("[data-copy]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const text = document.querySelector(btn.dataset.copy)?.textContent ?? "";
    try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; }
    catch { btn.textContent = "Select and copy"; }
    setTimeout(() => { btn.textContent = "Copy BibTeX"; }, 1600);
  });
});

// Highlight the nav link for the section in view. A link stays current until the next linked section reaches the bar.
const links = [...document.querySelectorAll('.nav a[href^="#"]')]
  .map((a) => ({ a, t: document.querySelector(a.getAttribute("href")) })).filter((x) => x.t);
const spy = () => {
  let cur = null;
  for (const x of links) if (x.t.getBoundingClientRect().top < 120) cur = x;
  links.forEach((x) => (x === cur ? x.a.setAttribute("aria-current", "true") : x.a.removeAttribute("aria-current")));
};
window.addEventListener("scroll", spy, { passive: true });
spy();
