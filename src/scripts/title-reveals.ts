type MotionRuntime = {
  gsap: typeof import("gsap").gsap;
  ScrollTrigger: typeof import("gsap/ScrollTrigger").ScrollTrigger;
};

async function loadMotion(): Promise<MotionRuntime> {
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
  return { gsap, ScrollTrigger };
}

export function setupTitleReveals(root: Document = document, load: () => Promise<MotionRuntime> = loadMotion) {
  const headings = [...root.querySelectorAll<HTMLElement>("[data-text-reveal]")];
  if (!headings.length) return () => {};
  const events = new AbortController();
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const button = root.querySelector<HTMLButtonElement>(".motion-toggle");
  let disposed = false, disabled = false;
  let release = () => {};
  let refresh = () => {};
  let finishPlaying = () => {};
  const rememberedPause = () => {
    try { return sessionStorage.getItem("triangle-atmosphere-paused") === "yes"; } catch { return false; }
  };
  const permitted = () => !disposed && !disabled && !preference.matches && !connection?.saveData && !rememberedPause();
  const stop = () => { disabled = true; release(); };
  const listen = (target: EventTarget, type: string, fn: EventListener, capture = false) => target.addEventListener(type, fn, { signal: events.signal, capture });
  listen(preference, "change", () => { if (preference.matches) stop(); });
  if (button) listen(button, "click", () => {
    // The hero owns its button; read its resulting state without changing its controller.
    queueMicrotask(() => { if (root.querySelector<HTMLElement>(".hero")?.dataset.motion === "paused") stop(); });
  });
  listen(root, "visibilitychange", () => { if (root.hidden) finishPlaying(); });
  listen(window, "pagehide", stop);
  listen(root, "toggle", () => refresh(), true);

  if (permitted() && !root.hidden) void load().then(({ gsap, ScrollTrigger }) => {
    if (!permitted() || root.hidden) return;
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    const allUnits = headings.flatMap(heading => [...heading.querySelectorAll<HTMLElement>("[data-reveal-unit]")]);
    release = () => {
      media.revert();
      gsap.set(allUnits, { clearProps: "opacity,transform" });
      headings.forEach(heading => { heading.dataset.revealState = "complete"; });
      refresh = () => {};
      finishPlaying = () => {};
    };
    media.add("(prefers-reduced-motion: no-preference)", () => {
      // Read layout once before preparing any hidden visual units. Text itself stays intact.
      const entries = headings.map(heading => {
        const style = getComputedStyle(heading);
        const number = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
        const mode = heading.dataset.textReveal;
        return {
          heading, mode, top: heading.getBoundingClientRect().top,
          units: [...heading.querySelectorAll<HTMLElement>("[data-reveal-unit]")],
          duration: number(`--reveal-${mode === "lines" ? "line" : mode === "words" ? "word" : "type"}-duration`),
          stagger: number(`--reveal-${mode === "lines" ? "line" : mode === "words" ? "word" : "type"}-stagger`),
          offset: number("--reveal-line-offset"),
          start: style.getPropertyValue("--reveal-start").trim() || "85%",
        };
      });
      const states: Array<{ heading: HTMLElement; finish: () => void }> = [];
      for (const entry of entries) {
        const { heading, units, mode } = entry;
        if (!units.length || entry.top < innerHeight || !entry.duration) {
          heading.dataset.revealState = "complete";
          continue;
        }
        let done = false;
        let timeline: gsap.core.Timeline | undefined;
        let trigger: import("gsap/ScrollTrigger").ScrollTrigger | undefined;
        const finish = () => {
          if (done) return;
          done = true;
          timeline?.kill();
          trigger?.kill();
          gsap.set(units, { clearProps: "opacity,transform" });
          heading.dataset.revealState = "complete";
        };
        const play = () => {
          if (done) return;
          if (!permitted() || root.hidden) { finish(); return; }
          heading.dataset.revealState = "playing";
          timeline?.play();
        };
        states.push({ heading, finish });
        heading.dataset.revealState = "ready";
        gsap.set(units, mode === "lines" ? { yPercent: entry.offset } : { opacity: 0 });
        timeline = gsap.timeline({ paused: true, onComplete: finish });
        timeline.to(units, {
          ...(mode === "lines" ? { yPercent: 0 } : { opacity: 1 }),
          duration: entry.duration,
          stagger: entry.stagger,
          ease: mode === "type" ? "none" : "power3.out",
        }, 0);
        trigger = ScrollTrigger.create({
          trigger: heading, start: `top ${entry.start}`, end: "bottom top",
          onEnter: play, onEnterBack: play, onLeave: finish, once: true,
        });
      }
      finishPlaying = () => states.forEach(state => { if (state.heading.dataset.revealState === "playing") state.finish(); });
      refresh = () => { if (!disposed && !disabled) ScrollTrigger.refresh(); };
      void root.fonts?.ready.then(() => refresh());
      return () => states.forEach(state => state.finish());
    });
  }).catch(() => { release(); });

  return () => { disposed = true; events.abort(); release(); };
}

const cleanup = setupTitleReveals();
if (import.meta.hot) import.meta.hot.dispose(cleanup);
