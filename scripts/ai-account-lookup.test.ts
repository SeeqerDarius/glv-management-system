import assert from "node:assert/strict";
import { test } from "node:test";
import { supportAccountIdentifier } from "../lib/ai-account-lookup";
import { canLookupSupportStaff, getSupportStaffDetails } from "../lib/ai-support-data";

test("recognizes internal account IDs and readable account numbers", () => {
  assert.equal(supportAccountIdentifier("cmryhx6dv0000l704n3k8jkw8 which account is this?"), "cmryhx6dv0000l704n3k8jkw8");
  assert.equal(supportAccountIdentifier("cmryhx6dv0000l704n3k8jkw8"), "cmryhx6dv0000l704n3k8jkw8");
  assert.equal(supportAccountIdentifier("and this cmxoqryuj0015ju0773rd4ytj?"), "cmxoqryuj0015ju0773rd4ytj");
  assert.equal(supportAccountIdentifier("Tell me about glv/acc/mat8/26/000001"), "GLV/ACC/MAT8/26/000001");
});

test("recognizes staff profile questions and enforces View Staff permission", async () => {
  const id = "cmryhx6dv0000l704n3k8jkw8";
  assert.equal(supportAccountIdentifier(`Whose staff profile is ${id}?`), id);
  const staff = { role: "STAFF", staffId: null, permissions: [] };
  assert.equal(canLookupSupportStaff(staff), false);
  assert.equal(await getSupportStaffDetails(id, staff), null);
  assert.equal(canLookupSupportStaff({ ...staff, role: "ADMIN", permissions: ["VIEW_STAFF"] }), true);
  assert.equal(canLookupSupportStaff({ ...staff, role: "SUPER_ADMIN" }), true);
});

test("does not treat unrelated IDs or multiple identifiers as an account lookup", () => {
  assert.equal(supportAccountIdentifier("Hello cmryhx6dv0000l704n3k8jkw8"), null);
  assert.equal(supportAccountIdentifier("Compare GLV/ACC/MAT8/26/000001 and GLV/ACC/MAT8/26/000002"), null);
  assert.equal(supportAccountIdentifier("What is GLV/PEP/26/002?"), null);
  assert.equal(supportAccountIdentifier("How much did GLV/ACC/MAT8/26/000001 pay this month?"), null);
});
