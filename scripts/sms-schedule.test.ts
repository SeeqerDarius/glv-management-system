import assert from "node:assert/strict";
import { test } from "node:test";
import { formatGhanaScheduledAt, parseGhanaScheduledAt, toGhanaDateTimeLocal } from "../lib/sms-schedule";

test("broadcast schedules parse as Ghana time and round-trip to the form value", () => {
  const parsed = parseGhanaScheduledAt("2026-12-20T14:35");
  assert.ok(parsed);
  assert.equal(parsed.toISOString(), "2026-12-20T14:35:00.000Z");
  assert.equal(toGhanaDateTimeLocal(parsed), "2026-12-20T14:35");
  assert.match(formatGhanaScheduledAt(parsed), /20 Dec 2026/);
});

test("broadcast schedules reject impossible dates and malformed values", () => {
  assert.equal(parseGhanaScheduledAt("2026-02-30T09:00"), null);
  assert.equal(parseGhanaScheduledAt("2026-12-20 09:00"), null);
  assert.equal(parseGhanaScheduledAt(""), null);
});
