// Real surf stays in a native video. Only the separate foreground mist needs compositing.
const VERTEX = `
attribute vec2 position;
varying vec2 screenUV;
void main() {
  screenUV = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}`;
const FRAGMENT = `
precision mediump float;
uniform sampler2D mist;
uniform vec4 mark;
varying vec2 screenUV;
void main() {
  vec2 p = (screenUV - mark.xy) / mark.zw;
  // Overlapping depth planes let recorded wisps cross the metal, not the wordmark.
  vec2 uv = vec2(p.x * 0.42 + 0.25, p.y * 0.46 + 0.32);
  float near = texture2D(mist, clamp(uv, 0.001, 0.999)).r;
  float far = texture2D(mist, clamp(vec2(0.92 - uv.x, uv.y + 0.14), 0.001, 0.999)).r;
  float edge = smoothstep(-0.6, -0.15, p.x) * (1.0 - smoothstep(1.2, 1.65, p.x));
  edge *= smoothstep(0.02, 0.4, p.y) * (1.0 - smoothstep(0.86, 1.18, p.y));
  float density = smoothstep(0.035, 0.8, near * 0.85 + far * 0.35);
  float alpha = min(0.6, density * 0.64) * edge;
  vec3 color = mix(vec3(0.22, 0.27, 0.29), vec3(0.43, 0.48, 0.49), near);
  gl_FragColor = vec4(color * alpha, alpha);
}`;

type Renderer = { draw: () => void; resize: () => void; dispose: () => void };

function makeMist(canvas: HTMLCanvasElement, video: HTMLVideoElement, triangle: HTMLElement): Renderer | null {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  const resources: Array<() => void> = [];
  const dispose = () => resources.splice(0).reverse().forEach((release) => release());
  try {
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Shader unavailable");
      resources.push(() => gl.deleteShader(shader));
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error("Shader unavailable");
      return shader;
    };
    const vertex = compile(gl.VERTEX_SHADER, VERTEX), fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram(), buffer = gl.createBuffer(), texture = gl.createTexture();
    if (!program || !buffer || !texture) throw new Error("Graphics memory unavailable");
    resources.push(() => gl.deleteProgram(program), () => gl.deleteBuffer(buffer), () => gl.deleteTexture(texture));
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Program unavailable");
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, "mist"), 0);
    const mark = gl.getUniformLocation(program, "mark");
    return {
      dispose,
      resize: () => {
        const rect = canvas.getBoundingClientRect(), logo = triangle.getBoundingClientRect();
        if (!rect.width || !rect.height || !logo.width || !logo.height) return;
        // Low-frequency mist needs no high-DPI buffer, especially on mobile.
        const ratio = Math.min(1, 1200 / Math.max(rect.width, rect.height));
        canvas.width = Math.round(rect.width * ratio);
        canvas.height = Math.round(rect.height * ratio);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform4f(mark, (logo.left - rect.left) / rect.width, (logo.top - rect.top) / rect.height, logo.width / rect.width, logo.height / rect.height);
      },
      draw: () => {
        if (video.readyState < 2) return;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      },
    };
  } catch { dispose(); return null; }
}

function setupAtmosphere() {
  const hero = document.querySelector<HTMLElement>(".hero");
  const canvas = document.querySelector<HTMLCanvasElement>(".hero-atmosphere");
  const triangle = document.querySelector<HTMLElement>(".hero-triangle");
  const coast = document.querySelector<HTMLVideoElement>(".hero-art__video");
  const mist = document.querySelector<HTMLVideoElement>(".hero-mist-source");
  const poster = document.querySelector<HTMLImageElement>(".hero-art__photo");
  const button = document.querySelector<HTMLButtonElement>(".motion-toggle");
  if (!hero || !canvas || !triangle || !coast || !mist || !poster || !button) return;
  const label = button.querySelector<HTMLElement>(".motion-toggle__label");
  const icon = button.querySelector<HTMLElement>(".motion-toggle__icon");
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const events = new AbortController();
  const pending = new Set<HTMLVideoElement>();
  let renderer: Renderer | null = null;
  let mistFailed = false, failed = false, disposed = false, paused = false;
  let inView = hero.getBoundingClientRect().bottom > 0 && hero.getBoundingClientRect().top < innerHeight;
  let pageActive = true, frame = 0, previous = 0;
  try { paused = sessionStorage.getItem("triangle-atmosphere-paused") === "yes"; } catch { /* Storage is optional. */ }
  const allowed = () => !media.matches && !connection?.saveData;
  const shouldRun = () => allowed() && !paused && inView && pageActive && !document.hidden && !disposed && !failed;
  const stopDrawing = () => { cancelAnimationFrame(frame); frame = 0; previous = 0; };
  const draw = () => {
    try { renderer?.draw(); } catch { mistFailed = true; canvas.hidden = true; mist.pause(); stopDrawing(); }
  };
  const tick = (now: number) => {
    frame = 0;
    if (!shouldRun() || mistFailed || !renderer || mist.paused) return;
    if (!previous || now - previous >= 1000 / 24) { draw(); previous = now; }
    if (!mistFailed) frame = requestAnimationFrame(tick);
  };
  const startDrawing = () => {
    if (!renderer && !mistFailed && mist.readyState >= 2) {
      renderer = makeMist(canvas, mist, triangle);
      mistFailed = !renderer;
    }
    if (mistFailed) { mist.pause(); return; }
    if (renderer && shouldRun()) {
      canvas.hidden = false;
      renderer.resize();
      draw();
      if (!frame) frame = requestAnimationFrame(tick);
    }
  };
  const updateCoastPlayback = () => {
    coast.hidden = false;
    // A current frame can be visible while buffering; the opening must wait for advancing footage.
    hero.dataset.motion = coast.readyState >= 3 ? "running" : "loading";
  };
  const play = (video: HTMLVideoElement) => {
    if (pending.has(video) || !video.paused) return;
    pending.add(video);
    video.muted = true;
    void video.play().then(() => {
      pending.delete(video);
      if (!shouldRun()) { video.pause(); return; }
      if (video === coast) updateCoastPlayback();
      else startDrawing();
    }).catch((error: unknown) => {
      pending.delete(video);
      if (disposed) return;
      if ((error as DOMException)?.name === "AbortError") { if (shouldRun()) sync(); return; }
      if (video === coast) { paused = true; sync(); }
      else { mistFailed = true; canvas.hidden = true; }
    });
  };
  const sync = () => {
    if (disposed) return;
    button.hidden = !allowed() || failed;
    if (label) label.textContent = paused ? "Play motion" : "Pause motion";
    if (icon) icon.textContent = paused ? "▷" : "Ⅱ";
    hero.dataset.motion = failed ? "unavailable" : !allowed() ? "reduced" : paused ? "paused" : shouldRun() ? "loading" : "suspended";
    if (!shouldRun()) {
      coast.pause(); mist.pause(); stopDrawing();
      if (!allowed() || failed) { coast.hidden = true; canvas.hidden = true; }
      return;
    }
    // Let the responsive poster win LCP; no video request is made in static modes.
    if (!poster.complete) return;
    for (const video of [coast, mist]) {
      if (video === mist && mistFailed) continue;
      if (!video.getAttribute("src")) { video.src = video.dataset.src ?? ""; video.load(); }
      play(video);
    }
    if (coast.readyState >= 2 && !coast.paused) updateCoastPlayback();
    startDrawing();
  };
  const listen = (target: EventTarget, type: string, fn: EventListener) => target.addEventListener(type, fn, { signal: events.signal });
  listen(button, "click", () => {
    paused = !paused;
    try { sessionStorage.setItem("triangle-atmosphere-paused", paused ? "yes" : "no"); } catch { /* Keep control usable without storage. */ }
    sync();
  });
  listen(poster, "load", sync);
  listen(poster, "error", sync);
  listen(media, "change", sync);
  listen(document, "visibilitychange", sync);
  listen(window, "pagehide", () => { pageActive = false; sync(); });
  listen(window, "pageshow", () => { pageActive = true; sync(); });
  listen(coast, "waiting", () => { if (shouldRun()) hero.dataset.motion = "loading"; });
  listen(coast, "playing", () => { if (shouldRun() && !coast.paused) updateCoastPlayback(); });
  listen(coast, "error", () => { failed = true; sync(); });
  listen(mist, "error", () => { mistFailed = true; canvas.hidden = true; mist.pause(); stopDrawing(); });
  listen(canvas, "webglcontextlost", () => { mistFailed = true; canvas.hidden = true; mist.pause(); stopDrawing(); });
  const visibility = new IntersectionObserver(([entry]) => { inView = !!entry?.isIntersecting && entry.intersectionRatio >= 0.01; sync(); }, { threshold: 0.01 });
  visibility.observe(hero);
  const size = new ResizeObserver(() => { renderer?.resize(); if (allowed() && !canvas.hidden) draw(); });
  size.observe(hero);
  sync();
  return () => {
    disposed = true;
    events.abort(); stopDrawing(); visibility.disconnect(); size.disconnect(); renderer?.dispose();
    for (const video of [coast, mist]) { video.pause(); video.removeAttribute("src"); video.load(); }
    canvas.hidden = true; coast.hidden = true; button.hidden = true;
  };
}

const cleanup = setupAtmosphere();
if (import.meta.hot) import.meta.hot.dispose(() => cleanup?.());
