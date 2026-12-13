"use client";

import { createPortal } from "react-dom";
import type { ReactNode } from "react";

/** Render modal layers outside transformed and scrolling page containers. */
export function BodyPortal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
