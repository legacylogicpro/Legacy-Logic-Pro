"use client"

import { ChevronDown } from "lucide-react"
import { usePathname } from "next/navigation"
import { useMemo, useState } from "react"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { useClients } from "@/hooks/useClients"
import { useSelectedClient } from "@/context/selected-client"
import { useAuth } from "@/hooks/useAuth"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

function breadcrumbs(pathname: string) {
  if (pathname.startsWith("/dashboard")) return ["Workspace", "Dashboard"]
  if (pathname.startsWith("/upload")) return ["Workspace", "Upload Files"]
  if (pathname.startsWith("/voucher-entry")) return ["Workspace", "Voucher Entry"]
  if (pathname.startsWith("/clients")) return ["Workspace", "Clients"]
  if (pathname.startsWith("/tasks")) return ["Workspace", "Tasks"]
  if (pathname.startsWith("/reports/trial-balance")) return ["Reports", "Trial Balance"]
  if (pathname.startsWith("/reports/balance-sheet")) return ["Reports", "Balance Sheet"]
  if (pathname.startsWith("/reports/profit-loss")) return ["Reports", "Profit & Loss"]
  if (pathname.startsWith("/reports/day-book")) return ["Reports", "Day Book"]
  if (pathname.startsWith("/reports/bank-book")) return ["Reports", "Bank & Cash Book"]
  if (pathname.startsWith("/reports/bank-reconciliation")) return ["Reports", "Bank Reconciliation"]
  if (pathname.startsWith("/reports/client-mis")) return ["Reports", "Client MIS"]
  if (pathname.startsWith("/reports/comparative-statements")) return ["Reports", "Comparative Statements"]
  if (pathname.startsWith("/reports/depreciation")) return ["Reports", "Depreciation"]
  if (pathname.startsWith("/reports/itr-computation")) return ["Reports", "ITR Computation"]
  if (pathname.startsWith("/reports/ledger")) return ["Reports", "Ledger View"]
  if (pathname.startsWith("/reports/gst")) return ["Reports", "GST Analysis"]
  if (pathname.startsWith("/reports/tds")) return ["Reports", "TDS Working"]
  if (pathname.startsWith("/reports/ageing")) return ["Reports", "Ageing"]
  if (pathname.startsWith("/billing/invoices")) return ["Practice Billing", "Invoices & Revenue"]
  if (pathname.startsWith("/ledger-map")) return ["Configuration", "Ledger Mapping"]
  if (pathname.startsWith("/rules-engine")) return ["Configuration", "Rules Engine"]
  if (pathname.startsWith("/audit-trail")) return ["Configuration", "Audit Trail"]
  if (pathname.startsWith("/settings")) return ["Account", "Settings"]
  return ["Legacy Logic Pro", "Overview"]
}

export function Topbar() {
  const pathname = usePathname()
  const crumbs = useMemo(() => breadcrumbs(pathname), [pathname])
  const { data: clients, isLoading } = useClients()
  const { client, setClient } = useSelectedClient()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)

  const initials =
    user?.email?.split("@")[0]?.slice(0, 2).toUpperCase() ?? "U"

  return (
    <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-[#E5E7EB] bg-white px-4 md:px-6">
      {/* Left: Current Page Breadcrumb */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF] hidden sm:inline">
          {crumbs[0]}
        </span>
        <span className="text-[#D1D5DB] hidden sm:inline">/</span>
        <h1 className="truncate font-serif text-[16px] font-semibold text-[#111827]">
          {crumbs[crumbs.length - 1]}
        </h1>
      </div>

      {/* Right: Client selector & User Avatar */}
      <div className="flex items-center gap-3 shrink-0">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            role="combobox"
            aria-expanded={open}
            aria-label="Select client"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-8 w-[140px] sm:w-[200px] md:w-[220px] justify-between border-[#E5E7EB] bg-[#F9FAFB] font-normal text-xs text-[#374151] px-2.5 rounded-md hover:bg-white transition-colors"
            )}
          >
            <span className="truncate">
              {client?.name ?? (isLoading ? "Loading…" : "Select client…")}
            </span>
            <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
          </PopoverTrigger>
          <PopoverContent className="w-[280px] p-0" align="end">
            <Command>
              <CommandInput placeholder="Search clients…" className="text-xs" />
              <CommandList>
                <CommandEmpty>No clients found.</CommandEmpty>
                <CommandGroup heading="Clients">
                  {(clients ?? []).map((c) => (
                    <CommandItem
                      key={c.id}
                      value={`${c.name} ${c.pan ?? ""} ${c.gstin ?? ""}`}
                      onSelect={() => {
                        setClient(c)
                        setOpen(false)
                      }}
                      className="text-xs py-1.5 cursor-pointer"
                    >
                      {c.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger
            className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] focus-visible:ring-offset-2"
            aria-label="User menu"
          >
            <Avatar className="h-8 w-8 border border-[#E5E7EB]">
              <AvatarFallback className="bg-[#4F46E5] text-white text-[11px] font-semibold">
                {initials}
              </AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem disabled className="text-xs text-[#6B7280]">
              {user?.email}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
