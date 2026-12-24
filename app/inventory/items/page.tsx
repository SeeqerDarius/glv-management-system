import Link from "next/link";
import { redirect } from "next/navigation";
import { UserPermission } from "@prisma/client";
import { createInventoryItem, adjustInventoryItem } from "@/actions/inventory-items";
import { auth } from "@/lib/auth";
import { formatMoney } from "@/lib/accounts";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/roles";

export default async function InventoryItemsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await auth();
  if (!hasPermission(session?.user?.role, session?.user?.permissions, UserPermission.MANAGE_PRODUCTS)) redirect("/dashboard");
  const { error, saved } = await searchParams;
  const [items, movements] = await Promise.all([
    prisma.inventoryItem.findMany({ orderBy: { name: "asc" } }),
    prisma.inventoryItemMovement.findMany({ take: 100, orderBy: { createdAt: "desc" }, include: { inventoryItem: { select: { name: true } } } }),
  ]);
  const input = "w-full rounded border bg-white p-2";
  return <div className="space-y-6">
    <div><Link className="text-sm text-green-800 underline" href="/inventory">Back to finished stock</Link>
      <h1 className="mt-2 text-2xl font-semibold">Component inventory</h1>
      <p className="text-sm text-gray-600">Track the individual items used to assemble finished products. Add items here, then link them in the product editor.</p></div>
    {error ? <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error === "duplicate" ? "An item with this name already exists." : error === "retry" ? "The stock changed during this action. Refresh and try again." : "Check the item details and quantities."}</p> : null}
    {saved ? <p role="status" className="rounded bg-green-50 p-3 text-green-800">Inventory saved.</p> : null}
    <form action={createInventoryItem} className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-3">
      <h2 className="font-semibold sm:col-span-full">Add inventory item</h2>
      <label className="space-y-1 text-sm">Item name<input required maxLength={120} name="name" className={input} placeholder="e.g. Electric kettle" /></label>
      <label className="space-y-1 text-sm">Unit cost (GHS)<input required name="unitCost" type="number" min="0" max="9999999.99" step="0.01" className={input} /></label>
      <label className="space-y-1 text-sm">Opening stock<input required name="stock" type="number" min="0" max="100000" step="1" defaultValue="0" className={input} /></label>
      <button className="rounded bg-green-800 px-4 py-2 text-white sm:col-span-full">Add item</button>
    </form>
    <section className="space-y-3"><h2 className="text-lg font-semibold">Items in stock</h2>
      {!items.length ? <p className="text-sm text-gray-600">No component items yet.</p> : items.map((item) => <article key={item.id} className="space-y-3 rounded-lg border bg-white p-4">
        <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{item.name}</h3><span>{item.stockOnHand} in stock · {formatMoney(item.unitCostPesewas / 100)} per item</span></div>
        <form action={adjustInventoryItem} className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto]">
          <input type="hidden" name="id" value={item.id} />
          <select name="mode" className={input} aria-label={`Action for ${item.name}`}><option value="RECEIVED">Receive stock</option><option value="COUNT">Set counted stock</option></select>
          <input required name="quantity" type="number" min="0" max="100000" step="1" className={input} placeholder="Quantity" aria-label="Quantity" />
          <input required name="note" maxLength={500} className={input} placeholder="Reason or reference" aria-label="Reason or reference" />
          <button className="rounded border px-3 py-2">Save</button>
        </form>
      </article>)}
    </section>
    <section className="space-y-2"><h2 className="text-lg font-semibold">Recent component movements</h2>
      {movements.map((move) => <div key={move.id} className="rounded border bg-white p-3 text-sm">
        {move.inventoryItem.name} · {move.reason} · {move.delta > 0 ? "+" : ""}{move.delta} · Balance {move.balanceAfter} · {move.createdAt.toISOString().slice(0, 10)}{move.note ? ` · ${move.note}` : ""}
      </div>)}
      {!movements.length ? <p className="text-sm text-gray-600">No movements yet.</p> : null}
    </section>
  </div>;
}
