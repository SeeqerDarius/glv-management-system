import assert from "node:assert/strict";
import test from "node:test";
import { isExactCustomerDuplicate } from "../lib/customer-duplicates";

test("exact duplicate requires the same normalized full name and primary phone", () => {
  assert.equal(isExactCustomerDuplicate(
    { fullName: "Aba Mensah", phone: "024 123 4567" },
    "aba   mensah",
    "+233241234567",
  ), true);
  assert.equal(isExactCustomerDuplicate(
    { fullName: "Aba Mensah", phone: "024 123 4567" },
    "Aba Mensah",
    "0249998877",
  ), false);
  assert.equal(isExactCustomerDuplicate(
    { fullName: "Abigail Mensah", phone: "0241234567" },
    "Aba Mensah",
    "0241234567",
  ), false);
  assert.equal(isExactCustomerDuplicate(
    { fullName: "Aba Mensah", phone: null },
    "Aba Mensah",
    "",
  ), false);
});
