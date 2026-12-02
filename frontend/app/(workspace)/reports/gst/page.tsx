"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { useQuery } from "@tanstack/react-query"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useProcessedEntries } from "@/context/processed-entries"
import { useSelectedClient } from "@/context/selected-client"
import { computeGst } from "@/lib/api"
import { formatINR } from "@/lib/utils"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EmptyState } from "@/components/shared/EmptyState"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useState } from "react"
import { ExportMenu } from "@/components/shared/ExportMenu"
import { exportEntriesExcel } from "@/lib/exporters"
import { downloadServerPdf } from "@/lib/api"
import { toast } from "sonner"

const COLORS = ["#4F46E5", "#059669", "#D97706"]

export default function GstPage() {
  return (
    <ReportErrorBoundary>
      <GstInner />
    </ReportErrorBoundary>
  )
}

function GstInner() {
  const { client } = useSelectedClient()
  const { entries } = useProcessedEntries()
  const q = useQuery({
    queryKey: ["gst", entries],
    queryFn: () => computeGst(entries),
    enabled: entries.length > 0,
  })

  const donut = q.data?.donut
    ? Object.entries(q.data.donut).map(([name, value], i) => ({
        name,
        value,
        fill: COLORS[i % COLORS.length],
      }))
    : []

  const [recon, setRecon] = useState({
    output: "",
    input: "",
    itc: "",
  })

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
    <div className="w-full space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold">GST Analysis</h1>
        <ExportMenu
          onExcel={() =>
            q.data &&
            exportEntriesExcel(client.name, "gst", entries, q.data as unknown as Record<string, number | string>)
          }
          onPdf={async () => {
            if (!q.data || !client) return
            const blob = await downloadServerPdf({
              title: "GST_Summary",
              client_name: client.name,
              columns: ["Metric", "Amount"],
              rows: [
                ["Output", q.data.total_output_gst],
                ["Input", q.data.total_input_gst],
                ["Net", q.data.net_liability],
              ],
            })
            const u = URL.createObjectURL(blob)
            const a = document.createElement("a")
            a.href = u
            a.download = "gst.pdf"
            a.click()
            URL.revokeObjectURL(u)
            toast.success("PDF ready")
          }}
        />
      </div>

      <Tabs defaultValue="summary" className="w-full flex flex-col space-y-6">
        <div className="w-full border-b border-[#E2E8F0] pb-2">
          <TabsList className="bg-transparent p-0 gap-1 border-b-0">
            <TabsTrigger value="summary">GST Summary</TabsTrigger>
            <TabsTrigger value="breakup">IGST/CGST/SGST</TabsTrigger>
            <TabsTrigger value="recon">Reconciliation</TabsTrigger>
            <TabsTrigger value="itc">ITC Eligibility</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="summary" className="space-y-4">
          {q.isLoading ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Skeleton className="h-28 w-full rounded-xl" />
                <Skeleton className="h-28 w-full rounded-xl" />
                <Skeleton className="h-28 w-full rounded-xl" />
                <Skeleton className="h-28 w-full rounded-xl" />
              </div>
              <Skeleton className="h-72 w-full rounded-xl" />
            </div>
          ) : q.data ? (
            <>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Stat label="Output GST" value={q.data.total_output_gst} tone="rose" />
                <Stat label="Input GST" value={q.data.total_input_gst} tone="emerald" />
                <Stat label="Net liability" value={q.data.net_liability} tone="slate" />
                <Stat label="Eligible ITC" value={q.data.eligible_itc} tone="emerald" />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Card className="h-72">
                  <CardHeader>
                    <CardTitle className="text-sm">Composition</CardTitle>
                  </CardHeader>
                  <CardContent className="h-56">
                    <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={200}>
                      <PieChart>
                        <Pie data={donut} dataKey="value" nameKey="name" innerRadius={50} outerRadius={70}>
                          {donut.map((e, i) => (
                            <Cell key={i} fill={e.fill} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v) => formatINR(Number(v ?? 0))} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
                <Card className="h-72">
                  <CardHeader>
                    <CardTitle className="text-sm">Monthly</CardTitle>
                  </CardHeader>
                  <CardContent className="h-56">
                    <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={200}>
                      <BarChart data={q.data.monthly}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis hide />
                        <Tooltip formatter={(v) => formatINR(Number(v ?? 0))} />
                        <Bar dataKey="output_gst" fill="#4F46E5" name="Output" />
                        <Bar dataKey="input_gst" fill="#059669" name="Input" />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>
            </>
          ) : null}
        </TabsContent>
        <TabsContent value="breakup">
          <Card>
            <CardContent className="pt-6 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead className="text-right">IGST Out</TableHead>
                    <TableHead className="text-right">CGST Out</TableHead>
                    <TableHead className="text-right">SGST Out</TableHead>
                    <TableHead className="text-right">Net IGST</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(q.data?.breakup ?? []).map((b) => (
                    <TableRow key={b.period}>
                      <TableCell>{b.period}</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatINR(b.igst_outward)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatINR(b.cgst_outward)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatINR(b.sgst_outward)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatINR(b.net_igst)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="recon">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">System vs client</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Line</TableHead>
                    <TableHead>System</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>Diff</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <ReconRow
                    label="Output GST"
                    system={q.data?.total_output_gst ?? 0}
                    client={recon.output}
                    onClient={(v) => setRecon((r) => ({ ...r, output: v }))}
                  />
                  <ReconRow
                    label="Input GST"
                    system={q.data?.total_input_gst ?? 0}
                    client={recon.input}
                    onClient={(v) => setRecon((r) => ({ ...r, input: v }))}
                  />
                  <ReconRow
                    label="ITC"
                    system={q.data?.eligible_itc ?? 0}
                    client={recon.itc}
                    onClient={(v) => setRecon((r) => ({ ...r, itc: v }))}
                  />
                </TableBody>
              </Table>
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  if (!q.data || !client) return
                  const cols = ["Reconciliation Line", "System Computed", "Client Provided", "Variance"]
                  const rowsData = [
                    ["Output GST", formatINR(q.data.total_output_gst), formatINR(Number(recon.output || 0)), formatINR(Math.abs(q.data.total_output_gst - Number(recon.output || 0)))],
                    ["Input GST", formatINR(q.data.total_input_gst), formatINR(Number(recon.input || 0)), formatINR(Math.abs(q.data.total_input_gst - Number(recon.input || 0)))],
                    ["ITC Eligible", formatINR(q.data.eligible_itc), formatINR(Number(recon.itc || 0)), formatINR(Math.abs(q.data.eligible_itc - Number(recon.itc || 0)))],
                  ]
                  const blob = await downloadServerPdf({
                    title: "GST_Pre_Filing_Reconciliation_Report",
                    client_name: client.name,
                    financial_year: client.financial_year,
                    columns: cols,
                    rows: rowsData,
                    watermark_draft: true, // For internal review warning watermark
                  })
                  const u = URL.createObjectURL(blob)
                  const a = document.createElement("a")
                  a.href = u
                  a.download = `${client.name.replace(/\s+/g, "_")}_GST_Recon.pdf`
                  a.click()
                  URL.revokeObjectURL(u)
                  toast.success("GST pre-filing reconciliation report downloaded")
                }}
              >
                Export pre-filing recon PDF
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="itc">
          <Card>
            <CardContent className="pt-6 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Ledger</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Eligible</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries
                    .filter((e) => e.tags.includes("gst_inward") || e.tags.includes("itc_eligible"))
                    .map((e, i) => (
                      <TableRow key={i}>
                        <TableCell>{e.date}</TableCell>
                        <TableCell>{e.ledger_head}</TableCell>
                        <TableCell className="text-right font-mono">
                          {formatINR(e.debit + e.credit)}
                        </TableCell>
                        <TableCell>Yes</TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <AIChatPanel
        entries={entries ?? []}
        clientName={client?.name || ""}
      />
    </div>
  )
}

function ReconRow({
  label,
  system,
  client,
  onClient,
}: {
  label: string
  system: number
  client: string
  onClient: (v: string) => void
}) {
  const c = parseFloat(client || "0")
  const d = Math.abs(system - c)
  return (
    <TableRow>
      <TableCell>{label}</TableCell>
      <TableCell className="font-mono">{formatINR(system)}</TableCell>
      <TableCell>
        <Input value={client} onChange={(e) => onClient(e.target.value)} className="font-mono" />
      </TableCell>
      <TableCell className={d > 0 ? "font-mono text-[#DC2626]" : "font-mono"}>{formatINR(d)}</TableCell>
    </TableRow>
  )
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: "rose" | "emerald" | "slate"
}) {
  const cls =
    tone === "rose"
      ? "text-[#DC2626]"
      : tone === "emerald"
        ? "text-[#059669]"
        : "text-slate-800"
  return (
    <Card className="border-[#E2E8F0]">
      <CardHeader className="py-3">
        <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground truncate">{label}</CardTitle>
      </CardHeader>
      <CardContent className="py-2">
        <p className={`text-xl sm:text-2xl font-bold font-mono tabular-nums truncate ${cls}`} title={formatINR(value)}>
          {formatINR(value)}
        </p>
      </CardContent>
    </Card>
  )
}
