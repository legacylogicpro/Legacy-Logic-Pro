"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { computeTds, downloadForm16APdf, downloadForm16Pdf, downloadServerPdf } from "@/lib/api"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EmptyState } from "@/components/shared/EmptyState"
import { Skeleton } from "@/components/ui/skeleton"
import { AlertTriangle, CheckCircle2, FileText, ShieldAlert } from "lucide-react"
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { toast } from "sonner"
import type { TDSEntryRow } from "@/types"

export default function TDSReportPage() {
  return (
    <ReportErrorBoundary>
      <TDSReportInner />
    </ReportErrorBoundary>
  )
}

function TDSReportInner() {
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

  const q = useQuery({
    queryKey: ["tds-summary", filtered],
    queryFn: () => computeTds(filtered),
    enabled: filtered.length > 0,
  })

  const exportExcel = () => {
    if (!client || !q.data) return
    exportEntriesExcel(client.name, "tds_working_paper", filtered, {
      "Report Type": "TDS Working Paper — For Internal Review, Not a Filed Return",
      total_tds_deducted: q.data.total_tds_deducted,
      total_tds_as_per_rate: q.data.total_tds_as_per_rate,
      mismatch_count: q.data.mismatch_count,
    })
  }

  const exportPdf = async () => {
    if (!client || !q.data) return
    const cols = ["Section", "Description", "Deductees", "Amount Paid", "TDS Deducted", "As Per Rate", "Diff"]
    const rows = q.data.sections.map((s) => [
      s.section_code,
      s.description,
      s.deductee_count,
      s.total_amount_paid,
      s.total_tds_deducted,
      s.total_tds_as_per_rate,
      s.difference,
    ])

    const blob = await downloadServerPdf({
      title: "TDS Working Paper (Internal Review)",
      client_name: client.name,
      financial_year: client.financial_year,
      columns: cols,
      rows,
      totals_row: ["Total", "", "", "", q.data.total_tds_deducted, q.data.total_tds_as_per_rate, ""],
      watermark_draft: true,
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${client.name.replace(/\s+/g, "_")}_TDS_Working.pdf`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("TDS Working Paper PDF downloaded")
  }

  const handleGenerateForm16A = async (row: TDSEntryRow) => {
    if (!client) return
    try {
      toast.loading("Generating Draft Form 16A PDF...")
      const blob = await downloadForm16APdf({
        deductor_name: client.name,
        deductor_pan: client.pan || undefined,
        deductor_tan: undefined,
        deductee_name: row.deductee_name,
        deductee_pan: row.deductee_pan || undefined,
        section_code: row.section_code,
        financial_year: client.financial_year || "2024-25",
        quarter: row.quarter,
        amount_paid: row.amount_paid,
        tds_deducted: row.tds_deducted,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `Form16A_${row.deductee_name.replace(/\s+/g, "_")}_${row.quarter}.pdf`
      a.click()
      URL.revokeObjectURL(url)
      toast.dismiss()
      toast.success("Draft Form 16A downloaded")
    } catch (err) {
      toast.dismiss()
      toast.error(`Form 16A generation failed: ${String(err)}`)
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
    <div className="w-full space-y-6">
      {/* Top Banner Notice */}
      <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs">
        <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
        <div>
          <span className="font-bold">TDS Working Paper — For Internal Review, Not a Filed Return</span>
          <p className="text-amber-800">
            This module generates audit working schedules for 24Q (Salary) and 26Q (Non-Salary). Form 16A certificates generated are draft templates for practice audit verification.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-[20px] font-bold text-[#111827]">TDS Return Working Paper</h1>
          <p className="text-xs text-[#6B7280]">{client.name}</p>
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
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : q.data ? (
        <Tabs defaultValue="summary" className="w-full flex flex-col space-y-6">
          <div className="w-full border-b border-[#E2E8F0] pb-2">
            <TabsList className="bg-transparent p-0 gap-1 border-b-0">
              <TabsTrigger value="summary">Summary & Chart</TabsTrigger>
              <TabsTrigger value="sections">Section-wise Breakup</TabsTrigger>
              <TabsTrigger value="q24">24Q Working (Salary)</TabsTrigger>
              <TabsTrigger value="q26">26Q Working (Non-Salary)</TabsTrigger>
            </TabsList>
          </div>

          {/* TAB 1: SUMMARY */}
          <TabsContent value="summary" className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <Card className="border-[#E2E8F0]">
                <CardHeader className="py-3">
                  <CardTitle className="text-xs font-medium uppercase tracking-wider text-slate-500 truncate">Total TDS Deducted</CardTitle>
                </CardHeader>
                <CardContent className="py-2">
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-indigo-900 truncate" title={formatINR(q.data.total_tds_deducted)}>
                    {formatINR(q.data.total_tds_deducted)}
                  </p>
                </CardContent>
              </Card>

              <Card className="border-[#E2E8F0]">
                <CardHeader className="py-3">
                  <CardTitle className="text-xs font-medium uppercase tracking-wider text-slate-500 truncate">Total TDS (As Per Rate)</CardTitle>
                </CardHeader>
                <CardContent className="py-2">
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#059669] truncate" title={formatINR(q.data.total_tds_as_per_rate)}>
                    {formatINR(q.data.total_tds_as_per_rate)}
                  </p>
                </CardContent>
              </Card>

              <Card className="border-[#E2E8F0]">
                <CardHeader className="py-3">
                  <CardTitle className="text-xs font-medium uppercase tracking-wider text-slate-500 truncate">Rate Mismatches</CardTitle>
                </CardHeader>
                <CardContent className="py-2 flex items-center justify-between">
                  <p
                    className={`text-xl sm:text-2xl font-bold font-mono tabular-nums ${
                      q.data.mismatch_count > 0 ? "text-[#DC2626]" : "text-slate-700"
                    }`}
                  >
                    {q.data.mismatch_count}
                  </p>
                  {q.data.mismatch_count > 0 ? (
                    <AlertTriangle className="h-6 w-6 text-rose-500 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-6 w-6 text-emerald-500 shrink-0" />
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Recharts Quarterly Chart */}
            <Card className="border-[#E2E8F0]">
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Quarter-wise TDS Deduction (₹)</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={200}>
                  <BarChart data={q.data.quarterly}>
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="total_deducted" name="TDS Deducted" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="total_as_per_rate" name="As Per Rate" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: SECTION-WISE BREAKUP */}
          <TabsContent value="sections">
            <Card className="border-[#E2E8F0]">
              <CardHeader>
                <CardTitle className="text-base font-semibold">Section-wise TDS Summary</CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 text-xs">
                      <TableHead>Section</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-center">Entries</TableHead>
                      <TableHead className="text-right font-mono">Amount Paid</TableHead>
                      <TableHead className="text-right font-mono">TDS Deducted</TableHead>
                      <TableHead className="text-right font-mono">As Per Rate</TableHead>
                      <TableHead className="text-right font-mono">Difference</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {!q.data.sections.length ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-6 text-slate-500 text-sm">
                          No section-wise TDS entries identified.
                        </TableCell>
                      </TableRow>
                    ) : (
                      q.data.sections.map((s) => (
                        <TableRow key={s.section_code} className="text-xs hover:bg-slate-50">
                          <TableCell className="font-mono font-bold text-indigo-900">{s.section_code}</TableCell>
                          <TableCell className="text-slate-600 max-w-[250px] truncate">{s.description}</TableCell>
                          <TableCell className="text-center">{s.deductee_count}</TableCell>
                          <TableCell className="text-right font-mono">{formatINR(s.total_amount_paid)}</TableCell>
                          <TableCell className="text-right font-mono text-indigo-700 font-semibold">
                            {formatINR(s.total_tds_deducted)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-[#059669]">
                            {formatINR(s.total_tds_as_per_rate)}
                          </TableCell>
                          <TableCell
                            className={`text-right font-mono ${
                              s.mismatch_count > 0 ? "text-[#DC2626] font-bold" : "text-slate-500"
                            }`}
                          >
                            {formatINR(s.difference)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: 24Q WORKING (SALARY) */}
          <TabsContent value="q24">
            <Card className="border-[#E2E8F0]">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-semibold">Form 24Q Working Paper — Salary TDS (Section 192)</CardTitle>
                  <p className="text-xs text-slate-500">Internal Audit Working Schedule — Not a Filed Return</p>
                </div>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 text-xs">
                      <TableHead>Quarter</TableHead>
                      <TableHead>Deductee / Employee Name</TableHead>
                      <TableHead>PAN</TableHead>
                      <TableHead className="text-right font-mono">Salary Paid</TableHead>
                      <TableHead className="text-right font-mono">TDS Deducted</TableHead>
                      <TableHead className="text-right font-mono">As Per Rate</TableHead>
                      <TableHead className="text-center">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {!q.data.q24_rows.length ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-6 text-slate-500 text-sm">
                          No salary TDS entries (Section 192) found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      q.data.q24_rows.map((r, i) => (
                        <TableRow key={r.entry_id || i} className="text-xs hover:bg-slate-50">
                          <TableCell className="font-mono text-indigo-800 font-semibold">{r.quarter}</TableCell>
                          <TableCell className="font-medium text-slate-900">{r.deductee_name}</TableCell>
                          <TableCell className="font-mono text-slate-600">{r.deductee_pan || "—"}</TableCell>
                          <TableCell className="text-right font-mono">{formatINR(r.amount_paid)}</TableCell>
                          <TableCell className="text-right font-mono text-indigo-700 font-semibold">
                            {formatINR(r.tds_deducted)}
                          </TableCell>
                          <TableCell className="text-right font-mono">{formatINR(r.tds_as_per_rate)}</TableCell>
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-2">
                              {r.is_mismatch ? (
                                <span className="px-2 py-0.5 rounded bg-rose-50 text-[#DC2626] font-bold border border-rose-200">
                                  Mismatch
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#059669] font-medium">
                                  OK
                                </span>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                  try {
                                    const blob = await downloadForm16Pdf({
                                      employee_name: r.deductee_name,
                                      employee_pan: r.deductee_pan || undefined,
                                      gross_salary: r.amount_paid,
                                      deductions_80c: 150000.0,
                                      tax_deducted: r.tds_deducted,
                                      financial_year: "2025-26",
                                    })
                                    const url = URL.createObjectURL(blob)
                                    const a = document.createElement("a")
                                    a.href = url
                                    a.download = `Form16_${r.deductee_name.replace(/\s+/g, "_")}.pdf`
                                    a.click()
                                    URL.revokeObjectURL(url)
                                    toast.success("Draft Form 16 PDF downloaded")
                                  } catch (e: any) {
                                    toast.error(e.message || "Form 16 export failed")
                                  }
                                }}
                                className="h-7 px-2 text-[11px] border-indigo-200 text-indigo-700 bg-indigo-50/40 hover:bg-indigo-100 flex items-center gap-1"
                              >
                                <FileText className="w-3.5 h-3.5" /> Form 16
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: 26Q WORKING (NON-SALARY) */}
          <TabsContent value="q26">
            <Card className="border-[#E2E8F0]">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-semibold">Form 26Q Working Paper — Non-Salary TDS (194C, 194J, etc.)</CardTitle>
                  <p className="text-xs text-slate-500">Internal Audit Working Schedule — Includes Form 16A Draft Export</p>
                </div>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50 text-xs">
                      <TableHead>Quarter</TableHead>
                      <TableHead>Section</TableHead>
                      <TableHead>Deductee Name</TableHead>
                      <TableHead>PAN</TableHead>
                      <TableHead className="text-right font-mono">Amount Paid</TableHead>
                      <TableHead className="text-right font-mono">TDS Deducted</TableHead>
                      <TableHead className="text-center">Status</TableHead>
                      <TableHead className="text-center">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {!q.data.q26_rows.length ? (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-6 text-slate-500 text-sm">
                          No non-salary TDS entries found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      q.data.q26_rows.map((r, i) => (
                        <TableRow key={r.entry_id || i} className="text-xs hover:bg-slate-50">
                          <TableCell className="font-mono text-indigo-800 font-semibold">{r.quarter}</TableCell>
                          <TableCell className="font-mono font-bold text-slate-900">{r.section_code}</TableCell>
                          <TableCell className="font-medium text-slate-900">{r.deductee_name}</TableCell>
                          <TableCell className="font-mono text-slate-600">{r.deductee_pan || "—"}</TableCell>
                          <TableCell className="text-right font-mono">{formatINR(r.amount_paid)}</TableCell>
                          <TableCell className="text-right font-mono text-indigo-700 font-semibold">
                            {formatINR(r.tds_deducted)}
                          </TableCell>
                          <TableCell className="text-center">
                            {r.is_mismatch ? (
                              <span className="px-2 py-0.5 rounded bg-rose-50 text-[#DC2626] font-bold border border-rose-200">
                                Mismatch
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#059669] font-medium">
                                OK
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleGenerateForm16A(r)}
                              className="h-7 text-[11px] gap-1 text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                            >
                              <FileText className="h-3 w-3" /> Form 16A
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      ) : null}

      <AIChatPanel entries={entries ?? []} clientName={client?.name || ""} />
    </div>
  )
}
