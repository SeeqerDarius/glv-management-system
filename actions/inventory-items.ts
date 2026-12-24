"use server";

import { Prisma, UserPermission } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/roles";
import { assemblableUnits, parseComponentCost } from "@/lib/product-components";
import { INVENTORY_REASONS, recordInventoryMovement } from "@/lib/inventory";

async function requireInventoryManager() {
  const session = await auth();
  if (!session?.user?.id || !hasPermission(session.user.role, session.user.permissions, UserPermission.MANAGE_PRODUCTS)) {
    throw new Error("Unauthorized");
  }
  return session.user.id;
}

function quantityFrom(value: FormDataEntryValue | null) {
  const text = String(value ?? "");
  const quantity = Number(text);
  return /^\d+$/.test(text) && Number.isSafeInteger(quantity) && quantity <= 100000 ? quantity : null;
}

function refreshInventory() {
  revalidatePath("/inventory", "layout");
  revalidatePath("/products", "layout");
}

export async function createInventoryItem(form: FormData): Promise<void> {
  const userId = await requireInventoryManager();
  const name = String(form.get("name") ?? "").trim();
  const cost = parseComponentCost(String(form.get("unitCost") ?? "").trim());
  const stock = quantityFrom(form.get("stock"));
  if (!name || name.length > 120 || cost === null || stock === null) redirect("/inventory/items?error=invalid");
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.create({ data: { name, unitCostPesewas: cost, stockOnHand: stock } });
      if (stock) await tx.inventoryItemMovement.create({ data: {
        inventoryItemId: item.id, delta: stock, balanceAfter: stock, reason: "OPENING", createdBy: userId,
      } });
      await tx.auditLog.create({ data: { userId, action: "CREATE_INVENTORY_ITEM", entity: "InventoryItem", entityId: item.id, newValue: JSON.stringify(item) } });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") redirect("/inventory/items?error=duplicate");
    throw error;
  }
  refreshInventory();
  redirect("/inventory/items?saved=1");
}

export async function adjustInventoryItem(form: FormData): Promise<void> {
  const userId = await requireInventoryManager();
  const id = String(form.get("id") ?? "");
  const quantity = quantityFrom(form.get("quantity"));
  const mode = String(form.get("mode") ?? "");
  const note = String(form.get("note") ?? "").trim().slice(0, 500);
  if (!id || quantity === null || !note || !["RECEIVED", "COUNT"].includes(mode) || (mode === "RECEIVED" && quantity === 0)) {
    redirect("/inventory/items?error=invalid");
  }
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUniqueOrThrow({ where: { id } });
      const next = mode === "COUNT" ? quantity : item.stockOnHand + quantity;
      if (next > 100000) throw new Error("STOCK_LIMIT");
      const delta = next - item.stockOnHand;
      if (!delta) return;
      await tx.inventoryItem.update({ where: { id }, data: { stockOnHand: next } });
      await tx.inventoryItemMovement.create({ data: { inventoryItemId: id, delta, balanceAfter: next, reason: mode, note, createdBy: userId } });
      await tx.auditLog.create({ data: { userId, action: "ADJUST_INVENTORY_ITEM", entity: "InventoryItem", entityId: id,
        oldValue: JSON.stringify({ stockOnHand: item.stockOnHand }), newValue: JSON.stringify({ stockOnHand: next, mode, note }) } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Error && error.message === "STOCK_LIMIT") redirect("/inventory/items?error=invalid");
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2025"].includes(error.code)) redirect("/inventory/items?error=retry");
    throw error;
  }
  refreshInventory();
  redirect("/inventory/items?saved=1");
}

export async function assembleProduct(form: FormData): Promise<void> {
  const userId = await requireInventoryManager();
  const productId = String(form.get("productId") ?? "");
  const quantity = quantityFrom(form.get("quantity"));
  const destination = `/inventory/${encodeURIComponent(productId)}`;
  if (!productId || !quantity) redirect(`${destination}?assembly=invalid`);
  try {
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUniqueOrThrow({ where: { id: productId },
        include: { components: { include: { inventoryItem: true, sourceProduct: true }, orderBy: { position: "asc" } } } });
      const parts = product.components.map((part) => ({ quantity: part.quantity, inventoryItemId: part.inventoryItemId,
        sourceProductId: part.sourceProductId, stockOnHand: part.inventoryItem?.stockOnHand ?? part.sourceProduct?.stockOnHand ?? 0 }));
      if (assemblableUnits(parts) < quantity) throw new Error("INSUFFICIENT_COMPONENTS");
      for (const part of product.components) {
        const used = part.quantity * quantity;
        if (part.sourceProductId) {
          await recordInventoryMovement(tx, { productId: part.sourceProductId, delta: -used,
            reason: INVENTORY_REASONS.COMPONENT_USED, createdBy: userId, clampAtZero: false,
            note: `Used in ${product.code}, ${quantity} unit(s)` });
          continue;
        }
        const id = part.inventoryItemId!;
        const item = await tx.inventoryItem.update({ where: { id }, data: { stockOnHand: { decrement: used } } });
        await tx.inventoryItemMovement.create({ data: { inventoryItemId: id, delta: -used, balanceAfter: item.stockOnHand,
          reason: "ASSEMBLED", note: `Product ${product.code}, ${quantity} unit(s)`, createdBy: userId } });
      }
      await recordInventoryMovement(tx, { productId, delta: quantity, reason: INVENTORY_REASONS.ASSEMBLED,
        note: "Assembled from inventory items", createdBy: userId });
      await tx.auditLog.create({ data: { userId, action: "ASSEMBLE_PRODUCT", entity: "Product", entityId: productId,
        newValue: JSON.stringify({ quantity, components: product.components.map((part) => ({ inventoryItemId: part.inventoryItemId, sourceProductId: part.sourceProductId, used: part.quantity * quantity })) }) } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_COMPONENTS") redirect(`${destination}?assembly=insufficient`);
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2025"].includes(error.code)) redirect(`${destination}?assembly=retry`);
    throw error;
  }
  refreshInventory();
  redirect(`${destination}?assembly=done`);
}
