"use client"

import { createContext, useContext, useMemo, useState } from "react"
import type { ClientRow } from "@/types"

type Ctx = {
  client: ClientRow | null
  setClient: (c: ClientRow | null) => void
}

const SelectedClientContext = createContext<Ctx | null>(null)

export function SelectedClientProvider({ children }: { children: React.ReactNode }) {
  const [client, setClient] = useState<ClientRow | null>(null)
  const value = useMemo(() => ({ client, setClient }), [client])
  return (
    <SelectedClientContext.Provider value={value}>{children}</SelectedClientContext.Provider>
  )
}

export function useSelectedClient() {
  const ctx = useContext(SelectedClientContext)
  if (!ctx) throw new Error("useSelectedClient must be used within SelectedClientProvider")
  return ctx
}
