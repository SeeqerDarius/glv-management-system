export type ProductComponentInput = {
  name: string;
  quantity: number;
  unitCostPesewas: number;
  inventoryItemId: string | null;
  sourceProductId: string | null;
};

// Parse decimal currency without floating point rounding at the pesewa boundary.
export function parseComponentCost(value: string): number | null {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function validateProductComponents(value: unknown):
  | { items: ProductComponentInput[]; totalPesewas: number }
  | { error: string } {
  if (!Array.isArray(value) || value.length > 100) {
    return { error: "Provide at most 100 product items." };
  }
  const items: ProductComponentInput[] = [];
  let totalPesewas = 0;
  for (const row of value) {
    if (!row || typeof row !== "object") return { error: "Invalid product item." };
    const name = typeof row.name === "string" ? row.name.trim() : "";
    const quantity = typeof row.quantity === "string" && /^\d+$/.test(row.quantity)
      ? Number(row.quantity) : row.quantity;
    const cost = typeof row.unitCost === "string" ? parseComponentCost(row.unitCost.trim()) : null;
    if (!name || name.length > 120 || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000 || cost === null) {
      return { error: "Each item needs a name, a positive whole quantity and a valid unit cost (up to two decimals)." };
    }
    totalPesewas += quantity * cost;
    if (totalPesewas > 999999999) return { error: "The total item cost is too large." };
    const inventoryItemId = typeof row.inventoryItemId === "string" && row.inventoryItemId.trim()
      ? row.inventoryItemId.trim() : null;
    const sourceProductId = typeof row.sourceProductId === "string" && row.sourceProductId.trim()
      ? row.sourceProductId.trim() : null;
    if (inventoryItemId && sourceProductId) return { error: "Choose only one stock source per item." };
    if (inventoryItemId && items.some((item) => item.inventoryItemId === inventoryItemId)) {
      return { error: "Use each inventory item only once per product." };
    }
    if (sourceProductId && items.some((item) => item.sourceProductId === sourceProductId)) {
      return { error: "Use each stock product only once per product." };
    }
    items.push({ name, quantity, unitCostPesewas: cost, inventoryItemId, sourceProductId });
  }
  if (items.length && totalPesewas <= 0) return { error: "The total item cost must be greater than zero." };
  return { items, totalPesewas };
}

export function assemblableUnits(items: { quantity: number; inventoryItemId: string | null; sourceProductId?: string | null; stockOnHand: number }[]): number {
  if (!items.length || items.some((item) => (!item.inventoryItemId && !item.sourceProductId) || item.quantity < 1)) return 0;
  return Math.min(...items.map((item) => Math.floor(item.stockOnHand / item.quantity)));
}

export function resolveComponentSource(items: { id: string }[], products: { id: string }[]) {
  if (items.length + products.length > 1) return { kind: "ambiguous" } as const;
  if (items[0]) return { kind: "item", id: items[0].id } as const;
  if (products[0]) return { kind: "product", id: products[0].id } as const;
  return { kind: "create" } as const;
}
