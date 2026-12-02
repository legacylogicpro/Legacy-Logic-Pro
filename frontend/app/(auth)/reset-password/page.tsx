"use client"

import { useState, useEffect, Suspense } from "react"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] text-[#6B7280]">Verifying...</div>}>
      <ResetPasswordInner />
    </Suspense>
  )
}

function ResetPasswordInner() {
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [verifying, setVerifying] = useState(true)
  const router = useRouter()
  const searchParams = useSearchParams()
  const code = searchParams.get("code")

  useEffect(() => {
    async function exchangeCode() {
      const supabase = createBrowserSupabaseClient()
      if (code) {
        // Exchange URL code for an active Auth Session
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (error) {
          toast.error(error.message || "Invalid or expired reset link")
        }
      }
      setVerifying(false)
    }
    exchangeCode()
  }, [code])

  async function handleReset(e: React.FormEvent) {
    e.preventDefault()
    if (!password.trim()) return

    setLoading(true)
    try {
      const supabase = createBrowserSupabaseClient()
      
      // Now session is active, update user password directly
      const { error } = await supabase.auth.updateUser({
        password: password.trim(),
      })

      if (error) throw error

      toast.success("Password updated successfully! Redirecting to sign in...")
      setTimeout(() => {
        router.push("/sign-in")
      }, 1500)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to reset password"
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  if (verifying) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] text-[#6B7280]">
        <p className="text-sm">Verifying reset token...</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-4">
      <div className="w-full max-w-[400px] rounded-xl border border-[#E5E7EB] bg-white p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-2.5 flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded bg-[#6366F1] text-[11px] font-bold text-white tracking-wide">
              LLP
            </div>
            <span className="font-serif text-[20px] font-bold text-[#111827]">
              Legacy Logic Pro
            </span>
          </div>
          <h1 className="text-base font-semibold text-[#111827]">Set New Password</h1>
          <p className="mt-1 text-xs text-[#6B7280]">
            Enter a new password for your Legacy Logic Pro account.
          </p>
        </div>

        <form onSubmit={handleReset} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151]">
              New Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="h-9 w-full rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] outline-none transition-colors focus:border-[#6366F1] focus:ring-1 focus:ring-[#6366F1]"
              required
              minLength={6}
            />
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="h-9 w-full bg-[#4F46E5] text-white hover:bg-[#4338CA] transition-colors"
          >
            {loading ? "Updating..." : "Update Password"}
          </Button>
        </form>
      </div>
    </div>
  )
}
