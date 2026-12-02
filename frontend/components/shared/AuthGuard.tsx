"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter()

  useEffect(() => {
    const sb = createBrowserSupabaseClient()
    sb.auth.getSession().then(({ data: { session } }) => {
      if (!session) router.replace("/sign-in")
    })
    const { data: { subscription } } = sb.auth.onAuthStateChange((event, session) => {
      if (!session) router.replace("/sign-in")
    })
    return () => subscription.unsubscribe()
  }, [router])

  return <>{children}</>
}