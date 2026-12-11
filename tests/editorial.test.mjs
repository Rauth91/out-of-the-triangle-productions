import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/scripts/editorial.ts", import.meta.url), "utf8").replace(/if \(import\.meta\.hot\)[^\n]+/, "");
const script = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
function fixture({ reduced = false, saveData = false, storedPause = false, storage = true, offscreen = false, hidden = false, playback = "success" } = {}) {
  const el = (props = {}) => Object.assign(new EventTarget(), { hidden: true, dataset: {}, ...props });
  const label = el(), icon = el();
  const button = el({ querySelector: (s) => s.includes("label") ? label : icon });
  const plays = [];
  const video = el({
    dataset: { src: "/media/coast-loop.mp4" }, src: "", paused: true, playCalls: 0, loadCalls: 0, playback,
    hasAttribute(name) { return name === "src" && !!this.src; },
    removeAttribute() { this.src = ""; },
    load() { this.loadCalls++; }, pause() { this.paused = true; },
    play() {
      this.playCalls++;
      if (this.playback === "blocked") return Promise.reject(new Error("Autoplay blocked"));
      if (this.playback === "deferred") return new Promise((resolve, reject) => plays.push({ resolve: () => { this.paused = false; resolve(); }, reject }));
      this.paused = false;
      return Promise.resolve();
    },
  });
  const hero = el({ querySelector: (s) => s === ".edition-video" ? video : button, getBoundingClientRect: () => ({ top: offscreen ? 1200 : 0, bottom: 1700 }) });
  const document = el({ hidden, querySelector: () => hero });
  const media = el({ matches: reduced }), connection = el({ saveData }), window = new EventTarget();
  const stored = new Map();
  if (storedPause) stored.set("triangle-editorial-paused", "yes");
  const state = { observer: null, disconnected: false };
  const context = vm.createContext({
    document, window, navigator: { connection }, innerHeight: 1000, AbortController,
    matchMedia: () => media,
    sessionStorage: { getItem(k) { if (!storage) throw new Error("Blocked"); return stored.get(k); }, setItem(k, v) { if (!storage) throw new Error("Blocked"); stored.set(k, v); } },
    IntersectionObserver: class { constructor(fn) { state.observer = fn; } observe() {} disconnect() { state.disconnected = true; } },
  });
  vm.runInContext(script, context);
  return { hero, button, video, plays, label, icon, document, media, connection, window, stored, state, dispose: () => vm.runInContext("cleanup?.()", context) };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("editorial film starts only when allowed and pauses with persistence", async () => {
  const f = fixture();
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  assert.equal(f.hero.dataset.filmReady, "true");
  assert.equal(f.video.src, "/media/coast-loop.mp4");
  assert.equal(f.video.muted, true);
  assert.equal(f.button.hidden, false);
  f.button.dispatchEvent(new Event("click"));
  assert.equal(f.hero.dataset.motion, "paused");
  assert.equal(f.label.textContent, "Play film");
  assert.equal(f.video.paused, true);
  assert.equal(f.stored.get("triangle-editorial-paused"), "yes");
  f.button.dispatchEvent(new Event("click"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.dispose();
});

test("remembered pause is respected on first paint", () => {
  const f = fixture({ storedPause: true });
  assert.equal(f.hero.dataset.motion, "paused");
  assert.equal(f.label.textContent, "Play film");
  assert.equal(f.video.src, "");
  assert.equal(f.video.playCalls, 0);
  f.dispose();
});

test("reduced-motion and data-saving modes retain a poster without fetching video", () => {
  for (const settings of [{ reduced: true }, { saveData: true }]) {
    const f = fixture(settings);
    assert.equal(f.hero.dataset.motion, "still");
    assert.equal(f.button.hidden, true);
    assert.equal(f.video.src, "");
    assert.equal(f.video.playCalls, 0);
    f.dispose();
  }
});

test("live preference changes unload the film and restore the poster", async () => {
  const f = fixture();
  await settle();
  f.media.matches = true;
  f.media.dispatchEvent(new Event("change"));
  assert.equal(f.hero.dataset.motion, "still");
  assert.equal(f.video.src, "");
  assert.equal(f.video.paused, true);
  assert.equal(f.hero.dataset.filmReady, "false");
  f.media.matches = false;
  f.media.dispatchEvent(new Event("change"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.connection.saveData = true;
  f.connection.dispatchEvent(new Event("change"));
  assert.equal(f.hero.dataset.motion, "still");
  f.connection.saveData = false;
  f.connection.dispatchEvent(new Event("change"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.dispose();
});

test("offscreen, hidden and cached pages suspend video playback", async () => {
  const f = fixture();
  await settle();
  f.state.observer([{ isIntersecting: true, intersectionRatio: 0.03 }]);
  assert.equal(f.hero.dataset.motion, "suspended");
  assert.equal(f.video.paused, true);
  f.state.observer([{ isIntersecting: true, intersectionRatio: 1 }]);
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.document.hidden = true;
  f.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.hero.dataset.motion, "suspended");
  f.document.hidden = false;
  f.document.dispatchEvent(new Event("visibilitychange"));
  f.window.dispatchEvent(new Event("pagehide"));
  assert.equal(f.hero.dataset.motion, "suspended");
  f.window.dispatchEvent(new Event("pageshow"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.dispose();
});

test("blocked storage does not break the pause control", () => {
  const f = fixture({ storage: false });
  f.button.dispatchEvent(new Event("click"));
  assert.equal(f.hero.dataset.motion, "paused");
  f.dispose();
});

test("cleanup restores the still and removes live listeners", () => {
  const f = fixture();
  f.dispose();
  assert.equal(f.hero.dataset.motion, "still");
  assert.equal(f.button.hidden, true);
  assert.equal(f.video.paused, true);
  assert.equal(f.video.src, "");
  assert.equal(f.state.disconnected, true);
  f.button.dispatchEvent(new Event("click"));
  f.media.dispatchEvent(new Event("change"));
  assert.equal(f.hero.dataset.motion, "still");
});

test("initially hidden or offscreen heroes do not fetch footage", () => {
  for (const settings of [{ offscreen: true }, { hidden: true }]) {
    const f = fixture(settings);
    assert.equal(f.hero.dataset.motion, "suspended");
    assert.equal(f.video.src, "");
    assert.equal(f.video.playCalls, 0);
    f.dispose();
  }
});

test("autoplay rejection keeps the poster and offers an explicit retry", async () => {
  const f = fixture({ playback: "blocked" });
  await settle();
  assert.equal(f.hero.dataset.motion, "paused");
  assert.notEqual(f.hero.dataset.filmReady, "true");
  assert.equal(f.label.textContent, "Play film");
  f.video.playback = "success";
  f.button.dispatchEvent(new Event("click"));
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  f.dispose();
});

test("media failure returns to the poster and removes the unusable control", async () => {
  const f = fixture();
  await settle();
  f.video.dispatchEvent(new Event("error"));
  assert.equal(f.hero.dataset.motion, "still");
  assert.equal(f.hero.dataset.filmReady, "false");
  assert.equal(f.video.src, "");
  assert.equal(f.button.hidden, true);
  f.dispose();
});

test("a late play completion cannot override pause, preferences or cleanup", async () => {
  for (const cancel of [
    (f) => f.button.dispatchEvent(new Event("click")),
    (f) => { f.media.matches = true; f.media.dispatchEvent(new Event("change")); },
    (f) => f.dispose(),
  ]) {
    const f = fixture({ playback: "deferred" });
    assert.equal(f.hero.dataset.motion, "loading");
    assert.notEqual(f.hero.dataset.filmReady, "true");
    cancel(f);
    f.plays[0].resolve();
    await settle();
    assert.equal(f.video.paused, true);
    assert.notEqual(f.hero.dataset.motion, "running");
    assert.notEqual(f.hero.dataset.filmReady, "true");
    f.dispose();
  }
});

test("stale playback promises cannot cancel a newer permitted request", async () => {
  const f = fixture({ playback: "deferred" });
  f.button.dispatchEvent(new Event("click"));
  f.button.dispatchEvent(new Event("click"));
  f.plays[0].reject(new Error("Old request aborted"));
  await settle();
  assert.equal(f.hero.dataset.motion, "loading");
  f.plays[1].resolve();
  await settle();
  assert.equal(f.hero.dataset.motion, "running");
  assert.equal(f.video.paused, false);
  f.dispose();
});
