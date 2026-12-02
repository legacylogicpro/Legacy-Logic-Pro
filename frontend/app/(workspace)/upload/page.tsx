"use client"

import { usePlan } from "@/hooks/usePlan"
import { useCallback, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { UploadZone } from "@/components/upload/UploadZone"
import { FileCard } from "@/components/upload/FileCard"
import { ProcessingProgress } from "@/components/upload/ProcessingProgress"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { useWorkspace } from "@/context/workspace-context"
import { useMutation, useQuery } from "@tanstack/react-query"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { processFiles } from "@/lib/api"
import { logAudit } from "@/lib/audit"
import { useAuth } from "@/hooks/useAuth"
import type { LedgerTemplateRow } from "@/types"
import { exportEntriesExcel } from "@/lib/exporters"
import { motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"
import { ChevronDown, Sparkles, UploadCloud } from "lucide-react"

async function fetchTemplates(clientId: string): Promise<LedgerTemplateRow[]> {
  const supabase = createBrowserSupabaseClient()
  const { data, error } = await supabase
    .from("ledger_templates")
    .select("*")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false })
  if (error) throw error
  return (data ?? []) as LedgerTemplateRow[]
}

export default function UploadPage() {
  const { client } = useSelectedClient()
  const { workspace } = useWorkspace()
  const { canUpload, uploadsUsed, limits, uploadPercent, incrementUpload } = usePlan()
  const { setEntries, setRawHeads, setUseAi } = useProcessedEntries()
  const { user } = useAuth()
  const [files, setFiles] = useState<File[]>([])
  const [templateId, setTemplateId] = useState<string>("")
  const [optsOpen, setOptsOpen] = useState(false)
  const [options, setOptions] = useState({
    auto_correct_columns: false,
    flag_duplicates: true,
    separate_gst: true,
    anomaly_detection: true,
    use_ai: false,
  })
  const [stage, setStage] = useState(0)
  const [ocrPct, setOcrPct] = useState(0)
  const [entryTick, setEntryTick] = useState(0)
  const [summary, setSummary] = useState<{
    total: number
    corrected: number
    dup: number
    anom: number
    gst: number
  } | null>(null)

  const templatesQ = useQuery({
    queryKey: ["ledger-templates", client?.id],
    queryFn: () => fetchTemplates(client!.id),
    enabled: !!client?.id,
  })

  const mutation = useMutation({
    mutationFn: async () => {
      if (!client || !files.length) throw new Error("Select client and files")
      const fd = new FormData()
      files.forEach((f) => fd.append("files", f))
      fd.append("client_id", client.id)
      fd.append("template_id", templateId || "")
      fd.append("options", JSON.stringify(options))
      let mappings: Record<string, unknown> = {}
      if (templateId && templatesQ.data) {
        const t = templatesQ.data.find((x) => x.id === templateId)
        if (t?.mappings) mappings = t.mappings as Record<string, unknown>
      }
      fd.append("template_mappings", JSON.stringify(mappings))

      setStage(0)
      setOcrPct(10)
      setEntryTick(0)
      const interval = window.setInterval(() => {
        setStage((s) => Math.min(s + 1, 4))
        setOcrPct((p) => Math.min(95, p + 5))
        setEntryTick((n) => n + 3)
      }, 400)

      try {
        setStage(1)
        const res = await processFiles(fd)
        setStage(4)
        return res
      } finally {
        window.clearInterval(interval)
      }
    },
    onSuccess: async (res) => {
      setSummary({
        total: res.summary.total_entries,
        corrected: res.summary.auto_corrected,
        dup: res.summary.duplicates,
        anom: res.summary.anomalies,
        gst: res.summary.gst_entries,
      })
      setEntries(res.entries)
      setUseAi(options.use_ai)
      const heads = Array.from(
        new Set(res.entries.map((e) => e.ledger_head).filter(Boolean) as string[])
      )
      setRawHeads(heads)
      toast.success("Processing complete")
      if (user && client) {
        try {
          const supabase = createBrowserSupabaseClient()
          await logAudit(supabase, {
            user_id: user.id,
            workspace_id: workspace?.id,
            client_id: client.id,
            action: "process",
            file_name: files.map((f) => f.name).join(", "),
            file_type: "batch",
            output_summary: {
              entries: res.summary.total_entries,
              errors: res.errors.length,
              warnings: res.warnings.length,
              anomalies: res.summary.anomalies,
            },
          })
          incrementUpload(files.length || 1)
        } catch (e) {
          console.error(e)
          toast.error("Processed, but audit log failed")
        }
      }
      if (res.errors.length) toast.error(res.errors[0])
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const processing = mutation.isPending

  function handleProcess() {
    mutation.mutate()
  }

  const onDrop = useCallback((f: File[]) => setFiles((prev) => [...prev, ...f].slice(0, 20)), [])

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A]">Upload &amp; Process</h1>
        <p className="text-sm text-[#64748B]">
          Files are processed in memory on the server and are not stored.
        </p>
      </div>

      {!client && (
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="py-4 text-sm text-amber-900">
            Select a client from the top bar before uploading.
          </CardContent>
        </Card>
      )}

      <UploadZone onFiles={onDrop} disabled={!client} />

      <div className="space-y-2">
        {files.map((f) => (
          <FileCard key={f.name + f.size} file={f} onRemove={() => setFiles((p) => p.filter((x) => x !== f))} />
        ))}
      </div>

      <div className="space-y-2">
        <Label>Ledger template</Label>
        <Select
          value={templateId || ""}
          onValueChange={(v) => setTemplateId(v ?? "")}
          disabled={!client || templatesQ.isLoading}
        >
          <SelectTrigger aria-label="Ledger template" className="w-full bg-white">
            <SelectValue placeholder="Select template (optional)" />
          </SelectTrigger>
          <SelectContent>
            {(templatesQ.data ?? []).map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Button
          variant="outline"
          type="button"
          className="w-full justify-between"
          onClick={() => setOptsOpen((o) => !o)}
          aria-expanded={optsOpen}
        >
          Options
          <ChevronDown className={`h-4 w-4 transition-transform ${optsOpen ? "rotate-180" : ""}`} />
        </Button>
        {optsOpen ? (
          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[#E5E7EB] bg-white p-4 shadow-xs">
            <OptionRow
              label="Auto-correct misaligned columns"
              checked={options.auto_correct_columns}
              onCheckedChange={(v) => setOptions((o) => ({ ...o, auto_correct_columns: v }))}
            />
            <OptionRow
              label="Flag duplicate entries"
              checked={options.flag_duplicates}
              onCheckedChange={(v) => setOptions((o) => ({ ...o, flag_duplicates: v }))}
            />
            <OptionRow
              label="Separate GST entries automatically"
              checked={options.separate_gst}
              onCheckedChange={(v) => setOptions((o) => ({ ...o, separate_gst: v }))}
            />
            <OptionRow
              label="Enable anomaly detection"
              checked={options.anomaly_detection}
              onCheckedChange={(v) => setOptions((o) => ({ ...o, anomaly_detection: v }))}
            />
          </div>
        ) : null}
      </div>

      {/* Always-visible AI Assistant Toggle */}
      <div
        className={cn(
          "rounded-lg border border-[#E5E7EB] bg-white p-4 shadow-xs transition-all duration-150 border-l-[3px]",
          options.use_ai
            ? "border-l-[#6366F1]"
            : "border-l-[#E5E7EB]"
        )}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <label
                className="text-sm font-semibold text-[#111827] cursor-pointer flex items-center gap-2"
              >
                <Sparkles className={cn("h-4 w-4", options.use_ai ? "text-[#4F46E5]" : "text-[#9CA3AF]")} />
                Enable AI Assistant for this session (Groq LLM)
              </label>
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.2 text-[10px] font-bold uppercase tracking-wider transition-colors",
                  options.use_ai
                    ? "bg-[#EEF2FF] text-[#4F46E5] border border-[#6366F1]/30"
                    : "bg-[#F3F4F6] text-[#6B7280] border border-[#E5E7EB]"
                )}
              >
                {options.use_ai ? "ON" : "OFF"}
              </span>
            </div>
            <p className="text-xs text-[#6B7280]">
              When disabled, AI chat is completely turned off and consumes zero tokens.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              checked={options.use_ai ?? false}
              onCheckedChange={(checked) =>
                setOptions((o) => ({ ...o, use_ai: Boolean(checked) }))
              }
            />
          </div>
        </div>
      </div>

      {/* Upload limit banner */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-[#0F172A]">
            Uploads this month
          </span>
          <span className="text-xs text-[#64748B]">
            {limits.maxUploadsPerMonth === Infinity
              ? `${uploadsUsed} used (Unlimited)`
              : `${uploadsUsed} / ${limits.maxUploadsPerMonth}`}
          </span>
        </div>
        {limits.maxUploadsPerMonth !== Infinity && (
          <div className="h-2 w-full rounded-full bg-[#F1F5F9]">
            <div
              className={`h-2 rounded-full transition-all ${
                uploadPercent >= 90 ? "bg-rose-500" :
                uploadPercent >= 70 ? "bg-amber-500" : "bg-indigo-500"
              }`}
              style={{ width: `${uploadPercent}%` }}
            />
          </div>
        )}
        {!canUpload && (
          <p className="mt-2 text-xs text-rose-600 font-medium">
            Upload limit reached for this month. Upgrade your plan or wait for next month.
          </p>
        )}
      </div>

      <Button
        size="lg"
        type="button"
        disabled={!client || files.length === 0 || !canUpload || processing}
        onClick={handleProcess}
        className="w-full sm:w-auto inline-flex flex-row items-center justify-center gap-2"
      >
        <UploadCloud className="h-4 w-4 shrink-0" />
        <span>
          {!canUpload
            ? "Upload limit reached"
            : processing
            ? "Processing..."
            : "Process Files"}
        </span>
      </Button>

      {mutation.isPending && (
        <ProcessingProgress stageIndex={stage} ocrPercent={ocrPct} entryCount={entryTick} />
      )}

      <AnimatePresence>
        {summary && client && (
          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
            <Card className="border-[#E2E8F0]">
              <CardHeader>
                <CardTitle className="text-base">Results</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>Total entries: {summary.total}</p>
                <p>Auto-corrected: {summary.corrected}</p>
                <p>Duplicates: {summary.dup}</p>
                <p>Anomalies: {summary.anom}</p>
                <p>GST entries: {summary.gst}</p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link
                    href="/reports/trial-balance"
                    className={cn(buttonVariants({ variant: "default" }))}
                  >
                    View Reports
                  </Link>
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() =>
                      exportEntriesExcel(client.name, "raw_extract", mutation.data?.entries ?? [], {
                        total_entries: summary.total,
                        auto_corrected: summary.corrected,
                        duplicates: summary.dup,
                        anomalies: summary.anom,
                        gst_entries: summary.gst,
                      })
                    }
                  >
                    Download Raw Excel
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function OptionRow({
  label,
  checked,
  onCheckedChange,
}: {
  label: string
  checked: boolean
  onCheckedChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <span className="text-sm text-[#0F172A]">{label}</span>
      <Switch
        checked={checked}
        onCheckedChange={(val: any) => {
          // Safely handles both boolean and Event objects
          const isChecked = typeof val === "boolean" ? val : Boolean(val?.target?.checked ?? val);
          onCheckedChange(isChecked);
        }}
        aria-label={label}
      />
    </div>
  )
}
