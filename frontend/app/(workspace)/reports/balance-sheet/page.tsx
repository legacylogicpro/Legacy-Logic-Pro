"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { Fragment, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { computeBalanceSheet, downloadServerPdf } from "@/lib/api"
import { formatINR } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DateRangePicker } from "@/components/shared/DateRangePicker"
import { ExportMenu } from "@/components/shared/ExportMenu"
import { exportEntriesExcel } from "@/lib/exporters"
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
import { AlertCircle, CheckCircle2 } from "lucide-react"
import { toast } from "sonner"

export default function BalanceSheetPage() {
  return (
    <ReportErrorBoundary>
      <BalanceSheetInner />
    </ReportErrorBoundary>
  )
}

function BalanceSheetInner() {
  const { client } = useSelectedClient()
  const { entries } = useProcessedEntries()
  const [from, setFrom] = useState<Date | undefined>()
  const [to, setTo] = useState<Date | undefined>()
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
    queryKey: ["balance-sheet", filtered],
    queryFn: () => computeBalanceSheet(filtered),
    enabled: filtered.length > 0,
  })

  const exportExcel = () => {
    if (!client || !q.data) return
    exportEntriesExcel(client.name, "balance_sheet", filtered, {
      total_equity_and_liabilities: q.data.total_equity_and_liabilities,
      total_assets: q.data.total_assets,
      difference: q.data.imbalance_difference,
    })
  }

  const exportPdf = async () => {
    if (!client || !q.data) return
    const cols = ["Particulars / Subgroup", "GL Code", "Amount (₹)"]
    const rows: (string | number)[][] = []

    rows.push(["I. EQUITY AND LIABILITIES", "", ""])
    q.data.equity_and_liabilities.forEach((sec) => {
      rows.push([`  ${sec.name}`, "", sec.subtotal])
      sec.lines.forEach((line) => {
        rows.push([`    ${line.ledger_head}`, line.gl_code, line.amount])
      })
    })
    rows.push(["TOTAL EQUITY AND LIABILITIES", "", q.data.total_equity_and_liabilities])
    rows.push(["", "", ""])
    rows.push(["II. ASSETS", "", ""])
    q.data.assets.forEach((sec) => {
      rows.push([`  ${sec.name}`, "", sec.subtotal])
      sec.lines.forEach((line) => {
        rows.push([`    ${line.ledger_head}`, line.gl_code, line.amount])
      })
    })
    rows.push(["TOTAL ASSETS", "", q.data.total_assets])

    const blob = await downloadServerPdf({
      title: "Balance Sheet (Schedule III)",
      client_name: client.name,
      financial_year: client.financial_year,
      columns: cols,
      rows,
      totals_row: ["Difference", "", q.data.imbalance_difference],
      watermark_draft: !q.data.is_balanced,
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${client.name.replace(/\s+/g, "_")}_BS.pdf`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("PDF downloaded")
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
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-[20px] font-bold text-[#111827]">Balance Sheet</h1>
          <p className="text-xs text-[#6B7280]">Schedule III Vertical Format — {client.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <DateRangePicker from={from} to={to} onFromChange={setFrom} onToChange={setTo} />
          <Button variant="secondary" onClick={() => q.refetch()}>
            Recalculate
          </Button>
          <ExportMenu onExcel={exportExcel} onPdf={() => exportPdf().catch((e) => toast.error(String(e)))} />
        </div>
      </div>

      {q.isLoading ? (
        <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
          <div className="space-y-6">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      ) : q.data ? (
        <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
          <div className="space-y-6">
            {/* Section I: Equity and Liabilities */}
            <Card className="border-[#E2E8F0]">
              <CardHeader className="bg-slate-900 text-white py-3 rounded-t-lg">
                <CardTitle className="text-base font-semibold">I. EQUITY AND LIABILITIES</CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50">
                      <TableHead>Particulars</TableHead>
                      <TableHead>GL Code</TableHead>
                      <TableHead className="text-right font-mono tabular-nums">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {q.data.equity_and_liabilities.map((group) => (
                      <Fragment key={group.name}>
                        <TableRow className="bg-slate-100/80 font-semibold">
                          <TableCell colSpan={2}>{group.name}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-indigo-900">
                            {formatINR(group.subtotal)}
                          </TableCell>
                        </TableRow>
                        {group.lines.map((line) => (
                          <TableRow
                            key={`${line.gl_code}-${line.ledger_head}`}
                            className="hover:bg-slate-50 cursor-pointer"
                            onClick={() =>
                              setExpanded(expanded === line.gl_code ? null : line.gl_code)
                            }
                          >
                            <TableCell className="pl-6 text-sm">{line.ledger_head}</TableCell>
                            <TableCell className="font-mono text-xs text-slate-500">
                              {line.gl_code}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums text-slate-900">
                              {formatINR(line.amount)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </Fragment>
                    ))}
                    <TableRow className="bg-slate-900 text-white font-bold">
                      <TableCell colSpan={2}>TOTAL EQUITY AND LIABILITIES</TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-emerald-400">
                        {formatINR(q.data.total_equity_and_liabilities)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Section II: Assets */}
            <Card className="border-[#E2E8F0]">
              <CardHeader className="bg-slate-900 text-white py-3 rounded-t-lg">
                <CardTitle className="text-base font-semibold">II. ASSETS</CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50">
                      <TableHead>Particulars</TableHead>
                      <TableHead>GL Code</TableHead>
                      <TableHead className="text-right font-mono tabular-nums">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {q.data.assets.map((group) => (
                      <Fragment key={group.name}>
                        <TableRow className="bg-slate-100/80 font-semibold">
                          <TableCell colSpan={2}>{group.name}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-indigo-900">
                            {formatINR(group.subtotal)}
                          </TableCell>
                        </TableRow>
                        {group.lines.map((line) => (
                          <TableRow
                            key={`${line.gl_code}-${line.ledger_head}`}
                            className="hover:bg-slate-50 cursor-pointer"
                            onClick={() =>
                              setExpanded(expanded === line.gl_code ? null : line.gl_code)
                            }
                          >
                            <TableCell className="pl-6 text-sm">{line.ledger_head}</TableCell>
                            <TableCell className="font-mono text-xs text-slate-500">
                              {line.gl_code}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums text-slate-900">
                              {formatINR(line.amount)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </Fragment>
                    ))}
                    <TableRow className="bg-slate-900 text-white font-bold">
                      <TableCell colSpan={2}>TOTAL ASSETS</TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-emerald-400">
                        {formatINR(q.data.total_assets)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          {/* Right Summary Sidebar */}
          <div className="space-y-4">
            <Card className="border-[#E2E8F0]">
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Balance Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Total Equity & Liabilities</p>
                  <p className="font-mono text-lg font-bold text-slate-900">
                    {formatINR(q.data.total_equity_and_liabilities)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Total Assets</p>
                  <p className="font-mono text-lg font-bold text-slate-900">
                    {formatINR(q.data.total_assets)}
                  </p>
                </div>
                <div className="pt-2 border-t">
                  <p className="text-xs text-slate-500">Imbalance Difference</p>
                  <p
                    className={`font-mono text-base font-bold ${
                      q.data.imbalance_difference !== 0 ? "text-[#DC2626]" : "text-emerald-600"
                    }`}
                  >
                    {formatINR(q.data.imbalance_difference)}
                  </p>
                </div>
                <div
                  className={`flex items-center gap-2 p-3 rounded-md text-xs ${
                    q.data.is_balanced
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-rose-50 text-rose-800 border border-rose-200"
                  }`}
                >
                  {q.data.is_balanced ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>Balance Sheet is fully balanced (Assets = Equity + Liabilities)</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-4 w-4 text-[#DC2626] shrink-0" />
                      <span>Imbalance detected between Assets and Equity & Liabilities</span>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
      <AIChatPanel entries={entries ?? []} clientName={client?.name || ""} />
    </div>
  )
}
