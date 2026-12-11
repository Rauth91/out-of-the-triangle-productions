import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/scripts/title-reveals.ts", import.meta.url), "utf8")
  .replace("export function", "function")
  .split("const cleanup = setupTitleReveals();")[0];
const script = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness({ reduced = false, saved = false, paused = false, tops = [1000, 1800, 2600], delayed = false, reject = false } = {}) {
  const headings = ["type", "lines", "words"].map((mode, i) => ({
    dataset: { textReveal: mode },
    units: Array.from({ length: mode === "type" ? 12 : 3 }, () => ({ style: {} })),
    querySelectorAll() { return this.units; },
    getBoundingClientRect: () => ({ top: tops[i] }),
  }));
  const root = Object.assign(new EventTarget(), {
    hidden: false,
    fonts: { ready: Promise.resolve() },
    querySelectorAll: () => headings,
    querySelector: selector => selector === ".motion-toggle" ? button : hero,
  });
  const button = new EventTarget();
  const hero = { dataset: { motion: "running" } };
  const preference = Object.assign(new EventTarget(), { matches: reduced });
  const window = new EventTarget();
  const timelines = [], triggers = [];
  let imports = 0, refreshes = 0, resolveImport;
  const gsap = {
    registerPlugin() {},
    matchMedia() {
      let cleanup;
      return { add(_query, callback) { cleanup = callback(); }, revert() { cleanup?.(); } };
    },
    set(units, values) {
      for (const unit of units) {
        if (values.clearProps) unit.style = {};
        else Object.assign(unit.style, values);
      }
    },
    timeline(options) {
      const timeline = {
        options, plays: 0, killed: false,
        to(units, values) { this.units = units; this.values = values; return this; },
        play() { this.plays++; return this; },
        kill() { this.killed = true; },
      };
      timelines.push(timeline);
      return timeline;
    },
  };
  const ScrollTrigger = {
    create(options) {
      const trigger = { ...options, killed: false, kill() { this.killed = true; } };
      triggers.push(trigger);
      return trigger;
    },
    refresh() { refreshes++; },
  };
  const context = vm.createContext({
    document: root, window, navigator: { connection: { saveData: saved } },
    matchMedia: () => preference, sessionStorage: { getItem: () => paused ? "yes" : null },
    AbortController, queueMicrotask, innerHeight: 800,
    getComputedStyle: () => ({ getPropertyValue: name => ({
      "--reveal-type-duration": ".01", "--reveal-type-stagger": ".052",
      "--reveal-line-duration": ".72", "--reveal-line-stagger": ".16",
      "--reveal-word-duration": ".44", "--reveal-word-stagger": ".12",
      "--reveal-line-offset": "110", "--reveal-start": "85%",
    })[name] || "" }),
    loader: () => {
      imports++;
      if (reject) return Promise.reject(new Error("Network unavailable"));
      if (delayed) return new Promise(resolve => { resolveImport = () => resolve({ gsap, ScrollTrigger }); });
      return Promise.resolve({ gsap, ScrollTrigger });
    },
  });
  vm.runInContext(script, context);
  const cleanup = vm.runInContext("setupTitleReveals(document, loader)", context);
  return { root, button, hero, preference, window, headings, timelines, triggers, cleanup,
    get imports() { return imports; }, get refreshes() { return refreshes; }, resolve: () => resolveImport() };
}

test("motion preferences prevent loading or concealing any text", async () => {
  for (const options of [{ reduced: true }, { saved: true }, { paused: true }]) {
    const h = harness(options);
    await tick();
    assert.equal(h.imports, 0);
    assert.ok(h.headings.every(heading => heading.units.every(unit => Object.keys(unit.style).length === 0)));
    h.cleanup();
  }
});

test("already-visible headings remain static; offscreen headings reveal once and restore normal styles", async () => {
  const h = harness({ tops: [100, 1800, 2600] });
  await tick();
  assert.equal(h.headings[0].dataset.revealState, "complete");
  assert.equal(h.triggers.length, 2);
  h.triggers[0].onEnter();
  assert.equal(h.headings[1].dataset.revealState, "playing");
  h.timelines[0].options.onComplete();
  h.triggers[0].onEnterBack();
  assert.equal(h.timelines[0].plays, 1);
  assert.equal(h.triggers[0].killed, true);
  assert.equal(h.headings[1].dataset.revealState, "complete");
  assert.ok(h.headings[1].units.every(unit => Object.keys(unit.style).length === 0));
  h.cleanup();
});

test("fast scrolling and hidden tabs never strand partially revealed words", async () => {
  const h = harness();
  await tick();
  h.triggers[0].onEnter();
  h.triggers[0].onLeave();
  h.triggers[1].onEnter();
  h.root.hidden = true;
  h.root.dispatchEvent(new Event("visibilitychange"));
  assert.equal(h.headings[0].dataset.revealState, "complete");
  assert.equal(h.headings[1].dataset.revealState, "complete");
  assert.equal(h.headings[2].dataset.revealState, "ready");
  h.cleanup();
});

test("live reduced-motion and the existing pause button finish all text immediately", async () => {
  for (const action of ["preference", "button", "pagehide"]) {
    const h = harness();
    await tick();
    h.triggers[0].onEnter();
    if (action === "preference") {
      h.preference.matches = true;
      h.preference.dispatchEvent(new Event("change"));
    } else if (action === "button") {
      h.hero.dataset.motion = "paused";
      h.button.dispatchEvent(new Event("click"));
    } else h.window.dispatchEvent(new Event("pagehide"));
    await tick();
    assert.ok(h.headings.every(heading => heading.dataset.revealState === "complete"));
    assert.ok(h.headings.every(heading => heading.units.every(unit => Object.keys(unit.style).length === 0)));
    h.cleanup();
  }
});

test("failed or late imports leave static content and cleaned-up pages untouched", async () => {
  for (const outcome of ["failed", "disposed", "reduced"]) {
    const h = harness({ delayed: outcome !== "failed", reject: outcome === "failed" });
    if (outcome === "disposed") h.cleanup();
    if (outcome === "reduced") {
      h.preference.matches = true;
      h.preference.dispatchEvent(new Event("change"));
    }
    if (outcome !== "failed") h.resolve();
    await tick();
    assert.equal(h.triggers.length, 0);
    assert.ok(h.headings.every(heading => heading.units.every(unit => Object.keys(unit.style).length === 0)));
    h.cleanup();
  }
});

test("font readiness and disclosure changes refresh trigger positions; disposal removes listeners", async () => {
  const h = harness();
  await tick();
  const initial = h.refreshes;
  assert.ok(initial > 0);
  h.root.dispatchEvent(new Event("toggle"));
  assert.equal(h.refreshes, initial + 1);
  h.cleanup();
  h.root.dispatchEvent(new Event("toggle"));
  assert.equal(h.refreshes, initial + 1);
});

test("accessible full text is rendered separately from visual units, with no live region", () => {
  const markup = readFileSync(new URL("../src/components/TitleReveal.astro", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles/title-reveals.css", import.meta.url), "utf8");
  assert.match(markup, /title-reveal__accessible">\{text\}/);
  assert.match(markup, /title-reveal__visual" aria-hidden="true"/);
  assert.doesNotMatch(markup, /aria-live|role="status"/);
  assert.match(css, /prefers-reduced-motion: reduce\), print/);
  assert.match(css, /opacity: 1 !important; transform: none !important/);
});
