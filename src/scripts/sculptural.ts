import { shouldAnimate } from "./sculptural-motion";
import type { SculptureScene } from "./sculptural-scene";

function setupSculptural() {
  const hero = document.querySelector<HTMLElement>(".sculpture-hero");
  const container = document.querySelector<HTMLElement>(".sculpture-scene");
  const canvas = document.querySelector<HTMLCanvasElement>(".sculpture-canvas");
  const still = document.querySelector<HTMLElement>(".sculpture-still");
  const button = document.querySelector<HTMLButtonElement>(".sculpture-toggle");
  if (!hero || !container || !canvas || !still || !button) return;
  const label = button.querySelector<HTMLElement>("[data-motion-label]");
  const icon = button.querySelector<HTMLElement>("[data-motion-icon]");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
  const events = new AbortController();
  let scene: SculptureScene | undefined;
  let pending = false, failed = false, disposed = false, paused = false, pageActive = true;
  let frame = 0, previous = 0, elapsed = 0;
  let inView = hero.getBoundingClientRect().bottom > 0 && hero.getBoundingClientRect().top < innerHeight;
  try { paused = sessionStorage.getItem("triangle-sculptural-paused") === "yes"; } catch { /* Storage is optional. */ }
  const running = () => shouldAnimate({ reduced: reduced.matches, saveData: !!connection?.saveData, paused, inView, pageActive, hidden: document.hidden, disposed });
  const stop = () => { cancelAnimationFrame(frame); frame = 0; previous = 0; };
  const fallback = () => {
    failed = true; stop(); canvas.hidden = true; still.hidden = false; button.hidden = true;
    hero.dataset.motion = "unavailable";
  };
  const render = () => {
    try { scene?.render(reduced.matches ? 0 : elapsed); } catch { fallback(); }
  };
  const tick = (now: number) => {
    frame = 0;
    if (!running() || failed) return;
    if (!previous || now - previous >= 1000 / 30) {
      elapsed += previous ? Math.min((now - previous) / 1000, 0.1) : 0;
      previous = now;
      render();
    }
    if (!failed) frame = requestAnimationFrame(tick);
  };
  const sync = async () => {
    if (disposed || failed) return;
    stop();
    button.hidden = !scene || reduced.matches || !!connection?.saveData;
    if (label) label.textContent = paused ? "Play light" : "Pause light";
    if (icon) icon.textContent = paused ? "▷" : "Ⅱ";
    if (connection?.saveData) {
      canvas.hidden = true; still.hidden = false; hero.dataset.motion = "data-saving"; return;
    }
    if (!scene) {
      if (pending || !inView || document.hidden || !pageActive) return;
      pending = true;
      try {
        const { createSculpture } = await import("./sculptural-scene");
        if (disposed || connection?.saveData || !inView || document.hidden || !pageActive) return;
        scene = createSculpture(canvas, container);
      } catch { if (!disposed) fallback(); return; }
      finally { pending = false; }
      void sync(); return;
    }
    canvas.hidden = false; still.hidden = true;
    scene.resize(); render();
    if (failed) return;
    hero.dataset.motion = reduced.matches ? "reduced" : paused ? "paused" : running() ? "running" : "suspended";
    if (running()) frame = requestAnimationFrame(tick);
  };
  const refresh = () => { void sync(); };
  const listen = (target: EventTarget, type: string, fn: EventListener) => target.addEventListener(type, fn, { signal: events.signal });
  listen(button, "click", () => {
    paused = !paused;
    try { sessionStorage.setItem("triangle-sculptural-paused", paused ? "yes" : "no"); } catch { /* Keep the button usable without persistence. */ }
    refresh();
  });
  listen(reduced, "change", refresh);
  if (connection) listen(connection, "change", refresh);
  listen(document, "visibilitychange", refresh);
  listen(window, "pagehide", () => { pageActive = false; refresh(); });
  listen(window, "pageshow", () => { pageActive = true; refresh(); });
  listen(canvas, "webglcontextlost", fallback);
  const visibility = new IntersectionObserver(([entry]) => { inView = !!entry?.isIntersecting && entry.intersectionRatio >= 0.01; refresh(); }, { threshold: 0.01 });
  visibility.observe(hero);
  const size = new ResizeObserver(() => { if (scene && !failed) { scene.resize(); render(); } });
  size.observe(container);
  refresh();
  return () => {
    disposed = true; stop(); events.abort(); visibility.disconnect(); size.disconnect(); scene?.dispose();
    canvas.hidden = true; still.hidden = false; button.hidden = true;
  };
}

const cleanup = setupSculptural();
if (import.meta.hot) import.meta.hot.dispose(() => cleanup?.());
