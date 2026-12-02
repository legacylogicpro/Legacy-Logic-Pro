"use client"

import { useState, useEffect } from "react"
import {
  LayoutDashboard,
  Upload,
  Users,
  CheckSquare,
  BookOpen,
  PieChart,
  FileSpreadsheet,
  Clock,
  Settings,
  LogOut,
  ScrollText,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Landmark,
  TrendingUp,
  Calculator,
  FileCheck,
  PenTool,
  BookOpenCheck,
  Receipt,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { cn } from "@/lib/utils"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"

const groups = [
  {
    label: "WORKSPACE",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/upload", label: "Upload Files", icon: Upload },
      { href: "/voucher-entry", label: "Voucher Entry", icon: PenTool },
      { href: "/clients", label: "Clients", icon: Users },
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
    ],
  },
  {
    label: "REPORTS",
    items: [
      { href: "/reports/day-book", label: "Day Book", icon: BookOpenCheck },
      { href: "/reports/bank-book", label: "Bank & Cash Book", icon: Landmark },
      { href: "/reports/bank-reconciliation", label: "Bank Reconciliation", icon: FileCheck },
      { href: "/reports/client-mis", label: "Client MIS", icon: PieChart },
      { href: "/reports/trial-balance", label: "Trial Balance", icon: BookOpen },
      { href: "/reports/balance-sheet", label: "Balance Sheet", icon: Landmark },
      { href: "/reports/profit-loss", label: "Profit & Loss", icon: TrendingUp },
      { href: "/reports/comparative-statements", label: "Comparative Statements", icon: TrendingUp },
      { href: "/reports/depreciation", label: "Depreciation", icon: Calculator },
      { href: "/reports/itr-computation", label: "ITR Computation", icon: Calculator },
      { href: "/reports/tds", label: "TDS Working", icon: FileCheck },
      { href: "/reports/ledger", label: "Ledger View", icon: FileSpreadsheet },
      { href: "/reports/gst", label: "GST Analysis", icon: PieChart },
      { href: "/reports/ageing", label: "Ageing Report", icon: Clock },
    ],
  },
  {
    label: "PRACTICE BILLING",
    items: [
      { href: "/billing/invoices", label: "Invoices & Revenue", icon: Receipt },
    ],
  },
  {
    label: "CONFIGURATION",
    items: [
      { href: "/ledger-map", label: "Ledger Mapping", icon: SlidersHorizontal },
      { href: "/rules-engine", label: "Rules Engine", icon: ScrollText },
      { href: "/audit-trail", label: "Audit Trail", icon: ScrollText },
    ],
  },
  {
    label: "ACCOUNT",
    items: [{ href: "/settings", label: "Settings", icon: Settings }],
  },
]

async function fetchAuditBadge(): Promise<number> {
  const supabase = createBrowserSupabaseClient()
  const start = new Date()
  start.setDate(1)
  start.setHours(0, 0, 0, 0)
  const { count, error } = await supabase
    .from("audit_logs")
    .select("*", { count: "exact", head: true })
    .gte("created_at", start.toISOString())
  if (error) return 0
  return count ?? 0
}

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { user } = useAuth()
  const [collapsed, setCollapsed] = useState<boolean>(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem("llp_sidebar_collapsed")
      if (saved !== null) {
        setCollapsed(saved === "true")
      }
    } catch {
      // Ignore localStorage read errors
    }
  }, [])

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem("llp_sidebar_collapsed", String(next))
      } catch {
        // Ignore localStorage write errors
      }
      return next
    })
  }

  const { data: auditCount } = useQuery({
    queryKey: ["audit-badge"],
    queryFn: fetchAuditBadge,
    staleTime: 60_000,
  })

  const signOut = async () => {
    const supabase = createBrowserSupabaseClient()
    await supabase.auth.signOut()
    router.push("/sign-in")
    router.refresh()
  }

  const initials =
    user?.email?.split("@")[0]?.slice(0, 2).toUpperCase() ?? "LL"

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-screen shrink-0 flex-col border-r border-[#263156] bg-[#1B2340] text-[#94A3B8] md:flex transition-all duration-200 ease-in-out select-none",
        collapsed ? "w-[68px]" : "w-[240px]"
      )}
      aria-label="Main navigation"
    >
      {/* Sidebar Header */}
      <div
        className={cn(
          "flex h-[52px] items-center border-b border-[#263156] px-3",
          collapsed ? "justify-center" : "justify-between"
        )}
      >
        <div className="flex items-center gap-2.5 overflow-hidden">
          {/* Monogram Logo */}
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#6366F1] text-[11px] font-bold text-white shadow-xs">
            LLP
          </div>
          {!collapsed && (
            <span className="font-serif text-[15px] font-semibold tracking-tight text-white truncate">
              Legacy Logic Pro
            </span>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-2 py-3 scrollbar-thin scrollbar-thumb-slate-700">
        {groups.map((g) => (
          <div key={g.label} className="space-y-1">
            {!collapsed && (
              <p className="px-3.5 pt-1 text-[10px] font-semibold uppercase tracking-widest text-[#64748B]">
                {g.label}
              </p>
            )}
            <div className="space-y-0.5">
              {g.items.map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`)
                const Icon = item.icon
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    className={cn(
                      "flex items-center rounded-md text-[13px] font-medium transition-colors duration-150 relative",
                      collapsed ? "justify-center px-2 py-2" : "gap-3 px-3.5 py-2",
                      active
                        ? "text-white bg-[#FFFFFF0D] font-semibold"
                        : "text-[#94A3B8] hover:bg-[#FFFFFF14] hover:text-white"
                    )}
                  >
                    {active && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#6366F1]" />
                    )}
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}

        <div className={cn("pt-2", collapsed ? "px-0 text-center" : "px-1")}>
          <button
            type="button"
            onClick={signOut}
            className={cn(
              "flex w-full items-center rounded-md text-[13px] font-medium text-[#94A3B8] hover:bg-[#FFFFFF14] hover:text-white transition-colors duration-150",
              collapsed ? "justify-center px-2 py-2" : "gap-3 px-3 py-2"
            )}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Sign Out</span>}
          </button>
        </div>
      </nav>

      {/* Footer / User Profile & Collapse Toggle */}
      <div className="border-t border-[#263156] p-2.5 text-xs text-[#94A3B8]">
        <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between px-1.5")}>
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-[10px] font-bold text-white"
              aria-hidden
            >
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-white">{user?.email?.split("@")[0]}</p>
                {auditCount != null && auditCount > 0 && (
                  <p className="text-[10px] text-[#94A3B8] truncate">{auditCount} events logged</p>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={toggleCollapse}
            className="rounded p-1 text-[#94A3B8] hover:bg-[#FFFFFF14] hover:text-white transition-colors"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </aside>
  )
}
