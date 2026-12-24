import assert from "node:assert/strict";
import { test } from "node:test";
import { assemblableUnits, parseComponentCost, resolveComponentSource, validateProductComponents } from "../lib/product-components";

test("costs are calculated in pesewas", () => {
  assert.equal(parseComponentCost("12.05"), 1205);
  assert.equal(parseComponentCost("0.001"), null);
  const result = validateProductComponents([
    { name: "Kettle", quantity: "2", unitCost: "12.05", inventoryItemId: "a" },
    { name: "Fan", quantity: "1", unitCost: "30.10", inventoryItemId: "b" },
  ]);
  assert.ok("totalPesewas" in result);
  assert.equal(result.totalPesewas, 5420);
});

test("first counts reuse one matching stock source and reject ambiguous matches", () => {
  assert.deepEqual(resolveComponentSource([], []), { kind: "create" });
  assert.deepEqual(resolveComponentSource([{ id: "i" }], []), { kind: "item", id: "i" });
  assert.deepEqual(resolveComponentSource([], [{ id: "p" }]), { kind: "product", id: "p" });
  assert.deepEqual(resolveComponentSource([{ id: "i" }], [{ id: "p" }]), { kind: "ambiguous" });
});

test("invalid and duplicate component links are rejected", () => {
  const part = { name: "Fan", quantity: 1, unitCost: "20", inventoryItemId: "a" };
  assert.ok("error" in validateProductComponents([part, part]));
  assert.ok("error" in validateProductComponents([{ ...part, quantity: -1 }]));
  assert.ok("error" in validateProductComponents([{ ...part, unitCost: "NaN" }]));
  assert.ok("error" in validateProductComponents([{ ...part, sourceProductId: "p" }]));
  assert.deepEqual(validateProductComponents([]), { items: [], totalPesewas: 0 });
});

test("assembly is limited by the scarcest linked item", () => {
  assert.equal(assemblableUnits([
    { inventoryItemId: "a", quantity: 2, stockOnHand: 5 },
    { inventoryItemId: "b", quantity: 1, stockOnHand: 8 },
  ]), 2);
  assert.equal(assemblableUnits([{ inventoryItemId: null, quantity: 1, stockOnHand: 20 }]), 0);
  assert.equal(assemblableUnits([]), 0);
  assert.equal(assemblableUnits([{ inventoryItemId: null, sourceProductId: "p", quantity: 2, stockOnHand: 7 }]), 3);
});
