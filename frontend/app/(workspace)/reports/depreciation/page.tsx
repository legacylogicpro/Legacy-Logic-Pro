"use client"

import { AIChatPanel } from "@/components/shared/AIChatPanel"
import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { useWorkspace } from "@/context/workspace-context"
import { addFixedAsset, computeDepreciation, downloadServerPdf, getFixedAssets } from "@/lib/api"
import { formatINR } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ExportMenu } from "@/components/shared/ExportMenu"
import { exportEntriesExcel } from "@/lib/exporters"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { EmptyState } from "@/components/shared/EmptyState"
import { Plus, Calculator } from "lucide-react"
import { toast } from "sonner"
import type { FixedAssetRow } from "@/types"

const IT_ACT_BLOCK_PRESETS: { category: string; rate: number }[] = [
  { category: "Plant & Machinery", rate: 15.0 },
  { category: "Buildings (General)", rate: 10.0 },
  { category: "Computers & Software", rate: 40.0 },
  { category: "Furniture & Fittings", rate: 10.0 },
  { category: "Motor Vehicles", rate: 15.0 },
  { category: "Intangible Assets", rate: 25.0 },
]

export default function DepreciationPage() {
  return (
    <ReportErrorBoundary>
      <DepreciationInner />
    </ReportErrorBoundary>
  )
}

function DepreciationInner() {
  const { workspace } = useWorkspace()
  const { client } = useSelectedClient()
  const { entries } = useProcessedEntries()
  const queryClient = useQueryClient()

  // Form states for adding fixed asset
  const [assetName, setAssetName] = useState("")
  const [category, setCategory] = useState("Plant & Machinery")
  const [purchaseDate, setPurchaseDate] = useState("")
  const [purchaseValue, setPurchaseValue] = useState("")
  const [blockRate, setBlockRate] = useState("15")
  const [showAddForm, setShowAddForm] = useState(false)

  // Fetch client fixed assets
  const assetsQuery = useQuery({
    queryKey: ["fixed-assets", client?.id, workspace?.id],
    queryFn: () => getFixedAssets(client!.id, workspace?.id),
    enabled: !!client?.id,
  })

  const assets = assetsQuery.data?.assets ?? []

  // Compute Depreciation schedule
  const depQuery = useQuery({
    queryKey: ["dep-schedule", assets, client?.financial_year],
    queryFn: () => computeDepreciation(assets, client?.financial_year ?? undefined),
    enabled: true,
  })

  // Add Asset Mutation
  const addAssetMutation = useMutation({
    mutationFn: (newAsset: Partial<FixedAssetRow>) =>
      addFixedAsset(client!.id, newAsset, workspace?.id),
    onSuccess: () => {
      toast.success("Fixed asset added successfully")
      queryClient.invalidateQueries({ queryKey: ["fixed-assets", client?.id] })
      setAssetName("")
      setPurchaseDate("")
      setPurchaseValue("")
      setShowAddForm(false)
    },
    onError: (err) => {
      toast.error(`Failed to add asset: ${String(err)}`)
    },
  })

  const handleCategoryChange = (val: string) => {
    setCategory(val)
    const preset = IT_ACT_BLOCK_PRESETS.find((p) => p.category === val)
    if (preset) {
      setBlockRate(String(preset.rate))
    }
  }

  const handleAddAssetSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!client) return
    if (!assetName || !purchaseDate || !purchaseValue) {
      toast.error("Please fill in asset name, purchase date, and value")
      return
    }

    addAssetMutation.mutate({
      client_id: client.id,
      asset_name: assetName,
      asset_category: category,
      purchase_date: purchaseDate,
      purchase_value: parseFloat(purchaseValue),
      block_rate: parseFloat(blockRate),
      accumulated_depreciation: 0,
    })
  }

  const exportExcel = () => {
    if (!client || !depQuery.data) return
    exportEntriesExcel(client.name, "depreciation_schedule", entries, {
      total_depreciation: depQuery.data.total_depreciation,
      total_assets: assets.length,
      financial_year: depQuery.data.financial_year,
    })
  }

  const exportPdf = async () => {
    if (!client || !depQuery.data) return
    const cols = [
      "Asset Name",
      "Block Category",
      "Purchase Date",
      "Opening WDV",
      "Additions",
      "Rate %",
      "Depreciation (₹)",
      "Closing WDV",
    ]
    const dataRows = depQuery.data.assets.map((r) => [
      r.asset_name,
      r.asset_category,
      r.purchase_date,
      r.opening_wdv,
      r.additions,
      `${r.rate_applied}%`,
      r.depreciation_amount,
      r.closing_wdv,
    ])

    const blob = await downloadServerPdf({
      title: `Depreciation Schedule (${depQuery.data.financial_year})`,
      client_name: client.name,
      financial_year: client.financial_year,
      columns: cols,
      rows: dataRows,
      totals_row: ["Total Depreciation", "", "", "", "", "", depQuery.data.total_depreciation, ""],
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${client.name.replace(/\s+/g, "_")}_Depreciation.pdf`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("PDF downloaded")
  }

  if (!client) {
    return <EmptyState title="Select a client" description="Use the top bar client selector." />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-[20px] font-bold text-[#111827]">Depreciation Schedule</h1>
          <p className="text-xs text-[#6B7280]">Income Tax Act WDV Method — {client.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => setShowAddForm(!showAddForm)}
            className="gap-2"
          >
            <Plus className="h-4 w-4" /> Add Fixed Asset
          </Button>
          <ExportMenu onExcel={exportExcel} onPdf={() => exportPdf().catch((e) => toast.error(String(e)))} />
        </div>
      </div>

      {/* Add Asset Form Modal/Card */}
      {showAddForm && (
        <Card className="border-indigo-200 bg-indigo-50/30">
          <CardHeader>
            <CardTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Calculator className="h-5 w-5 text-[#4F46E5]" /> Add New Fixed Asset
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddAssetSubmit} className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="aname">Asset Name</Label>
                <Input
                  id="aname"
                  placeholder="e.g. Dell Latitude Laptops"
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="acat">Block Category (IT Act)</Label>
                <Select value={category} onValueChange={handleCategoryChange}>
                  <SelectTrigger id="acat">
                    <SelectValue placeholder="Select block" />
                  </SelectTrigger>
                  <SelectContent>
                    {IT_ACT_BLOCK_PRESETS.map((p) => (
                      <SelectItem key={p.category} value={p.category}>
                        {p.category} ({p.rate}%)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="pdate">Purchase Date</Label>
                <Input
                  id="pdate"
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="pval">Purchase Cost (₹)</Label>
                <Input
                  id="pval"
                  type="number"
                  step="0.01"
                  placeholder="150000"
                  value={purchaseValue}
                  onChange={(e) => setPurchaseValue(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="brate">WDV Block Rate (%)</Label>
                <Input
                  id="brate"
                  type="number"
                  step="0.1"
                  value={blockRate}
                  onChange={(e) => setBlockRate(e.target.value)}
                  required
                />
              </div>

              <div className="md:col-span-3 flex items-center justify-end gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowAddForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={addAssetMutation.isPending} className="bg-indigo-600 text-white">
                  {addAssetMutation.isPending ? "Adding..." : "Save Asset"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Block Summaries Cards */}
      {depQuery.data?.blocks.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {depQuery.data.blocks.map((block) => (
            <Card key={block.category} className="border-[#E2E8F0]">
              <CardHeader className="py-3 bg-slate-50">
                <CardTitle className="text-xs font-bold text-slate-700 flex justify-between items-center">
                  <span>{block.category}</span>
                  <span className="font-mono text-[#4F46E5] bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                    {block.block_rate}% WDV
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="py-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Opening WDV:</span>
                  <span className="font-mono font-medium">{formatINR(block.opening_wdv)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Additions:</span>
                  <span className="font-mono font-medium">{formatINR(block.additions)}</span>
                </div>
                <div className="flex justify-between text-[#DC2626] font-semibold">
                  <span>Depreciation:</span>
                  <span className="font-mono">{formatINR(block.depreciation)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t text-slate-900 font-bold">
                  <span>Closing WDV:</span>
                  <span className="font-mono">{formatINR(block.closing_wdv)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {/* Main Asset Depreciation Table */}
      <Card className="border-[#E2E8F0]">
        <CardHeader>
          <CardTitle className="text-base font-semibold flex justify-between items-center">
            <span>Asset-wise Depreciation Schedule</span>
            <span className="text-xs font-normal text-slate-500 font-mono">
              Total Depreciation: <strong className="text-[#DC2626] font-bold">{formatINR(depQuery.data?.total_depreciation ?? 0)}</strong>
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {!depQuery.data?.assets.length ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No fixed assets registered for {client.name}. Click <strong>Add Fixed Asset</strong> above to start.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 text-xs">
                  <TableHead>Asset Name</TableHead>
                  <TableHead>Block Category</TableHead>
                  <TableHead>Purchase Date</TableHead>
                  <TableHead className="text-right font-mono">Opening WDV</TableHead>
                  <TableHead className="text-right font-mono">Additions</TableHead>
                  <TableHead className="text-center font-mono">Rate</TableHead>
                  <TableHead className="text-right font-mono text-[#DC2626]">Depreciation</TableHead>
                  <TableHead className="text-right font-mono font-bold">Closing WDV</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {depQuery.data.assets.map((r, i) => (
                  <TableRow key={r.asset_id || i} className="text-xs hover:bg-slate-50">
                    <TableCell className="font-medium text-slate-900">{r.asset_name}</TableCell>
                    <TableCell className="text-slate-600">{r.asset_category}</TableCell>
                    <TableCell className="text-slate-500 font-mono">{r.purchase_date}</TableCell>
                    <TableCell className="text-right font-mono">{formatINR(r.opening_wdv)}</TableCell>
                    <TableCell className="text-right font-mono">{formatINR(r.additions)}</TableCell>
                    <TableCell className="text-center font-mono">
                      <span
                        className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium"
                        title={r.days_used < 180 ? "<180 days used in purchase year (Half rate)" : "Full rate"}
                      >
                        {r.rate_applied}%
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-[#DC2626] font-semibold">
                      {formatINR(r.depreciation_amount)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-slate-900">
                      {formatINR(r.closing_wdv)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-[#0F1729] text-white font-bold text-xs">
                  <TableCell colSpan={3}>Totals</TableCell>
                  <TableCell className="text-right font-mono">
                    {formatINR(depQuery.data.assets.reduce((sum, x) => sum + x.opening_wdv, 0))}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {formatINR(depQuery.data.assets.reduce((sum, x) => sum + x.additions, 0))}
                  </TableCell>
                  <TableCell className="text-center">—</TableCell>
                  <TableCell className="text-right font-mono text-rose-400">
                    {formatINR(depQuery.data.total_depreciation)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-emerald-400">
                    {formatINR(depQuery.data.assets.reduce((sum, x) => sum + x.closing_wdv, 0))}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <AIChatPanel entries={entries ?? []} clientName={client?.name || ""} />
    </div>
  )
}
