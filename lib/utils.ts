import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function normalizeAddress(parts: {
  street?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}): string {
  const street = (parts.street ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  const city = (parts.city ?? "").trim().toUpperCase();
  const state = (parts.state ?? "CA").trim().toUpperCase();
  const zip = (parts.zip ?? "").trim().slice(0, 5);
  return [street, city, state, zip].filter(Boolean).join("|");
}
