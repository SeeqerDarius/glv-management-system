"use client";

import { useRef, useId, type ReactNode } from "react";
import { Boxes, X } from "lucide-react";

export function InventoryComponentsDialog({
  productName,
  count,
  children,
}: {
  productName: string;
  count: number;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  return <>
    <button type="button" onClick={() => dialog.current?.showModal()}
      className="inline-flex items-center gap-1.5 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-100 focus-visible:outline-2 focus-visible:outline-green-700"
      aria-haspopup="dialog">
      <Boxes className="size-4" aria-hidden="true" /> Components ({count})
    </button>
    <dialog ref={dialog} aria-labelledby={titleId}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      className="fixed inset-0 m-auto max-h-[min(85dvh,48rem)] w-[min(94vw,56rem)] max-w-none overflow-hidden rounded-xl border border-gray-200 bg-white p-0 text-gray-950 shadow-2xl backdrop:bg-black/45 open:flex open:flex-col">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 px-4 py-4 sm:px-6">
        <div className="min-w-0"><h2 id={titleId} className="break-words text-lg font-semibold">{productName}</h2>
          <p className="text-sm text-gray-600">Component inventory</p></div>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close component inventory"
          className="rounded-md p-2 text-gray-600 hover:bg-gray-100 focus-visible:outline-2"><X className="size-5" /></button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">{children}</div>
    </dialog>
  </>;
}
