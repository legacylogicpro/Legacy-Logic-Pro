import * as XLSX from "xlsx"
import type { Entry } from "@/types"
import { formatINR } from "@/lib/utils"

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function getSafeGlCode(entry: Entry | Record<string, any>): string {
  const e = entry as Record<string, any>
  const raw = e?.gl_code ?? e?.glCode ?? e?.gl ?? e?.gl_head_code ?? ""
  if (raw === null || raw === undefined) return ""
  const str = String(raw).trim()
  const lower = str.toLowerCase()
  if (lower === "none" || lower === "null" || lower === "undefined" || lower === "-") {
    return ""
  }
  return str
}

export function exportEntriesExcel(
  clientName: string,
  reportType: string,
  entries: Entry[],
  summary?: Record<string, number | string>,
  anomalies?: Entry[]
) {
  const wb = XLSX.utils.book_new()
  const exportDate = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
  const summarySheet = XLSX.utils.aoa_to_sheet([
    ["Legacy Logic Pro — Summary"],
    [],
    ["Client", clientName],
    ["Report Type", reportType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())],
    ["Exported On", exportDate],
    [],
    ...Object.entries(summary ?? {}).map(([k, v]) => [k, v]),
  ])
  XLSX.utils.book_append_sheet(wb, summarySheet, "Summary")

  const headers = [
    "Date",
    "Voucher No",
    "Ledger",
    "GL",
    "Debit (₹)",
    "Credit (₹)",
    "Type",
    "Source",
  ]
  const data = [
    headers,
    ...entries.map((e) => [
      e.date ?? "",
      e.voucher_no ?? "",
      e.ledger_head ?? "",
      getSafeGlCode(e),
      formatINR(e.debit),
      formatINR(e.credit),
      e.voucher_type ?? "",
      e.source_file ?? "",
    ]),
  ]
  const ws = XLSX.utils.aoa_to_sheet(data)
  XLSX.utils.book_append_sheet(wb, ws, "Data")

  if (anomalies?.length) {
    const ah = [
      ...headers,
      "Anomaly",
    ]
    const ad = [
      ah,
      ...anomalies.map((e) => [
        e.date ?? "",
        e.voucher_no ?? "",
        e.ledger_head ?? "",
        getSafeGlCode(e),
        formatINR(e.debit),
        formatINR(e.credit),
        e.voucher_type ?? "",
        e.source_file ?? "",
        e.anomaly_reason ?? "",
      ]),
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ad), "Anomalies")
  }

  const safe = clientName.replace(/\s+/g, "_")
  const d = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `${safe}_${reportType}_${d}.xlsx`)
}

export function exportAuditTrailExcel(
  clientOrWorkspaceName: string,
  rows: any[],
  nameById: Map<string, string>
) {
  const wb = XLSX.utils.book_new()
  const headers = [
    "When",
    "Client",
    "Action",
    "File",
    "Entries",
    "Errors",
    "Warnings",
  ]
  const data = [
    headers,
    ...rows.map((r) => [
      r.created_at ? new Date(r.created_at).toLocaleString() : "",
      r.client_id ? nameById.get(r.client_id) ?? "—" : "—",
      r.action ?? "",
      r.file_name ?? "—",
      r.output_summary?.entries ?? "—",
      r.output_summary?.errors ?? 0,
      r.output_summary?.warnings ?? 0,
    ]),
  ]
  const ws = XLSX.utils.aoa_to_sheet(data)
  XLSX.utils.book_append_sheet(wb, ws, "Audit Trail")
  const safe = clientOrWorkspaceName.replace(/\s+/g, "_")
  const d = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `${safe}_audit_trail_${d}.xlsx`)
}

export function exportTrialBalanceExcel(
  clientName: string,
  financialYear: string,
  rows: Array<{
    gl_code: string
    ledger_head: string
    opening_debit: number
    opening_credit: number
    period_debit: number
    period_credit: number
    closing_debit: number
    closing_credit: number
  }>,
  totals: Record<string, number>
) {
  const wb = XLSX.utils.book_new()
  const exportDate = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
  const summarySheet = XLSX.utils.aoa_to_sheet([
    ["Legacy Logic Pro — Summary"],
    [],
    ["Client", clientName],
    ["Report Type", "Trial Balance"],
    ["Financial Year", financialYear],
    ["Exported On", exportDate],
    [],
    ["Total Period Debit (₹)", formatINR(totals.period_debit ?? 0)],
    ["Total Period Credit (₹)", formatINR(totals.period_credit ?? 0)],
    ["Closing Debit (₹)", formatINR(totals.closing_debit ?? 0)],
    ["Closing Credit (₹)", formatINR(totals.closing_credit ?? 0)],
    ["Imbalance (₹)", formatINR((totals.closing_debit ?? 0) - (totals.closing_credit ?? 0))],
    ["Ledger Count", rows.length],
  ])
  XLSX.utils.book_append_sheet(wb, summarySheet, "Summary")

  const headers = [
    "GL Code",
    "Ledger Head",
    "Opening Dr (₹)",
    "Opening Cr (₹)",
    "Period Dr (₹)",
    "Period Cr (₹)",
    "Closing Dr (₹)",
    "Closing Cr (₹)",
  ]
  const data = [
    headers,
    ...rows.map((r) => [
      r.gl_code,
      r.ledger_head,
      formatINR(r.opening_debit),
      formatINR(r.opening_credit),
      formatINR(r.period_debit),
      formatINR(r.period_credit),
      formatINR(r.closing_debit),
      formatINR(r.closing_credit),
    ]),
    // Totals row
    [
      "",
      "TOTALS",
      formatINR(totals.opening_debit ?? 0),
      formatINR(totals.opening_credit ?? 0),
      formatINR(totals.period_debit ?? 0),
      formatINR(totals.period_credit ?? 0),
      formatINR(totals.closing_debit ?? 0),
      formatINR(totals.closing_credit ?? 0),
    ],
  ]
  const ws = XLSX.utils.aoa_to_sheet(data)
  XLSX.utils.book_append_sheet(wb, ws, "Trial Balance")

  const safe = clientName.replace(/\s+/g, "_")
  const d = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `${safe}_trial_balance_${d}.xlsx`)
}

export async function exportTablePdfClient(
  title: string,
  clientName: string,
  columns: string[],
  rows: string[][]
) {
  const [jspdfMod, html2canvas] = await Promise.all([
    import("jspdf"),
    import("html2canvas"),
  ])
  const JsPDF = jspdfMod.default
  const el = document.createElement("div")
  el.style.padding = "24px"
  el.style.fontFamily = "Inter, sans-serif"
  el.style.fontSize = "10px"
  el.innerHTML = `
    <h2 style="color:#0F1729">Legacy Logic Pro</h2>
    <p style="color:#64748B">Confidential — ${title}</p>
    <p><strong>Client:</strong> ${clientName}</p>
    <table style="width:100%;border-collapse:collapse;margin-top:16px">
      <thead><tr>${columns.map((c) => `<th style="border:1px solid #E2E8F0;padding:6px;background:#0F1729;color:#fff">${c}</th>`).join("")}</tr></thead>
      <tbody>
        ${rows.map((r) => `<tr>${r.map((c) => `<td style="border:1px solid #E2E8F0;padding:6px">${c}</td>`).join("")}</tr>`).join("")}
      </tbody>
    </table>
  `
  el.style.position = "fixed"
  el.style.left = "-9999px"
  document.body.appendChild(el)
  const canvas = await html2canvas.default(el, { scale: 2 })
  document.body.removeChild(el)
  const pdf = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  const img = canvas.toDataURL("image/png")
  const w = 190
  const h = (canvas.height * w) / canvas.width
  pdf.addImage(img, "PNG", 10, 10, w, h)
  const d = new Date().toISOString().slice(0, 10)
  pdf.save(`${clientName.replace(/\s+/g, "_")}_${title}_${d}.pdf`)
}

export function exportJson(
  clientName: string,
  meta: Record<string, unknown>,
  entries: Entry[]
) {
  const blob = new Blob(
    [
      JSON.stringify(
        {
          ...meta,
          generated_at: new Date().toISOString(),
          entries,
        },
        null,
        2
      ),
    ],
    { type: "application/json" }
  )
  const d = new Date().toISOString().slice(0, 10)
  triggerDownload(blob, `${clientName.replace(/\s+/g, "_")}_export_${d}.json`)
}

export { formatINR }
