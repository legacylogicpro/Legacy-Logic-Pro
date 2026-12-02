"use client"

import { Check, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

const stages = [
  "Uploading files…",
  "Running OCR…",
  "Extracting data…",
  "Validating & cleaning…",
  "Generating reports…",
] as const

export function ProcessingProgress({
  stageIndex,
  ocrPercent,
  entryCount,
}: {
  stageIndex: number
  ocrPercent: number
  entryCount: number
}) {
  return (
    <ol className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-4" aria-live="polite">
      {stages.map((label, i) => {
        const done = i < stageIndex
        const current = i === stageIndex
        return (
          <li key={label} className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex h-6 w-6 items-center justify-center rounded-full border text-xs",
                done && "border-emerald-500 bg-emerald-50 text-emerald-700",
                current && "border-indigo-500 bg-indigo-50 text-indigo-700 animate-pulse",
                !done && !current && "border-slate-200 text-slate-400"
              )}
              aria-hidden
            >
              {done ? <Check className="h-3.5 w-3.5" /> : current ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : i + 1}
            </span>
            <div className="flex-1">
              <p className="text-sm font-medium text-[#0F172A]">{label}</p>
              {i === 1 && current && (
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-indigo-500 transition-all"
                    style={{ width: `${ocrPercent}%` }}
                  />
                </div>
              )}
              {i === 2 && current && (
                <p className="mt-1 text-xs text-[#64748B]">Entries parsed: {entryCount}</p>
              )}
              {i === 3 && current && (
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full w-2/3 animate-pulse bg-amber-400" />
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
