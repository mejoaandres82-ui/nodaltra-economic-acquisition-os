import test from "node:test";
import assert from "node:assert/strict";
import { validateOrganization, normalizeScreening } from "../src/screening.mjs";

test("validates supported segments and normalizes city", () => {
  const result = validateOrganization({ name:"Café Demo", segment:"restaurants" });
  assert.equal(result.city, "Querétaro");
  assert.equal(result.country, "MX");
});
test("rejects unsupported segment", () => {
  assert.throws(() => validateOrganization({ name:"Demo", segment:"other" }), /Invalid segment/);
});
test("screening scores are bounded and always require human review", () => {
  const result = normalizeScreening({ score:150, confidence:4, evidence:[] });
  assert.equal(result.score, 100);
  assert.equal(result.confidence, 1);
  assert.equal(result.humanReviewRequired, true);
});
