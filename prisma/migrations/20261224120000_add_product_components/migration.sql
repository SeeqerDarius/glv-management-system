-- Add itemized costs and separately tracked component stock. Existing stock is unchanged.
CREATE TABLE "InventoryItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL UNIQUE,
    "unitCostPesewas" INTEGER NOT NULL CHECK ("unitCostPesewas" >= 0),
    "stockOnHand" INTEGER NOT NULL DEFAULT 0 CHECK ("stockOnHand" >= 0)
);
CREATE TABLE "InventoryItemMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "inventoryItemId" TEXT NOT NULL REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "delta" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "InventoryItemMovement_inventoryItemId_createdAt_idx" ON "InventoryItemMovement"("inventoryItemId", "createdAt");
CREATE TABLE "ProductComponent" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL CHECK ("quantity" > 0),
    "unitCostPesewas" INTEGER NOT NULL CHECK ("unitCostPesewas" >= 0),
    "position" INTEGER NOT NULL,
    "inventoryItemId" TEXT REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "sourceProductId" TEXT REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProductComponent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProductComponent_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ProductComponent_productId_position_idx" ON "ProductComponent"("productId", "position");
CREATE UNIQUE INDEX "ProductComponent_productId_inventoryItemId_key" ON "ProductComponent"("productId", "inventoryItemId");
CREATE UNIQUE INDEX "ProductComponent_productId_sourceProductId_key" ON "ProductComponent"("productId", "sourceProductId");
CREATE INDEX "ProductComponent_sourceProductId_idx" ON "ProductComponent"("sourceProductId");
ALTER TABLE "ProductComponent" ADD CONSTRAINT "ProductComponent_single_source" CHECK ("inventoryItemId" IS NULL OR "sourceProductId" IS NULL);
ALTER TABLE "ProductComponent" ADD CONSTRAINT "ProductComponent_no_self_source" CHECK ("sourceProductId" IS NULL OR "sourceProductId" <> "productId");
ALTER TABLE "InventoryItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InventoryItemMovement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProductComponent" ENABLE ROW LEVEL SECURITY;
