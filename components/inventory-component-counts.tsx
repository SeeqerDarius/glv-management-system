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
    return <form action={linkAndCountComponent} className="grid min-w-0 gap-3 @sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)] @sm:items-end">
      <input type="hidden" name="componentId" value={item.key} />
      <p className="text-sm text-amber-800 @sm:col-span-full">Link an existing matching stock item or create one on the first count. Existing stock will stay unchanged.</p>
      <label className="min-w-0 space-y-1 text-sm">Counted stock
        <input required name="counted" type="number" min="0" max="100000" step="1" className="block w-full min-w-0 rounded border bg-white p-2 text-sm" />
      </label>
      <label className="min-w-0 space-y-1 text-sm">Reason
        <input required name="note" maxLength={500} placeholder="e.g. Opening count" className="block w-full rounded border bg-white p-2 text-sm" />
      </label>
      <button className="justify-self-start rounded border bg-white px-3 py-2 text-sm font-medium @sm:col-span-full">Link and count</button>
    </form>;
  }
  return <form action={countComponentStock} className="grid min-w-0 gap-3 @sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)] @sm:items-end">
    <input type="hidden" name="source" value={item.source} />
    <input type="hidden" name="view" value={view} />
    <input type="hidden" name="id" value={item.sourceId} />
    <label className="min-w-0 space-y-1 text-sm">Counted stock
      <input required name="counted" type="number" min="0" max="100000" step="1" defaultValue={item.stockOnHand} className="block w-full min-w-0 rounded border bg-white p-2 text-sm" />
    </label>
    <label className="min-w-0 space-y-1 text-sm">Reason
      <input required name="note" maxLength={500} placeholder="e.g. Shelf count" className="block w-full rounded border bg-white p-2 text-sm" />
    </label>
    <button className="justify-self-start rounded border bg-white px-3 py-2 text-sm font-medium @sm:col-span-full">Save count</button>
  </form>;
}

export function InventoryComponentCounts({ productId, items }: { productId: string; items: InventoryComponentCount[] }) {
  const possible = assemblableUnits(items.map((item) => ({ quantity: item.quantity, inventoryItemId: item.sourceId,
    stockOnHand: item.stockOnHand ?? 0 })));
  return <details className="group min-w-0 rounded-lg border border-gray-200 bg-gray-50 text-left">
    <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-green-800 focus-visible:outline-2 focus-visible:outline-green-700">
      <span className="group-open:hidden">Show {items.length} component items</span>
      <span className="hidden group-open:inline">Hide {items.length} component items</span>
    </summary>
    <div className="space-y-3 border-t border-gray-200 p-4">
      <p className="text-sm text-gray-600">Counts are shared across combos using the same stock source.</p>
      <p className="text-sm font-semibold text-green-800">{possible} additional combos can be assembled from these counts.</p>
      <div className="grid gap-3 lg:grid-cols-2">{items.map((item) => <div key={item.key} className="@container min-w-0 space-y-3 rounded-lg border bg-white p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="font-medium">{item.name} · {item.quantity} per combo</p>
        <p className="text-sm text-gray-600">{item.stockOnHand === null ? "Stock not linked" : `${item.stockOnHand} in stock`}</p></div>
        <ComponentCountForm item={item} />
      </div>)}</div>
      <Link href={`/products/${productId}/edit`} className="text-xs text-green-800 underline">Edit component links</Link>
    </div>
  </details>;
}
