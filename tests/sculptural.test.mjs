import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const motionSource = readFileSync(new URL("../src/scripts/sculptural-motion.ts", import.meta.url), "utf8").replaceAll("export ", "");
const controllerSource = readFileSync(new URL("../src/scripts/sculptural.ts", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "")
  .replace('await import("./sculptural-scene")', "await loadScene()")
  .replace(/if \(import\.meta\.hot\)[^\n]+/, "");
const compile = (source) => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
const motion = vm.createContext({});
vm.runInContext(compile(motionSource), motion);
const pose = (seconds) => vm.runInContext(`lightPose(${seconds})`, motion);
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

test("light loop is continuous, finite and periodic", () => {
  for (let time = 0; time < 18; time += 0.1) {
    const a = pose(time), b = pose(time + 18), next = pose(time + 1 / 30);
    for (const key of Object.keys(a)) {
      assert.ok(Number.isFinite(a[key]));
      assert.ok(Math.abs(a[key] - b[key]) < 1e-10);
      assert.ok(Math.abs(a[key] - next[key]) < 0.08);
    }
    assert.ok(a.y >= 7.2 && a.y <= 8.4);
  }
});

async function fixture({ reduced = false, saveData = false, storedPause = false, graphics = true, deferred = false } = {}) {
  const el = (props = {}) => Object.assign(new EventTarget(), { hidden: true, dataset: {}, ...props });
  const state = { imports: 0, scenes: 0, renders: [], disposed: 0, observer: null };
  const callbacks = new Map(), stored = new Map();
  if (storedPause) stored.set("triangle-sculptural-paused", "yes");
  const label = el(), icon = el();
  const hero = el({ getBoundingClientRect: () => ({ top: 0, bottom: 700 }) });
  const canvas = el(), container = el(), still = el();
  const button = el({ querySelector: (s) => s.includes("label") ? label : icon });
  const media = el({ matches: reduced }), connection = el({ saveData });
  const document = el({ hidden: false, querySelector: (s) => ({ ".sculpture-hero": hero, ".sculpture-scene": container, ".sculpture-canvas": canvas, ".sculpture-still": still, ".sculpture-toggle": button })[s] });
  const window = new EventTarget();
  const createSculpture = () => {
    state.scenes++;
    if (!graphics) throw new Error("No graphics");
    return { render: (t) => state.renders.push(t), resize() {}, dispose: () => state.disposed++ };
  };
  let id = 0, resolve;
  const pending = new Promise((r) => { resolve = r; });
  const context = vm.createContext({
    document, window, navigator: { connection }, innerHeight: 1000, AbortController,
    matchMedia: () => media,
    sessionStorage: { getItem: (k) => stored.get(k), setItem: (k, v) => stored.set(k, v) },
    loadScene: async () => { state.imports++; if (deferred) await pending; return { createSculpture }; },
    requestAnimationFrame: (fn) => { callbacks.set(++id, fn); return id; }, cancelAnimationFrame: (n) => callbacks.delete(n),
    IntersectionObserver: class { constructor(fn) { state.observer = fn; } observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  vm.runInContext(compile(motionSource + controllerSource), context);
  await settle();
  return { state, hero, canvas, still, button, label, media, connection, document, window, callbacks, stored, resolve,
    step(now) { const queued = [...callbacks.values()]; callbacks.clear(); queued.forEach((fn) => fn(now)); },
    dispose: () => vm.runInContext("cleanup?.()", context),
  };
}

test("lighting animates and pause freezes it with session persistence", async () => {
  const f = await fixture();
  assert.equal(f.hero.dataset.motion, "running");
  f.step(100); f.step(140);
  assert.ok(f.state.renders.at(-1) > 0);
  f.button.dispatchEvent(new Event("click"));
  assert.equal(f.hero.dataset.motion, "paused");
  assert.equal(f.label.textContent, "Play light");
  assert.equal(f.stored.get("triangle-sculptural-paused"), "yes");
  assert.equal(f.callbacks.size, 0);
  f.button.dispatchEvent(new Event("click"));
  assert.equal(f.callbacks.size, 1);
  f.dispose();
  assert.equal(f.callbacks.size, 0);
  assert.equal(f.state.disposed, 1);
});

test("remembered pause and reduced motion show a still rendered scene", async () => {
  for (const options of [{ storedPause: true }, { reduced: true }]) {
    const f = await fixture(options);
    assert.equal(f.canvas.hidden, false);
    assert.equal(f.callbacks.size, 0);
    assert.equal(f.state.renders.at(-1), 0);
    if (options.reduced) assert.equal(f.button.hidden, true);
    f.dispose();
  }
});

test("data saving skips the renderer download and keeps the fallback", async () => {
  const f = await fixture({ saveData: true });
  assert.equal(f.state.imports, 0);
  assert.equal(f.canvas.hidden, true);
  assert.equal(f.still.hidden, false);
  f.connection.saveData = false;
  f.connection.dispatchEvent(new Event("change"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.dispose();
});

test("visibility, page lifecycle and live reduced-motion changes stop the loop", async () => {
  const f = await fixture();
  f.state.observer([{ isIntersecting: false, intersectionRatio: 0 }]);
  assert.equal(f.callbacks.size, 0);
  f.state.observer([{ isIntersecting: true, intersectionRatio: 1 }]);
  assert.equal(f.callbacks.size, 1);
  f.document.hidden = true;
  f.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.callbacks.size, 0);
  f.document.hidden = false;
  f.document.dispatchEvent(new Event("visibilitychange"));
  f.window.dispatchEvent(new Event("pagehide"));
  assert.equal(f.callbacks.size, 0);
  f.window.dispatchEvent(new Event("pageshow"));
  assert.equal(f.callbacks.size, 1);
  f.media.matches = true;
  f.media.dispatchEvent(new Event("change"));
  assert.equal(f.hero.dataset.motion, "reduced");
  assert.equal(f.callbacks.size, 0);
  f.media.matches = false;
  f.media.dispatchEvent(new Event("change"));
  assert.equal(f.callbacks.size, 1);
  f.dispose();
});

test("unavailable or lost graphics restore the static logo", async () => {
  for (const graphics of [false, true]) {
    const f = await fixture({ graphics });
    if (graphics) f.canvas.dispatchEvent(new Event("webglcontextlost"));
    assert.equal(f.hero.dataset.motion, "unavailable");
    assert.equal(f.canvas.hidden, true);
    assert.equal(f.still.hidden, false);
    assert.equal(f.button.hidden, true);
    assert.equal(f.callbacks.size, 0);
    f.dispose();
  }
});

test("an interrupted renderer import never creates a stale scene", async () => {
  for (const action of ["dispose", "saveData", "offscreen"]) {
    const f = await fixture({ deferred: true });
    if (action === "dispose") f.dispose();
    if (action === "saveData") { f.connection.saveData = true; f.connection.dispatchEvent(new Event("change")); }
    if (action === "offscreen") f.state.observer([{ isIntersecting: false, intersectionRatio: 0 }]);
    f.resolve(); await settle();
    assert.equal(f.state.scenes, 0);
    if (action !== "dispose") f.dispose();
  }
});
