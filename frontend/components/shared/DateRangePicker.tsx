"use client"

import { format } from "date-fns"
import { CalendarIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

export function DateRangePicker({
  from,
  to,
  onFromChange,
  onToChange,
}: {
  from: Date | undefined
  to: Date | undefined
  onFromChange: (d: Date | undefined) => void
  onToChange: (d: Date | undefined) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Popover>
        <PopoverTrigger
          className={cn(
            buttonVariants({ variant: "outline" }),
            "justify-start text-left font-normal",
            !from && "text-muted-foreground"
          )}
          aria-label="From date"
        >
          <CalendarIcon className="mr-2 h-4 w-4" />
          {from ? format(from, "dd MMM yyyy") : "From"}
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar mode="single" selected={from} onSelect={onFromChange} />
        </PopoverContent>
      </Popover>
      <Popover>
        <PopoverTrigger
          className={cn(
            buttonVariants({ variant: "outline" }),
            "justify-start text-left font-normal",
            !to && "text-muted-foreground"
          )}
          aria-label="To date"
        >
          <CalendarIcon className="mr-2 h-4 w-4" />
          {to ? format(to, "dd MMM yyyy") : "To"}
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar mode="single" selected={to} onSelect={onToChange} />
        </PopoverContent>
      </Popover>
    </div>
  )
}
