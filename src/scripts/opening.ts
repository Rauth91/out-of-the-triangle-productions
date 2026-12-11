const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const replay = document.querySelector<HTMLButtonElement>(".replay-button");
const triangle = document.querySelector<HTMLElement>(".hero-triangle");

async function prepareOpening() {
  if (!triangle || reducedMotion.matches) return;
  // Keep the static page usable even if the optional motion bundle fails to load.
  const { gsap } = await import("gsap");
  const motion = gsap.matchMedia();
  motion.add("(prefers-reduced-motion: no-preference)", () => {
    const styles = getComputedStyle(document.documentElement);
    const duration = Number.parseFloat(styles.getPropertyValue("--opening-seconds"));
    const timeline = gsap.timeline({ paused: true, defaults: { ease: "power3.inOut" } });
    timeline.fromTo(triangle,
      { scale: 0.18, xPercent: -18, yPercent: 8, opacity: 0.45 },
      { scale: 1, xPercent: 0, yPercent: 0, opacity: 1, duration, clearProps: "all", immediateRender: false },
    );
    let played = false;
    try { played = sessionStorage.getItem("triangle-opening-played") === "yes"; } catch { /* Storage can be unavailable in private contexts. */ }
    if (!played && !location.hash && window.scrollY < 10) {
      timeline.play();
      try { sessionStorage.setItem("triangle-opening-played", "yes"); } catch { /* Motion does not depend on storage. */ }
    }
    const replayOpening = () => {
      window.scrollTo({ top: 0, behavior: "instant" });
      document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true });
      timeline.restart();
    };
    if (replay) {
      replay.hidden = false;
      replay.addEventListener("click", replayOpening);
    }
    return () => {
      timeline.kill();
      gsap.set(triangle, { clearProps: "all" });
      if (replay) {
        replay.hidden = true;
        replay.removeEventListener("click", replayOpening);
      }
    };
  });
}
void prepareOpening().catch(() => { /* Decorative motion can fail without affecting content. */ });
