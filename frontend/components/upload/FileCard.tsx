"use client"

import { FileText, X } from "lucide-react"

export function FileCard({
  file,
  onRemove,
}: {
  file: File
  onRemove: () => void
}) {
  const mb = (file.size / (1024 * 1024)).toFixed(2)
  const ext = file.name.split(".").pop()?.toUpperCase() || "FILE"

  return (
    <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 shadow-xs transition-colors hover:border-[#D1D5DB]">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#EEF2FF] text-[#4F46E5]">
          <FileText className="h-4 w-4" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[#111827]">{file.name}</p>
          <div className="flex items-center gap-2 text-[11px] text-[#6B7280]">
            <span>{mb} MB</span>
            <span>•</span>
            <span className="rounded bg-[#F3F4F6] px-1.5 py-0.2 text-[10px] font-medium text-[#4B5563]">
              {ext}
            </span>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
        className="rounded p-1 text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#DC2626] transition-colors"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
