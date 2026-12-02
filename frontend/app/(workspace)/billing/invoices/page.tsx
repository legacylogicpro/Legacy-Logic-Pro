"use client"

import { useState, useEffect } from "react"
import { useWorkspace } from "@/context/workspace-context"
import { fetchInvoices, createInvoice, updateInvoiceStatus, downloadInvoicePdf, fetchFeeItems, fetchClients } from "@/lib/api"
import { Invoice, FeeItem, ClientRow } from "@/types"
import { toast } from "sonner"
import {
  FileText,
  Plus,
  Download,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  IndianRupee,
  Building2
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { EmptyState } from "@/components/shared/EmptyState"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"

export default function InvoicesPage() {
  const { workspace } = useWorkspace()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [clients, setClients] = useState<ClientRow[]>([])
  const [feeItems, setFeeItems] = useState<FeeItem[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [clientFilter, setClientFilter] = useState<string>("all")

  // New Invoice Modal State
  const [showModal, setShowModal] = useState(false)
  const [selectedClientId, setSelectedClientId] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [notes, setNotes] = useState("")
  const [lines, setLines] = useState<Array<{ fee_item_id?: string; description: string; quantity: number; unit_rate: number; is_taxable: boolean }>>([
    { description: "Statutory Audit Fees", quantity: 1, unit_rate: 25000, is_taxable: true }
  ])

  useEffect(() => {
    loadData()
  }, [workspace])

  async function loadData() {
    setLoading(true)
    try {
      const [invData, clientData, itemData] = await Promise.all([
        fetchInvoices(workspace?.id).catch(() => []),
        fetchClients().catch(() => []),
        fetchFeeItems(workspace?.id).catch(() => [])
      ])
      setInvoices(invData)
      setClients(clientData)
      setFeeItems(itemData)
    } catch (err: any) {
      toast.error("Failed to load invoice data")
    } finally {
      setLoading(false)
    }
  }

  const handleLineChange = (index: number, field: string, value: any) => {
    const updated = [...lines]
    if (field === "fee_item_id") {
      const item = feeItems.find(f => f.id === value)
      if (item) {
        updated[index] = {
          fee_item_id: item.id,
          description: item.description,
          quantity: 1,
          unit_rate: item.default_amount,
          is_taxable: item.is_taxable
        }
      }
    } else {
      (updated[index] as any)[field] = value
    }
    setLines(updated)
  }

  const addLineItem = () => {
    setLines([...lines, { description: "", quantity: 1, unit_rate: 0, is_taxable: true }])
  }

  const removeLineItem = (index: number) => {
    if (lines.length === 1) return
    setLines(lines.filter((_, i) => i !== index))
  }

  const calculateSubtotal = () => lines.reduce((sum, l) => sum + (l.quantity * l.unit_rate), 0)
  const calculateGst = () => lines.reduce((sum, l) => sum + (l.is_taxable ? (l.quantity * l.unit_rate * 0.18) : 0), 0)
  const calculateTotal = () => calculateSubtotal() + calculateGst()

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedClientId) {
      toast.error("Please select a client")
      return
    }

    try {
      const created = await createInvoice({
        client_id: selectedClientId,
        due_date: dueDate || undefined,
        notes: notes || undefined,
        line_items: lines
      }, workspace?.id)
      toast.success(`Invoice ${created.invoice_number} created successfully`)
      setShowModal(false)
      setSelectedClientId("")
      setLines([{ description: "Statutory Audit Fees", quantity: 1, unit_rate: 25000, is_taxable: true }])
      loadData()
    } catch (err: any) {
      toast.error("Failed to create invoice: " + (err.message || err))
    }
  }

  async function handleStatusChange(invoiceId: string, newStatus: string) {
    try {
      await updateInvoiceStatus(invoiceId, newStatus)
      toast.success("Invoice status updated")
      loadData()
    } catch (err: any) {
      toast.error("Failed to update status")
    }
  }

  async function handleDownloadPdf(invoiceId: string, invoiceNumber: string) {
    try {
      const blob = await downloadInvoicePdf(invoiceId)
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${invoiceNumber}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      toast.success("PDF downloaded")
    } catch (err: any) {
      toast.error("Failed to download PDF")
    }
  }

  const filteredInvoices = invoices.filter(inv => {
    if (statusFilter !== "all" && inv.status !== statusFilter) return false
    if (clientFilter !== "all" && inv.client_id !== clientFilter) return false
    return true
  })

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "paid":
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#059669]">
            <span className="h-2 w-2 rounded-full bg-[#059669]" /> Paid
          </span>
        )
      case "sent":
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB]">
            <span className="h-2 w-2 rounded-full bg-[#2563EB]" /> Sent
          </span>
        )
      case "overdue":
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626]">
            <span className="h-2 w-2 rounded-full bg-[#DC2626]" /> Overdue
          </span>
        )
      case "cancelled":
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
            <span className="h-2 w-2 rounded-full bg-[#94A3B8]" /> Cancelled
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
            <span className="h-2 w-2 rounded-full bg-[#9CA3AF]" /> Draft
          </span>
        )
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <FileText className="h-6 w-6 text-indigo-600" />
            Professional Fee Billing & Invoicing
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage practice revenue, raise GST fee invoices, and track outstanding receivables.
          </p>
        </div>
        <Button onClick={() => setShowModal(true)} className="bg-indigo-600 hover:bg-indigo-700 flex items-center gap-2">
          <Plus className="h-4 w-4" /> Raise New Invoice
        </Button>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <Filter className="h-4 w-4 text-slate-400" />
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">Status:</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">Client:</label>
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Clients</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="text-xs text-slate-500">
          Showing <span className="font-semibold text-slate-800">{filteredInvoices.length}</span> invoices
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F3F4F6] border-b-2 border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">
              <tr>
                <th className="px-3.5 py-2.5">Invoice No</th>
                <th className="px-3.5 py-2.5">Client Name</th>
                <th className="px-3.5 py-2.5">Date</th>
                <th className="px-3.5 py-2.5">Due Date</th>
                <th className="px-3.5 py-2.5 text-right">Subtotal</th>
                <th className="px-3.5 py-2.5 text-right">GST (18%)</th>
                <th className="px-3.5 py-2.5 text-right">Total Amount</th>
                <th className="px-3.5 py-2.5 text-center">Status</th>
                <th className="px-3.5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] text-[#111827] text-[13px]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-4">
                    <div className="space-y-2">
                      <Skeleton className="h-8 w-full rounded" />
                      <Skeleton className="h-8 w-full rounded" />
                      <Skeleton className="h-8 w-full rounded" />
                    </div>
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6">
                    <EmptyState
                      title="No fee invoices found"
                      description="Create a new invoice above to track billings, fee items, and GST collections."
                    />
                  </td>
                </tr>
              ) : (
                filteredInvoices.map(inv => (
                  <tr key={inv.id} className="h-10 hover:bg-[#EEF2FF] odd:bg-white even:bg-[#FAFBFC] transition-colors">
                    <td className="px-4 py-3 font-semibold text-indigo-600">{inv.invoice_number}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{inv.client_name || "Client"}</td>
                    <td className="px-4 py-3 text-slate-500">{inv.invoice_date}</td>
                    <td className="px-4 py-3 text-slate-500">{inv.due_date}</td>
                    <td className="px-4 py-3 text-right">₹{inv.subtotal.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3 text-right text-slate-500">₹{(inv.gst_amount ?? inv.gst_tax ?? 0).toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900">₹{inv.total_amount.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3 text-center">{getStatusBadge(inv.status)}</td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <select
                        value={inv.status}
                        onChange={(e) => handleStatusChange(inv.id, e.target.value)}
                        className="rounded text-xs border border-slate-200 py-1 px-1.5 focus:outline-none"
                      >
                        <option value="draft">Draft</option>
                        <option value="sent">Sent</option>
                        <option value="paid">Paid</option>
                        <option value="overdue">Overdue</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                      <button
                        onClick={() => handleDownloadPdf(inv.id, inv.invoice_number)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 p-1"
                        title="Download PDF"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Invoice Modal */}
      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-slate-900">Raise Professional Fee Invoice</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateInvoice} className="space-y-4 py-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Select Client *</label>
                <select
                  required
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Choose Client --</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.id}>{c.name} ({c.pan || "No PAN"})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-800">Fee Items & Services</h3>
                <button type="button" onClick={addLineItem} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1">
                  <Plus className="h-3 w-3" /> Add Item Line
                </button>
              </div>

              {lines.map((line, idx) => {
                const lineTotal = (line.quantity || 0) * (line.unit_rate || 0)
                return (
                  <div key={idx} className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 grid grid-cols-12 gap-2.5 items-center text-xs">
                    <div className="col-span-4">
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Preset / Description</label>
                      {feeItems.length > 0 && (
                        <select
                          onChange={(e) => handleLineChange(idx, "fee_item_id", e.target.value)}
                          className="w-full mb-1.5 rounded border border-slate-300 bg-white p-1 text-xs"
                        >
                          <option value="">-- Rate Card Item --</option>
                          {feeItems.map(item => (
                            <option key={item.id} value={item.id}>{item.description} (₹{item.default_amount})</option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        required
                        placeholder="e.g. Statutory Audit Fee for FY 2025-26"
                        value={line.description}
                        onChange={(e) => handleLineChange(idx, "description", e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Qty</label>
                      <input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) => handleLineChange(idx, "quantity", Number(e.target.value))}
                        className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs text-center tabular-nums"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Rate (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={line.unit_rate}
                        onChange={(e) => handleLineChange(idx, "unit_rate", Number(e.target.value))}
                        className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs text-right tabular-nums"
                      />
                    </div>
                    <div className="col-span-2 text-right">
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Total</label>
                      <div className="py-1 px-1 font-semibold text-slate-800 tabular-nums text-xs">
                        ₹{lineTotal.toLocaleString("en-IN")}
                      </div>
                    </div>
                    <div className="col-span-1 text-center">
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Tax (18%)</label>
                      <input
                        type="checkbox"
                        checked={line.is_taxable}
                        onChange={(e) => handleLineChange(idx, "is_taxable", e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="col-span-1 text-center">
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLineItem(idx)}
                          className="text-rose-500 hover:text-rose-700 p-1"
                          title="Remove item"
                        >
                          <XCircle className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Total Summary */}
            <div className="bg-indigo-50 p-4 rounded-xl space-y-1.5 text-sm text-indigo-900 border border-indigo-100">
              <div className="flex justify-between">
                <span>Subtotal Fee:</span>
                <span className="font-semibold">₹{calculateSubtotal().toLocaleString("en-IN")}</span>
              </div>
              <div className="flex justify-between text-xs text-indigo-700">
                <span>GST (18% on Taxable Items):</span>
                <span>₹{calculateGst().toLocaleString("en-IN")}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-indigo-200 font-bold text-base text-indigo-950">
                <span>Total Invoice Value:</span>
                <span>₹{calculateTotal().toLocaleString("en-IN")}</span>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Invoice Notes / Terms</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Payment due within 15 days of invoice date."
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button type="submit" className="bg-indigo-600 hover:bg-indigo-700">Create Invoice</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
