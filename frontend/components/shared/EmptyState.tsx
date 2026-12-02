import Link from "next/link"
import { LucideIcon, Upload, FileQuestion } from "lucide-react"
import { Button } from "@/components/ui/button"

interface EmptyStateProps {
  title: string
  description?: string
  icon?: LucideIcon
  actionLabel?: string
  actionHref?: string
  onAction?: () => void
}

export function EmptyState({
  title,
  description,
  icon: Icon = FileQuestion,
  actionLabel,
  actionHref,
  onAction,
}: EmptyStateProps) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-white py-12 px-4 text-center shadow-xs"
      role="status"
    >
      <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-full bg-[#F3F4F6]">
        <Icon className="h-6 w-6 text-[#9CA3AF]" aria-hidden />
      </div>
      <p className="text-[15px] font-semibold text-[#374151]">{title}</p>
      {description ? (
        <p className="mt-1 max-w-md text-[13px] text-[#6B7280]">{description}</p>
      ) : null}
      {actionLabel && actionHref && (
        <Button
          asChild
          variant="outline"
          className="mt-4 inline-flex items-center justify-center gap-2 h-9 rounded-md border border-[#4F46E5] bg-white px-4 text-sm font-medium text-[#4F46E5] hover:bg-[#EEF2FF] hover:text-[#4338CA]"
        >
          <Link href={actionHref} className="inline-flex items-center justify-center gap-2">
            <Upload className="h-4 w-4 shrink-0" />
            <span>{actionLabel}</span>
          </Link>
        </Button>
      )}
      {actionLabel && onAction && !actionHref && (
        <Button
          onClick={onAction}
          variant="outline"
          className="mt-4 inline-flex items-center justify-center gap-2 h-9 rounded-md border border-[#4F46E5] bg-white px-4 text-sm font-medium text-[#4F46E5] hover:bg-[#EEF2FF] hover:text-[#4338CA]"
        >
          <Upload className="h-4 w-4 shrink-0" />
          <span>{actionLabel}</span>
        </Button>
      )}
    </div>
  )
}
