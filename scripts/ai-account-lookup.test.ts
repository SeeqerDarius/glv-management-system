import assert from "node:assert/strict";
import { test } from "node:test";
import { supportAccountIdentifier } from "../lib/ai-account-lookup";

test("recognizes internal account IDs and readable account numbers", () => {
  assert.equal(supportAccountIdentifier("cmryhx6dv0000l704n3k8jkw8 which account is this?"), "cmryhx6dv0000l704n3k8jkw8");
  assert.equal(supportAccountIdentifier("cmryhx6dv0000l704n3k8jkw8"), "cmryhx6dv0000l704n3k8jkw8");
  assert.equal(supportAccountIdentifier("Tell me about glv/acc/mat8/26/000001"), "GLV/ACC/MAT8/26/000001");
});

test("does not treat unrelated IDs or multiple identifiers as an account lookup", () => {
  assert.equal(supportAccountIdentifier("Hello cmryhx6dv0000l704n3k8jkw8"), null);
  assert.equal(supportAccountIdentifier("Compare GLV/ACC/MAT8/26/000001 and GLV/ACC/MAT8/26/000002"), null);
  assert.equal(supportAccountIdentifier("What is GLV/PEP/26/002?"), null);
  assert.equal(supportAccountIdentifier("How much did GLV/ACC/MAT8/26/000001 pay this month?"), null);
});
