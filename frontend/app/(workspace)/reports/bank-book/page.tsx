"use client"

import { useMemo, useState } from "react"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useProcessedEntries } from "@/context/processed-entries"
import { EmptyState } from "@/components/shared/EmptyState"
import { formatINR } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { DateRangePicker } from "@/components/shared/DateRangePicker"
import { ExportMenu } from "@/components/shared/ExportMenu"
import { exportEntriesExcel } from "@/lib/exporters"
import { LandPlot, Building2, Wallet } from "lucide-react"
import type { Entry } from "@/types"

function BankBookContent() {
  const { entries } = useProcessedEntries()
  const [selectedGl, setSelectedGl] = useState<string>("all")
  const [from, setFrom] = useState<Date | undefined>()
  const [to, setTo] = useState<Date | undefined>()

  // Extract all Bank / Cash GL heads from entries
  const bankLedgers = useMemo(() => {
    const map = new Map<string, { head: string; gl_code: string; type: "bank" | "cash" }>()
    entries.forEach((e) => {
      const gl = e.gl_code || ""
      const head = e.ledger_head || "Unassigned"
      const tags = e.tags || []
      const vtype = (e.voucher_type || "").toLowerCase()

      const isBank = tags.includes("bank") || vtype === "bank" || (gl.startsWith("12") && gl.length === 4)
      const isCash = tags.includes("cash") || vtype === "cash" || head.toLowerCase().includes("cash") || (gl.startsWith("11") && gl.length === 4)

      if (isBank || isCash) {
        const key = gl || head
        if (!map.has(key)) {
          map.set(key, {
            head,
            gl_code: gl,
            type: isCash ? "cash" : "bank",
          })
        }
      }
    })
    return Array.from(map.values())
  }, [entries])

  // Filter entries to selected Bank/Cash head and date range
  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      const gl = e.gl_code || ""
      const head = e.ledger_head || ""
      const tags = e.tags || []
      const vtype = (e.voucher_type || "").toLowerCase()

      const isBankOrCash = tags.includes("bank") || tags.includes("cash") || vtype === "bank" || vtype === "cash" || gl.startsWith("12") || gl.startsWith("11")
      if (!isBankOrCash) return false

      if (selectedGl !== "all") {
        const key = gl || head
        if (key !== selectedGl) return false
      }

      if (!from && !to) return true
      if (!e.date) return false
      const d = new Date(e.date)
      if (from && d < from) return false
      if (to && d > to) return false
      return true
    })
  }, [entries, selectedGl, from, to])

  // Calculate Running Balance
  const rowsWithBalance = useMemo(() => {
    let balance = 0.0
    const sorted = [...filteredEntries].sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0
      const db = b.date ? new Date(b.date).getTime() : 0
      return da - db
    })

    return sorted.map((e) => {
      const dr = e.debit || 0
      const cr = e.credit || 0
      balance += dr - cr
      return {
        ...e,
        running_balance: balance,
      }
    })
  }, [filteredEntries])

  const totals = useMemo(() => {
    const totalDr = rowsWithBalance.reduce((acc, r) => acc + (r.debit || 0), 0)
    const totalCr = rowsWithBalance.reduce((acc, r) => acc + (r.credit || 0), 0)
    const netClosing = totalDr - totalCr
    return { totalDr, totalCr, netClosing }
  }, [rowsWithBalance])

  if (entries.length === 0) {
    return <EmptyState title="No Bank or Cash Transactions Found" description="Process bank statements or post manual bank vouchers to view the Cash/Bank Book." />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Building2 className="w-6 h-6 text-primary" /> Cash & Bank Book
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Running ledger register for all bank accounts and cash balances.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <ExportMenu onExcel={() => exportEntriesExcel("Client", "cash_bank_book", rowsWithBalance)} />
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-4 bg-muted/40 p-4 rounded-lg border border-border">
        <div className="w-64">
          <label className="text-xs font-semibold text-muted-foreground block mb-1">Select Account</label>
          <Select value={selectedGl} onValueChange={setSelectedGl}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="All Bank & Cash Accounts" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Bank & Cash Accounts</SelectItem>
              {bankLedgers.map((l) => (
                <SelectItem key={l.gl_code || l.head} value={l.gl_code || l.head}>
                  <div className="flex items-center justify-between w-full gap-2">
                    <span>{l.head} ({l.gl_code || "N/A"})</span>
                    <Badge variant={l.type === "bank" ? "default" : "secondary"} className="text-[10px] uppercase">
                      {l.type}
                    </Badge>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <label className="text-xs font-semibold text-muted-foreground block mb-1">Date Range</label>
          <DateRangePicker from={from} to={to} onFromChange={setFrom} onToChange={setTo} />
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card border border-border p-4 rounded-lg shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Total Receipts (Debit)</p>
          <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{formatINR(totals.totalDr)}</p>
        </div>
        <div className="bg-card border border-border p-4 rounded-lg shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Total Payments (Credit)</p>
          <p className="text-xl font-bold text-[#DC2626] dark:text-rose-400 mt-1">{formatINR(totals.totalCr)}</p>
        </div>
        <div className="bg-card border border-border p-4 rounded-lg shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Closing Balance</p>
          <p className="text-xl font-bold text-primary mt-1">
            {formatINR(Math.abs(totals.netClosing))} {totals.netClosing >= 0 ? "Dr" : "Cr"}
          </p>
        </div>
      </div>

      {/* Transaction Table */}
      <div className="border border-border rounded-lg overflow-hidden bg-card">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="w-28">Date</TableHead>
              <TableHead className="w-32">Voucher No</TableHead>
              <TableHead className="w-24">Type</TableHead>
              <TableHead>Ledger / Particulars</TableHead>
              <TableHead>Narration / Ref</TableHead>
              <TableHead className="text-right w-32">Debit (In)</TableHead>
              <TableHead className="text-right w-32">Credit (Out)</TableHead>
              <TableHead className="text-right w-36">Running Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rowsWithBalance.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                  No matching bank/cash entries found for the selected criteria.
                </TableCell>
              </TableRow>
            ) : (
              rowsWithBalance.map((r, i) => (
                <TableRow key={i} className="hover:bg-muted/30">
                  <TableCell className="font-mono text-xs">{r.date ? String(r.date).slice(0, 10) : "N/A"}</TableCell>
                  <TableCell className="font-mono text-xs font-medium">{r.voucher_no || "N/A"}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[10px] uppercase font-mono">
                      {r.voucher_type || "bank"}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    {r.ledger_head}
                    {r.gl_code && <span className="text-xs text-muted-foreground ml-1">({r.gl_code})</span>}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground truncate max-w-xs">{r.description || "-"}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-emerald-600 dark:text-emerald-400">
                    {r.debit > 0 ? formatINR(r.debit) : "-"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-[#DC2626] dark:text-rose-400">
                    {r.credit > 0 ? formatINR(r.credit) : "-"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs font-semibold text-foreground">
                    {formatINR(Math.abs(r.running_balance))} {r.running_balance >= 0 ? "Dr" : "Cr"}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

export default function BankBookPage() {
  return (
    <ReportErrorBoundary>
      <BankBookContent />
    </ReportErrorBoundary>
  )
}
