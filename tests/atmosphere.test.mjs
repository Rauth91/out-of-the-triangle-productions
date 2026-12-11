import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

// DOM doubles cover playback policy; the browser review covers real video and shader output.
const source = readFileSync(new URL("../src/scripts/atmosphere.ts", import.meta.url), "utf8")
  .replace(/if \(import\.meta\.hot\)[^\n]+/, "");
const script = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

async function fixture({ reduced = false, graphics = true, saveData = false, storedPause = false, rejectPlay = false, posterReady = true } = {}) {
  const el = (props = {}) => Object.assign(new EventTarget(), { hidden: true, dataset: {}, ...props });
  const callbacks = new Map(), stored = new Map();
  if (storedPause) stored.set("triangle-atmosphere-paused", "yes");
  const state = { draws: 0, contexts: 0, observer: null, resize: null };
  const rect = { top: 0, left: 0, width: 1440, height: 1000, bottom: 1000 };
  const label = el(), icon = el();
  const button = el({ querySelector: (s) => s.endsWith("__label") ? label : icon });
  const poster = el({ complete: posterReady });
  const hero = el({ getBoundingClientRect: () => rect });
  const triangle = el({ getBoundingClientRect: () => ({ top: 200, left: 460, width: 520, height: 460 }) });
  const makeVideo = (name) => el({
    src: "", dataset: { src: `/media/${name}.mp4` }, paused: true, readyState: 0, loads: 0,
    getAttribute() { return this.src; }, removeAttribute() { this.src = ""; },
    load() { this.loads++; this.readyState = this.src ? 4 : 0; },
    pause() { this.paused = true; },
    async play() { if (rejectPlay) throw { name: "NotAllowedError" }; this.paused = false; },
  });
  const coast = makeVideo("coast"), mist = makeVideo("mist");
  const gl = new Proxy({}, { get: (_, key) => {
    if (String(key).startsWith("create")) return () => ({});
    if (["getShaderParameter", "getProgramParameter"].includes(key)) return () => true;
    if (key === "getAttribLocation") return () => 0;
    if (key === "getUniformLocation") return (_, name) => name;
    if (key === "uniform4f") return (_, ...values) => assert.ok(values.every(Number.isFinite));
    if (key === "drawArrays") return () => state.draws++;
    if (/^[A-Z_]+$/.test(String(key))) return 1;
    return () => {};
  } });
  const canvas = el({ getBoundingClientRect: () => rect, getContext: () => { state.contexts++; return graphics ? gl : null; } });
  const media = el({ matches: reduced });
  const document = el({ hidden: false, querySelector: (s) => ({ ".hero": hero, ".hero-atmosphere": canvas, ".hero-triangle": triangle, ".hero-art__photo": poster, ".hero-art__video": coast, ".hero-mist-source": mist, ".motion-toggle": button })[s] });
  const window = new EventTarget();
  let id = 0;
  const context = vm.createContext({
    document, window, navigator: { connection: { saveData } }, innerHeight: 1000,
    matchMedia: () => media, sessionStorage: { getItem: (k) => stored.get(k), setItem: (k, v) => stored.set(k, v) },
    requestAnimationFrame: (fn) => { callbacks.set(++id, fn); return id; }, cancelAnimationFrame: (id) => callbacks.delete(id), AbortController,
    IntersectionObserver: class { constructor(fn) { state.observer = fn; } observe() {} disconnect() {} },
    ResizeObserver: class { constructor(fn) { state.resize = fn; } observe() {} disconnect() {} },
  });
  vm.runInContext(script, context);
  await settle();
  return { hero, canvas, coast, mist, poster, button, media, document, window, state, label, stored, callbacks,
    step: (now) => { const pending = [...callbacks.values()]; callbacks.clear(); pending.forEach((fn) => fn(now)); },
    dispose: () => vm.runInContext("cleanup?.()", context),
  };
}

test("reduced motion and data saving make no video requests or graphics contexts", async () => {
  for (const options of [{ reduced: true }, { saveData: true }]) {
    const f = await fixture(options);
    assert.equal(f.coast.loads + f.mist.loads, 0);
    assert.equal(f.state.contexts, 0);
    assert.equal(f.canvas.hidden, true);
    assert.equal(f.button.hidden, true);
    f.dispose();
  }
});

test("motion waits for the poster, then plays actual video", async () => {
  const f = await fixture({ posterReady: false });
  assert.equal(f.coast.loads, 0);
  f.poster.complete = true;
  f.poster.dispatchEvent(new Event("load"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  assert.equal(f.coast.hidden, false);
  assert.equal(f.canvas.hidden, false);
  f.step(100);
  assert.ok(f.state.draws > 0);
  f.dispose();
});

test("pause freezes both layers and persists; resume restarts both", async () => {
  const f = await fixture();
  f.button.dispatchEvent(new Event("click"));
  assert.equal(f.hero.dataset.motion, "paused");
  assert.equal(f.coast.paused && f.mist.paused, true);
  assert.equal(f.label.textContent, "Play motion");
  assert.equal(f.callbacks.size, 0);
  assert.equal(f.stored.get("triangle-atmosphere-paused"), "yes");
  f.button.dispatchEvent(new Event("click"));
  await settle();
  assert.equal(f.coast.paused || f.mist.paused, false);
  assert.equal(f.callbacks.size, 1);
  f.dispose();
  assert.equal(f.callbacks.size, 0);
  assert.equal(f.coast.src, "");
});

test("buffering pauses the hero opening until footage advances again", async () => {
  const f = await fixture();
  f.coast.readyState = 2;
  f.coast.dispatchEvent(new Event("waiting"));
  assert.equal(f.hero.dataset.motion, "loading");
  assert.equal(f.coast.hidden, false);
  f.state.observer([{ isIntersecting: true, intersectionRatio: 1 }]);
  assert.equal(f.hero.dataset.motion, "loading");
  f.coast.readyState = 4;
  f.coast.dispatchEvent(new Event("playing"));
  assert.equal(f.hero.dataset.motion, "running");
  f.dispose();
});

test("late playback events cannot resume the opening after a pause or tab suspension", async () => {
  const f = await fixture();
  f.button.dispatchEvent(new Event("click"));
  f.coast.dispatchEvent(new Event("playing"));
  f.coast.dispatchEvent(new Event("waiting"));
  assert.equal(f.hero.dataset.motion, "paused");
  f.button.dispatchEvent(new Event("click"));
  await settle();
  f.document.hidden = true;
  f.document.dispatchEvent(new Event("visibilitychange"));
  f.coast.dispatchEvent(new Event("playing"));
  f.coast.dispatchEvent(new Event("waiting"));
  assert.equal(f.hero.dataset.motion, "suspended");
  f.dispose();
});

test("a remembered pause never downloads video until explicitly played", async () => {
  const f = await fixture({ storedPause: true });
  assert.equal(f.coast.loads + f.mist.loads, 0);
  assert.equal(f.label.textContent, "Play motion");
  f.button.dispatchEvent(new Event("click"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.dispose();
});

test("offscreen, hidden-tab and page lifecycle suspend both layers", async () => {
  const f = await fixture();
  f.state.observer([{ isIntersecting: true, intersectionRatio: 0 }]);
  assert.equal(f.hero.dataset.motion, "suspended");
  assert.equal(f.coast.paused && f.mist.paused, true);
  assert.equal(f.callbacks.size, 0);
  f.state.observer([{ isIntersecting: true, intersectionRatio: 1 }]);
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.document.hidden = true;
  f.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.coast.paused && f.mist.paused, true);
  f.document.hidden = false;
  f.document.dispatchEvent(new Event("visibilitychange"));
  await settle();
  f.window.dispatchEvent(new Event("pagehide"));
  assert.equal(f.callbacks.size, 0);
  f.window.dispatchEvent(new Event("pageshow"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.dispose();
});

test("live reduced-motion changes restore the static poster", async () => {
  const f = await fixture();
  f.media.matches = true;
  f.media.dispatchEvent(new Event("change"));
  assert.equal(f.coast.hidden && f.canvas.hidden, true);
  assert.equal(f.coast.paused && f.mist.paused, true);
  f.media.matches = false;
  f.media.dispatchEvent(new Event("change"));
  await settle();
  assert.equal(f.coast.hidden || f.canvas.hidden, false);
  f.dispose();
});

test("missing or lost WebGL retains native coastal video without the mist", async () => {
  for (const graphics of [false, true]) {
    const f = await fixture({ graphics });
    if (graphics) f.canvas.dispatchEvent(new Event("webglcontextlost"));
    assert.equal(f.canvas.hidden, true);
    assert.equal(f.coast.hidden, false);
    assert.equal(f.coast.paused, false);
    assert.equal(f.mist.paused, true);
    f.dispose();
  }
});

test("video failure restores the poster; mist failure only removes the mist", async () => {
  const f = await fixture();
  f.mist.dispatchEvent(new Event("error"));
  assert.equal(f.canvas.hidden, true);
  assert.equal(f.coast.paused, false);
  f.coast.dispatchEvent(new Event("error"));
  assert.equal(f.hero.dataset.motion, "unavailable");
  assert.equal(f.coast.hidden && f.canvas.hidden && f.button.hidden, true);
  f.dispose();
});

test("autoplay rejection offers an explicit play button with a finished poster", async () => {
  const f = await fixture({ rejectPlay: true });
  assert.equal(f.hero.dataset.motion, "paused");
  assert.equal(f.label.textContent, "Play motion");
  assert.equal(f.coast.hidden, true);
  assert.equal(f.button.hidden, false);
  f.dispose();
});
