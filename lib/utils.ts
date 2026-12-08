// Helper for CSS class names.

import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

/** Joins Tailwind class names and drops the ones that clash (clsx + tailwind-merge). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
