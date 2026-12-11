import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { approvedTrailer } from "../src/data/trailer.ts";
import { studioContent } from "../src/data/studio.ts";

const fixture = () => ({ src: "/media/test.mp4", captions: { src: "/media/test.vtt", language: "en", label: "English" }, transcript: "Test-only descriptive transcript." });

test("missing trailers stay absent and have no public watch control", () => {
  assert.equal(approvedTrailer(null), null);
  for (const content of Object.values(studioContent.productions)) assert.equal(content.trailer, null);
  const gateway = readFileSync(new URL("../src/components/ProductionGateway.astro", import.meta.url), "utf8");
  assert.match(gateway, /trailer && <TrailerPlayer/);
});

test("configured trailers require a descriptive transcript and labelled captions", () => {
  const value = fixture();
  assert.deepEqual(approvedTrailer(value), value);
  assert.throws(() => approvedTrailer({ ...value, transcript: " " }));
  assert.throws(() => approvedTrailer({ ...value, captions: { ...value.captions, src: "" } }));
  assert.throws(() => approvedTrailer({ ...value, captions: { ...value.captions, language: "" } }));
  assert.throws(() => approvedTrailer({ ...value, captions: { ...value.captions, label: " " } }));
});

test("asset URLs are local or HTTPS, with no executable schemes or credentials", () => {
  for (const src of ["javascript:alert(1)", "data:video/mp4;base64,AAAA", "http://example.com/clip.mp4", "//example.com/clip.mp4", "/\\example.com/clip.mp4", "https://u:p@example.com/clip.mp4", "#", "relative.mp4"]) {
    assert.throws(() => approvedTrailer({ ...fixture(), src }));
  }
  assert.equal(approvedTrailer({ ...fixture(), src: "https://cdn.example.com/clip.mp4" }).src, "https://cdn.example.com/clip.mp4");
});

test("modal and fallback markup retain controls, captions, transcript and no autoplay", () => {
  const media = readFileSync(new URL("../src/components/TrailerMedia.astro", import.meta.url), "utf8");
  const player = readFileSync(new URL("../src/components/TrailerPlayer.astro", import.meta.url), "utf8");
  const route = readFileSync(new URL("../src/pages/trailers/[production].astro", import.meta.url), "utf8");
  assert.match(media, /controls playsinline preload="none"/);
  assert.match(media, /kind="captions"/);
  assert.match(media, /Read descriptive transcript/);
  assert.match(media, /deferred \? undefined : trailer\.src/);
  assert.match(player, /<dialog[^>]+aria-labelledby/);
  assert.match(player, /data-trailer-close autofocus/);
  assert.match(player, /href=\{sitePath\(`\/trailers\/\$\{slug\}\//);
  assert.match(route, /return trailer \?/);
  assert.doesNotMatch(media + player, /\bautoplay\b|<iframe|<script[^>]+https:/);
});
