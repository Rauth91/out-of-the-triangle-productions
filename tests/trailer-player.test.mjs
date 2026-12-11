import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/scripts/trailer-player.ts", import.meta.url), "utf8")
  .replace("export function", "function")
  .replace(/if \(import\.meta\.hot\)[^\n]+/, "");
const script = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;

function fixture({ supported = true, throws = false } = {}) {
  const root = Object.assign(new EventTarget(), { hidden: false, activeElement: null });
  const el = (props = {}) => Object.assign(new EventTarget(), {
    attrs: {}, dataset: {}, hidden: false, textContent: "", isConnected: true,
    setAttribute(name, value) { this.attrs[name] = value; },
    removeAttribute(name) { delete this.attrs[name]; if (name === "src") this.src = ""; },
    focus() { root.activeElement = this; },
    ...props,
  });
  const trigger = el(), close = el(), status = el(), captionError = el({ hidden: true });
  const track = el({ src: "", dataset: { src: "/media/test.vtt" } });
  const video = el({ src: "", dataset: { src: "/media/test.mp4" }, paused: true, ended: false, loads: 0, preload: "none", plays: 0,
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event("pause")); } },
    load() { this.loads++; },
    play() { this.plays++; this.paused = false; },
    querySelectorAll: () => [track],
  });
  const dialog = el({ id: "trailer-test", open: false,
    showModal: supported ? function () { if (throws) throw new Error("unsupported"); this.open = true; } : undefined,
    close() { this.open = false; this.dispatchEvent(new Event("close")); },
  });
  const nodes = { "[data-trailer-trigger]": trigger, dialog, "[data-trailer-close]": close, video, "[data-trailer-status]": status, track, "[data-caption-error]": captionError };
  const player = el({ querySelector: selector => nodes[selector] });
  const media = el({ querySelector: selector => nodes[selector], closest: () => dialog });
  root.querySelectorAll = selector => selector === "[data-trailer-media]" ? [media] : [player];
  const window = new EventTarget();
  const context = vm.createContext({ document: root, window, AbortController });
  vm.runInContext(script, context);
  const click = (target, options = {}) => {
    const event = Object.assign(new Event("click", { cancelable: true }), { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...options });
    target.dispatchEvent(event);
    return event;
  };
  return { root, window, trigger, close, dialog, video, track, status, captionError, click, dispose: () => vm.runInContext("cleanup()", context) };
}

test("opening requests media only after activation, focuses Close and never autoplays", () => {
  const f = fixture();
  assert.equal(f.video.src, "");
  assert.equal(f.video.loads, 0);
  assert.equal(f.click(f.trigger).defaultPrevented, true);
  assert.equal(f.dialog.open, true);
  assert.equal(f.root.activeElement, f.close);
  assert.equal(f.video.src, "/media/test.mp4");
  assert.equal(f.track.src, "/media/test.vtt");
  assert.equal(f.video.preload, "metadata");
  assert.equal(f.video.plays, 0);
  f.dispose();
});

test("close stops and unloads playback, restores focus and allows a clean reopen", () => {
  const f = fixture();
  f.click(f.trigger);
  f.video.play();
  f.click(f.close);
  assert.equal(f.dialog.open, false);
  assert.equal(f.video.paused, true);
  assert.equal(f.video.src + f.track.src, "");
  assert.equal(f.root.activeElement, f.trigger);
  f.click(f.trigger);
  assert.equal(f.video.src, "/media/test.mp4");
  assert.equal(f.video.paused, true);
  f.dispose();
});

test("unsupported dialogs, failed showModal and modified clicks keep the fallback link", () => {
  for (const options of [{ supported: false }, { throws: true }, {}]) {
    const f = fixture(options);
    assert.equal(f.click(f.trigger, options.supported === false || options.throws ? {} : { ctrlKey: true }).defaultPrevented, false);
    assert.equal(f.video.loads, 0);
    assert.equal(f.dialog.open, false);
    f.dispose();
  }
});

test("media failures, captions and loading have readable states", () => {
  const f = fixture();
  f.click(f.trigger);
  for (const [type, text] of [["loadstart", "Loading"], ["waiting", "Buffering"], ["error", "could not load"], ["playing", "Playing"]]) {
    f.video.dispatchEvent(new Event(type));
    assert.match(f.status.textContent, new RegExp(text));
  }
  f.track.dispatchEvent(new Event("error"));
  assert.equal(f.captionError.hidden, false);
  f.track.dispatchEvent(new Event("load"));
  assert.equal(f.captionError.hidden, true);
  f.dispose();
});

test("hidden pages pause user playback without restarting sound on return", () => {
  const f = fixture();
  f.click(f.trigger);
  f.video.play();
  f.root.hidden = true;
  f.root.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.video.paused, true);
  f.root.hidden = false;
  f.root.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.video.plays, 1);
  f.video.play();
  f.window.dispatchEvent(new Event("pagehide"));
  assert.equal(f.video.paused, true);
  f.dispose();
});

test("queued close after a rapid reopen cannot unload the current video", () => {
  const f = fixture();
  f.click(f.trigger);
  f.dialog.dispatchEvent(new Event("close"));
  assert.equal(f.video.src, "/media/test.mp4");
  f.dispose();
  assert.equal(f.dialog.open, false);
  assert.equal(f.video.src, "");
  assert.equal(f.trigger.attrs["aria-haspopup"], undefined);
  assert.equal(f.click(f.trigger).defaultPrevented, false);
});
