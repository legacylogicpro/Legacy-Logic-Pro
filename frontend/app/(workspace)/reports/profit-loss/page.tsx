"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { Fragment, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { computeDepreciation, computeProfitLoss, downloadServerPdf, getFixedAssets } from "@/lib/api"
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
import { TrendingDown, TrendingUp } from "lucide-react"
import { toast } from "sonner"

export default function ProfitLossPage() {
  return (
    <ReportErrorBoundary>
      <ProfitLossInner />
    </ReportErrorBoundary>
  )
}

function ProfitLossInner() {
  const { client } = useSelectedClient()
  const { entries } = useProcessedEntries()
  const [from, setFrom] = useState<Date | undefined>()
  const [to, setTo] = useState<Date | undefined>()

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

  // Fetch Fixed Assets to calculate Depreciation total
  const assetsQuery = useQuery({
    queryKey: ["assets", client?.id],
    queryFn: () => getFixedAssets(client!.id),
    enabled: !!client?.id,
  })

  const depQuery = useQuery({
    queryKey: ["dep-schedule-pl", assetsQuery.data?.assets, client?.financial_year],
    queryFn: () => computeDepreciation(assetsQuery.data?.assets ?? [], client?.financial_year ?? undefined),
    enabled: (assetsQuery.data?.assets ?? []).length > 0,
  })

  const depreciationTotal = depQuery.data?.total_depreciation ?? 0.0

  const q = useQuery({
    queryKey: ["profit-loss", filtered, depreciationTotal],
    queryFn: () => computeProfitLoss(filtered, undefined, depreciationTotal),
    enabled: filtered.length > 0,
  })

  const exportExcel = () => {
    if (!client || !q.data) return
    exportEntriesExcel(client.name, "profit_loss", filtered, {
      total_revenue: q.data.total_revenue,
      total_expenses: q.data.total_expenses,
      net_profit_loss: q.data.net_profit_loss,
    })
  }

  const exportPdf = async () => {
    if (!client || !q.data) return
    const cols = ["Particulars / Subgroup", "GL Code", "Amount (₹)"]
    const rows: (string | number)[][] = []

    rows.push(["I. REVENUE", "", ""])
    rows.push(["  Revenue from Operations", "", q.data.revenue_from_operations])
    rows.push(["  Other Income", "", q.data.other_income])
    rows.push(["TOTAL REVENUE", "", q.data.total_revenue])
    rows.push(["", "", ""])
    rows.push(["II. EXPENSES", "", ""])
    rows.push(["  Cost of Materials / Direct Expenses", "", q.data.cost_of_materials])
    rows.push(["  Employee Benefit Expenses", "", q.data.employee_benefits])
    rows.push(["  Finance Costs", "", q.data.finance_costs])
    rows.push(["  Depreciation and Amortization Expense", "", q.data.depreciation_amortization])
    rows.push(["  Other Expenses", "", q.data.other_expenses])
    rows.push(["TOTAL EXPENSES", "", q.data.total_expenses])
    rows.push(["", "", ""])
    rows.push(["III. PROFIT BEFORE TAX", "", q.data.profit_before_tax])
    rows.push(["IV. NET PROFIT / (LOSS) FOR THE PERIOD", "", q.data.net_profit_loss])

    const blob = await downloadServerPdf({
      title: "Statement of Profit and Loss (Schedule III)",
      client_name: client.name,
      financial_year: client.financial_year,
      columns: cols,
      rows,
      totals_row: ["Net Profit / (Loss)", "", q.data.net_profit_loss],
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${client.name.replace(/\s+/g, "_")}_PL.pdf`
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
          <h1 className="text-[20px] font-bold text-[#111827]">Profit & Loss Statement</h1>
          <p className="text-xs text-[#6B7280]">Schedule III Format — {client.name}</p>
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
          <Skeleton className="h-96 w-full rounded-xl" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      ) : q.data ? (
        <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
          <Card className="border-[#E2E8F0]">
            <CardHeader className="bg-slate-900 text-white py-3 rounded-t-lg">
              <CardTitle className="text-base font-semibold">Statement of Profit and Loss</CardTitle>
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
                  {/* REVENUE SECTION */}
                  <TableRow className="bg-slate-100 font-bold">
                    <TableCell colSpan={2}>I. REVENUE</TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-[#059669]">
                      {formatINR(q.data.total_revenue)}
                    </TableCell>
                  </TableRow>
                  {q.data.sections.slice(0, 2).map((sec) => (
                    <Fragment key={sec.name}>
                      <TableRow className="bg-slate-50/50 font-semibold text-xs">
                        <TableCell colSpan={2} className="pl-6">{sec.name}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{formatINR(sec.subtotal)}</TableCell>
                      </TableRow>
                      {sec.lines.map((line) => (
                        <TableRow key={`${line.gl_code}-${line.ledger_head}`}>
                          <TableCell className="pl-10 text-xs">{line.ledger_head}</TableCell>
                          <TableCell className="font-mono text-xs text-slate-500">{line.gl_code}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-xs">{formatINR(line.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </Fragment>
                  ))}

                  {/* EXPENSES SECTION */}
                  <TableRow className="bg-slate-100 font-bold">
                    <TableCell colSpan={2}>II. EXPENSES</TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-[#DC2626]">
                      {formatINR(q.data.total_expenses)}
                    </TableCell>
                  </TableRow>
                  {q.data.sections.slice(2).map((sec) => (
                    <Fragment key={sec.name}>
                      <TableRow className="bg-slate-50/50 font-semibold text-xs">
                        <TableCell colSpan={2} className="pl-6">{sec.name}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{formatINR(sec.subtotal)}</TableCell>
                      </TableRow>
                      {sec.lines.map((line) => (
                        <TableRow key={`${line.gl_code}-${line.ledger_head}`}>
                          <TableCell className="pl-10 text-xs">{line.ledger_head}</TableCell>
                          <TableCell className="font-mono text-xs text-slate-500">{line.gl_code}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-xs">{formatINR(line.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </Fragment>
                  ))}

                  {/* SUMMARY TOTALS */}
                  <TableRow className="bg-slate-900 text-white font-bold text-sm">
                    <TableCell colSpan={2}>III. PROFIT BEFORE TAX</TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-emerald-400">
                      {formatINR(q.data.profit_before_tax)}
                    </TableCell>
                  </TableRow>
                  <TableRow className="bg-[#0F1729] text-white font-extrabold text-base">
                    <TableCell colSpan={2}>IV. NET PROFIT / (LOSS) FOR THE PERIOD</TableCell>
                    <TableCell
                      className={`text-right font-mono tabular-nums ${
                        q.data.net_profit_loss >= 0 ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {formatINR(q.data.net_profit_loss)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Right Summary Sidebar */}
          <div className="space-y-4">
            <Card className="border-[#E2E8F0]">
              <CardHeader>
                <CardTitle className="text-sm font-semibold">P&L Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Total Revenue</p>
                  <p className="font-mono text-lg font-bold text-[#059669]">
                    {formatINR(q.data.total_revenue)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Total Expenses</p>
                  <p className="font-mono text-lg font-bold text-[#DC2626]">
                    {formatINR(q.data.total_expenses)}
                  </p>
                </div>
                <div className="pt-2 border-t">
                  <p className="text-xs text-slate-500">Depreciation Applied</p>
                  <p className="font-mono text-base font-semibold text-slate-700">
                    {formatINR(q.data.depreciation_amortization)}
                  </p>
                </div>
                <div className="pt-2 border-t">
                  <p className="text-xs text-slate-500">Net Profit / Loss</p>
                  <div className="flex items-center gap-2 mt-1">
                    {q.data.net_profit_loss >= 0 ? (
                      <TrendingUp className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <TrendingDown className="h-5 w-5 text-[#DC2626]" />
                    )}
                    <span
                      className={`font-mono text-xl font-bold ${
                        q.data.net_profit_loss >= 0 ? "text-[#059669]" : "text-[#DC2626]"
                      }`}
                    >
                      {formatINR(q.data.net_profit_loss)}
                    </span>
                  </div>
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
