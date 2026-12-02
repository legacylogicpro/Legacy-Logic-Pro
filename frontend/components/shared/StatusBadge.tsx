import { cn } from "@/lib/utils"

export type StatusBadgeVariant = "success" | "warning" | "danger" | "neutral" | "info"

interface StatusBadgeProps {
  variant: StatusBadgeVariant
  children: React.ReactNode
  icon?: React.ReactNode
  className?: string
}

const variantStyles: Record<StatusBadgeVariant, string> = {
  success: "text-[#059669] border-[#059669]/30 bg-[#059669]/5",
  warning: "text-[#D97706] border-[#D97706]/30 bg-[#D97706]/5",
  danger: "text-[#DC2626] border-[#DC2626]/30 bg-[#DC2626]/5",
  info: "text-[#4F46E5] border-[#4F46E5]/30 bg-[#4F46E5]/5",
  neutral: "text-[#6B7280] border-[#D1D5DB] bg-[#F9FAFB]",
}

export function StatusBadge({
  variant,
  children,
  icon,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-tight",
        variantStyles[variant],
        className
      )}
    >
      {icon}
      <span>{children}</span>
    </span>
  )
}
