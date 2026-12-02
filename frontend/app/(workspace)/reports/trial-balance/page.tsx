"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { Fragment, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { computeTrialBalance, downloadServerPdf, downloadTallyXml } from "@/lib/api"
import { formatINR } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { DateRangePicker } from "@/components/shared/DateRangePicker"
import { ExportMenu } from "@/components/shared/ExportMenu"
import { exportTrialBalanceExcel } from "@/lib/exporters"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { EmptyState } from "@/components/shared/EmptyState"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { TrialBalanceRow } from "@/types"
import { toast } from "sonner"
import { ChevronRight } from "lucide-react"

export default function TrialBalancePage() {
  return (
    <ReportErrorBoundary>
      <TrialBalanceInner />
    </ReportErrorBoundary>
  )
}

function TrialBalanceInner() {
  const { client } = useSelectedClient()
  const { entries } = useProcessedEntries()
  const [from, setFrom] = useState<Date | undefined>()
  const [to, setTo] = useState<Date | undefined>()
  const [imbOnly, setImbOnly] = useState(false)
  const [tab, setTab] = useState<"all" | "anom">("all")
  const [expanded, setExpanded] = useState<string | null>(null)

  const filtered = useMemo(() => {
    if (!from && !to) return entries
    return entries.filter((e) => {
      if (!e.date) return false
      const d = new Date(e.date)
      if (from && d < from) return false
      if (to && d > to) return false
      return true
    })
  }, [entries, from, to])

  const q = useQuery({
    queryKey: ["tb", filtered],
    queryFn: () => computeTrialBalance(filtered),
    enabled: filtered.length > 0,
  })

  const rows = useMemo(() => {
    const r = q.data?.rows ?? []
    if (!imbOnly) return r
    return r.filter((x) => x.imbalanced || Math.abs(x.period_debit - x.period_credit) > 0.01)
  }, [q.data, imbOnly])

  const chartData = useMemo(() => {
    return (q.data?.rows ?? [])
      .map((r) => ({
        name: r.ledger_head.slice(0, 18),
        bal: Math.abs(r.closing_debit - r.closing_credit),
      }))
      .sort((a, b) => b.bal - a.bal)
      .slice(0, 10)
  }, [q.data])

  const exportExcel = () => {
    if (!client || !q.data) return
    exportTrialBalanceExcel(
      client.name,
      client.financial_year || "",
      rows,
      q.data.totals
    )
  }

  const exportPdf = async () => {
    if (!client || !q.data) return
    const cols = [
      "GL",
      "Ledger",
      "P.Dr",
      "P.Cr",
      "C.Dr",
      "C.Cr",
    ]
    const dataRows = rows.map((r) => [
      r.gl_code,
      r.ledger_head,
      r.period_debit,
      r.period_credit,
      r.closing_debit,
      r.closing_credit,
    ])
    const blob = await downloadServerPdf({
      title: "TrialBalance",
      client_name: client.name,
      financial_year: client.financial_year,
      columns: cols,
      rows: dataRows,
      totals_row: [
        "Totals",
        "",
        q.data.totals.period_debit,
        q.data.totals.period_credit,
        q.data.totals.closing_debit,
        q.data.totals.closing_credit,
      ],
      watermark_draft: q.data.imbalance_difference !== 0,
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${client.name.replace(/\s+/g, "_")}_TB.pdf`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("PDF downloaded")
  }

  const handleExportTallyXml = async () => {
    if (!client || !filtered.length) return
    try {
      toast.loading("Generating Tally Prime XML...")
      const blob = await downloadTallyXml(filtered)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${client.name.replace(/\s+/g, "_")}_Tally_Vouchers.xml`
      a.click()
      URL.revokeObjectURL(url)
      toast.dismiss()
      toast.success("Tally Prime XML exported successfully")
    } catch (err) {
      toast.dismiss()
      toast.error(`Tally export failed: ${String(err)}`)
    }
  }

  if (!client) {
    return <EmptyState title="Select a client" description="Use the top bar client selector." />
  }
  if (!entries.length) {
    return (
      <EmptyState
        title="No data for this session"
        description="Upload and process files to populate this report."
        actionLabel="Go to Upload"
        actionHref="/upload"
      />
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-bold text-[#111827]">Trial Balance</h1>
        <p className="text-xs text-[#6B7280]">{client.name}</p>
      </div>

      {/* Horizontal Filter Bar at Top */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-4">
          {/* All Ledgers / Anomalies & Duplicates Tab Buttons on LEFT side */}
          <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-1 gap-1">
            <button
              type="button"
              onClick={() => setTab("all")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                tab === "all"
                  ? "bg-white text-[#4F46E5] shadow-xs"
                  : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              All Ledgers
            </button>
            <button
              type="button"
              onClick={() => setTab("anom")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                tab === "anom"
                  ? "bg-white text-[#4F46E5] shadow-xs"
                  : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Anomalies &amp; Duplicates
            </button>
          </div>

          <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
            <DateRangePicker from={from} to={to} onFromChange={setFrom} onToChange={setTo} />
          </div>

          <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
            <Switch id="imb" checked={imbOnly} onCheckedChange={setImbOnly} />
            <label htmlFor="imb" className="text-sm font-medium text-[#0F172A] cursor-pointer">
              Imbalances only
            </label>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={() => q.refetch()}>
            Recalculate
          </Button>
          <ExportMenu
            onExcel={exportExcel}
            onPdf={() => exportPdf().catch((e) => toast.error(String(e)))}
            onTallyXml={handleExportTallyXml}
          />
        </div>
      </div>

      {q.isLoading ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      ) : q.data ? (
        <div className="space-y-6">
          {/* Summary KPI Cards & Chart Bar */}
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <Card className="border-[#E2E8F0]">
              <CardHeader className="py-3">
                <CardTitle className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Total Debits</CardTitle>
              </CardHeader>
              <CardContent className="py-2">
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#DC2626] truncate" title={formatINR(q.data.totals.period_debit)}>
                  {formatINR(q.data.totals.period_debit)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-[#E2E8F0]">
              <CardHeader className="py-3">
                <CardTitle className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Total Credits</CardTitle>
              </CardHeader>
              <CardContent className="py-2">
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#059669] truncate" title={formatINR(q.data.totals.period_credit)}>
                  {formatINR(q.data.totals.period_credit)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-[#E2E8F0]">
              <CardHeader className="py-3">
                <CardTitle className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Difference</CardTitle>
              </CardHeader>
              <CardContent className="py-2">
                <p
                  className={`text-xl sm:text-2xl font-bold font-mono tabular-nums truncate ${
                    q.data.imbalance_difference !== 0 ? "text-[#DC2626]" : "text-slate-700"
                  }`}
                  title={formatINR(q.data.imbalance_difference)}
                >
                  {formatINR(q.data.imbalance_difference)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-[#E2E8F0] sm:col-span-3 lg:col-span-1">
              <CardHeader className="py-3">
                <CardTitle className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Status</CardTitle>
              </CardHeader>
              <CardContent className="py-2">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    q.data.imbalance_difference === 0
                      ? "bg-emerald-50 text-[#059669] border border-emerald-200"
                      : "bg-rose-50 text-[#DC2626] border border-rose-200"
                  }`}
                >
                  {q.data.imbalance_difference === 0 ? "Balanced" : "Imbalanced"}
                </span>
              </CardContent>
            </Card>
          </div>

          {/* Full-width Ledger balances Table */}
          <Card className="border-[#E2E8F0] w-full">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-base font-semibold text-[#0F172A]">
                {tab === "all" ? "All Ledger Balances" : "Anomalies & Duplicates"}
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto pt-2">
              {tab === "all" ? (
                <TbTable
                  rows={rows}
                  expanded={expanded}
                  setExpanded={setExpanded}
                  totals={q.data.totals}
                />
              ) : (
                <TbTable
                  rows={rows.filter((r) =>
                    r.entries.some((e) => e.is_anomaly || e.is_duplicate)
                  )}
                  expanded={expanded}
                  setExpanded={setExpanded}
                  totals={q.data.totals}
                />
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
      <AIChatPanel
        entries={entries ?? []}
        clientName={client?.name || ""}
      />
    </div>
  )
}

function TbTable({
  rows,
  expanded,
  setExpanded,
  totals,
}: {
  rows: TrialBalanceRow[]
  expanded: string | null
  setExpanded: (k: string | null) => void
  totals: Record<string, number>
}) {
  return (
    <Table className="min-w-[680px]">
      <TableHeader>
        <TableRow>
          <TableHead className="w-8"></TableHead>
          <TableHead className="w-20">GL</TableHead>
          <TableHead>Ledger Head</TableHead>
          <TableHead className="text-right font-mono tabular-nums">P.Dr (₹)</TableHead>
          <TableHead className="text-right font-mono tabular-nums">P.Cr (₹)</TableHead>
          <TableHead className="text-right font-mono tabular-nums">C.Dr (₹)</TableHead>
          <TableHead className="text-right font-mono tabular-nums">C.Cr (₹)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => {
          const isExp = expanded === r.gl_code
          return (
            <Fragment key={`${r.gl_code}-${r.ledger_head}`}>
              <TableRow
                className={`cursor-pointer transition-colors ${
                  r.imbalanced
                    ? "bg-rose-50/70 hover:bg-rose-100/50"
                    : r.opening_warning
                      ? "bg-amber-50/70 hover:bg-amber-100/50"
                      : "hover:bg-slate-50"
                }`}
                onClick={() =>
                  setExpanded(isExp ? null : r.gl_code)
                }
              >
                <TableCell className="w-8 px-2 text-center text-slate-400">
                  <ChevronRight className={`h-4 w-4 transition-transform duration-200 ${isExp ? "rotate-90 text-[#4F46E5]" : ""}`} />
                </TableCell>
                <TableCell className="font-mono text-xs font-semibold text-slate-600">{r.gl_code}</TableCell>
                <TableCell className="max-w-[240px] truncate font-medium text-slate-900">
                  {r.ledger_head}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-[#DC2626]">
                  {r.period_debit ? formatINR(r.period_debit) : "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-[#059669]">
                  {r.period_credit ? formatINR(r.period_credit) : "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums font-medium">
                  {r.closing_debit ? formatINR(r.closing_debit) : "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums font-medium">
                  {r.closing_credit ? formatINR(r.closing_credit) : "—"}
                </TableCell>
              </TableRow>
              {isExp &&
                r.entries.map((e, i) => (
                  <TableRow key={i} className="bg-slate-50/90 text-xs border-dashed">
                    <TableCell></TableCell>
                    <TableCell className="font-mono text-slate-500">{e.voucher_no ?? "—"}</TableCell>
                    <TableCell className="text-slate-600 truncate max-w-[240px]">{e.description || e.source_file || "Voucher Entry"}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-[#DC2626]">{e.debit ? formatINR(e.debit) : "—"}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-emerald-600">{e.credit ? formatINR(e.credit) : "—"}</TableCell>
                    <TableCell colSpan={2} className="text-xs text-slate-400 text-right pr-4">{e.source_file}</TableCell>
                  </TableRow>
                ))}
            </Fragment>
          )
        })}
        <TableRow className="bg-[#0F1729] text-white hover:bg-[#0F1729] font-semibold">
          <TableCell></TableCell>
          <TableCell colSpan={2} className="text-white font-bold">Totals</TableCell>
          <TableCell className="text-right font-mono tabular-nums text-rose-300">{formatINR(totals.period_debit)}</TableCell>
          <TableCell className="text-right font-mono tabular-nums text-emerald-300">{formatINR(totals.period_credit)}</TableCell>
          <TableCell className="text-right font-mono tabular-nums text-slate-100">{formatINR(totals.closing_debit)}</TableCell>
          <TableCell className="text-right font-mono tabular-nums text-slate-100">{formatINR(totals.closing_credit)}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )
}
