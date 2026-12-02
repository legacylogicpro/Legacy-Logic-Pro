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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog"
import { computeBrs, downloadPdfReport, saveBankReconciliation } from "@/lib/api"
import { CheckCircle2, AlertCircle, Plus, Lock, FileDown, LandPlot, RefreshCw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import type { BRSItem, BRSResult, BankReconciliation } from "@/types"

const ITEM_TYPES = [
  { value: "cheque_issued_not_presented", label: "(+) Cheques issued but not presented for payment" },
  { value: "cheque_deposited_not_cleared", label: "(-) Cheques deposited but not cleared by bank" },
  { value: "bank_charges_not_recorded", label: "(-) Bank charges / debits not entered in books" },
  { value: "interest_not_recorded", label: "(+) Interest credited / credits not entered in books" },
  { value: "other", label: "(+/-) Other reconciling adjustments" },
]

function BRSContent() {
  const { entries } = useProcessedEntries()
  const { workspace } = useWorkspace()
  const { client } = useSelectedClient()

  const [selectedGl, setSelectedGl] = useState<string>("")
  const [asOfDate, setAsOfDate] = useState<string>(new Date().toISOString().slice(0, 10))
  const [bankStatementBalance, setBankStatementBalance] = useState<number>(0)
  const [items, setItems] = useState<BRSItem[]>([])
  const [isFinalized, setIsFinalized] = useState<boolean>(false)

  // Dialog state for adding item
  const [isDialogOpen, setIsDialogOpen] = useState<boolean>(false)
  const [newItemType, setNewItemType] = useState<string>("cheque_issued_not_presented")
  const [newItemDesc, setNewItemDesc] = useState<string>("")
  const [newItemAmount, setNewItemAmount] = useState<string>("")
  const [newItemRef, setNewItemRef] = useState<string>("")

  // Available bank accounts
  const bankAccounts = useMemo(() => {
    const map = new Map<string, string>()
    entries.forEach((e) => {
      const gl = e.gl_code || ""
      const head = e.ledger_head || "Bank Account"
      const headLower = head.toLowerCase()
      const tags = e.tags || []
      const isBankHead =
        headLower.includes("bank") ||
        headLower.includes("hdfc") ||
        headLower.includes("icici") ||
        headLower.includes("sbi") ||
        headLower.includes("axis") ||
        headLower.includes("kotak") ||
        headLower.includes("cash")
      const isBankGl = gl.startsWith("12") || (gl.startsWith("11") && isBankHead)
      if (tags.includes("bank") || isBankGl || isBankHead) {
        map.set(gl || head, `${head} (${gl || "N/A"})`)
      }
    })
    // Fallback if none found
    if (map.size === 0) {
      map.set("1210", "HDFC Bank Account (1210)")
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }))
  }, [entries])

  useEffect(() => {
    if (!selectedGl && bankAccounts.length > 0) {
      setSelectedGl(bankAccounts[0].code)
    }
  }, [bankAccounts, selectedGl])

  // Live computation of BRS
  const brsResult: BRSResult = useMemo(() => {
    if (!selectedGl) {
      return {
        bank_gl_code: "",
        bank_ledger_head: "",
        as_of_date: asOfDate,
        balance_as_per_books: 0,
        balance_as_per_bank_statement: bankStatementBalance,
        items: items,
        total_cheques_issued_not_presented: 0,
        total_cheques_deposited_not_cleared: 0,
        total_bank_charges_not_recorded: 0,
        total_interest_not_recorded: 0,
        total_other_adjustments: 0,
        reconciled_balance: 0,
        difference: 0,
        is_reconciled: false,
      }
    }

    // Filter book balance manually for fast reactivity
    let bookBal = 0.0
    let bankHead = selectedGl
    entries.forEach((e) => {
      const gl = str(e.gl_code || "")
      const head = e.ledger_head || ""
      const isBank = gl === selectedGl || head === selectedGl || (selectedGl && head.toLowerCase().includes(selectedGl.toLowerCase()))
      if (isBank) {
        if (e.ledger_head) bankHead = e.ledger_head
        if (!asOfDate || (e.date && String(e.date).slice(0, 10) <= asOfDate)) {
          bookBal += (e.debit || 0) - (e.credit || 0)
        }
      }
    })

    let tIssued = 0.0
    let tCleared = 0.0
    let tCharges = 0.0
    let tInterest = 0.0
    let tOther = 0.0

    items.forEach((item) => {
      if (item.is_resolved) return
      const amt = Number(item.amount) || 0
      if (item.item_type === "cheque_issued_not_presented") tIssued += amt
      else if (item.item_type === "cheque_deposited_not_cleared") tCleared += amt
      else if (item.item_type === "bank_charges_not_recorded") tCharges += amt
      else if (item.item_type === "interest_not_recorded") tInterest += amt
      else tOther += amt
    })

    const reconciled = round(bookBal + tIssued - tCleared - tCharges + tInterest + tOther, 2)
    const diff = round(Math.abs(reconciled - bankStatementBalance), 2)

    return {
      bank_gl_code: selectedGl,
      bank_ledger_head: bankHead,
      as_of_date: asOfDate,
      balance_as_per_books: round(bookBal, 2),
      balance_as_per_bank_statement: round(bankStatementBalance, 2),
      items,
      total_cheques_issued_not_presented: round(tIssued, 2),
      total_cheques_deposited_not_cleared: round(tCleared, 2),
      total_bank_charges_not_recorded: round(tCharges, 2),
      total_interest_not_recorded: round(tInterest, 2),
      total_other_adjustments: round(tOther, 2),
      reconciled_balance: reconciled,
      difference: diff,
      is_reconciled: diff < 0.01,
    }
  }, [entries, selectedGl, asOfDate, bankStatementBalance, items])

  function str(val: any) {
    return val ? String(val) : ""
  }

  function round(val: number, decimals: number) {
    return Number(Math.round(Number(val + "e" + decimals)) + "e-" + decimals)
  }

  const handleAddItem = () => {
    if (!newItemDesc.trim()) {
      toast.error("Please enter item description")
      return
    }
    const amt = parseFloat(newItemAmount)
    if (isNaN(amt) || amt <= 0) {
      toast.error("Please enter a valid positive amount")
      return
    }

    const newItem: BRSItem = {
      id: "item-" + Date.now(),
      item_type: newItemType as any,
      description: newItemDesc.trim(),
      amount: amt,
      entry_reference: newItemRef.trim() || undefined,
      is_resolved: false,
    }

    setItems([...items, newItem])
    setNewItemDesc("")
    setNewItemAmount("")
    setNewItemRef("")
    setIsDialogOpen(false)
    toast.success("Reconciling item added")
  }

  const handleDeleteItem = (id?: string) => {
    if (isFinalized) {
      toast.error("Cannot modify items on a finalized BRS")
      return
    }
    setItems(items.filter((i) => i.id !== id))
    toast.success("Item removed")
  }

  const handleToggleResolve = (id?: string) => {
    if (isFinalized) return
    setItems(
      items.map((i) => (i.id === id ? { ...i, is_resolved: !i.is_resolved } : i))
    )
  }

  const handleFinalize = async () => {
    if (!workspace?.id || !client?.id) {
      toast.error("No active workspace/client selected")
      return
    }
    try {
      const payload: BankReconciliation = {
        workspace_id: workspace.id,
        client_id: client.id,
        bank_ledger_gl_code: selectedGl,
        bank_ledger_head: brsResult.bank_ledger_head,
        as_of_date: asOfDate,
        balance_as_per_books: brsResult.balance_as_per_books,
        balance_as_per_bank_statement: bankStatementBalance,
        is_finalized: true,
        items,
      }
      await saveBankReconciliation(payload, workspace.id)
      setIsFinalized(true)
      toast.success("Bank Reconciliation Statement finalized and locked!")
    } catch (err: any) {
      toast.error(err.message || "Failed to finalize BRS")
    }
  }

  const handleExportPdf = async () => {
    try {
      const pdfRows = [
        { Description: "Balance as per Books", Amount: formatINR(brsResult.balance_as_per_books) },
        { Description: "(+) Cheques issued but not presented", Amount: formatINR(brsResult.total_cheques_issued_not_presented) },
        { Description: "(-) Cheques deposited but not cleared", Amount: formatINR(brsResult.total_cheques_deposited_not_cleared) },
        { Description: "(-) Bank charges not recorded", Amount: formatINR(brsResult.total_bank_charges_not_recorded) },
        { Description: "(+) Interest credited not recorded", Amount: formatINR(brsResult.total_interest_not_recorded) },
        { Description: "(+/-) Other adjustments", Amount: formatINR(brsResult.total_other_adjustments) },
        { Description: "Reconciled Balance", Amount: formatINR(brsResult.reconciled_balance) },
        { Description: "Balance as per Bank Statement", Amount: formatINR(brsResult.balance_as_per_bank_statement) },
        { Description: "Variance / Difference", Amount: formatINR(brsResult.difference) },
      ]
      const columns = ["Particulars", "Amount (₹)"]
      const rows = pdfRows.map((r) => [r.Description, r.Amount])
      const blob = await downloadPdfReport({
        title: `Bank Reconciliation Statement — ${brsResult.bank_ledger_head} (As of ${asOfDate})`,
        client_name: client?.name || "Client",
        columns,
        rows,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `BRS_${brsResult.bank_gl_code}_${asOfDate}.pdf`
      a.click()
      URL.revokeObjectURL(url)
      toast.success("BRS Working Paper PDF exported")
    } catch (err: any) {
      toast.error(err.message || "PDF Export failed")
    }
  }

  if (entries.length === 0) {
    return <EmptyState title="No Bank Entries Found" description="Process bank statements or post manual vouchers first to prepare the Bank Reconciliation Statement." />
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <LandPlot className="w-6 h-6 text-primary" /> Bank Reconciliation Statement (BRS)
            </h1>
            {isFinalized ? (
              <Badge variant="default" className="bg-emerald-600 text-white gap-1">
                <Lock className="w-3 h-3" /> Finalized & Audit-Locked
              </Badge>
            ) : brsResult.is_reconciled ? (
              <Badge variant="default" className="bg-emerald-600 text-white gap-1">
                <CheckCircle2 className="w-3 h-3" /> Reconciled
              </Badge>
            ) : (
              <Badge variant="destructive" className="gap-1">
                <AlertCircle className="w-3 h-3" /> Unreconciled Diff: {formatINR(brsResult.difference)}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Reconcile book balance with bank statement balance and maintain audit-ready working papers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportPdf} className="gap-1.5">
            <FileDown className="w-4 h-4" /> Export PDF Working Paper
          </Button>
          {!isFinalized && (
            <Button size="sm" onClick={handleFinalize} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
              <Lock className="w-4 h-4" /> Finalize BRS
            </Button>
          )}
        </div>
      </div>

      {/* Control Panel */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-muted/40 p-4 rounded-lg border border-border">
        <div>
          <Label className="text-xs font-semibold text-muted-foreground mb-1 block">Select Bank Account</Label>
          <Select value={selectedGl} onValueChange={setSelectedGl} disabled={isFinalized}>
            <SelectTrigger>
              <SelectValue placeholder="Select Bank GL" />
            </SelectTrigger>
            <SelectContent>
              {bankAccounts.map((b) => (
                <SelectItem key={b.code} value={b.code}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="text-xs font-semibold text-muted-foreground mb-1 block">Reconciliation As Of Date</Label>
          <Input
            type="date"
            value={asOfDate}
            onChange={(e) => setAsOfDate(e.target.value)}
            disabled={isFinalized}
            className="font-mono text-sm"
          />
        </div>

        <div>
          <Label className="text-xs font-semibold text-muted-foreground mb-1 block">
            Balance as per Bank Statement (₹)
          </Label>
          <Input
            type="number"
            step="0.01"
            value={bankStatementBalance}
            onChange={(e) => setBankStatementBalance(parseFloat(e.target.value) || 0)}
            disabled={isFinalized}
            className="font-mono text-sm font-semibold text-primary"
          />
        </div>
      </div>

      {/* Reconciling Formula Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-card border border-border p-4 rounded-lg">
          <p className="text-xs font-medium text-muted-foreground">1. Balance as per Books</p>
          <p className="text-xl font-bold text-foreground mt-1">{formatINR(brsResult.balance_as_per_books)}</p>
        </div>

        <div className="bg-card border border-border p-4 rounded-lg">
          <p className="text-xs font-medium text-muted-foreground">2. Total Adjustments</p>
          <p className="text-xl font-bold text-sky-600 dark:text-sky-400 mt-1">
            {formatINR(
              brsResult.total_cheques_issued_not_presented -
                brsResult.total_cheques_deposited_not_cleared -
                brsResult.total_bank_charges_not_recorded +
                brsResult.total_interest_not_recorded +
                brsResult.total_other_adjustments
            )}
          </p>
        </div>

        <div className="bg-card border border-border p-4 rounded-lg">
          <p className="text-xs font-medium text-muted-foreground">3. Reconciled Book Balance</p>
          <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{formatINR(brsResult.reconciled_balance)}</p>
        </div>

        <div className={`bg-card border p-4 rounded-lg ${brsResult.is_reconciled ? "border-emerald-500/50 bg-emerald-50/20" : "border-rose-500/50 bg-rose-50/20"}`}>
          <p className="text-xs font-medium text-muted-foreground">4. Difference vs Statement</p>
          <p className={`text-xl font-bold mt-1 ${brsResult.is_reconciled ? "text-emerald-600" : "text-[#DC2626]"}`}>
            {formatINR(brsResult.difference)}
          </p>
        </div>
      </div>

      {/* Items Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Reconciling Items (Unpresented / Uncleared / Bank Debits)</h2>
          {!isFinalized && (
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger>
                <Button size="sm" className="gap-1.5" onClick={() => setIsDialogOpen(true)}>
                  <Plus className="w-4 h-4" /> Add Reconciling Item
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add Reconciling Item</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div>
                    <Label className="text-xs font-medium mb-1 block">Adjustment Category</Label>
                    <Select value={newItemType} onValueChange={setNewItemType}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ITEM_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-xs font-medium mb-1 block">Description / Particulars</Label>
                    <Input
                      placeholder="e.g. Cheque #40291 issued to Vendor X"
                      value={newItemDesc}
                      onChange={(e) => setNewItemDesc(e.target.value)}
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-medium mb-1 block">Amount (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={newItemAmount}
                      onChange={(e) => setNewItemAmount(e.target.value)}
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-medium mb-1 block">Ref No / Cheque No (Optional)</Label>
                    <Input
                      placeholder="e.g. CHQ-99120"
                      value={newItemRef}
                      onChange={(e) => setNewItemRef(e.target.value)}
                    />
                  </div>

                  <DialogFooter className="pt-2">
                    <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={handleAddItem}>Save Item</Button>
                  </DialogFooter>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </div>

        {/* Reconciling Items Table */}
        <div className="border border-border rounded-lg overflow-hidden bg-card">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>Type / Category</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="w-32">Ref No</TableHead>
                <TableHead className="text-right w-36">Amount (₹)</TableHead>
                <TableHead className="w-28 text-center">Status</TableHead>
                {!isFinalized && <TableHead className="w-20 text-right">Action</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isFinalized ? 5 : 6} className="text-center py-8 text-muted-foreground">
                    No reconciling items added. Click "Add Reconciling Item" to record unpresented cheques, uncleared deposits, or bank charges.
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => {
                  const typeLabel = ITEM_TYPES.find((t) => t.value === item.item_type)?.label || item.item_type
                  return (
                    <TableRow key={item.id} className={item.is_resolved ? "opacity-50 line-through bg-muted/20" : ""}>
                      <TableCell className="font-medium text-xs text-foreground">{typeLabel}</TableCell>
                      <TableCell className="text-xs">{item.description}</TableCell>
                      <TableCell className="font-mono text-xs">{item.entry_reference || "-"}</TableCell>
                      <TableCell className="text-right font-mono text-xs font-semibold">{formatINR(item.amount)}</TableCell>
                      <TableCell className="text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isFinalized}
                          onClick={() => handleToggleResolve(item.id)}
                          className="h-6 px-2 text-[10px]"
                        >
                          {item.is_resolved ? (
                            <Badge variant="secondary" className="text-[10px]">Resolved</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-300">Pending</Badge>
                          )}
                        </Button>
                      </TableCell>
                      {!isFinalized && (
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-500 hover:text-[#DC2626]"
                            onClick={() => handleDeleteItem(item.id)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}

export default function BRSPage() {
  return (
    <ReportErrorBoundary>
      <BRSContent />
    </ReportErrorBoundary>
  )
}
