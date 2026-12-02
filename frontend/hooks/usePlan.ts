import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"
import { getPlanLimits } from "@/lib/plans"

export function usePlan() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const sb = createBrowserSupabaseClient()

  const { data: profile, isLoading } = useQuery({
    queryKey: ["user_profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await sb
        .from("user_profiles")
        .select("*")
        .eq("id", user!.id)
        .single()

      if (error) {
        // Auto-create profile if missing
        const currentMonth = new Date().toISOString().slice(0, 7)
        const { data: newProfile } = await sb
          .from("user_profiles")
          .upsert(
            { id: user!.id, plan: "starter", uploads_used_this_month: 0, uploads_reset_month: currentMonth },
            { onConflict: "id", ignoreDuplicates: true }
          )
          .select()
          .single()
        return newProfile
      }

      const currentMonth = new Date().toISOString().slice(0, 7)
      if (data && data.uploads_reset_month !== currentMonth) {
        try {
          const { data: updated } = await sb
            .from("user_profiles")
            .update({
              uploads_used_this_month: 0,
              uploads_reset_month: currentMonth,
              updated_at: new Date().toISOString(),
            })
            .eq("id", user!.id)
            .select()
            .single()
          if (updated) return updated
        } catch {
          // Ignore if column doesn't exist yet before migration
        }
      }
      return data
    },
  })

  const { data: auditUsageCount } = useQuery({
    queryKey: ["audit_usage_count", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const start = new Date()
      start.setDate(1)
      start.setHours(0, 0, 0, 0)
      const { count, error } = await sb
        .from("audit_logs")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user!.id)
        .gte("created_at", start.toISOString())
      if (error) return 0
      return count ?? 0
    },
  })

  const incrementUpload = useMutation({
    mutationFn: async (count: number = 1) => {
      if (!user) return
      const currentMonth = new Date().toISOString().slice(0, 7)
      const isCurrentMonth = profile?.uploads_reset_month === currentMonth
      const currentVal = isCurrentMonth
        ? Math.max(profile?.uploads_used_this_month ?? 0, auditUsageCount ?? 0)
        : 0
      const { error } = await sb
        .from("user_profiles")
        .update({
          uploads_used_this_month: currentVal + count,
          uploads_reset_month: currentMonth,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id)
      if (error) {
        // Fallback if uploads_reset_month column not migrated yet
        await sb
          .from("user_profiles")
          .update({
            uploads_used_this_month: currentVal + count,
            updated_at: new Date().toISOString(),
          })
          .eq("id", user.id)
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["user_profile", user?.id] })
      qc.invalidateQueries({ queryKey: ["audit_usage_count", user?.id] })
      qc.invalidateQueries({ queryKey: ["audit-badge"] })
      qc.invalidateQueries({ queryKey: ["dashboard"] })
    },
  })

  const plan = (profile?.plan ?? "starter") as string
  const limits = getPlanLimits(plan)
  const uploadsUsed = Math.max(profile?.uploads_used_this_month ?? 0, auditUsageCount ?? 0)
  const uploadsRemaining = limits.maxUploadsPerMonth === Infinity
    ? Infinity
    : Math.max(0, limits.maxUploadsPerMonth - uploadsUsed)
  const canUpload = uploadsRemaining > 0
  const uploadPercent = limits.maxUploadsPerMonth === Infinity
    ? 0
    : Math.min(100, Math.round((uploadsUsed / limits.maxUploadsPerMonth) * 100))

  return {
    profile,
    isLoading,
    plan,
    limits,
    uploadsUsed,
    uploadsRemaining,
    canUpload,
    uploadPercent,
    incrementUpload: (count?: number) => incrementUpload.mutate(count ?? 1),
    planExpiry: profile?.plan_expires_at,
  }
}