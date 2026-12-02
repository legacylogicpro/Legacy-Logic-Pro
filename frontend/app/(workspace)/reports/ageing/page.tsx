"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { useMemo, useState } from "react"
import { format } from "date-fns"
import { useQuery } from "@tanstack/react-query"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useProcessedEntries } from "@/context/processed-entries"
import { useSelectedClient } from "@/context/selected-client"
import { computeAgeing } from "@/lib/api"
import { formatINR } from "@/lib/utils"
import { Button, buttonVariants } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { EmptyState } from "@/components/shared/EmptyState"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ExportMenu } from "@/components/shared/ExportMenu"
import { cn } from "@/lib/utils"
import { exportEntriesExcel } from "@/lib/exporters"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

export default function AgeingPage() {
  return (
    <ReportErrorBoundary>
      <AgeingInner />
    </ReportErrorBoundary>
  )
}

function AgeingInner() {
  const { client } = useSelectedClient()
  const { entries } = useProcessedEntries()
  const [kind, setKind] = useState<"receivables" | "payables">("receivables")
  const [asOf, setAsOf] = useState<Date>(new Date())

  const asOfStr = format(asOf, "yyyy-MM-dd")
  const q = useQuery({
    queryKey: ["ageing", entries, asOfStr, kind],
    queryFn: () => computeAgeing(entries, asOfStr, kind),
    enabled: entries.length > 0,
  })

  const chartData = useMemo(() => {
    return (q.data?.rows ?? []).slice(0, 12).map((r) => ({
      name: r.party_name.slice(0, 14),
      b0: r.buckets.days_0_30,
      b1: r.buckets.days_31_60,
      b2: r.buckets.days_61_90,
      b3: r.buckets.days_91_180 + r.buckets.days_181_365 + r.buckets.days_over_365,
    }))
  }, [q.data])

  if (!client) return <EmptyState title="Select a client" />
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
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Ageing Report</h1>
          <p className="text-sm text-muted-foreground">Accounts Receivable & Payable Outstanding Register</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-border bg-slate-100 p-1">
            <Button
              type="button"
              size="sm"
              variant={kind === "receivables" ? "default" : "ghost"}
              className="text-xs font-semibold"
              onClick={() => setKind("receivables")}
            >
              Receivables
            </Button>
            <Button
              type="button"
              size="sm"
              variant={kind === "payables" ? "default" : "ghost"}
              className="text-xs font-semibold"
              onClick={() => setKind("payables")}
            >
              Payables
            </Button>
          </div>
          <Popover>
            <PopoverTrigger
              className={cn(buttonVariants({ variant: "outline" }))}
              aria-label="As of date"
            >
              As of: {format(asOf, "dd MMM yyyy")}
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <Calendar mode="single" selected={asOf} onSelect={(d) => d && setAsOf(d)} />
            </PopoverContent>
          </Popover>
          <ExportMenu
            onExcel={() =>
              exportEntriesExcel(client.name, "ageing", entries, { as_of: asOfStr, kind })
            }
          />
        </div>
      </div>

      <div className="h-64 rounded-xl border border-border bg-card p-4 shadow-sm">
        <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={200}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="name" tick={{ fontSize: 10 }} />
            <YAxis hide />
            <Tooltip formatter={(v) => formatINR(Number(v ?? 0))} />
            <Legend />
            <Bar dataKey="b0" stackId="a" fill="#059669" name="0-30" />
            <Bar dataKey="b1" stackId="a" fill="#D97706" name="31-60" />
            <Bar dataKey="b2" stackId="a" fill="#ea580c" name="61-90" />
            <Bar dataKey="b3" stackId="a" fill="#E11D48" name="91+" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 text-xs">
              <TableHead>Party</TableHead>
              <TableHead className="text-right font-mono tabular-nums">0-30</TableHead>
              <TableHead className="text-right font-mono tabular-nums">31-60</TableHead>
              <TableHead className="text-right font-mono tabular-nums">61-90</TableHead>
              <TableHead className="text-right font-mono tabular-nums">91-180</TableHead>
              <TableHead className="text-right font-mono tabular-nums">181-365</TableHead>
              <TableHead className="text-right font-mono tabular-nums">&gt;365</TableHead>
              <TableHead className="text-right font-mono tabular-nums">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(q.data?.rows ?? []).map((r) => (
              <TableRow key={r.party_name}>
                <TableCell className="font-medium">{r.party_name}</TableCell>
                <TableCell className="text-right font-mono tabular-nums text-[#059669]">
                  {formatINR(r.buckets.days_0_30)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-[#D97706]">
                  {formatINR(r.buckets.days_31_60)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-orange-600">
                  {formatINR(r.buckets.days_61_90)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-[#DC2626]">
                  {formatINR(r.buckets.days_91_180)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-[#DC2626]">
                  {formatINR(r.buckets.days_181_365)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-rose-800">
                  {formatINR(r.buckets.days_over_365)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums font-semibold">
                  {formatINR(r.total)}
                </TableCell>
              </TableRow>
            ))}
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
