import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const styles = readFileSync(new URL("../src/styles/hero-opening.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");

test("the opening holds then fades once, with only opacity and no layout changes", () => {
  assert.match(styles, /--hero-intro-hold:\s*3000ms/);
  assert.match(styles, /--hero-intro-fade:\s*1800ms/);
  assert.match(styles, /from\s*\{\s*opacity:\s*1;\s*\}\s*to\s*\{\s*opacity:\s*0;/);
  assert.match(styles, /var\(--hero-intro-hold\)\s+1\s+both/);
  assert.doesNotMatch(styles, /\binfinite\b|\btransform\s*:|\bdisplay\s*:|\bvisibility\s*:/);
});

test("motion preferences and playback state gate the identity fade", () => {
  assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*no-preference\)/);
  assert.match(styles, /animation-play-state:\s*paused/);
  assert.match(styles, /\[data-motion="running"\][^{]+\{\s*animation-play-state:\s*running/);
  assert.match(styles, /\[data-motion="reduced"\],\s*\[data-motion="unavailable"\][^{]+\{\s*animation:\s*none;\s*opacity:\s*1;/);
});

test("only the large identity fades; the semantic h1, navigation and controls remain", () => {
  assert.match(styles, /:is\(\.hero-triangle, \.hero-copy\)/);
  assert.doesNotMatch(styles, /\.site-header|\.motion-toggle|\.hero-bottom|\.poster-gallery/);
  assert.match(page, /<h1 id="hero-title">Out of the/);
  assert.match(page, /<nav aria-label="Primary navigation">/);
  assert.match(page, /<button class="motion-toggle"/);
  assert.match(page, /import "\.\.\/styles\/hero-opening.css"/);
});
