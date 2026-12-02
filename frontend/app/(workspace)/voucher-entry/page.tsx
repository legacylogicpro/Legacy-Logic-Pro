"use client"

import { useMemo, useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { STANDARD_GL_HEADS } from "@/lib/standard-gl"
import { formatINR } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/EmptyState"
import { AlertCircle, CheckCircle2, Plus, Trash2, ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import type { Entry } from "@/types"

interface VoucherLine {
  id: string
  ledger_head: string
  gl_code: string
  debit: string
  credit: string
}

const VOUCHER_TYPE_PREFIXES: Record<string, string> = {
  payment: "MLP-PAY",
  receipt: "MLP-RCP",
  journal: "MLP-JV",
  sales: "MLP-SLS",
  purchase: "MLP-PUR",
  contra: "MLP-CNT",
}

import { Suspense } from "react"

export default function VoucherEntryPage() {
  return (
    <ReportErrorBoundary>
      <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading voucher form...</div>}>
        <VoucherEntryInner />
      </Suspense>
    </ReportErrorBoundary>
  )
}

function VoucherEntryInner() {
  const { client } = useSelectedClient()
  const { entries, setEntries } = useProcessedEntries()
  const router = useRouter()
  const searchParams = useSearchParams()
  const editVoucherNo = searchParams.get("edit_voucher")

  const [voucherType, setVoucherType] = useState<string>("journal")
  const [voucherNo, setVoucherNo] = useState<string>("")
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10))
  const [narration, setNarration] = useState<string>("")

  const [lines, setLines] = useState<VoucherLine[]>([
    { id: "1", ledger_head: "", gl_code: "", debit: "0", credit: "0" },
    { id: "2", ledger_head: "", gl_code: "", debit: "0", credit: "0" },
  ])

  // All known ledger heads for autocomplete/picker
  const availableLedgers = useMemo(() => {
    const set = new Map<string, string>()
    STANDARD_GL_HEADS.forEach((item) => set.set(item.head, item.code))
    entries.forEach((e) => {
      if (e.ledger_head && !set.has(e.ledger_head)) {
        set.set(e.ledger_head, e.gl_code || "1000")
      }
    })
    return Array.from(set.entries()).map(([head, code]) => ({ head, code }))
  }, [entries])

  // Auto-generate voucher number with distinct prefix (e.g., MLP-JV-2026-001)
  const generateVoucherNo = (vType: string) => {
    const year = new Date().getFullYear()
    const prefix = `${VOUCHER_TYPE_PREFIXES[vType] || "MLP-JV"}-${year}`
    const existingNums = entries
      .filter((e) => e.voucher_no && e.voucher_no.startsWith(prefix))
      .map((e) => {
        const parts = e.voucher_no!.split("-")
        return parseInt(parts[parts.length - 1], 10) || 0
      })
    const maxNum = existingNums.length > 0 ? Math.max(...existingNums) : 0
    const nextSeq = String(maxNum + 1).padStart(3, "0")
    return `${prefix}-${nextSeq}`
  }

  // Pre-fill form if editing an existing voucher
  useEffect(() => {
    if (editVoucherNo && entries.length > 0) {
      const targetEntries = entries.filter((e) => e.voucher_no === editVoucherNo)
      if (targetEntries.length > 0) {
        const first = targetEntries[0]
        setVoucherType(first.voucher_type || "journal")
        setVoucherNo(first.voucher_no || editVoucherNo)
        setDate(first.date ? String(first.date).slice(0, 10) : new Date().toISOString().slice(0, 10))
        setNarration(first.description || "")
        setLines(
          targetEntries.map((e, idx) => ({
            id: String(idx + 1),
            ledger_head: e.ledger_head || "",
            gl_code: e.gl_code || "",
            debit: String(e.debit || 0),
            credit: String(e.credit || 0),
          }))
        )
      }
    } else if (!editVoucherNo) {
      setVoucherNo(generateVoucherNo("journal"))
    }
  }, [editVoucherNo, entries])

  const handleVoucherTypeChange = (val: string) => {
    setVoucherType(val)
    if (!editVoucherNo) {
      setVoucherNo(generateVoucherNo(val))
    }
  }

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      { id: String(Date.now()), ledger_head: "", gl_code: "", debit: "0", credit: "0" },
    ])
  }

  const handleRemoveLine = (id: string) => {
    if (lines.length <= 2) {
      toast.error("Double-entry vouchers require at least 2 line items")
      return
    }
    setLines((prev) => prev.filter((l) => l.id !== id))
  }

  const handleLineChange = (id: string, field: keyof VoucherLine, value: string) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l
        const updated = { ...l, [field]: value }
        if (field === "ledger_head") {
          const match = availableLedgers.find((al) => al.head === value)
          if (match) {
            updated.gl_code = match.code
          }
        }
        return updated
      })
    )
  }

  // Calculations for live double-entry validation
  const totalDebits = useMemo(() => {
    return lines.reduce((sum, l) => sum + (parseFloat(l.debit) || 0), 0)
  }, [lines])

  const totalCredits = useMemo(() => {
    return lines.reduce((sum, l) => sum + (parseFloat(l.credit) || 0), 0)
  }, [lines])

  const difference = useMemo(() => {
    return Math.abs(totalDebits - totalCredits)
  }, [totalDebits, totalCredits])

  const isValid = useMemo(() => {
    return (
      difference <= 0.01 &&
      totalDebits > 0 &&
      lines.every((l) => l.ledger_head.trim() !== "")
    )
  }, [difference, totalDebits, lines])

  const handleSaveVoucher = (e: React.FormEvent) => {
    e.preventDefault()
    if (!client) return
    if (!isValid) {
      toast.error("Voucher must be balanced (Debits = Credits) with valid ledger heads")
      return
    }

    const newEntries: Entry[] = lines.map((l) => ({
      date,
      voucher_no: voucherNo,
      ledger_head: l.ledger_head,
      gl_code: l.gl_code || "1000",
      debit: parseFloat(l.debit) || 0,
      credit: parseFloat(l.credit) || 0,
      voucher_type: voucherType,
      tags: [voucherType, "manual_voucher"],
      is_duplicate: false,
      is_anomaly: false,
      source_file: "Manual Entry",
      description: narration,
    })) as Entry[]

    if (editVoucherNo) {
      // Remove existing voucher entries and replace
      const remaining = entries.filter((x) => x.voucher_no !== editVoucherNo)
      setEntries([...remaining, ...newEntries])
      toast.success(`Voucher ${voucherNo} updated successfully`)
    } else {
      setEntries([...entries, ...newEntries])
      toast.success(`Voucher ${voucherNo} saved successfully`)
    }

    router.push("/reports/day-book")
  }

  if (!client) {
    return <EmptyState title="Select a client" description="Use the top bar client selector." />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.back()}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              {editVoucherNo ? "Edit Voucher" : "Manual Voucher Entry"}
            </h1>
            <p className="text-sm text-[#64748B]">Double-Entry Voucher — {client.name}</p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSaveVoucher}>
        <Card className="border-[#E2E8F0] space-y-6">
          <CardHeader className="bg-slate-900 text-white py-3 rounded-t-lg">
            <CardTitle className="text-base font-semibold">Voucher Header Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="vtype">Voucher Type</Label>
              <Select value={voucherType} onValueChange={handleVoucherTypeChange}>
                <SelectTrigger id="vtype">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="payment">Payment</SelectItem>
                  <SelectItem value="receipt">Receipt</SelectItem>
                  <SelectItem value="journal">Journal</SelectItem>
                  <SelectItem value="sales">Sales</SelectItem>
                  <SelectItem value="purchase">Purchase</SelectItem>
                  <SelectItem value="contra">Contra</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="vno">Voucher Number</Label>
              <Input
                id="vno"
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                required
                className="font-mono font-semibold text-indigo-900"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="vdate">Voucher Date</Label>
              <Input
                id="vdate"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="vsource">Source Tag</Label>
              <Input id="vsource" value="Manual Entry" disabled className="bg-slate-100 text-slate-600" />
            </div>
          </CardContent>

          {/* Line Items Table */}
          <CardHeader className="border-t py-3">
            <CardTitle className="text-base font-semibold">Double-Entry Line Items</CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 text-xs">
                  <TableHead className="w-[300px]">Ledger Head</TableHead>
                  <TableHead className="w-[120px]">GL Code</TableHead>
                  <TableHead className="text-right font-mono w-[150px]">Debit (₹)</TableHead>
                  <TableHead className="text-right font-mono w-[150px]">Credit (₹)</TableHead>
                  <TableHead className="w-[60px] text-center"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>
                      <input
                        list={`ledger-list-${l.id}`}
                        value={l.ledger_head}
                        onChange={(e) => handleLineChange(l.id, "ledger_head", e.target.value)}
                        placeholder="Search or type ledger head..."
                        className="w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                      <datalist id={`ledger-list-${l.id}`}>
                        {availableLedgers.map((al) => (
                          <option key={al.head} value={al.head}>
                            {al.code} — {al.head}
                          </option>
                        ))}
                      </datalist>
                    </TableCell>
                    <TableCell>
                      <Input
                        value={l.gl_code}
                        onChange={(e) => handleLineChange(l.id, "gl_code", e.target.value)}
                        placeholder="GL"
                        className="font-mono text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        value={l.debit}
                        onChange={(e) => handleLineChange(l.id, "debit", e.target.value)}
                        className="text-right font-mono text-rose-700"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        value={l.credit}
                        onChange={(e) => handleLineChange(l.id, "credit", e.target.value)}
                        className="text-right font-mono text-emerald-700"
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveLine(l.id)}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="p-4 bg-slate-50 border-t flex justify-between items-center">
              <Button type="button" variant="outline" size="sm" onClick={handleAddLine} className="gap-2">
                <Plus className="h-4 w-4" /> Add Line Row
              </Button>

              <div className="flex items-center gap-6 text-sm">
                <div>
                  <span className="text-slate-500">Total Debits: </span>
                  <span className="font-mono font-bold text-rose-700">{formatINR(totalDebits)}</span>
                </div>
                <div>
                  <span className="text-slate-500">Total Credits: </span>
                  <span className="font-mono font-bold text-emerald-700">{formatINR(totalCredits)}</span>
                </div>
                <div>
                  <span className="text-slate-500">Difference: </span>
                  <span
                    className={`font-mono font-bold ${
                      difference > 0.01 ? "text-rose-600" : "text-emerald-600"
                    }`}
                  >
                    {formatINR(difference)}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>

          {/* Narration Block */}
          <CardContent className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="vnarr">Narration / Description</Label>
              <Textarea
                id="vnarr"
                placeholder="Enter voucher narration details..."
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                rows={3}
              />
            </div>

            {/* Validation Banner */}
            <div
              className={`flex items-center justify-between p-3 rounded-md text-xs ${
                isValid
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-amber-50 text-amber-800 border border-amber-200"
              }`}
            >
              <div className="flex items-center gap-2">
                {isValid ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>Double-entry voucher is balanced and ready to save.</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      Voucher cannot be saved until Total Debits equal Total Credits and ledgers are selected.
                    </span>
                  </>
                )}
              </div>
              <Button
                type="submit"
                disabled={!isValid}
                className="bg-indigo-600 text-white hover:bg-indigo-700"
              >
                {editVoucherNo ? "Update Voucher" : "Save Voucher"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  )
}
