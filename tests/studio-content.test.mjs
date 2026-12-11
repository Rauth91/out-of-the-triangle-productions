import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { businessDestination, seriesDestination, studioContent } from "../src/data/studio.ts";

const read = file => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
const people = read("components/StudioPeople.astro");
const contact = read("components/StudioContact.astro");
const gateway = read("components/ProductionGateway.astro");
const styles = read("styles/studio-content.css");
const page = read("pages/index.astro");

test("unprovided people, email, loglines and external destinations are not fabricated", () => {
  assert.deepEqual(studioContent.people, []);
  assert.equal(studioContent.businessEmail, null);
  assert.equal(studioContent.statementApproved, false);
  for (const production of Object.values(studioContent.productions)) {
    assert.equal(production.logline, null);
    assert.equal(production.website, null);
  }
});

test("series links require HTTPS and do not accept credentials or executable protocols", () => {
  assert.equal(seriesDestination(null), null);
  assert.equal(seriesDestination("  "), null);
  assert.equal(seriesDestination(" https://series.example/ "), "https://series.example/");
  for (const value of ["javascript:alert(1)", "http://series.example", "https://user:pass@series.example", "#", "/series"]) {
    assert.throws(() => seriesDestination(value));
  }
});

test("contact links require one real address and cannot inject mail headers", () => {
  assert.equal(businessDestination(null), null);
  assert.equal(businessDestination("  "), null);
  assert.equal(businessDestination(" hello@example.com "), "mailto:hello%40example.com");
  for (const value of ["hello", "hello@example.com?bcc=other@example.com", "hello@example.com other@example.com"]) {
    assert.throws(() => businessDestination(value));
  }
  assert.throws(() => businessDestination("hello@example.com\r\nBcc:other@example.com"));
});

test("the new content uses readable empty states rather than dead controls or fake forms", () => {
  assert.match(people, /Draft studio statement · For review/);
  assert.match(people, /studioContent\.people\.length/);
  assert.match(people, /names, roles and biographies are awaiting approved material/);
  assert.match(contact, /emailLink \?/);
  assert.match(contact, /public business email will be added here before launch/);
  assert.match(gateway, /website \?/);
  assert.match(gateway, /Series website forthcoming/);
  assert.doesNotMatch(people + contact + gateway, /href="#"|<form\b|<button\b|<script\b|aria-disabled/);
});

test("people and footer are linked, static and responsive without changing the hero", () => {
  assert.match(page, /href="#people">People/);
  assert.match(page, /<StudioPeople\s*\/>/);
  assert.match(page, /<StudioContact\s*\/>/);
  assert.match(people, /id="people" aria-labelledby="people-title"/);
  assert.match(contact, /id="contact"[\s\S]*aria-labelledby="contact-title"/);
  assert.match(styles, /@container[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.doesNotMatch(styles, /\.hero|\.film-poster|\banimation:|\btransition:/);
});
