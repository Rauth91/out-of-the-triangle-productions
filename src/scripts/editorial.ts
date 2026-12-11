function setupEditorial() {
  const hero = document.querySelector<HTMLElement>(".edition-hero");
  const button = hero?.querySelector<HTMLButtonElement>(".edition-motion");
  const video = hero?.querySelector<HTMLVideoElement>(".edition-video");
  if (!hero || !button || !video) return;
  const label = button.querySelector<HTMLElement>("[data-motion-label]");
  const icon = button.querySelector<HTMLElement>("[data-motion-icon]");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
  const events = new AbortController();
  const rect = hero.getBoundingClientRect();
  const minimumVisible = 0.1;
  let inView = Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0) >= (rect.bottom - rect.top) * minimumVisible;
  let paused = false, pageActive = true, disposed = false, failed = false, blocked = false;
  let revision = 0, pending: number | undefined;
  video.muted = true;
  try { paused = sessionStorage.getItem("triangle-editorial-paused") === "yes"; } catch { /* Preference storage is optional. */ }
  const wantsPlayback = () => !disposed && !failed && !blocked && !paused && !reduced.matches && !connection?.saveData && inView && !document.hidden && pageActive;
  const stop = (unload = false) => {
    revision++;
    pending = undefined;
    video.pause();
    if (unload) {
      hero.dataset.filmReady = "false";
      if (video.hasAttribute("src")) { video.removeAttribute("src"); video.load(); }
    }
  };
  const update = () => {
    if (disposed) return;
    const still = reduced.matches || !!connection?.saveData || failed;
    button.hidden = still;
    const resting = paused || blocked;
    if (label) label.textContent = resting ? "Play film" : "Pause film";
    if (icon) icon.textContent = resting ? "▷" : "Ⅱ";
    if (!wantsPlayback()) {
      stop(still);
      hero.dataset.motion = still ? "still" : resting ? "paused" : "suspended";
      return;
    }
    if (pending !== undefined) return;
    if (!video.paused) { hero.dataset.motion = "running"; return; }
    const request = ++revision;
    pending = request;
    hero.dataset.motion = "loading";
    if (!video.hasAttribute("src")) video.src = video.dataset.src ?? "";
    // A still remains visible until actual playback starts, including on slow networks.
    void video.play().then(() => {
      if (request !== revision) { if (!wantsPlayback()) video.pause(); return; }
      pending = undefined;
      if (!wantsPlayback()) { update(); return; }
      hero.dataset.filmReady = "true";
      hero.dataset.motion = "running";
    }).catch(() => {
      if (request !== revision) return;
      pending = undefined;
      blocked = true;
      update();
    });
  };
  const listen = (target: EventTarget, type: string, callback: EventListener) => target.addEventListener(type, callback, { signal: events.signal });
  listen(button, "click", () => {
    paused = blocked ? false : !paused;
    blocked = false;
    try { sessionStorage.setItem("triangle-editorial-paused", paused ? "yes" : "no"); } catch { /* Keep controls usable without storage. */ }
    update();
  });
  listen(video, "error", () => { failed = true; update(); });
  listen(reduced, "change", update);
  if (connection) listen(connection, "change", update);
  listen(document, "visibilitychange", update);
  listen(window, "pagehide", () => { pageActive = false; update(); });
  listen(window, "pageshow", () => { pageActive = true; update(); });
  const visibility = new IntersectionObserver(([entry]) => { inView = !!entry?.isIntersecting && entry.intersectionRatio >= minimumVisible; update(); }, { threshold: minimumVisible });
  visibility.observe(hero);
  update();
  return () => { disposed = true; events.abort(); visibility.disconnect(); stop(true); hero.dataset.motion = "still"; button.hidden = true; };
}

const cleanup = setupEditorial();
if (import.meta.hot) import.meta.hot.dispose(() => cleanup?.());
