"use client"

import { Download } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export function ExportMenu({
  onExcel,
  onPdf,
  onJson,
  onTallyXml,
}: {
  onExcel?: () => void
  onPdf?: () => void
  onJson?: () => void
  onTallyXml?: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-xs font-medium text-[#4B5563] hover:text-[#111827] border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]")}
        aria-label="Export"
      >
        <Download className="mr-1.5 h-3.5 w-3.5" />
        Export
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40 text-xs">
        {onExcel ? (
          <DropdownMenuItem onClick={onExcel} className="cursor-pointer">Excel (.xlsx)</DropdownMenuItem>
        ) : null}
        {onPdf ? (
          <DropdownMenuItem onClick={onPdf} className="cursor-pointer">PDF Report</DropdownMenuItem>
        ) : null}
        {onTallyXml ? (
          <DropdownMenuItem onClick={onTallyXml} className="cursor-pointer">Tally XML (.xml)</DropdownMenuItem>
        ) : null}
        {onJson ? (
          <DropdownMenuItem onClick={onJson} className="cursor-pointer">JSON Data</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
