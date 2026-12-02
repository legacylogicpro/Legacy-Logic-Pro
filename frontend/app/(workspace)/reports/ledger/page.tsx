"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { Fragment, useMemo, useState, useEffect } from "react"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { useWorkspace } from "@/context/workspace-context"
import { EmptyState } from "@/components/shared/EmptyState"
import { formatINR } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { canMarkReviewed } from "@/lib/permissions"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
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
import { Checkbox } from "@/components/ui/checkbox"
import { AlertTriangle, MessageSquare, Send, Check, ChevronRight } from "lucide-react"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { toast } from "sonner"
import type { EntryReviewRow } from "@/types"

const VOUCHERS = [
  "all",
  "sales",
  "purchase",
  "journal",
  "bank",
  "cash",
  "contra",
  "debit_note",
  "credit_note",
  "tds",
  "gst",
]

export default function LedgerPage() {
  return (
    <ReportErrorBoundary>
      <LedgerInner />
    </ReportErrorBoundary>
  )
}

function LedgerInner() {
  const { client } = useSelectedClient()
  const { entries } = useProcessedEntries()
  const { workspace, role: currentUserRole } = useWorkspace()
  const qc = useQueryClient()

  const [from, setFrom] = useState<Date | undefined>()
  const [to, setTo] = useState<Date | undefined>()
  const [ledgerFilter, setLedgerFilter] = useState<string>("all")
  const [voucher, setVoucher] = useState("all")
  const [expanded, setExpanded] = useState<number | null>(null)
  
  // Note editing state
  const [editingNotesIdx, setEditingNotesIdx] = useState<number | null>(null)
  const [noteInput, setNoteInput] = useState("")

  const canReview = canMarkReviewed(currentUserRole)

  // Unique signature helper for entries
  const getEntrySig = (e: any) => {
    return `${e.date || "nodate"}-${(e.voucher_no || "novch").trim()}-${(e.ledger_head || "nohead").trim()}-${e.debit}-${e.credit}`
  }

  // Fetch reviews from Supabase
  const { data: reviews = [] } = useQuery({
    queryKey: ["reviews", workspace?.id, client?.id],
    queryFn: async () => {
      if (!workspace?.id || !client?.id) return []
      const sb = createBrowserSupabaseClient()
      const { data, error } = await sb
        .from("entry_reviews")
        .select("*")
        .eq("workspace_id", workspace.id)
        .eq("client_id", client.id)
      if (error) throw error
      return (data ?? []) as EntryReviewRow[]
    },
    enabled: !!workspace?.id && !!client?.id,
  })

  // Review status mapping for easy lookup
  const reviewMap = useMemo(() => {
    const map = new Map<string, EntryReviewRow>()
    reviews.forEach((r) => {
      map.set(r.entry_signature, r)
    })
    return map
  }, [reviews])

  // Save / Toggle Review Mutation
  const toggleReviewMut = useMutation({
    mutationFn: async ({ sig, checked, notes }: { sig: string; checked: boolean; notes?: string }) => {
      if (!workspace || !client) return
      const sb = createBrowserSupabaseClient()
      const existing = reviewMap.get(sig)

      if (existing) {
        const { error } = await sb
          .from("entry_reviews")
          .update({
            is_reviewed: checked,
            reviewer_notes: notes !== undefined ? notes : existing.reviewer_notes,
            reviewed_at: new Date().toISOString(),
          })
          .eq("id", existing.id)
        if (error) throw error
      } else {
        const { error } = await sb.from("entry_reviews").insert({
          workspace_id: workspace.id,
          client_id: client.id,
          entry_signature: sig,
          is_reviewed: checked,
          reviewer_notes: notes || null,
        })
        if (error) throw error
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reviews", workspace?.id, client?.id] })
      toast.success("Review status saved")
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const heads = useMemo(() => {
    const s = new Set(entries.map((e) => e.ledger_head).filter(Boolean) as string[])
    return ["all", ...Array.from(s).sort()]
  }, [entries])

  const rows = useMemo(() => {
    let r = entries
    if (from || to) {
      r = r.filter((e) => {
        if (!e.date) return false
        const d = new Date(e.date)
        if (from && d < from) return false
        if (to && d > to) return false
        return true
      })
    }
    if (ledgerFilter !== "all") {
      r = r.filter((e) => e.ledger_head === ledgerFilter)
    }
    if (voucher !== "all") {
      r = r.filter((e) => (e.voucher_type ?? "").toLowerCase() === voucher)
    }
    let bal = 0
    return r.map((e) => {
      bal += e.debit - e.credit
      const sig = getEntrySig(e)
      const reviewInfo = reviewMap.get(sig)
      return {
        e,
        running: bal,
        sig,
        isReviewed: reviewInfo?.is_reviewed ?? false,
        notes: reviewInfo?.reviewer_notes ?? "",
      }
    })
  }, [entries, from, to, ledgerFilter, voucher, reviewMap])

  if (!client) {
    return <EmptyState title="Select a client" />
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
        <h1 className="text-[20px] font-bold text-[#111827]">Ledger View</h1>
        <p className="text-xs text-[#6B7280]">{client.name}</p>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <DateRangePicker from={from} to={to} onFromChange={setFrom} onToChange={setTo} />
          <Select value={ledgerFilter} onValueChange={(v) => setLedgerFilter(v ?? "all")}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Ledger head" />
            </SelectTrigger>
            <SelectContent>
              {heads.map((h) => (
                <SelectItem key={h} value={h}>
                  {h === "all" ? "All ledgers" : h}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={voucher} onValueChange={(v) => setVoucher(v ?? "all")}>
            <SelectTrigger className="w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VOUCHERS.map((v) => (
                <SelectItem key={v} value={v}>
                  {v === "all" ? "All Vouchers" : v.toUpperCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ExportMenu
          onExcel={() =>
            exportEntriesExcel(client.name, "ledger", entries, { rows: rows.length })
          }
        />
      </div>

      <div className="rounded-xl border border-[#E5E7EB] bg-white overflow-hidden shadow-sm">
        <Table className="min-w-[850px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-8"></TableHead>
              <TableHead className="w-24">Date</TableHead>
              <TableHead className="w-28">Vch No</TableHead>
              <TableHead>Particulars</TableHead>
              <TableHead className="w-24">Type</TableHead>
              <TableHead className="text-right font-mono tabular-nums">Dr (₹)</TableHead>
              <TableHead className="text-right font-mono tabular-nums">Cr (₹)</TableHead>
              <TableHead className="text-right font-mono tabular-nums">Running (₹)</TableHead>
              <TableHead className="w-16 text-center">Flags</TableHead>
              <TableHead className="w-24 text-center">Reviewed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ e, running, sig, isReviewed, notes }, idx) => {
              const isExp = expanded === idx
              return (
                <Fragment key={`${e.date}-${idx}-${e.voucher_no}`}>
                  <TableRow
                    className={`cursor-pointer transition-colors hover:bg-slate-50 ${isReviewed ? "bg-emerald-50/30" : ""}`}
                    onClick={() => setExpanded(isExp ? null : idx)}
                  >
                    <TableCell className="w-8 px-2 text-center text-slate-400">
                      <ChevronRight className={`h-4 w-4 transition-transform duration-200 ${isExp ? "rotate-90 text-[#4F46E5]" : ""}`} />
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-600">{e.date ?? "—"}</TableCell>
                    <TableCell className="max-w-[110px] truncate font-mono text-xs">{e.voucher_no ?? "—"}</TableCell>
                    <TableCell className="max-w-[240px] truncate font-medium text-slate-900">{e.ledger_head}</TableCell>
                    <TableCell>
                      {e.voucher_type ? (
                        <Badge variant="outline" className="capitalize text-[10px]">{e.voucher_type}</Badge>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-[#DC2626]">
                      {e.debit ? formatINR(e.debit) : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-[#059669]">
                      {e.credit ? formatINR(e.credit) : "—"}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono tabular-nums font-medium ${running >= 0 ? "text-[#059669]" : "text-[#DC2626]"}`}
                    >
                      {formatINR(running)}
                    </TableCell>
                    <TableCell className="text-center">
                      {(e.is_anomaly || e.is_duplicate) && (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger className="inline-flex border-0 bg-transparent p-0">
                              <span className="inline-flex" aria-label="Flagged">
                                <AlertTriangle className="h-4 w-4 text-amber-600 animate-pulse" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{e.anomaly_reason ?? "Flagged"}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </TableCell>
                    <TableCell className="text-center" onClick={(ev) => ev.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1.5">
                        <Checkbox
                          checked={isReviewed}
                          disabled={!canReview}
                          onCheckedChange={(v) =>
                            toggleReviewMut.mutate({ sig, checked: !!v })
                          }
                          aria-label="Mark reviewed"
                        />
                        {canReview && (
                          <button
                            onClick={() => {
                              setEditingNotesIdx(editingNotesIdx === idx ? null : idx)
                              setNoteInput(notes)
                            }}
                            className={`p-1 rounded hover:bg-slate-100 ${notes ? "text-[#4F46E5]" : "text-slate-400"}`}
                            title={notes || "Add Reviewer Notes"}
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {!canReview && notes && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger>
                                <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
                              </TooltipTrigger>
                              <TooltipContent>{notes}</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                  {editingNotesIdx === idx && (
                    <TableRow onClick={(ev) => ev.stopPropagation()}>
                      <TableCell colSpan={10} className="bg-indigo-50/30 px-6 py-3">
                        <div className="flex gap-2 max-w-xl">
                          <input
                            type="text"
                            value={noteInput}
                            onChange={(e) => setNoteInput(e.target.value)}
                            placeholder="Add reviewer notes..."
                            className="flex-1 rounded-md border border-[#E5E7EB] px-3 py-1.5 text-xs outline-none focus:border-indigo-500 bg-white"
                          />
                          <button
                            onClick={() => {
                              toggleReviewMut.mutate({ sig, checked: isReviewed, notes: noteInput })
                              setEditingNotesIdx(null)
                            }}
                            className="rounded bg-indigo-600 text-white p-1.5 hover:bg-indigo-700 flex items-center justify-center"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                  {isExp && (
                    <TableRow className="bg-slate-50/90 text-xs">
                      <TableCell></TableCell>
                      <TableCell colSpan={9} className="p-3">
                        <div className="space-y-1">
                          <p className="font-semibold text-slate-700">Source: <span className="font-normal text-slate-500">{e.source_file || "Uploaded document"}</span></p>
                          {e.raw_text && (
                            <pre className="whitespace-pre-wrap font-mono text-slate-600 bg-white p-2.5 rounded border border-slate-200 mt-1">{e.raw_text}</pre>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <AIChatPanel
        entries={entries ?? []}
        clientName={client?.name || ""}
      />
    </div>
  )
}
