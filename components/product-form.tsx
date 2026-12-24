"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
} from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { Product } from "@prisma/client";
import type { ProductFormState } from "@/actions/products";
import { Button } from "@/components/ui/button";
import { GlvLoading } from "@/components/glv-loading";
import { ProductImagePreview } from "@/components/product-image-preview";
import { productCategories } from "@/lib/product-categories";
import { parseComponentCost } from "@/lib/product-components";

type ProductFormProps = {
  action: (
    state: ProductFormState,
    formData: FormData
  ) => Promise<ProductFormState>;
  product?: Product & { components?: { name: string; quantity: number; unitCostPesewas: number; inventoryItemId: string | null; sourceProductId: string | null }[] };
  inventoryItems?: { id: string; name: string; unitCostPesewas: number }[];
  stockProducts?: { id: string; name: string; costPrice: number }[];
  submitLabel: string;
  defaultDailyAmount?: number;
  defaultDuration?: number;
  categories?: string[];
};

const initialState: ProductFormState = {};

function FieldError({ message }: { message?: string }) {
  if (!message) return null;

  return <p className="text-sm text-red-700">{message}</p>;
}

function money(value: number) {
  if (!Number.isFinite(value)) return "GHS 0.00";
  return `GHS ${value.toFixed(2)}`;
}

export function ProductForm({
  action,
  product,
  submitLabel,
  defaultDailyAmount = 0,
  defaultDuration = 184,
  categories,
  inventoryItems = [],
  stockProducts = [],
}: ProductFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [dailyAmount, setDailyAmount] = useState(
    product?.dailyAmount ?? defaultDailyAmount
  );
  const [duration, setDuration] = useState(product?.duration ?? defaultDuration);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [manualCost, setManualCost] = useState(String(product?.costPrice ?? ""));
  const [items, setItems] = useState(() => (product?.components ?? []).map((item, index) => ({
    key: index, name: item.name, quantity: String(item.quantity), unitCost: (item.unitCostPesewas / 100).toFixed(2), inventoryItemId: item.inventoryItemId ?? "", sourceProductId: item.sourceProductId ?? "",
  })));
  const [nextItemKey, setNextItemKey] = useState(items.length);
  const itemTotal = items.reduce((total, item) =>
    total + (parseComponentCost(item.unitCost) ?? 0) * (Number(item.quantity) || 0), 0);

  function changeItem(key: number, field: "name" | "quantity" | "unitCost", value: string) {
    setItems((current) => current.map((item) => item.key === key ? { ...item, [field]: value } : item));
  }

  const calculatedLayawayPrice = useMemo(() => {
    return dailyAmount * duration;
  }, [dailyAmount, duration]);
  const categoryOptions = categories?.length
    ? categories
    : productCategories.map((category) => category.label);
  const visibleCategoryOptions =
    product?.category && !categoryOptions.includes(product.category)
      ? [...categoryOptions, product.category].sort((a, b) => a.localeCompare(b))
      : categoryOptions;

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setPreviewUrl(file ? URL.createObjectURL(file) : null);
  }

  return (
    <form
      action={formAction}
      encType="multipart/form-data"
      className="space-y-4 rounded-lg border bg-white p-5"
    >
      {product ? <input type="hidden" name="id" value={product.id} /> : null}
      {state.duplicateWarning ? (
        <input type="hidden" name="confirmDuplicate" value="true" />
      ) : null}

      {state.duplicateWarning ? (
        <div className="flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-semibold">Possible duplicate found</p>
            <p className="mt-1">{state.duplicateWarning}</p>
          </div>
        </div>
      ) : null}

      {state.errors?.form ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.errors.form}
        </p>
      ) : null}

      <label className="block space-y-1">
        <span className="text-sm font-medium text-gray-700">Product Name</span>
        <input
          name="name"
          defaultValue={product?.name ?? ""}
          className="w-full rounded border p-3"
          required
        />
        <FieldError message={state.errors?.name} />
      </label>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-gray-700">Product code</span>
        <input
          name="code"
          defaultValue={product?.code ?? ""}
          readOnly={Boolean(product)}
          maxLength={18}
          placeholder="e.g. MAT8"
          className="w-full rounded border p-3 uppercase"
        />
        <span className="block text-xs text-gray-500">
          {product ? "The code is permanent." : "Optional. Leave blank to generate a code automatically."}
        </span>
        <FieldError message={state.errors?.code} />
      </label>

      <div className="space-y-2 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4">
        <div className="flex items-start gap-3">
          <ProductImagePreview
            src={previewUrl ?? product?.imageUrl}
            alt={product?.name ?? "Product image placeholder"}
            className="size-16 bg-white"
            iconClassName="size-7"
            previewTitle={product?.name ?? "Selected product picture"}
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="text-sm font-medium text-gray-800">Product Picture</p>
              <p className="mt-0.5 text-xs text-gray-500">
                Upload a clear product image for staff to recognize it during selection.
              </p>
            </div>
            <input
              name="image"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleImageChange}
              className="block w-full rounded border bg-white p-2 text-sm"
            />
            {previewUrl ? (
              <p className="text-xs font-medium text-green-700">
                Preview ready. Save changes to upload this picture.
              </p>
            ) : null}
            {product?.imageUrl ? (
              <label className="flex items-center gap-2 text-xs font-medium text-gray-600">
                <input type="checkbox" name="removeImage" className="size-4" />
                Remove current picture
              </label>
            ) : null}
            <FieldError message={state.errors?.image} />
          </div>
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-gray-700">Description</span>
        <textarea
          name="description"
          defaultValue={product?.description ?? ""}
          className="min-h-24 w-full rounded border p-3"
          placeholder="Product specification or procurement notes"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-gray-700">Category</span>
        <select
          name="category"
          defaultValue={product?.category ?? ""}
          className="w-full rounded border p-3"
          required
        >
          <option value="">Select category</option>
          {visibleCategoryOptions.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
        <FieldError message={state.errors?.category} />
      </label>

      <section className="space-y-3 rounded-lg border bg-gray-50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold text-gray-950">Product items and costs</h2>
            <p className="text-sm text-gray-600">List the items in one product. Their quantities and unit costs make up its cost price.</p>
          </div>
          <button type="button" className="rounded border bg-white px-3 py-2 text-sm font-medium" disabled={items.length >= 100}
            onClick={() => {
              setItems((current) => [...current, { key: nextItemKey, name: "", quantity: "1", unitCost: "", inventoryItemId: "", sourceProductId: "" }]);
              setNextItemKey((key) => key + 1);
            }}>Add item</button>
        </div>
        <input type="hidden" name="components" value={JSON.stringify(items.map(({ name, quantity, unitCost, inventoryItemId, sourceProductId }) => ({ name, quantity, unitCost, inventoryItemId, sourceProductId })))} />
        {items.map((item, index) => (
          <div key={item.key} className="grid gap-2 rounded border bg-white p-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
            <label className="space-y-1 text-sm sm:col-span-full">Inventory item
              <select className="w-full rounded border p-2" value={item.inventoryItemId ? `item:${item.inventoryItemId}` : item.sourceProductId ? `product:${item.sourceProductId}` : ""} onChange={(event) => {
                const value = event.target.value;
                const selected = inventoryItems.find((entry) => `item:${entry.id}` === value);
                const product = stockProducts.find((entry) => `product:${entry.id}` === value);
                setItems((current) => current.map((row) => row.key === item.key ? {
                  ...row, inventoryItemId: selected?.id ?? "", sourceProductId: product?.id ?? "", ...(selected ? { name: selected.name, unitCost: (selected.unitCostPesewas / 100).toFixed(2) } : product ? { name: product.name, unitCost: product.costPrice.toFixed(2) } : {}),
                } : row));
              }}>
                <option value="">Unlinked cost item</option>
                <optgroup label="Component inventory">{inventoryItems.map((entry) => <option key={entry.id} value={`item:${entry.id}`}>{entry.name}</option>)}</optgroup>
                <optgroup label="Existing products">{stockProducts.map((entry) => <option key={entry.id} value={`product:${entry.id}`}>{entry.name}</option>)}</optgroup>
              </select>
            </label>
            <label className="space-y-1 text-sm">Item {index + 1}<input required maxLength={120} value={item.name}
              onChange={(event) => changeItem(item.key, "name", event.target.value)} className="w-full rounded border p-2" placeholder="e.g. Electric kettle" /></label>
            <label className="space-y-1 text-sm">Quantity<input required type="number" min="1" max="10000" step="1" value={item.quantity}
              onChange={(event) => changeItem(item.key, "quantity", event.target.value)} className="w-full rounded border p-2" /></label>
            <label className="space-y-1 text-sm">Unit cost (GHS)<input required type="number" min="0" max="9999999.99" step="0.01" value={item.unitCost}
              onChange={(event) => changeItem(item.key, "unitCost", event.target.value)} className="w-full rounded border p-2" /></label>
            <button type="button" className="self-end rounded px-2 py-2 text-sm text-red-700"
              onClick={() => setItems((current) => current.filter((row) => row.key !== item.key))}>Remove</button>
          </div>
        ))}
        {items.length > 0 ? <p className="text-sm font-semibold">Total item cost: {money(itemTotal / 100)}</p> :
          <p className="text-sm text-gray-600">For a single product, you can enter the cost price below.</p>}
        <FieldError message={state.errors?.components} />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">Cost Price</span>
          <input
            name="costPrice"
            type="number"
            min="0"
            step="0.01"
            value={items.length ? (itemTotal / 100).toFixed(2) : manualCost}
            onChange={(event) => setManualCost(event.target.value)}
            readOnly={items.length > 0}
            className="w-full rounded border p-3"
            required
          />
          <FieldError message={state.errors?.costPrice} />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">Transport Cost</span>
          <input
            name="transportCost"
            type="number"
            min="0"
            step="0.01"
            defaultValue={product?.transportCost ?? 0}
            className="w-full rounded border p-3"
            required
          />
          <FieldError message={state.errors?.transportCost} />
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">Daily Amount</span>
          <input
            name="dailyAmount"
            type="number"
            min="0"
            step="0.01"
            defaultValue={product?.dailyAmount ?? defaultDailyAmount}
            className="w-full rounded border p-3"
            required
            onChange={(event) => setDailyAmount(Number(event.target.value))}
          />
          <FieldError message={state.errors?.dailyAmount} />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">Duration Days</span>
          <input
            name="duration"
            type="number"
            min="1"
            step="1"
            defaultValue={product?.duration ?? defaultDuration}
            className="w-full rounded border p-3"
            required
            onChange={(event) => setDuration(Number(event.target.value))}
          />
          <FieldError message={state.errors?.duration} />
        </label>
      </div>

      <div className="rounded-md border border-lime-200 bg-lime-50 p-4">
        <p className="text-sm font-medium text-lime-950">
          Layaway Price is calculated automatically.
        </p>
        <p className="mt-1 text-sm text-lime-800">
          {money(dailyAmount)} × {duration || 0} days ={" "}
          <span className="font-semibold">{money(calculatedLayawayPrice)}</span>
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
        <input
          type="checkbox"
          name="active"
          defaultChecked={product?.active ?? true}
          className="size-4"
        />
        Active
      </label>

      <div className="flex gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <GlvLoading compact label="Saving" />
          ) : state.duplicateWarning ? (
            "Add Anyway"
          ) : (
            submitLabel
          )}
        </Button>

        <Button asChild type="button" variant="outline">
          <Link href="/products">Cancel</Link>
        </Button>
      </div>
    </form>
  );
}
