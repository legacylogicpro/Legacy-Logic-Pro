"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { Fragment, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { downloadServerPdf, downloadTallyXml } from "@/lib/api"
import { formatINR } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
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
import { Edit, Trash2, Plus, ChevronDown, ChevronRight, FileSpreadsheet } from "lucide-react"
import { toast } from "sonner"
import type { Entry } from "@/types"

interface GroupedVoucher {
  voucher_no: string
  date: string
  voucher_type: string
  source_file: string
  description: string
  total_amount: number
  lines: Entry[]
}

export default function DayBookPage() {
  return (
    <ReportErrorBoundary>
      <DayBookInner />
    </ReportErrorBoundary>
  )
}

function DayBookInner() {
  const { client } = useSelectedClient()
  const { entries, setEntries } = useProcessedEntries()
  const router = useRouter()

  const [from, setFrom] = useState<Date | undefined>()
  const [to, setTo] = useState<Date | undefined>()
  const [selectedType, setSelectedType] = useState<string>("all")
  const [expanded, setExpanded] = useState<string | null>(null)

  // Filter entries by date range & voucher type
  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (selectedType !== "all" && (e.voucher_type || "journal").toLowerCase() !== selectedType.toLowerCase()) {
        return false
      }
      if (!from && !to) return true
      if (!e.date) return false
      const d = new Date(e.date)
      if (from && d < from) return false
      if (to && d > to) return false
      return true
    })
  }, [entries, from, to, selectedType])

  // Group entries by voucher number in strict chronological order
  const groupedVouchers = useMemo(() => {
    const map = new Map<string, GroupedVoucher>()

    filtered.forEach((e, idx) => {
      const isUnassigned = !e.voucher_no || e.voucher_no === "UNASSIGNED"
      const date = e.date ? String(e.date).slice(0, 10) : ""
      const vno = isUnassigned ? "UNASSIGNED" : e.voucher_no!
      const key = isUnassigned
        ? `${date}_${e.source_file || "Uploaded"}_${idx}`
        : `${date}_${vno}`

      if (!map.has(key)) {
        map.set(key, {
          voucher_no: vno,
          date,
          voucher_type: e.voucher_type || "journal",
          source_file: e.source_file || "Uploaded Document",
          description: e.description || "",
          total_amount: 0,
          lines: [],
        })
      }
      const g = map.get(key)!
      g.lines.push(e)
      g.total_amount += Math.max(e.debit || 0, e.credit || 0)
    })

    // Sort chronologically by date
    return Array.from(map.values()).sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date)
      return a.voucher_no.localeCompare(b.voucher_no)
    })
  }, [filtered])

  const handleDeleteManualVoucher = (vchNo: string) => {
    if (confirm(`Are you sure you want to delete manual voucher ${vchNo}?`)) {
      setEntries(entries.filter((e) => !(e.voucher_no === vchNo && e.source_file === "Manual Entry")))
      toast.success(`Voucher ${vchNo} deleted`)
    }
  }

  const exportExcel = () => {
    if (!client) return
    exportEntriesExcel(client.name, "day_book", filtered, {
      total_vouchers: groupedVouchers.length,
      total_entries: filtered.length,
    })
  }

  const exportPdf = async () => {
    if (!client) return
    const cols = ["Date", "Voucher No", "Type", "Source", "Narration", "Total Amount (₹)"]
    const rows = groupedVouchers.map((g) => [
      g.date,
      g.voucher_no,
      g.voucher_type.toUpperCase(),
      g.source_file,
      g.description,
      g.total_amount,
    ])

    const totalAmt = groupedVouchers.reduce((sum, g) => sum + g.total_amount, 0)

    const blob = await downloadServerPdf({
      title: "Day Book Report",
      client_name: client.name,
      financial_year: client.financial_year,
      columns: cols,
      rows,
      totals_row: ["Total", "", "", "", "", totalAmt],
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${client.name.replace(/\s+/g, "_")}_DayBook.pdf`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("Day Book PDF downloaded")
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
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-[20px] font-bold text-[#111827]">Day Book</h1>
          <p className="text-xs text-[#6B7280]">Chronological Transaction Register — {client.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Select value={selectedType} onValueChange={setSelectedType}>
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder="Voucher Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="payment">Payment</SelectItem>
              <SelectItem value="receipt">Receipt</SelectItem>
              <SelectItem value="journal">Journal</SelectItem>
              <SelectItem value="sales">Sales</SelectItem>
              <SelectItem value="purchase">Purchase</SelectItem>
              <SelectItem value="contra">Contra</SelectItem>
            </SelectContent>
          </Select>

          <DateRangePicker from={from} to={to} onFromChange={setFrom} onToChange={setTo} />
          
          <Button
            onClick={() => router.push("/voucher-entry")}
            className="gap-2"
          >
            <Plus className="h-4 w-4" /> New Voucher
          </Button>

          <ExportMenu
            onExcel={exportExcel}
            onPdf={() => exportPdf().catch((e) => toast.error(String(e)))}
            onTallyXml={handleExportTallyXml}
          />
        </div>
      </div>

      <Card className="border-[#E2E8F0]">
        <CardHeader className="bg-slate-900 text-white py-3 rounded-t-lg flex flex-row justify-between items-center">
          <CardTitle className="text-base font-semibold">Voucher Transactions Register</CardTitle>
          <span className="text-xs font-mono text-slate-300">
            {groupedVouchers.length} Vouchers Listed
          </span>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {!groupedVouchers.length ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No transactions match the selected filter criteria.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 text-xs">
                  <TableHead className="w-[40px]"></TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Voucher No</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Narration / Description</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right font-mono tabular-nums">Total Amount</TableHead>
                  <TableHead className="text-center w-[100px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groupedVouchers.map((g) => {
                  const isExp = expanded === g.voucher_no
                  const isManual = g.source_file === "Manual Entry"

                  return (
                    <Fragment key={`${g.date}-${g.voucher_no}`}>
                      <TableRow className="hover:bg-slate-50 text-xs cursor-pointer">
                        <TableCell onClick={() => setExpanded(isExp ? null : g.voucher_no)} className="w-[40px] px-2 text-center">
                          <button
                            type="button"
                            aria-label={isExp ? "Collapse voucher" : "Expand voucher"}
                            className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 transition-colors inline-flex items-center justify-center"
                          >
                            <ChevronRight className={`h-4 w-4 transition-transform duration-200 ${isExp ? "rotate-90 text-[#4F46E5] font-bold" : "text-slate-400"}`} />
                          </button>
                        </TableCell>
                        <TableCell className="font-mono text-slate-600" onClick={() => setExpanded(isExp ? null : g.voucher_no)}>
                          {g.date}
                        </TableCell>
                        <TableCell className="font-mono font-bold text-indigo-900" onClick={() => setExpanded(isExp ? null : g.voucher_no)}>
                          {g.voucher_no}
                        </TableCell>
                        <TableCell onClick={() => setExpanded(isExp ? null : g.voucher_no)}>
                          <span className="uppercase font-semibold text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {g.voucher_type}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-[250px] truncate text-slate-600" onClick={() => setExpanded(isExp ? null : g.voucher_no)}>
                          {g.description || "—"}
                        </TableCell>
                        <TableCell onClick={() => setExpanded(isExp ? null : g.voucher_no)}>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded font-medium ${
                              isManual
                                ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {g.source_file}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums font-bold text-slate-900" onClick={() => setExpanded(isExp ? null : g.voucher_no)}>
                          {formatINR(g.total_amount)}
                        </TableCell>
                        <TableCell className="text-center">
                          {isManual ? (
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-[#4F46E5] hover:bg-indigo-50"
                                title="Edit Manual Voucher"
                                onClick={() => router.push(`/voucher-entry?edit_voucher=${g.voucher_no}`)}
                              >
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-[#DC2626] hover:bg-rose-50"
                                title="Delete Manual Voucher"
                                onClick={() => handleDeleteManualVoucher(g.voucher_no)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400 italic">Read-only</span>
                          )}
                        </TableCell>
                      </TableRow>

                      {/* Expandable Line Items Breakdown */}
                      {isExp && (
                        <TableRow className="bg-slate-50/80">
                          <TableCell colSpan={8} className="p-3 pl-12">
                            <Table className="bg-white border rounded">
                              <TableHeader>
                                <TableRow className="bg-slate-100 text-[11px]">
                                  <TableHead>Ledger Head</TableHead>
                                  <TableHead>GL Code</TableHead>
                                  <TableHead className="text-right font-mono">Debit (₹)</TableHead>
                                  <TableHead className="text-right font-mono">Credit (₹)</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {g.lines.map((l, idx) => (
                                  <TableRow key={idx} className="text-xs">
                                    <TableCell className="font-medium text-slate-800">{l.ledger_head}</TableCell>
                                    <TableCell className="font-mono text-slate-500">{l.gl_code}</TableCell>
                                    <TableCell className="text-right font-mono tabular-nums text-[#DC2626]">
                                      {l.debit > 0 ? formatINR(l.debit) : "—"}
                                    </TableCell>
                                    <TableCell className="text-right font-mono tabular-nums text-[#059669]">
                                      {l.credit > 0 ? formatINR(l.credit) : "—"}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <AIChatPanel entries={entries ?? []} clientName={client?.name || ""} />
    </div>
  )
}
