import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Indian numbering: ₹12,34,567.89 */
export function formatINR(amount: number): string {
  const negative = amount < 0
  const [intPart, frac] = Math.abs(amount).toFixed(2).split(".")
  const lastThree = intPart.slice(-3)
  const other = intPart.slice(0, -3)
  const formatted =
    (other ? other.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," : "") + lastThree
  return `${negative ? "-" : ""}₹${formatted}.${frac}`
}
