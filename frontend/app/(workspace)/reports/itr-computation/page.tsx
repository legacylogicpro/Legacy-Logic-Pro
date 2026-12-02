"use client"

import { useMemo, useState, useEffect } from "react"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useProcessedEntries } from "@/context/processed-entries"
import { useWorkspace } from "@/context/workspace-context"
import { useSelectedClient } from "@/context/selected-client"
import { EmptyState } from "@/components/shared/EmptyState"
import { formatINR } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { computeItrWorking, downloadPdfReport } from "@/lib/api"
import { useQuery } from "@tanstack/react-query"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import {
  Calculator,
  Plus,
  Trash2,
  FileDown,
  AlertTriangle,
  FileSpreadsheet,
  Building2,
  CheckCircle2,
} from "lucide-react"
import { toast } from "sonner"
import type { ClientRow, DeductionItem, ITRComputeResult } from "@/types"

function ITRComputationContent() {
  const { entries } = useProcessedEntries()
  const { workspace } = useWorkspace()
  const { client } = useSelectedClient()

  const [clientId, setClientId] = useState<string>(client?.id || "all")
  const [financialYear, setFinancialYear] = useState<string>("2025-26")

  // Income computation form state
  const [netProfitPnl, setNetProfitPnl] = useState<number>(0)
  const [depInadmissible, setDepInadmissible] = useState<number>(0)
  const [depAllowable, setDepAllowable] = useState<number>(0)
  const [advanceTaxPaid, setAdvanceTaxPaid] = useState<number>(0)

  // Chapter VI-A Deductions state
  const [deductions, setDeductions] = useState<DeductionItem[]>([
    { id: "1", section: "80C", description: "PPF / ELSS / Life Insurance", amount: 150000 },
    { id: "2", section: "80D", description: "Health Insurance Premium", amount: 25000 },
  ])

  const [newSec, setNewSec] = useState<string>("80C")
  const [newDesc, setNewDesc] = useState<string>("")
  const [newAmt, setNewAmt] = useState<string>("")

  // Fetch workspace clients
  const { data: clients = [] } = useQuery({
    queryKey: ["clients", workspace?.id],
    queryFn: async () => {
      if (!workspace?.id) return []
      const sb = createBrowserSupabaseClient()
      const { data } = await sb
        .from("clients")
        .select("id, name, pan, entity_type")
        .eq("workspace_id", workspace.id)
        .order("name")
      return (data ?? []) as ClientRow[]
    },
    enabled: !!workspace?.id,
  })

  // Auto-populate net profit from session entries if available
  useEffect(() => {
    let rev = 0.0
    let exp = 0.0
    entries.forEach((e) => {
      const gl = e.gl_code || ""
      const cr = e.credit || 0
      const dr = e.debit || 0
      if (gl.startsWith("4")) rev += cr - dr
      else if (gl.startsWith("5") || gl.startsWith("6")) exp += dr - cr
    })
    const np = Math.max(0.0, rev - exp)
    if (np > 0 && netProfitPnl === 0) {
      setNetProfitPnl(np)
    }
  }, [entries])

  function maxVal(a: number, b: number) {
    return a > b ? a : b
  }

  // Live ITR computation query
  const { data: itrResult } = useQuery<ITRComputeResult>({
    queryKey: [
      "itr_compute",
      clientId,
      financialYear,
      netProfitPnl,
      depInadmissible,
      depAllowable,
      deductions,
      advanceTaxPaid,
    ],
    queryFn: async () => {
      return await computeItrWorking({
        client_id: clientId,
        financial_year: financialYear,
        net_profit_as_per_pnl: netProfitPnl,
        depreciation_as_per_books: depInadmissible,
        depreciation_as_per_it_act: depAllowable,
        deductions,
        advance_tax_paid: advanceTaxPaid,
      })
    },
    enabled: true,
  })

  const handleAddDeduction = () => {
    const amt = parseFloat(newAmt)
    if (isNaN(amt) || amt <= 0) {
      toast.error("Please enter a valid positive deduction amount")
      return
    }
    const item: DeductionItem = {
      id: "ded-" + Date.now(),
      section: newSec,
      description: newDesc.trim() || `Deduction under Section ${newSec}`,
      amount: amt,
    }
    setDeductions([...deductions, item])
    setNewDesc("")
    setNewAmt("")
    toast.success(`Added ${newSec} deduction`)
  }

  const handleDeleteDeduction = (id?: string) => {
    setDeductions(deductions.filter((d) => d.id !== id))
    toast.success("Deduction item removed")
  }

  const handleExportPdf = async () => {
    if (!itrResult) return
    try {
      const activeClientName = clients.find((c) => c.id === clientId)?.name || "Client"
      const pdfRows = [
        { Step: "1. Net Profit as per P&L Account", Amount: formatINR(netProfitPnl) },
        { Step: "2. (+) Inadmissible Depreciation (Books)", Amount: formatINR(depInadmissible) },
        { Step: "3. (-) Allowable Depreciation (IT Act)", Amount: formatINR(depAllowable) },
        { Step: "4. (=) Gross Total Income", Amount: formatINR(itrResult.gross_total_income) },
        { Step: "5. (-) Chapter VI-A Deductions Total", Amount: formatINR(itrResult.total_deductions) },
        { Step: "6. (=) Total Taxable Income", Amount: formatINR(itrResult.taxable_income) },
        { Step: "7. (=) Income Tax Payable", Amount: formatINR(itrResult.tax_payable) },
        { Step: "8. (-) Advance Tax Paid", Amount: formatINR(advanceTaxPaid) },
        { Step: "9. (=) Net Balance Payable / (Refund)", Amount: formatINR(itrResult.net_balance_payable) },
      ]

      const blob = await downloadPdfReport({
        title: `ITR Computation Working Paper (A.Y. ${financialYear === "2025-26" ? "2026-27" : "2025-26"})`,
        client_name: activeClientName,
        columns: ["Computation Step", "Amount (₹)"],
        rows: pdfRows.map((r) => [r.Step, r.Amount]),
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `ITR_Working_${activeClientName.replace(/\s+/g, "_")}.pdf`
      a.click()
      URL.revokeObjectURL(url)
      toast.success("ITR Computation PDF exported")
    } catch (e: any) {
      toast.error(e.message || "Export failed")
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Calculator className="w-6 h-6 text-primary" /> Income Tax Return (ITR) Computation Working Paper
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Computation schedule of Business Income, Depreciation adjustments, Chapter VI-A deductions, and Slab Tax.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={handleExportPdf} className="gap-2">
            <FileDown className="w-4 h-4 text-primary" /> Export Working Paper PDF
          </Button>
        </div>
      </div>

      {/* Mandatory Disclaimer Banner */}
      <div className="bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-lg flex items-center gap-3 text-amber-800 dark:text-amber-400 text-xs font-medium">
        <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
        <span>
          <strong>Computation Working Paper:</strong> For Return Preparation & Audit Verification Only — Not an officially filed return or ITD Acknowledgment.
        </span>
      </div>

      {/* Control Panel */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-muted/40 p-4 rounded-lg border border-border">
        <div>
          <Label className="text-xs font-semibold text-muted-foreground block mb-1">Select Client</Label>
          <Select value={clientId} onValueChange={setClientId}>
            <SelectTrigger>
              <SelectValue placeholder="Select Client" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Practice Client (Consolidated)</SelectItem>
              {clients.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} {c.pan ? `(PAN: ${c.pan})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="text-xs font-semibold text-muted-foreground block mb-1">Financial Year (Assessment Year)</Label>
          <Select value={financialYear} onValueChange={setFinancialYear}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="2025-26">F.Y. 2025-26 (A.Y. 2026-27)</SelectItem>
              <SelectItem value="2024-25">F.Y. 2024-25 (A.Y. 2025-26)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Step-by-Step Income Computation Table */}
      <div className="border border-border rounded-xl overflow-hidden bg-card shadow-sm">
        <div className="p-4 bg-muted/30 border-b border-border font-semibold text-sm text-foreground flex items-center justify-between">
          <span>Computation of Income from Business & Profession</span>
          <Badge variant="outline" className="text-xs font-mono">Sec 28 - 44DB</Badge>
        </div>

        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="w-16">Step</TableHead>
              <TableHead>Particulars / Computation Line</TableHead>
              <TableHead className="text-right w-56">Amount (₹)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* Step 1: Net Profit */}
            <TableRow>
              <TableCell className="font-mono text-xs font-bold">1</TableCell>
              <TableCell className="font-medium text-xs">
                Net Profit / (Loss) as per Profit & Loss Account
              </TableCell>
              <TableCell className="text-right">
                <Input
                  type="number"
                  step="0.01"
                  value={netProfitPnl}
                  onChange={(e) => setNetProfitPnl(parseFloat(e.target.value) || 0)}
                  className="w-44 font-mono text-xs text-right ml-auto"
                />
              </TableCell>
            </TableRow>

            {/* Step 2: Inadmissible Depreciation (Books) */}
            <TableRow>
              <TableCell className="font-mono text-xs font-bold">2</TableCell>
              <TableCell className="font-medium text-xs text-[#DC2626] dark:text-rose-400">
                (+) Inadmissible Additions — Depreciation debited in Books (Sec 37 / 32)
              </TableCell>
              <TableCell className="text-right">
                <Input
                  type="number"
                  step="0.01"
                  value={depInadmissible}
                  onChange={(e) => setDepInadmissible(parseFloat(e.target.value) || 0)}
                  className="w-44 font-mono text-xs text-right ml-auto"
                />
              </TableCell>
            </TableRow>

            {/* Step 3: Allowable Depreciation (IT Act) */}
            <TableRow>
              <TableCell className="font-mono text-xs font-bold">3</TableCell>
              <TableCell className="font-medium text-xs text-emerald-600 dark:text-emerald-400">
                (-) Allowable Deductions — Depreciation as per IT Act Schedule (Sec 32)
              </TableCell>
              <TableCell className="text-right">
                <Input
                  type="number"
                  step="0.01"
                  value={depAllowable}
                  onChange={(e) => setDepAllowable(parseFloat(e.target.value) || 0)}
                  className="w-44 font-mono text-xs text-right ml-auto"
                />
              </TableCell>
            </TableRow>

            {/* Step 4: Gross Total Income */}
            <TableRow className="bg-muted/30 font-semibold">
              <TableCell className="font-mono text-xs">4</TableCell>
              <TableCell className="text-xs text-foreground">
                (=) Gross Total Income (GTI)
              </TableCell>
              <TableCell className="text-right font-mono text-sm font-bold text-foreground">
                {formatINR(itrResult?.gross_total_income ?? 0)}
              </TableCell>
            </TableRow>

            {/* Step 5: Chapter VI-A Deductions */}
            <TableRow>
              <TableCell className="font-mono text-xs font-bold">5</TableCell>
              <TableCell className="font-medium text-xs text-sky-600 dark:text-sky-400">
                (-) Deductions under Chapter VI-A (80C, 80D, 80G, etc.)
              </TableCell>
              <TableCell className="text-right font-mono text-xs font-semibold text-sky-600">
                - {formatINR(itrResult?.total_deductions ?? 0)}
              </TableCell>
            </TableRow>

            {/* Step 6: Total Taxable Income */}
            <TableRow className="bg-muted/50 font-bold border-t-2 border-border">
              <TableCell className="font-mono text-xs text-primary">6</TableCell>
              <TableCell className="text-xs text-primary uppercase tracking-wide">
                (=) Total Taxable Income
              </TableCell>
              <TableCell className="text-right font-mono text-base font-extrabold text-primary">
                {formatINR(itrResult?.taxable_income ?? 0)}
              </TableCell>
            </TableRow>

            {/* Step 7: Income Tax Payable */}
            <TableRow>
              <TableCell className="font-mono text-xs font-bold">7</TableCell>
              <TableCell className="font-medium text-xs">
                (=) Income Tax Payable (Individual Standard Slabs)
              </TableCell>
              <TableCell className="text-right font-mono text-xs font-semibold text-foreground">
                {formatINR(itrResult?.tax_payable ?? 0)}
              </TableCell>
            </TableRow>

            {/* Step 8: Advance Tax Paid */}
            <TableRow>
              <TableCell className="font-mono text-xs font-bold">8</TableCell>
              <TableCell className="font-medium text-xs">
                (-) Advance Tax & TDS Credit Paid
              </TableCell>
              <TableCell className="text-right">
                <Input
                  type="number"
                  step="0.01"
                  value={advanceTaxPaid}
                  onChange={(e) => setAdvanceTaxPaid(parseFloat(e.target.value) || 0)}
                  className="w-44 font-mono text-xs text-right ml-auto"
                />
              </TableCell>
            </TableRow>

            {/* Step 9: Net Balance Payable */}
            <TableRow className="bg-emerald-500/10 font-bold border-t border-border">
              <TableCell className="font-mono text-xs text-[#059669] dark:text-emerald-400">9</TableCell>
              <TableCell className="text-xs text-emerald-800 dark:text-emerald-300">
                (=) Net Balance Tax Payable / (Refund Due)
              </TableCell>
              <TableCell className="text-right font-mono text-base font-extrabold text-[#059669] dark:text-emerald-400">
                {formatINR(itrResult?.net_balance_payable ?? 0)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>

      {/* Chapter VI-A Deductions Management Section */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-foreground">Chapter VI-A Deductions Schedule</h2>

        {/* Inline Add Deduction Form */}
        <div className="flex flex-wrap items-center gap-3 bg-muted/40 p-4 rounded-lg border border-border">
          <div className="w-32">
            <Label className="text-xs font-semibold text-muted-foreground block mb-1">Section</Label>
            <Select value={newSec} onValueChange={setNewSec}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="80C">Sec 80C</SelectItem>
                <SelectItem value="80D">Sec 80D</SelectItem>
                <SelectItem value="80G">Sec 80G</SelectItem>
                <SelectItem value="80E">Sec 80E</SelectItem>
                <SelectItem value="80TTA">Sec 80TTA</SelectItem>
                <SelectItem value="80CCD">Sec 80CCD(1B)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex-1 min-w-[200px]">
            <Label className="text-xs font-semibold text-muted-foreground block mb-1">Description</Label>
            <Input
              placeholder="e.g. Provident Fund / Medical Insurance"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="w-36">
            <Label className="text-xs font-semibold text-muted-foreground block mb-1">Amount (₹)</Label>
            <Input
              type="number"
              step="0.01"
              placeholder="0.00"
              value={newAmt}
              onChange={(e) => setNewAmt(e.target.value)}
              className="font-mono text-xs"
            />
          </div>

          <div className="pt-5">
            <Button onClick={handleAddDeduction} size="sm" className="gap-1.5">
              <Plus className="w-4 h-4" /> Add Deduction
            </Button>
          </div>
        </div>

        {/* Deductions Table */}
        <div className="border border-border rounded-lg overflow-hidden bg-card">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="w-28">Section</TableHead>
                <TableHead>Particulars / Investment</TableHead>
                <TableHead className="text-right w-40">Amount (₹)</TableHead>
                <TableHead className="w-20 text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deductions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-6 text-muted-foreground text-xs">
                    No Chapter VI-A deductions recorded.
                  </TableCell>
                </TableRow>
              ) : (
                deductions.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-xs">{d.section}</Badge>
                    </TableCell>
                    <TableCell className="text-xs font-medium">{d.description}</TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold">{formatINR(d.amount)}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteDeduction(d.id)}
                        className="h-7 w-7 text-rose-500 hover:text-[#DC2626]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}

export default function ITRComputationPage() {
  return (
    <ReportErrorBoundary>
      <ITRComputationContent />
    </ReportErrorBoundary>
  )
}
