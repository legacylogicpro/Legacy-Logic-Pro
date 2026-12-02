"use client"

import { useMemo, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useSelectedClient } from "@/context/selected-client"
import { useProcessedEntries } from "@/context/processed-entries"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { STANDARD_GL_HEADS } from "@/lib/standard-gl"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { EmptyState } from "@/components/shared/EmptyState"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useWorkspace } from "@/context/workspace-context"
import { applyMappingsToEntries } from "@/lib/categorize-client"

export default function LedgerMapPage() {
  const { client } = useSelectedClient()
  const { role: currentUserRole } = useWorkspace()
  const { entries, setEntries, rawHeads } = useProcessedEntries()
  const [selectedRaw, setSelectedRaw] = useState<string | null>(null)
  const [glHead, setGlHead] = useState("")
  const [glCode, setGlCode] = useState("")
  const [voucherType, setVoucherType] = useState("")
  const [tags, setTags] = useState<string[]>([])
  const [templateName, setTemplateName] = useState("FY Mapping")
  const [mappings, setMappings] = useState<Record<string, Record<string, string>>>({})

  const qc = useQueryClient()

  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const e of entries) {
      const h = e.ledger_head ?? ""
      if (!h) continue
      c[h] = (c[h] ?? 0) + 1
    }
    return c
  }, [entries])

  const heads = rawHeads.length
    ? rawHeads
    : Object.keys(counts).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0))

  const saveMapping = () => {
    if (!selectedRaw || !glHead) {
      toast.error("Select raw head and GL head")
      return
    }
    setMappings((m) => ({
      ...m,
      [selectedRaw]: {
        gl_head: glHead,
        gl_code: glCode,
        voucher_type: voucherType,
        tags: tags.join(","),
      },
    }))
    toast.success("Mapping staged")
  }

  const saveTemplate = useMutation({
    mutationFn: async () => {
      if (!client) throw new Error("No client")
      const supabase = createBrowserSupabaseClient()
      const flat: Record<string, string | Record<string, string>> = {}
      for (const [k, v] of Object.entries(mappings)) {
        flat[k] = v
      }
      const { error } = await supabase.from("ledger_templates").insert({
        client_id: client.id,
        name: templateName,
        mappings: flat,
        is_default: false,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ledger-templates", client?.id] })
      toast.success("Template saved")
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const importCsv = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result ?? "")
      const lines = text.split(/\r?\n/).filter(Boolean)
      const next = { ...mappings }
      for (let i = 1; i < lines.length; i++) {
        const [raw, gh, gc] = lines[i].split(",").map((s) => s.trim())
        if (raw)
          next[raw] = { gl_head: gh, gl_code: gc, voucher_type: "", tags: "" }
      }
      setMappings(next)
      toast.success("Imported CSV mappings")
    }
    reader.readAsText(file)
  }

  const applyToData = () => {
    const next = applyMappingsToEntries(entries, mappings)
    setEntries(next)
    toast.success("Applied mappings to in-memory data")
  }

  if (!client) return <EmptyState title="Select a client" />

  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <div className="xl:col-span-2 space-y-3">
        <h1 className="text-2xl font-bold">Ledger Mapping</h1>
        <p className="text-sm text-muted-foreground">Map raw heads from the last run to standard GL.</p>
        <div className="max-h-[420px] space-y-1 overflow-y-auto rounded-md border bg-white p-2">
          {heads.length === 0 ? (
            <p className="text-sm text-muted-foreground p-4">Process files to detect raw heads.</p>
          ) : (
            heads.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => {
                  setSelectedRaw(h)
                  const m = mappings[h]
                  if (m) {
                    setGlHead(m.gl_head)
                    setGlCode(m.gl_code)
                    setVoucherType(m.voucher_type)
                    setTags(m.tags ? m.tags.split(",").filter(Boolean) : [])
                  }
                }}
                className={`flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm hover:bg-muted ${
                  selectedRaw === h ? "bg-indigo-50" : ""
                }`}
              >
                <span className="truncate">{h}</span>
                <Badge variant="secondary">{counts[h] ?? 0}</Badge>
              </button>
            ))
          )}
        </div>
      </div>
      <div className="xl:col-span-3 space-y-4 rounded-xl border bg-white p-4">
        <div>
          <Label>Raw head</Label>
          <p className="mt-1 text-sm font-medium">{selectedRaw ?? "—"}</p>
        </div>
        <div>
          <Label htmlFor="gl">Map to GL head</Label>
          <Input
            id="gl"
            list="gl-list"
            value={glHead}
            disabled={currentUserRole === "junior_associate"}
            onChange={(e) => setGlHead(e.target.value)}
            className="mt-1"
          />
          <datalist id="gl-list">
            {STANDARD_GL_HEADS.map((g) => (
              <option key={g.code} value={g.head}>
                {g.code}
              </option>
            ))}
          </datalist>
        </div>
        <div>
          <Label htmlFor="code">GL code</Label>
          <Input
            id="code"
            value={glCode}
            disabled={currentUserRole === "junior_associate"}
            onChange={(e) => setGlCode(e.target.value)}
            className="mt-1"
          />
        </div>
        <div>
          <Label>Voucher type</Label>
          <Select 
            value={voucherType} 
            disabled={currentUserRole === "junior_associate"}
            onValueChange={(v) => setVoucherType(v ?? "")}
          >
            <SelectTrigger className="mt-1">
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              {["sales", "purchase", "journal", "bank", "cash", "gst"].map((v) => (
                <SelectItem key={v} value={v}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Tags</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {["gst_outward", "gst_inward", "itc_eligible", "tds", "bank", "cash"].map((t) => (
              <Button
                key={t}
                type="button"
                size="sm"
                disabled={currentUserRole === "junior_associate"}
                variant={tags.includes(t) ? "default" : "outline"}
                onClick={() => {
                  setTags((x) => {
                    let next = x.includes(t) ? x.filter((y) => y !== t) : [...x, t];
                    // Enforce mutual exclusions
                    if (t === "cash" && next.includes("cash")) next = next.filter((y) => y !== "bank");
                    if (t === "bank" && next.includes("bank")) next = next.filter((y) => y !== "cash");
                    if (t === "gst_outward" && next.includes("gst_outward")) next = next.filter((y) => y !== "gst_inward");
                    if (t === "gst_inward" && next.includes("gst_inward")) next = next.filter((y) => y !== "gst_outward");
                    return next;
                  });
                }}
              >
                {t}
              </Button>
            ))}
          </div>
        </div>
        <Button 
          type="button" 
          disabled={currentUserRole === "junior_associate" || !selectedRaw} 
          onClick={saveMapping}
        >
          Save mapping
        </Button>
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Input
            placeholder="Template name"
            value={templateName}
            disabled={currentUserRole === "junior_associate"}
            onChange={(e) => setTemplateName(e.target.value)}
            className="max-w-xs"
          />
          <Button 
            type="button" 
            variant="secondary" 
            disabled={currentUserRole === "junior_associate"}
            onClick={() => saveTemplate.mutate()}
          >
            Save as template
          </Button>
          <Button 
            type="button" 
            variant="outline" 
            disabled={currentUserRole === "junior_associate"}
            onClick={applyToData}
          >
            Apply to existing data
          </Button>
          {currentUserRole !== "junior_associate" && (
            <label className="inline-flex cursor-pointer items-center text-sm text-indigo-600">
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) importCsv(f)
                }}
              />
              Import CSV
            </label>
          )}
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Raw</TableHead>
              <TableHead>GL</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Type</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Object.entries(mappings).map(([k, v]) => (
              <TableRow key={k}>
                <TableCell className="max-w-[140px] truncate">{k}</TableCell>
                <TableCell>{v.gl_head}</TableCell>
                <TableCell className="font-mono">{v.gl_code}</TableCell>
                <TableCell>{v.voucher_type}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
