"use client"

import { useState, useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { toast } from "sonner"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"
import { useSelectedClient } from "@/context/selected-client"
import { useWorkspace } from "@/context/workspace-context"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/shared/EmptyState"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"

// ── Types ────────────────────────────────────────────────────────
type RuleType = "validation" | "auto_correct" | "gst_check" | "voucher_match"

interface ProcessingRule {
  id: string
  client_id: string
  rule_name: string
  rule_type: RuleType
  config: Record<string, unknown>
  is_active: boolean
  created_at: string
}

// ── Zod Schemas per rule type ─────────────────────────────────────
const validationSchema = z.object({
  rule_name: z.string().min(1, "Name required"),
  condition: z.string().min(1, "Select a condition"),
  threshold: z.string().optional(),
  severity: z.enum(["warning", "error"]),
})

const autoCorrectSchema = z.object({
  rule_name: z.string().min(1, "Name required"),
  find_text: z.string().min(1, "Enter text to find"),
  replace_with: z.string().min(1, "Enter replacement text"),
  apply_to_field: z.enum(["ledger_head", "voucher_no", "description"]),
  case_sensitive: z.boolean(),
})

const gstCheckSchema = z.object({
  rule_name: z.string().min(1, "Name required"),
  check_type: z.string().min(1, "Select a check type"),
  threshold: z.string().optional(),
  action_on_fail: z.enum(["flag", "auto_correct", "reject"]),
})

const voucherMatchSchema = z.object({
  rule_name: z.string().min(1, "Name required"),
  match_type: z.enum(["contains", "starts_with", "ends_with", "regex"]),
  pattern: z.string().min(1, "Enter a pattern"),
  assign_voucher_type: z.string().min(1, "Select voucher type"),
  priority: z.string(),
})

// ── Helpers ───────────────────────────────────────────────────────
const RULE_TYPE_LABELS: Record<RuleType, string> = {
  validation: "Validation",
  auto_correct: "Auto-Correct",
  gst_check: "GST Check",
  voucher_match: "Voucher Match",
}

const RULE_TYPE_COLORS: Record<RuleType, string> = {
  validation: "bg-rose-100 text-rose-700",
  auto_correct: "bg-emerald-100 text-emerald-700",
  gst_check: "bg-amber-100 text-amber-700",
  voucher_match: "bg-indigo-100 text-indigo-700",
}

function buildConfig(ruleType: RuleType, data: Record<string, unknown>) {
  if (ruleType === "validation") {
    return {
      condition: data.condition,
      threshold: data.threshold ? Number(data.threshold) : undefined,
      severity: data.severity,
    }
  }
  if (ruleType === "auto_correct") {
    return {
      find_text: data.find_text,
      replace_with: data.replace_with,
      apply_to_field: data.apply_to_field,
      case_sensitive: data.case_sensitive,
    }
  }
  if (ruleType === "gst_check") {
    return {
      check_type: data.check_type,
      threshold: data.threshold ? Number(data.threshold) : 250000,
      action_on_fail: data.action_on_fail,
    }
  }
  if (ruleType === "voucher_match") {
    return {
      match_type: data.match_type,
      pattern: data.pattern,
      assign_voucher_type: data.assign_voucher_type,
      priority: Number(data.priority) || 50,
    }
  }
  return {}
}

function describeRule(rule: ProcessingRule): string {
  const c = rule.config as Record<string, unknown>
  if (rule.rule_type === "validation") {
    const cond = String(c.condition ?? "").replace(/_/g, " ")
    const thr = c.threshold ? ` ₹${Number(c.threshold).toLocaleString("en-IN")}` : ""
    return `Flag if ${cond}${thr} — ${c.severity}`
  }
  if (rule.rule_type === "auto_correct") {
    return `Replace "${c.find_text}" → "${c.replace_with}" in ${String(c.apply_to_field ?? "").replace("_", " ")}`
  }
  if (rule.rule_type === "gst_check") {
    return `${String(c.check_type ?? "").replace(/_/g, " ")} — ${c.action_on_fail}`
  }
  if (rule.rule_type === "voucher_match") {
    return `If ledger ${c.match_type} "${c.pattern}" → assign ${c.assign_voucher_type} (priority ${c.priority})`
  }
  return ""
}

// ── Sub-forms ─────────────────────────────────────────────────────
function ValidationForm({ onSave, clientId }: { onSave: () => void; clientId: string }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({ resolver: zodResolver(validationSchema), defaultValues: { severity: "warning" } })

  const condition = watch("condition")
  const needsThreshold = ["amount_gt", "amount_lt"].includes(condition)

  const mut = useMutation({
    mutationFn: async (data: z.infer<typeof validationSchema>) => {
      if (!user || !clientId) throw new Error("Select a client first")
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("processing_rules").insert({
        client_id: clientId,
        rule_name: data.rule_name,
        rule_type: "validation",
        config: buildConfig("validation", data as Record<string, unknown>),
        is_active: true,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules", clientId] })
      toast.success("Validation rule saved")
      onSave()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <form onSubmit={handleSubmit((d) => mut.mutate(d))} className="space-y-4">
      <div>
        <Label className="mb-1 block">Rule Name</Label>
        <Input
          {...register("rule_name")}
          placeholder="e.g. Flag high-value vouchers"
        />
        {errors.rule_name && <p className="text-xs text-rose-600 mt-1">{errors.rule_name.message}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium text-[#0F172A] mb-1">Condition</label>
        <Select onValueChange={(v) => setValue("condition", v)}>
          <SelectTrigger className="text-sm">
            <SelectValue placeholder="Select condition..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="amount_gt">Amount greater than</SelectItem>
            <SelectItem value="amount_lt">Amount less than</SelectItem>
            <SelectItem value="field_empty">Field is empty</SelectItem>
            <SelectItem value="gstin_missing">GSTIN missing</SelectItem>
            <SelectItem value="voucher_type_missing">Voucher type missing</SelectItem>
            <SelectItem value="date_outside_fy">Date outside financial year</SelectItem>
          </SelectContent>
        </Select>
        {errors.condition && <p className="text-xs text-rose-600 mt-1">{errors.condition.message}</p>}
      </div>

      {needsThreshold && (
        <div>
          <label className="block text-sm font-medium text-[#0F172A] mb-1">
            Threshold Amount (₹)
          </label>
          <Input
            {...register("threshold")}
            type="number"
            placeholder="e.g. 500000"
          />
          <p className="text-xs text-[#94A3B8] mt-1">Default: ₹5,00,000</p>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-[#0F172A] mb-2">Severity</label>
        <div className="flex gap-4">
          {(["warning", "error"] as const).map((s) => (
            <label key={s} className="flex items-center gap-2 cursor-pointer">
              <input type="radio" value={s} {...register("severity")} className="accent-indigo-600" />
              <span className={`text-sm font-medium ${s === "error" ? "text-rose-600" : "text-amber-600"}`}>
                {s === "warning" ? "⚠ Warning" : "✕ Error"}
              </span>
            </label>
          ))}
        </div>
      </div>

      <Button
        type="submit"
        disabled={mut.isPending}
        className="w-full gap-2"
      >
        {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {mut.isPending ? "Saving..." : "Save Validation Rule"}
      </Button>
    </form>
  )
}

function AutoCorrectForm({ onSave, clientId }: { onSave: () => void; clientId: string }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(autoCorrectSchema),
    defaultValues: { case_sensitive: false, apply_to_field: "ledger_head" },
  })

  const caseSensitive = watch("case_sensitive")

  const mut = useMutation({
    mutationFn: async (data: z.infer<typeof autoCorrectSchema>) => {
      if (!user || !clientId) throw new Error("Select a client first")
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("processing_rules").insert({
        client_id: clientId,
        rule_name: data.rule_name,
        rule_type: "auto_correct",
        config: buildConfig("auto_correct", data as Record<string, unknown>),
        is_active: true,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules", clientId] })
      toast.success("Auto-correct rule saved")
      onSave()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <form onSubmit={handleSubmit((d) => mut.mutate(d))} className="space-y-4">
      <div>
        <Label className="mb-1 block">Rule Name</Label>
        <Input
          {...register("rule_name")}
          placeholder="e.g. Fix Sales typo"
        />
        {errors.rule_name && <p className="text-xs text-rose-600 mt-1">{errors.rule_name.message}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="mb-1 block">Find Text</Label>
          <Input
            {...register("find_text")}
            placeholder='e.g. "SALEZ"'
          />
          {errors.find_text && <p className="text-xs text-rose-600 mt-1">{errors.find_text.message}</p>}
        </div>
        <div>
          <Label className="mb-1 block">Replace With</Label>
          <Input
            {...register("replace_with")}
            placeholder='e.g. "Sales"'
          />
          {errors.replace_with && <p className="text-xs text-rose-600 mt-1">{errors.replace_with.message}</p>}
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-[#0F172A] mb-1">Apply To Field</label>
        <Select
          defaultValue="ledger_head"
          onValueChange={(v) => setValue("apply_to_field", v as "ledger_head" | "voucher_no" | "description")}
        >
          <SelectTrigger className="text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ledger_head">Ledger Head</SelectItem>
            <SelectItem value="voucher_no">Voucher No</SelectItem>
            <SelectItem value="description">Description / Particulars</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-3">
        <Switch
          checked={caseSensitive}
          onCheckedChange={(v) => setValue("case_sensitive", v)}
          id="case-sensitive"
        />
        <Label htmlFor="case-sensitive" className="text-sm text-[#64748B]">
          Case sensitive match
        </Label>
      </div>

      <Button
        type="submit"
        disabled={mut.isPending}
        className="w-full gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
      >
        {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {mut.isPending ? "Saving..." : "Save Auto-Correct Rule"}
      </Button>
    </form>
  )
}

function GSTCheckForm({ onSave, clientId }: { onSave: () => void; clientId: string }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(gstCheckSchema),
    defaultValues: { action_on_fail: "flag" },
  })

  const checkType = watch("check_type")
  const needsThreshold = checkType === "missing_gstin_threshold"

  const mut = useMutation({
    mutationFn: async (data: z.infer<typeof gstCheckSchema>) => {
      if (!user || !clientId) throw new Error("Select a client first")
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("processing_rules").insert({
        client_id: clientId,
        rule_name: data.rule_name,
        rule_type: "gst_check",
        config: buildConfig("gst_check", data as Record<string, unknown>),
        is_active: true,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules", clientId] })
      toast.success("GST check rule saved")
      onSave()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <form onSubmit={handleSubmit((d) => mut.mutate(d))} className="space-y-4">
      <div>
        <Label className="mb-1 block">Rule Name</Label>
        <Input
          {...register("rule_name")}
          placeholder="e.g. CGST+SGST rate check"
        />
        {errors.rule_name && <p className="text-xs text-rose-600 mt-1">{errors.rule_name.message}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium text-[#0F172A] mb-1">GST Check Type</label>
        <Select onValueChange={(v) => setValue("check_type", v)}>
          <SelectTrigger className="text-sm">
            <SelectValue placeholder="Select check type..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="cgst_sgst_equal_igst">CGST + SGST must equal IGST rate</SelectItem>
            <SelectItem value="rate_mismatch">GST rate mismatch</SelectItem>
            <SelectItem value="missing_gstin_threshold">Missing GSTIN on supply above threshold</SelectItem>
            <SelectItem value="itc_ineligibility">ITC ineligibility check (Rule 17-5)</SelectItem>
          </SelectContent>
        </Select>
        {errors.check_type && <p className="text-xs text-rose-600 mt-1">{errors.check_type.message}</p>}
      </div>

      {needsThreshold && (
        <div>
          <label className="block text-sm font-medium text-[#0F172A] mb-1">
            Threshold Amount (₹)
          </label>
          <Input
            {...register("threshold")}
            type="number"
            placeholder="250000"
          />
          <p className="text-xs text-[#94A3B8] mt-1">Default: ₹2,50,000 (as per GST rules)</p>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-[#0F172A] mb-1">Action on Fail</label>
        <Select
          defaultValue="flag"
          onValueChange={(v) => setValue("action_on_fail", v as "flag" | "auto_correct" | "reject")}
        >
          <SelectTrigger className="text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="flag">Flag for review only</SelectItem>
            <SelectItem value="auto_correct">Auto-correct if possible</SelectItem>
            <SelectItem value="reject">Reject entry completely</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Button
        type="submit"
        disabled={mut.isPending}
        className="w-full gap-2 bg-amber-600 hover:bg-amber-700 text-white"
      >
        {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {mut.isPending ? "Saving..." : "Save GST Check Rule"}
      </Button>
    </form>
  )
}

function VoucherMatchForm({ onSave, clientId }: { onSave: () => void; clientId: string }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(voucherMatchSchema),
    defaultValues: { match_type: "contains", priority: "50" },
  })

  const mut = useMutation({
    mutationFn: async (data: z.infer<typeof voucherMatchSchema>) => {
      if (!user || !clientId) throw new Error("Select a client first")
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("processing_rules").insert({
        client_id: clientId,
        rule_name: data.rule_name,
        rule_type: "voucher_match",
        config: buildConfig("voucher_match", data as Record<string, unknown>),
        is_active: true,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules", clientId] })
      toast.success("Voucher match rule saved")
      onSave()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <form onSubmit={handleSubmit((d) => mut.mutate(d))} className="space-y-4">
      <div>
        <Label className="mb-1 block">Rule Name</Label>
        <Input
          {...register("rule_name")}
          placeholder="e.g. HDFC bank entries"
        />
        {errors.rule_name && <p className="text-xs text-rose-600 mt-1">{errors.rule_name.message}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium text-[#0F172A] mb-1">Match Type</label>
        <Select
          defaultValue="contains"
          onValueChange={(v) =>
            setValue("match_type", v as "contains" | "starts_with" | "ends_with" | "regex")
          }
        >
          <SelectTrigger className="text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="contains">Contains</SelectItem>
            <SelectItem value="starts_with">Starts with</SelectItem>
            <SelectItem value="ends_with">Ends with</SelectItem>
            <SelectItem value="regex">Regex pattern</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1 block">Pattern</Label>
        <Input
          {...register("pattern")}
          placeholder='e.g. "HDFC" or "bank"'
        />
        {errors.pattern && <p className="text-xs text-rose-600 mt-1">{errors.pattern.message}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium text-[#0F172A] mb-1">Assign Voucher Type</label>
        <Select onValueChange={(v) => setValue("assign_voucher_type", v)}>
          <SelectTrigger className="text-sm">
            <SelectValue placeholder="Select type..." />
          </SelectTrigger>
          <SelectContent>
            {["sales","purchase","bank","journal","tds","gst","contra","debit_note","credit_note"].map((t) => (
              <SelectItem key={t} value={t}>{t.replace("_", " ")}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.assign_voucher_type && (
          <p className="text-xs text-rose-600 mt-1">{errors.assign_voucher_type.message}</p>
        )}
      </div>

      <div>
        <Label className="mb-1 block">
          Priority (1 = highest, 100 = lowest)
        </Label>
        <Input
          {...register("priority")}
          type="number"
          min={1}
          max={100}
        />
      </div>

      <Button
        type="submit"
        disabled={mut.isPending}
        className="w-full gap-2"
      >
        {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {mut.isPending ? "Saving..." : "Save Voucher Match Rule"}
      </Button>
    </form>
  )
}

// ── Main Page ─────────────────────────────────────────────────────
export default function RulesEnginePage() {
  const { user } = useAuth()
  const { client } = useSelectedClient()
  const { role: currentUserRole } = useWorkspace()
  const qc = useQueryClient()
  const [selectedClientId, setSelectedClientId] = useState("")
  const [activeRuleType, setActiveRuleType] = useState<RuleType>("validation")
  const [showForm, setShowForm] = useState(false)
  const [testEntry, setTestEntry] = useState('{"debit": 0, "credit": 1000, "ledger_head": "Sales"}')
  const [testResult, setTestResult] = useState("")

  // Sync selected client context to state on mount/change
  useEffect(() => {
    if (client?.id) {
      setSelectedClientId(client.id)
    }
  }, [client])

  // Fetch clients for selector
  const { data: clients = [] } = useQuery({
    queryKey: ["clients"],
    queryFn: async () => {
      const sb = createBrowserSupabaseClient()
      const { data } = await sb.from("clients").select("id, name").order("name")
      return data ?? []
    },
    enabled: !!user,
  })

  // Fetch rules for selected client
  const { data: rules = [], isLoading } = useQuery({
    queryKey: ["rules", selectedClientId],
    queryFn: async () => {
      if (!selectedClientId) return []
      const sb = createBrowserSupabaseClient()
      const { data } = await sb
        .from("processing_rules")
        .select("*")
        .eq("client_id", selectedClientId)
        .order("created_at", { ascending: false })
      return (data ?? []) as ProcessingRule[]
    },
    enabled: !!selectedClientId,
  })

  // Toggle active/inactive
  const toggleMut = useMutation({
    mutationFn: async ({ id, val }: { id: string; val: boolean }) => {
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("processing_rules").update({ is_active: val }).eq("id", id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rules", selectedClientId] }),
  })

  // Delete rule
  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("processing_rules").delete().eq("id", id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules", selectedClientId] })
      toast.success("Rule deleted")
    },
    onError: (e: Error) => toast.error(e.message),
  })

  // Test rule (basic client-side simulation)
  function handleTestRule() {
    try {
      const entry = JSON.parse(testEntry)
      const results: string[] = []
      const amt = Math.max(Number(entry.debit || 0), Number(entry.credit || 0))

      rules.filter((r) => r.is_active).forEach((rule) => {
        const c = rule.config as Record<string, unknown>
        if (rule.rule_type === "validation") {
          if (c.condition === "amount_gt" && amt > Number(c.threshold ?? 500000)) {
            results.push(`✓ "${rule.rule_name}" triggered — amount ₹${amt} is greater than ₹${c.threshold}`)
          } else if (c.condition === "amount_lt" && amt < Number(c.threshold ?? 0)) {
            results.push(`✓ "${rule.rule_name}" triggered — amount ₹${amt} is less than ₹${c.threshold}`)
          } else if (c.condition === "field_empty" && !entry.ledger_head) {
            results.push(`✓ "${rule.rule_name}" triggered — ledger head is empty`)
          } else if (c.condition === "gstin_missing" && !entry.gstin && !String(entry.raw_text || "").includes("GSTIN")) {
            results.push(`✓ "${rule.rule_name}" triggered — missing GSTIN`)
          } else if (c.condition === "voucher_type_missing" && !entry.voucher_type) {
            results.push(`✓ "${rule.rule_name}" triggered — voucher type is missing`)
          } else if (c.condition === "date_outside_fy" && entry.date) {
            results.push(`✓ "${rule.rule_name}" triggered — date outside FY check`)
          }
        }
        if (rule.rule_type === "gst_check") {
          const checkType = String(c.check_type || "")
          if (checkType === "missing_gstin_threshold" && amt >= Number(c.threshold ?? 250000) && !String(entry.raw_text || "").includes("GSTIN")) {
            results.push(`✓ "${rule.rule_name}" triggered — missing GSTIN on transaction above ₹${c.threshold}`)
          } else {
            results.push(`✓ "${rule.rule_name}" simulated check: ${checkType}`)
          }
        }
        if (rule.rule_type === "voucher_match") {
          const pattern = String(c.pattern ?? "").toLowerCase()
          const ledger = String(entry.ledger_head ?? "").toLowerCase()
          const matches =
            c.match_type === "contains" ? ledger.includes(pattern) :
            c.match_type === "starts_with" ? ledger.startsWith(pattern) :
            c.match_type === "ends_with" ? ledger.endsWith(pattern) : false
          if (matches) {
            results.push(`✓ "${rule.rule_name}" triggered — assigns voucher type: ${c.assign_voucher_type}`)
          }
        }
        if (rule.rule_type === "auto_correct") {
          const find = String(c.find_text ?? "")
          const field = String(c.apply_to_field ?? "ledger_head")
          if (String(entry[field] ?? "").includes(find)) {
            results.push(`✓ "${rule.rule_name}" triggered — would replace "${find}" with "${c.replace_with}"`)
          }
        }
      })
      setTestResult(results.length > 0 ? results.join("\n") : "No rules triggered for this entry.")
    } catch {
      setTestResult("Invalid JSON — please check the entry format.")
    }
  }

  // Export rules as JSON
  function handleExport() {
    const blob = new Blob([JSON.stringify(rules, null, 2)], { type: "application/json" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `rules_${selectedClientId}_${new Date().toISOString().slice(0,10)}.json`
    a.click()
  }

  const ruleTypeButtons: { type: RuleType; label: string; color: string }[] = [
    { type: "validation", label: "Validation", color: "border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100" },
    { type: "auto_correct", label: "Auto-Correct", color: "border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100" },
    { type: "gst_check", label: "GST Check", color: "border-amber-300 text-amber-700 bg-amber-50 hover:bg-amber-100" },
    { type: "voucher_match", label: "Voucher Match", color: "border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100" },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Rules Engine</h1>
          <p className="text-sm text-[#64748B]">
            Configure validation and auto-correction rules per client. No coding required.
          </p>
        </div>
        <div className="flex gap-2">
          {selectedClientId && rules.length > 0 && (
            <Button
              variant="outline"
              onClick={handleExport}
            >
              Export JSON
            </Button>
          )}
          {selectedClientId && currentUserRole !== "junior_associate" && (
            <Button
              onClick={() => setShowForm((p) => !p)}
            >
              {showForm ? "Cancel" : "+ Add Rule"}
            </Button>
          )}
        </div>
      </div>

      {/* Client Selector */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
        <label className="block text-sm font-medium text-[#0F172A] mb-2">
          Select Client
        </label>
        <Select value={selectedClientId} onValueChange={setSelectedClientId}>
          <SelectTrigger className="max-w-xs text-sm">
            <SelectValue placeholder="Choose a client..." />
          </SelectTrigger>
          <SelectContent>
            {clients.map((c: { id: string; name: string }) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!selectedClientId && (
          <p className="text-xs text-[#94A3B8] mt-2">
            Rules are saved per client. Select a client to view or add rules.
          </p>
        )}
      </div>

      {selectedClientId && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* LEFT — Rules List */}
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-[#0F172A]">
              Active Rules
              <span className="ml-2 text-xs font-normal text-[#94A3B8]">
                ({rules.filter((r) => r.is_active).length} active, {rules.length} total)
              </span>
            </h2>

            {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
              </div>
            ) : rules.length === 0 ? (
              <EmptyState
                title="No rules yet for this client"
                description='Click "+ Add Rule" above to create your first validation or matching rule.'
              />
            ) : (
              <div className="space-y-3">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className={`rounded-xl border p-4 transition-opacity ${
                      rule.is_active ? "border-[#E2E8F0] bg-white" : "border-[#E2E8F0] bg-[#F8F9FA] opacity-60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm text-[#0F172A] truncate">
                            {rule.rule_name}
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${RULE_TYPE_COLORS[rule.rule_type]}`}>
                            {RULE_TYPE_LABELS[rule.rule_type]}
                          </span>
                        </div>
                        <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                          {describeRule(rule)}
                        </p>
                        <p className="text-xs text-[#94A3B8] mt-1">
                          Added {new Date(rule.created_at).toLocaleDateString("en-IN")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Switch
                          checked={rule.is_active}
                          disabled={currentUserRole === "junior_associate"}
                          onCheckedChange={(v) => toggleMut.mutate({ id: rule.id, val: v })}
                          title={rule.is_active ? "Disable rule" : "Enable rule"}
                        />
                        {currentUserRole !== "junior_associate" && (
                          <button
                            onClick={() => {
                              if (confirm("Delete this rule?")) deleteMut.mutate(rule.id)
                            }}
                            className="text-[#94A3B8] hover:text-rose-600 text-xs"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Test Panel */}
            {rules.length > 0 && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Test Rules Against a Sample Entry
                </h3>
                <p className="text-xs text-[#64748B]">
                  Paste a sample entry as JSON to see which active rules would trigger.
                </p>
                <textarea
                  value={testEntry}
                  onChange={(e) => setTestEntry(e.target.value)}
                  rows={4}
                  className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500 resize-none"
                />
                <Button
                  variant="secondary"
                  onClick={handleTestRule}
                  className="w-full text-xs"
                >
                  Run Test
                </Button>
                {testResult && (
                  <pre className="rounded-md bg-[#F8F9FA] p-3 text-xs text-[#0F172A] whitespace-pre-wrap border border-[#E2E8F0]">
                    {testResult}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* RIGHT — Add Rule Form */}
          {showForm && (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-5">
              <h2 className="text-base font-semibold text-[#0F172A]">New Rule</h2>

              {/* Rule type selector */}
              <div>
                <label className="block text-sm font-medium text-[#0F172A] mb-2">
                  Rule Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ruleTypeButtons.map(({ type, label, color }) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setActiveRuleType(type)}
                      className={`rounded-lg border px-3 py-2 text-sm font-medium transition-all ${
                        activeRuleType === type
                          ? color + " ring-2 ring-offset-1 ring-indigo-400"
                          : "border-[#E2E8F0] text-[#64748B] hover:bg-[#F8F9FA]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-[#94A3B8] mt-2">
                  {activeRuleType === "validation" && "Flags entries that break a rule you define."}
                  {activeRuleType === "auto_correct" && "Automatically fixes common naming errors."}
                  {activeRuleType === "gst_check" && "Validates GST-specific compliance rules."}
                  {activeRuleType === "voucher_match" && "Assigns voucher types based on ledger name patterns."}
                </p>
              </div>

              <div className="border-t border-[#E2E8F0] pt-4">
                {activeRuleType === "validation" && (
                  <ValidationForm clientId={selectedClientId} onSave={() => setShowForm(false)} />
                )}
                {activeRuleType === "auto_correct" && (
                  <AutoCorrectForm clientId={selectedClientId} onSave={() => setShowForm(false)} />
                )}
                {activeRuleType === "gst_check" && (
                  <GSTCheckForm clientId={selectedClientId} onSave={() => setShowForm(false)} />
                )}
                {activeRuleType === "voucher_match" && (
                  <VoucherMatchForm clientId={selectedClientId} onSave={() => setShowForm(false)} />
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}