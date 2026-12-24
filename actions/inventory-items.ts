"use server";

import { Prisma, UserPermission } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/roles";
import { assemblableUnits, parseComponentCost, resolveComponentSource } from "@/lib/product-components";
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

/** Count the shared physical stock behind a component shown in a combo. */
export async function countComponentStock(form: FormData): Promise<void> {
  const userId = await requireInventoryManager();
  const source = String(form.get("source") ?? "");
  const id = String(form.get("id") ?? "");
  const counted = quantityFrom(form.get("counted"));
  const note = String(form.get("note") ?? "").trim().slice(0, 500);
  const destination = form.get("view") === "items" ? "/inventory?tab=items&" : "/inventory?";
  if (!id || counted === null || !note || !["item", "product"].includes(source)) {
    redirect(`${destination}componentCount=invalid`);
  }
  try {
    await prisma.$transaction(async (tx) => {
      if (source === "product") {
        await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${id} FOR UPDATE`;
        const product = await tx.product.findUniqueOrThrow({ where: { id } });
        if (product.stockOnHand === counted) return;
        const movement = await recordInventoryMovement(tx, { productId: id, delta: counted - product.stockOnHand,
          reason: INVENTORY_REASONS.CORRECTION, note, createdBy: userId });
        await tx.auditLog.create({ data: { userId, action: "CORRECT_STOCK", entity: "Product", entityId: id,
          oldValue: JSON.stringify({ stockOnHand: movement.balanceBefore }), newValue: JSON.stringify({ stockOnHand: counted, note }) } });
      } else {
        await tx.$queryRaw`SELECT "id" FROM "InventoryItem" WHERE "id" = ${id} FOR UPDATE`;
        const item = await tx.inventoryItem.findUniqueOrThrow({ where: { id } });
        const delta = counted - item.stockOnHand;
        if (!delta) return;
        await tx.inventoryItem.update({ where: { id }, data: { stockOnHand: counted } });
        await tx.inventoryItemMovement.create({ data: { inventoryItemId: id, delta, balanceAfter: counted, reason: "COUNT", note, createdBy: userId } });
        await tx.auditLog.create({ data: { userId, action: "ADJUST_INVENTORY_ITEM", entity: "InventoryItem", entityId: id,
          oldValue: JSON.stringify({ stockOnHand: item.stockOnHand }), newValue: JSON.stringify({ stockOnHand: counted, note }) } });
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2025"].includes(error.code)) {
      redirect(`${destination}componentCount=retry`);
    }
    throw error;
  }
  refreshInventory();
  redirect(`${destination}componentCount=saved`);
}

/** Turn an existing cost-only component into a shared stock record on first count. */
export async function linkAndCountComponent(form: FormData): Promise<void> {
  const userId = await requireInventoryManager();
  const componentId = String(form.get("componentId") ?? "");
  const counted = quantityFrom(form.get("counted"));
  const note = String(form.get("note") ?? "").trim().slice(0, 500);
  if (!componentId || counted === null || !note) redirect("/inventory?componentCount=invalid");
  let linkedExisting = false;
  try {
    await prisma.$transaction(async (tx) => {
      const part = await tx.productComponent.findUniqueOrThrow({ where: { id: componentId } });
      if (part.inventoryItemId || part.sourceProductId) throw new Error("ALREADY_LINKED");
      const [items, products] = await Promise.all([
        tx.inventoryItem.findMany({ where: { name: { equals: part.name, mode: "insensitive" } }, select: { id: true }, take: 2 }),
        tx.product.findMany({ where: { id: { not: part.productId }, name: { equals: part.name, mode: "insensitive" } }, select: { id: true }, take: 2 }),
      ]);
      const source = resolveComponentSource(items, products);
      if (source.kind === "ambiguous") throw new Error("AMBIGUOUS_SOURCE");
      linkedExisting = source.kind !== "create";
      let inventoryItemId = source.kind === "item" ? source.id : undefined;
      const sourceProductId = source.kind === "product" ? source.id : undefined;
      if (!linkedExisting) {
        const item = await tx.inventoryItem.create({ data: { name: part.name, unitCostPesewas: part.unitCostPesewas, stockOnHand: counted } });
        inventoryItemId = item.id;
        if (counted) await tx.inventoryItemMovement.create({ data: { inventoryItemId: item.id, delta: counted, balanceAfter: counted,
          reason: "OPENING", note, createdBy: userId } });
        await tx.auditLog.create({ data: { userId, action: "CREATE_INVENTORY_ITEM", entity: "InventoryItem", entityId: item.id,
          newValue: JSON.stringify({ ...item, note }) } });
      }
      await tx.productComponent.update({ where: { id: componentId }, data: { inventoryItemId, sourceProductId } });
      await tx.auditLog.create({ data: { userId, action: "LINK_PRODUCT_COMPONENT", entity: "Product", entityId: part.productId,
        newValue: JSON.stringify({ componentId, inventoryItemId, sourceProductId }) } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Error && error.message === "AMBIGUOUS_SOURCE") redirect("/inventory?componentCount=ambiguous");
    if ((error instanceof Error && error.message === "ALREADY_LINKED") ||
      (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002", "P2025"].includes(error.code))) {
      redirect("/inventory?componentCount=retry");
    }
    throw error;
  }
  refreshInventory();
  redirect(`/inventory?componentCount=${linkedExisting ? "linked" : "saved"}`);
}
