import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const component = readFileSync(new URL("../src/components/ProductionPosters.astro", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles/production-posters.css", import.meta.url), "utf8");

test("frameless one-sheets have no script, pointer effect or animation", () => {
  assert.doesNotMatch(component, /<script\b|poster-gloss|data-gloss/);
  assert.doesNotMatch(styles, /poster-gloss|poster-zoom|poster-pointer|:hover|\banimation\s*:|\btransition\s*:|box-shadow\s*:|border\s*:/);
  const artRules = [...styles.matchAll(/\.film-poster[^{}]*\{([^{}]*)\}/g)];
  for (const rule of artRules) assert.doesNotMatch(rule[1], /(?:^|;)\s*transform\s*:/);
});

test("the dark two-poster gallery retains its portrait format and mobile stack", () => {
  assert.equal((component.match(/<article\b/g) ?? []).length, 2);
  assert.match(styles, /--poster-ground:\s*var\(--color-night\)/);
  assert.match(styles, /--poster-ratio:\s*2\s*\/\s*3/);
  assert.match(styles, /@container[\s\S]*grid-template-columns:\s*minmax\(0, 1fr\)/);
});

test("posters use equal grid tracks without a staggered second project", () => {
  assert.match(styles, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.doesNotMatch(styles, /poster-secondary-drop/);
  assert.doesNotMatch(styles, /\.poster-project--blitches\s*\{[^}]*margin/);
});

test("the compact pair budgets for viewport height without clipping expanded content", () => {
  assert.match(styles, /--poster-art-height:\s*clamp\(16rem, calc\(100svh - 18rem\), 32rem\)/);
  assert.match(styles, /--poster-pair-width:\s*calc\(var\(--poster-art-height\) \* 4 \/ 3 \+ var\(--poster-pair-gap\)\)/);
  assert.match(styles, /\.poster-gallery__header\s*\{[^}]*max-width:\s*var\(--poster-pair-width\)/);
  assert.match(styles, /--poster-mobile-width:\s*20rem/);
  const galleryRules = [...styles.matchAll(/\.poster-gallery(?:__pair|__inner)?\s*\{([^{}]*)\}/g)];
  for (const rule of galleryRules) assert.doesNotMatch(rule[1], /(?:^|;)\s*(?:height|max-height|overflow)\s*:/);
});

test("production names, honest labels and native keyboard disclosures remain in static HTML", () => {
  assert.match(component, /id="divine-title"/);
  assert.match(component, /id="blitches-title"/);
  assert.equal((component.match(/<details\b/g) ?? []).length, 2);
  assert.equal((component.match(/<summary aria-label="Project details:/g) ?? []).length, 2);
  assert.match(component, /Provisional selection/);
  assert.match(component, /Poster preview/);
  assert.match(component, /AI poster concept/);
  assert.match(component, /not official production artwork/);
});
