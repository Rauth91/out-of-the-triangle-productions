export function setupTrailerPlayers(root: Document = document) {
  const events = new AbortController();
  const cleanups: Array<() => void> = [];
  const listen = (target: EventTarget, type: string, fn: EventListener) => target.addEventListener(type, fn, { signal: events.signal });

  for (const media of root.querySelectorAll<HTMLElement>("[data-trailer-media]")) {
    const video = media.querySelector<HTMLVideoElement>("video");
    const status = media.querySelector<HTMLElement>("[data-trailer-status]");
    const track = media.querySelector<HTMLTrackElement>("track");
    const captionError = media.querySelector<HTMLElement>("[data-caption-error]");
    if (!video || !status) continue;
    const dialog = media.closest<HTMLDialogElement>("dialog");
    const active = () => !dialog || dialog.open;
    const message = (text: string) => { if (active()) status.textContent = text; };
    listen(video, "loadstart", () => { if (video.preload !== "none" || !video.paused) message("Loading video…"); });
    listen(video, "loadedmetadata", () => message("Use the video controls to start playback."));
    listen(video, "waiting", () => message("Buffering video…"));
    listen(video, "playing", () => message("Playing."));
    listen(video, "pause", () => { if (!video.ended) message("Paused. Use the video controls to continue."); });
    listen(video, "ended", () => message("Trailer finished. Use the video controls to replay."));
    listen(video, "error", () => message("The video could not load. Open the video file or read the transcript below."));
    if (track && captionError) {
      listen(track, "error", () => { if (active()) captionError.hidden = false; });
      listen(track, "load", () => { captionError.hidden = true; });
    }
    const pause = () => { if (!video.paused) video.pause(); };
    listen(root, "visibilitychange", () => { if (root.hidden) pause(); });
    listen(window, "pagehide", pause);
    cleanups.push(pause);
  }

  for (const player of root.querySelectorAll<HTMLElement>("[data-trailer-player]")) {
    const trigger = player.querySelector<HTMLAnchorElement>("[data-trailer-trigger]");
    const dialog = player.querySelector<HTMLDialogElement>("dialog");
    const close = player.querySelector<HTMLButtonElement>("[data-trailer-close]");
    const video = player.querySelector<HTMLVideoElement>("video");
    const status = player.querySelector<HTMLElement>("[data-trailer-status]");
    if (!trigger || !dialog || !close || !video || typeof dialog.showModal !== "function") continue;
    const tracks = [...video.querySelectorAll<HTMLTrackElement>("track[data-src]")];
    let returnFocus: HTMLElement | null = null;
    const release = () => {
      video.pause();
      video.removeAttribute("src");
      video.preload = "none";
      tracks.forEach(track => track.removeAttribute("src"));
      video.load();
    };
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", dialog.id);
    listen(trigger, "click", event => {
      const click = event as MouseEvent;
      // Modified clicks retain the ordinary, accessible playback-page destination.
      if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey || event.defaultPrevented) return;
      if (dialog.open) { event.preventDefault(); return; }
      returnFocus = trigger;
      try { dialog.showModal(); } catch { returnFocus = null; return; }
      event.preventDefault();
      close.focus({ preventScroll: true });
      if (status) status.textContent = "Use the video controls to start playback.";
      const captionError = player.querySelector<HTMLElement>("[data-caption-error]");
      if (captionError) captionError.hidden = true;
      // Withhold media URLs until the user opens the player. Never autoplay sound.
      video.preload = "metadata";
      video.src = video.dataset.src ?? "";
      tracks.forEach(track => { track.src = track.dataset.src ?? ""; });
      video.load();
    });
    listen(close, "click", () => dialog.close());
    listen(dialog, "close", () => {
      // A queued close from a rapid reopen must not unload the new viewing session.
      if (dialog.open) return;
      release();
      returnFocus?.focus({ preventScroll: true });
      returnFocus = null;
    });
    cleanups.push(() => {
      if (dialog.open) dialog.close();
      release();
      trigger.removeAttribute("aria-haspopup");
      trigger.removeAttribute("aria-controls");
    });
  }

  return () => { events.abort(); cleanups.forEach(cleanup => cleanup()); };
}

const cleanup = setupTrailerPlayers();
if (import.meta.hot) import.meta.hot.dispose(cleanup);
