"use client"

import { createContext, useContext, useMemo, useState } from "react"
import type { Entry } from "@/types"

type Ctx = {
  entries: Entry[]
  setEntries: (e: Entry[]) => void
  rawHeads: string[]
  setRawHeads: (h: string[]) => void
  useAi: boolean
  setUseAi: (u: boolean) => void
}

const ProcessedEntriesContext = createContext<Ctx | null>(null)

export function ProcessedEntriesProvider({ children }: { children: React.ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [rawHeads, setRawHeads] = useState<string[]>([])
  const [useAi, setUseAi] = useState<boolean>(false)
  const value = useMemo(
    () => ({ entries, setEntries, rawHeads, setRawHeads, useAi, setUseAi }),
    [entries, rawHeads, useAi]
  )
  return (
    <ProcessedEntriesContext.Provider value={value}>
      {children}
    </ProcessedEntriesContext.Provider>
  )
}

export function useProcessedEntries() {
  const ctx = useContext(ProcessedEntriesContext)
  if (!ctx) throw new Error("useProcessedEntries must be used within ProcessedEntriesProvider")
  return ctx
}
