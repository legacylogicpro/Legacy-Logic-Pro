"use client"

import { format } from "date-fns"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"
import { useWorkspace } from "@/context/workspace-context"
import type { AuditLogRow, TaskRow } from "@/types"
import { EmptyState } from "@/components/shared/EmptyState"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { AlertCircle, CheckSquare, Shield, ArrowRight, CalendarDays, Users, FileText, AlertTriangle, Receipt, TrendingUp } from "lucide-react"

async function dashboardData(userId: string, workspaceId?: string) {
  const supabase = createBrowserSupabaseClient()
  const start = new Date()
  start.setDate(1)
  start.setHours(0, 0, 0, 0)

  let clientsQuery = supabase.from("clients").select("id, name")
  let auditsQuery = supabase
    .from("audit_logs")
    .select("*")
    .gte("created_at", start.toISOString())
    .order("created_at", { ascending: false })
  let tasksQuery = supabase
    .from("tasks")
    .select("*")
    .order("created_at", { ascending: false })
  let reviewsQuery = supabase
    .from("entry_reviews")
    .select("*")

  if (workspaceId) {
    clientsQuery = clientsQuery.eq("workspace_id", workspaceId)
    auditsQuery = auditsQuery.eq("workspace_id", workspaceId)
    tasksQuery = tasksQuery.eq("workspace_id", workspaceId)
    reviewsQuery = reviewsQuery.eq("workspace_id", workspaceId)
  }

  const [{ data: clients }, { data: audits }, { data: tasks }, { data: reviews }] =
    await Promise.all([clientsQuery, auditsQuery, tasksQuery, reviewsQuery])

  const nameById = new Map((clients ?? []).map((c) => [c.id, c.name as string]))
  const rows = (audits ?? []).map((r) => ({
    ...(r as AuditLogRow),
    clients: r.client_id ? { name: nameById.get(r.client_id) ?? "—" } : null,
  }))
  const processedMonth = rows.filter((r) => r.action === "process").length
  const anomaliesMonth = rows.reduce(
    (acc, r) => acc + (Number(r.output_summary?.anomalies) || 0),
    0
  )

  const pendingTasks = ((tasks ?? []) as TaskRow[]).filter((t) => t.status !== "done")
  const overdueTasks = pendingTasks.filter(
    (t) => t.due_date && t.due_date < new Date().toISOString().slice(0, 10)
  )

  const reviewedCount = (reviews ?? []).length

  const todayStr = new Date().toISOString().slice(0, 10)
  const next7DaysStr = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const complianceDueThisWeek = pendingTasks.filter((t) => {
    const isCompliance = t.title.startsWith("[Compliance]")
    const due = t.due_date ? t.due_date.slice(0, 10) : ""
    return isCompliance && due && due <= next7DaysStr
  }).sort((a, b) => (a.due_date || "").localeCompare(b.due_date || ""))

  return {
    clientCount: clients?.length ?? 0,
    processedMonth,
    anomaliesMonth,
    pendingTasksCount: pendingTasks.length,
    overdueTasksCount: overdueTasks.length,
    reviewedCount,
    recentTasks: pendingTasks.slice(0, 5),
    complianceDueThisWeek,
    recent: rows.slice(0, 10),
  }
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth()
  const { workspace, role: currentUserRole, activeSeatsCount, seatLimit } = useWorkspace()

  const q = useQuery({
    queryKey: ["dashboard", user?.id, workspace?.id],
    queryFn: () => dashboardData(user!.id, workspace?.id),
    enabled: !!user?.id && !!workspace?.id,
  })

  if (authLoading || !user) {
    return (
      <div className="grid gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-lg" />
        ))}
      </div>
    )
  }

  const first = user.email?.split("@")[0]?.split(".")[0] ?? "there"
  const hour = new Date().getHours()
  const greet =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"

  return (
    <div className="space-y-6">
      {/* Page Title & Firm Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] font-bold tracking-tight text-[#111827]">
            {greet}, {first.charAt(0).toUpperCase() + first.slice(1)}
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">{format(new Date(), "EEEE, d MMMM yyyy")}</p>
        </div>

        {currentUserRole === "firm_owner_admin" && workspace && (
          <div className="flex items-center gap-2.5 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-3.5 py-1 text-xs shadow-2xs">
            <Shield className="h-3.5 w-3.5 text-[#4F46E5]" />
            <span className="font-medium text-[#4F46E5]">
              Firm Seats: {activeSeatsCount} of {seatLimit} used
            </span>
            {/* Visual seat indicator dots */}
            <div className="flex items-center gap-1 pl-1">
              {Array.from({ length: Math.max(seatLimit, 1) }).map((_, i) => (
                <div
                  key={i}
                  className={`h-1.5 w-1.5 rounded-full transition-colors ${
                    i < activeSeatsCount ? "bg-[#4F46E5]" : "bg-[#C7D2FE]"
                  }`}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Asymmetric Command Center KPI Layout */}
      {q.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-36 rounded-xl md:col-span-2" />
          <Skeleton className="h-36 rounded-md" />
          <Skeleton className="h-36 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Top Row: Hero Anchor Metric (2-cols) + Navy Accent Card + Active Practice Metric */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Hero KPI Card: Files Processed (Double-width, 12px radius, 48px font, sparkline trend) */}
            <div className="md:col-span-2 rounded-xl border border-[#E5E7EB] border-l-4 border-l-[#4F46E5] bg-white p-5 shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Monthly Document Pipeline
                  </span>
                  <div className="mt-2 flex items-baseline gap-3">
                    <span className="font-mono text-[48px] font-bold tracking-tight text-[#111827] leading-none tabular-nums">
                      {q.data?.processedMonth ?? 0}
                    </span>
                    <span className="text-xs text-[#059669] font-medium flex items-center gap-1">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Active batch volume
                    </span>
                  </div>
                </div>
                {/* Visual sparkline trend indicator */}
                <div className="flex flex-col items-end gap-1.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#4F46E5]">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="flex items-end gap-1 h-6 pt-1">
                    <span className="w-1.5 h-3 bg-[#C7D2FE] rounded-xs" />
                    <span className="w-1.5 h-4 bg-[#818CF8] rounded-xs" />
                    <span className="w-1.5 h-2 bg-[#C7D2FE] rounded-xs" />
                    <span className="w-1.5 h-5 bg-[#6366F1] rounded-xs" />
                    <span className="w-1.5 h-6 bg-[#4F46E5] rounded-xs" />
                  </div>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-[#F3F4F6] flex items-center justify-between text-xs text-[#6B7280]">
                <span>Files processed across all practice clients</span>
                <span className="font-medium text-[#111827]">{q.data?.clientCount ?? 0} active clients</span>
              </div>
            </div>

            {/* Navy Visual Anchor: Fee Invoices Due (Sharp 6px radius, dark navy background matching sidebar) */}
            <div className="rounded-[6px] bg-[#0F1729] text-white p-5 shadow-md flex flex-col justify-between border border-[#1E293B]">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Fee Invoices Due
                  </span>
                  <p className="mt-2 font-mono text-[32px] font-bold tracking-tight text-white leading-none tabular-nums">
                    ₹72,000
                  </p>
                </div>
                <div className="flex h-8 w-8 items-center justify-center rounded bg-white/10 text-[#818CF8]">
                  <Receipt className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-[#94A3B8]">
                <span className="text-[#F59E0B] font-medium flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" /> 2 overdue
                </span>
                <Link href="/billing/invoices" className="text-xs text-[#818CF8] hover:underline font-medium">
                  Review →
                </Link>
              </div>
            </div>

            {/* Total Clients Card */}
            <div className="rounded-lg border border-[#E5E7EB] border-l-[3px] border-l-[#4F46E5] bg-white p-5 shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Total Clients
                  </span>
                  <p className="mt-2 font-mono text-[32px] font-bold tracking-tight text-[#111827] leading-none tabular-nums">
                    {q.data?.clientCount ?? 0}
                  </p>
                </div>
                <Users className="h-5 w-5 text-[#4F46E5]/40" />
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-[#6B7280]">
                <span>Firm practice scope</span>
                <Link href="/clients" className="text-xs text-[#4F46E5] hover:underline font-medium">
                  Directory →
                </Link>
              </div>
            </div>
          </div>

          {/* Secondary Row: Anomalies & Task Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <KpiCard
              label="Anomalies Flagged"
              value={String(q.data?.anomaliesMonth ?? 0)}
              sub="Requires review across audit runs"
              type="red"
              icon={AlertTriangle}
            />
            <KpiCard
              label="Pending Practice Tasks"
              value={String(q.data?.pendingTasksCount ?? 0)}
              sub={q.data?.overdueTasksCount ? `${q.data.overdueTasksCount} compliance tasks overdue` : "Practice calendar up to date"}
              type={q.data?.overdueTasksCount ? "amber" : "green"}
              icon={CheckSquare}
            />
          </div>
        </div>
      )}

      {/* Grid: Pending Tasks + Recent Activity */}
      <div className="grid gap-6 xl:grid-cols-3">
        {/* Recent Activity */}
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs xl:col-span-2">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 mb-4">
            <div className="flex items-center gap-2 border-l-[3px] border-l-[#0F1729] pl-2.5">
              <h2 className="text-[16px] font-semibold text-[#111827]">
                Recent Processing Activity
              </h2>
            </div>
            <Link href="/audit-trail" className="text-xs font-medium text-[#4F46E5] hover:underline flex items-center gap-1">
              View Audit Trail <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {!q.data || q.data.recent.length === 0 ? (
            <EmptyState title="No activity yet" description="Process files from Upload to see audit entries." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="border-b border-[#E5E7EB] bg-[#FAFBFC]">
                  <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Date &amp; Time</TableHead>
                  <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Client</TableHead>
                  <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Action</TableHead>
                  <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">File</TableHead>
                  <TableHead className="py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Entries</TableHead>
                  <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {q.data.recent.map((r) => (
                  <TableRow key={r.id} className="hover:bg-[#FAFBFC] transition-colors border-b border-[#F3F4F6]">
                    <TableCell className="whitespace-nowrap py-2.5 text-xs font-mono text-[#6B7280]">
                      {format(new Date(r.created_at), "dd MMM yyyy, HH:mm")}
                    </TableCell>
                    <TableCell className="py-2.5 text-xs font-medium text-[#111827]">{r.clients?.name ?? "—"}</TableCell>
                    <TableCell className="capitalize py-2.5 text-xs text-[#374151]">{r.action}</TableCell>
                    <TableCell className="max-w-[140px] truncate py-2.5 text-xs text-[#6B7280]">{r.file_name ?? "—"}</TableCell>
                    <TableCell className="text-right font-mono py-2.5 text-xs tabular-nums text-[#111827]">
                      {r.output_summary?.entries ?? "—"}
                    </TableCell>
                    <TableCell className="py-2.5">
                      {(r.output_summary?.errors ?? 0) > 0 ? (
                        <StatusBadge variant="warning">Review</StatusBadge>
                      ) : (
                        <StatusBadge variant="success">OK</StatusBadge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Due / Overdue Tasks Widget */}
        <div className="space-y-6">
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 mb-3">
              <h2 className="text-[11px] font-semibold text-[#111827] uppercase tracking-wider flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-[#4F46E5]" /> Compliance Due This Week
              </h2>
              <Link href="/tasks" className="text-xs font-medium text-[#4F46E5] hover:underline">
                View all
              </Link>
            </div>
            <div className="space-y-2.5">
              {!q.data || q.data.complianceDueThisWeek.length === 0 ? (
                <p className="text-xs text-[#9CA3AF] py-4 text-center">No compliance returns due this week.</p>
              ) : (
                q.data.complianceDueThisWeek.map((t) => {
                  const isOverdue = t.due_date && t.due_date < new Date().toISOString().slice(0, 10)
                  return (
                    <div
                      key={t.id}
                      className={`rounded-md border p-2.5 text-xs space-y-1 ${
                        isOverdue ? "border-[#DC2626]/20 bg-[#DC2626]/5" : "border-[#E5E7EB] bg-[#FAFBFC]"
                      }`}
                    >
                      <div className="flex items-center justify-between font-medium text-[#111827]">
                        <span className="truncate">{t.title}</span>
                        {isOverdue && (
                          <span className="flex items-center gap-1 text-[10px] font-bold text-[#DC2626]">
                            <AlertCircle className="h-3 w-3" /> Overdue
                          </span>
                        )}
                      </div>
                      {t.due_date && (
                        <p className="text-[11px] text-[#6B7280]">
                          Due: {new Date(t.due_date).toLocaleDateString("en-IN")}
                        </p>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 mb-3">
              <h2 className="text-[11px] font-semibold text-[#111827] uppercase tracking-wider flex items-center gap-1.5">
                <CheckSquare className="h-3.5 w-3.5 text-[#4F46E5]" /> Pending Tasks
              </h2>
              <Link href="/tasks" className="text-xs font-medium text-[#4F46E5] hover:underline">
                View all
              </Link>
            </div>
            <div className="space-y-2.5">
              {!q.data || q.data.recentTasks.length === 0 ? (
                <p className="text-xs text-[#9CA3AF] py-4 text-center">No pending tasks for your firm.</p>
              ) : (
                q.data.recentTasks.map((t) => {
                  const isOverdue = t.due_date && t.due_date < new Date().toISOString().slice(0, 10)
                  return (
                    <div
                      key={t.id}
                      className={`rounded-md border p-2.5 text-xs space-y-1 ${
                        isOverdue ? "border-[#DC2626]/20 bg-[#DC2626]/5" : "border-[#E5E7EB] bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between font-medium text-[#111827]">
                        <span className="truncate">{t.title}</span>
                        {isOverdue && (
                          <span className="flex items-center gap-1 text-[10px] font-bold text-[#DC2626]">
                            <AlertCircle className="h-3 w-3" /> Overdue
                          </span>
                        )}
                      </div>
                      {t.due_date && (
                        <p className="text-[11px] text-[#6B7280]">
                          Due: {new Date(t.due_date).toLocaleDateString("en-IN")}
                        </p>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Quick Actions</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Quick href="/upload" title="Upload & Process Files" desc="Extract, clean, and map bank/ledger statements" />
          <Quick href="/tasks" title="Manage Practice Tasks" desc="Compliance calendars and review workflows" />
          <Quick href="/reports/trial-balance" title="Trial Balance Report" desc="Instantly balance period ledger summaries" />
          <Quick href="/reports/gst" title="GST Pre-Filing Analysis" desc="Check GSTR mismatch & outward supplies" />
        </div>
      </div>
    </div>
  )
}

function KpiCard({
  label,
  value,
  sub,
  type = "indigo",
  icon: Icon,
}: {
  label: string
  value: string
  sub?: string | null
  type?: "indigo" | "green" | "red" | "amber"
  icon?: React.ElementType
}) {
  const borderBar =
    type === "red"
      ? "border-l-[#DC2626]"
      : type === "green"
      ? "border-l-[#059669]"
      : type === "amber"
      ? "border-l-[#D97706]"
      : "border-l-[#4F46E5]"

  const iconColor =
    type === "red"
      ? "text-[#DC2626]/40"
      : type === "green"
      ? "text-[#059669]/40"
      : type === "amber"
      ? "text-[#D97706]/40"
      : "text-[#4F46E5]/40"

  return (
    <div className={`relative rounded-lg border border-[#E5E7EB] border-l-[3px] ${borderBar} bg-white p-4 shadow-sm flex flex-col justify-between`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[32px] font-bold tracking-tight text-[#111827] leading-none tabular-nums font-mono">
          {value}
        </p>
        {Icon && <Icon className={`h-5 w-5 ${iconColor} shrink-0`} />}
      </div>
      <div className="mt-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
          {label}
        </p>
        {sub && <p className="mt-0.5 text-[11px] text-[#9CA3AF] truncate">{sub}</p>}
      </div>
    </div>
  )
}

function Quick({ href, title, desc }: { href: string; title: string; desc: string }) {
  return (
    <Link href={href} className="group">
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-4 shadow-xs hover:border-[#6366F1] transition-colors duration-150 h-full flex flex-col justify-between">
        <div>
          <p className="text-sm font-semibold text-[#111827] group-hover:text-[#4F46E5] transition-colors">{title}</p>
          <p className="text-xs text-[#6B7280] mt-1">{desc}</p>
        </div>
        <div className="mt-3 flex items-center text-xs font-medium text-[#4F46E5]">
          Open <ArrowRight className="ml-1 h-3 w-3 transition-transform group-hover:translate-x-0.5" />
        </div>
      </div>
    </Link>
  )
}
