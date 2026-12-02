import type { Entry } from "@/types"

export function applyMappingsToEntries(
  entries: Entry[],
  mappings: Record<string, Record<string, string>>
): Entry[] {
  const normalized: Record<string, Record<string, string>> = {}
  for (const [k, v] of Object.entries(mappings || {})) {
    normalized[k.trim().toLowerCase()] = v
  }

  return entries.map((e) => {
    const rawHead = (e.ledger_head ?? "").trim()
    const m = (mappings && mappings[rawHead]) || normalized[rawHead.toLowerCase()]
    if (!m) return e
    const code = (m as any).gl_code || (m as any).glCode || (m as any).gl || e.gl_code || (e as any).glCode || null
    return {
      ...e,
      ledger_head: m.gl_head || (m as any).glHead || e.ledger_head,
      gl_code: code,
      glCode: code,
      voucher_type: m.voucher_type || (m as any).voucherType || e.voucher_type,
      tags: m.tags
        ? Array.from(
            new Set([
              ...e.tags,
              ...m.tags.split(",").map((t) => t.trim()).filter(Boolean),
            ])
          )
        : e.tags,
    }
  })
}
