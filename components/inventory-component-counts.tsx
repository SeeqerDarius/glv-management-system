import Link from "next/link";
import { countComponentStock, linkAndCountComponent } from "@/actions/inventory-items";
import { assemblableUnits } from "@/lib/product-components";

export type InventoryComponentCount = {
  key: string;
  name: string;
  quantity: number;
  source: "item" | "product" | null;
  sourceId: string | null;
  stockOnHand: number | null;
};

export function ComponentCountForm({ item, view = "stock" }: { item: InventoryComponentCount; view?: "stock" | "items" }) {
  if (!item.source || !item.sourceId || item.stockOnHand === null) {
    return <form action={linkAndCountComponent} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="componentId" value={item.key} />
      <p className="w-full text-xs text-amber-800">Link an existing matching stock item or create one on the first count. Existing stock will stay unchanged.</p>
      <label className="space-y-1 text-xs">Counted stock
        <input required name="counted" type="number" min="0" max="100000" step="1" className="block w-24 rounded border bg-white p-2 text-sm" />
      </label>
      <label className="min-w-0 flex-1 space-y-1 text-xs">Reason
        <input required name="note" maxLength={500} placeholder="e.g. Opening count" className="block w-full rounded border bg-white p-2 text-sm" />
      </label>
      <button className="rounded border bg-white px-3 py-2 text-xs font-medium">Link and count</button>
    </form>;
  }
  return <form action={countComponentStock} className="flex flex-wrap items-end gap-2">
    <input type="hidden" name="source" value={item.source} />
    <input type="hidden" name="view" value={view} />
    <input type="hidden" name="id" value={item.sourceId} />
    <label className="space-y-1 text-xs">Counted stock
      <input required name="counted" type="number" min="0" max="100000" step="1" defaultValue={item.stockOnHand} className="block w-24 rounded border bg-white p-2 text-sm" />
    </label>
    <label className="min-w-0 flex-1 space-y-1 text-xs">Reason
      <input required name="note" maxLength={500} placeholder="e.g. Shelf count" className="block w-full rounded border bg-white p-2 text-sm" />
    </label>
    <button className="rounded border bg-white px-3 py-2 text-xs font-medium">Save count</button>
  </form>;
}

export function InventoryComponentCounts({ productId, items }: { productId: string; items: InventoryComponentCount[] }) {
  const possible = assemblableUnits(items.map((item) => ({ quantity: item.quantity, inventoryItemId: item.sourceId,
    stockOnHand: item.stockOnHand ?? 0 })));
  return <details className="mt-2 rounded border bg-gray-50 p-2 text-left">
    <summary className="cursor-pointer text-xs font-semibold text-green-800">Show {items.length} component items</summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs text-gray-600">Counts are shared across combos using the same stock source.</p>
      <p className="text-xs font-semibold text-green-800">{possible} additional combos can be assembled from these counts.</p>
      {items.map((item) => <div key={item.key} className="space-y-2 rounded border bg-white p-2">
        <p className="text-sm font-medium">{item.name} · {item.quantity} per combo</p>
        <p className="text-xs text-gray-600">{item.stockOnHand === null ? "Stock not linked" : `${item.stockOnHand} in stock`}</p>
        <ComponentCountForm item={item} />
      </div>)}
      <Link href={`/products/${productId}/edit`} className="text-xs text-green-800 underline">Edit component links</Link>
    </div>
  </details>;
}
