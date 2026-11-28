import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateCard, cardCandidates } from "../validate.js";

const good = JSON.parse(await readFile(new URL("./valid-card.json", import.meta.url), "utf8"));

test("a complete 1.0 card has no errors or warnings", () => {
  const r = validateCard(good);
  assert.equal(r.shape, "1.0");
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

test("a 0.3 card is accepted with a layout warning", () => {
  const { supportedInterfaces, ...rest } = good;
  const r = validateCard({ ...rest, url: "https://agent.example.com/a2a", protocolVersion: "0.3.0" });
  assert.equal(r.shape, "0.3");
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some(w => w.includes("0.3 layout")));
});

test("missing description and endpoint are errors", () => {
  const { description, supportedInterfaces, ...rest } = good;
  const r = validateCard(rest);
  assert.ok(r.errors.some(e => e.includes('"description"')));
  assert.ok(r.errors.some(e => e.includes("No endpoint found")));
});

test("duplicate skill ids are an error", () => {
  const r = validateCard({ ...good, skills: [good.skills[0], good.skills[0]] });
  assert.ok(r.errors.includes("Two or more skills share the same id."));
});

test("non-objects are rejected", () => {
  assert.equal(validateCard([]).errors.length, 1);
  assert.equal(validateCard(null).errors.length, 1);
});

test("a domain expands to the current path, then the older one", () => {
  assert.deepEqual(cardCandidates("example.com"), [
    "https://example.com/.well-known/agent-card.json",
    "https://example.com/.well-known/agent.json",
  ]);
  assert.throws(() => cardCandidates("http://example.com"));
  assert.throws(() => cardCandidates("localhost"));
});
