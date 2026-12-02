"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu } from "lucide-react"
import { useState } from "react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const groups = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/upload", label: "Upload Files" },
      { href: "/voucher-entry", label: "Voucher Entry" },
      { href: "/clients", label: "Clients" },
      { href: "/tasks", label: "Tasks" },
    ],
  },
  {
    label: "Reports",
    items: [
      { href: "/reports/day-book", label: "Day Book" },
      { href: "/reports/bank-book", label: "Bank & Cash Book" },
      { href: "/reports/bank-reconciliation", label: "Bank Reconciliation" },
      { href: "/reports/client-mis", label: "Client MIS" },
      { href: "/reports/trial-balance", label: "Trial Balance" },
      { href: "/reports/balance-sheet", label: "Balance Sheet" },
      { href: "/reports/profit-loss", label: "Profit & Loss" },
      { href: "/reports/comparative-statements", label: "Comparative Statements" },
      { href: "/reports/depreciation", label: "Depreciation" },
      { href: "/reports/itr-computation", label: "ITR Computation" },
      { href: "/reports/tds", label: "TDS Working" },
      { href: "/reports/gst", label: "GST Analysis" },
      { href: "/reports/ledger", label: "Ledger View" },
      { href: "/reports/ageing", label: "Ageing Report" },
    ],
  },
  {
    label: "Practice Billing",
    items: [
      { href: "/billing/invoices", label: "Invoices & Revenue" },
    ],
  },
  {
    label: "Configuration",
    items: [
      { href: "/ledger-map", label: "Ledger Mapping" },
      { href: "/rules-engine", label: "Rules Engine" },
      { href: "/audit-trail", label: "Audit Trail" },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/settings", label: "Settings" },
    ],
  },
]

export function MobileNav() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  return (
    <div className="flex items-center border-b border-slate-800 bg-[#0F1729] px-3 py-2">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "text-white")}
          aria-label="Open menu"
        >
          <Menu className="h-6 w-6" />
        </SheetTrigger>
        <SheetContent side="left" className="w-[280px] bg-[#0F1729] text-white p-0">
          <SheetHeader className="p-4 border-b border-slate-800">
            <SheetTitle className="text-white font-serif text-lg tracking-tight">Legacy Logic Pro</SheetTitle>
          </SheetHeader>
          <nav className="flex-1 overflow-y-auto p-3 space-y-4 max-h-[calc(100vh-5rem)]" aria-label="Mobile Navigation">
            {groups.map((g) => (
              <div key={g.label} className="space-y-1">
                <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {g.label}
                </p>
                {g.items.map((item) => {
                  const active =
                    pathname === item.href || pathname.startsWith(`${item.href}/`)
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "block rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                        active
                          ? "bg-indigo-500/20 text-indigo-200 border-l-2 border-indigo-500"
                          : "text-slate-300 hover:bg-white/5 hover:text-white"
                      )}
                    >
                      {item.label}
                    </Link>
                  )
                })}
              </div>
            ))}
          </nav>
        </SheetContent>
      </Sheet>
      <span className="ml-2 text-sm font-medium text-white">Legacy Logic Pro</span>
    </div>
  )
}
