"use client"

import { useCallback } from "react"
import { useDropzone } from "react-dropzone"
import { UploadCloud } from "lucide-react"
import { cn } from "@/lib/utils"

const ACCEPT = {
  "application/pdf": [".pdf"],
  "image/*": [".png", ".jpg", ".jpeg"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "application/vnd.ms-excel": [".xls"],
  "text/csv": [".csv"],
  "application/zip": [".zip"],
}

export function UploadZone({
  onFiles,
  disabled,
}: {
  onFiles: (files: File[]) => void
  disabled?: boolean
}) {
  const onDrop = useCallback(
    (accepted: File[]) => {
      onFiles(accepted.slice(0, 20))
    },
    [onFiles]
  )

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    maxFiles: 20,
    maxSize: 50 * 1024 * 1024,
    disabled,
    accept: ACCEPT,
  })

  return (
    <div
      {...getRootProps()}
      className={cn(
        "flex min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-all duration-150",
        isDragActive
          ? "border-[#6366F1] bg-[#EEF2FF]"
          : "border-[#D1D5DB] bg-[#F9FAFB] hover:border-[#6366F1] hover:bg-[#EEF2FF]/60",
        disabled && "pointer-events-none opacity-50"
      )}
      aria-label="Drop files to upload"
    >
      <input {...getInputProps()} />
      <div className="flex flex-row items-center justify-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-[#E5E7EB] shadow-xs">
          <UploadCloud className="h-5 w-5 text-[#6366F1]" />
        </div>
        <div className="text-left">
          <p className="text-[15px] font-semibold text-[#111827]">
            {isDragActive ? "Drop files now" : "Drag & drop accounting files here"}
          </p>
          <p className="text-xs text-[#6B7280]">
            PDF bank statements, Excel ledgers, CSV, ZIP, image invoices (max 50MB each, up to 20 files)
          </p>
        </div>
      </div>
    </div>
  )
}
