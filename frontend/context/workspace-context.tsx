"use client"

import { createContext, useContext, useEffect, useState, useMemo, useCallback } from "react"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"
import type { WorkspaceRow, WorkspaceMemberRow, UserRole } from "@/types"

interface WorkspaceContextType {
  workspace: WorkspaceRow | null
  role: UserRole
  members: WorkspaceMemberRow[]
  activeSeatsCount: number
  seatLimit: number
  isLoading: boolean
  refetchWorkspace: () => Promise<void>
}

const WorkspaceContext = createContext<WorkspaceContextType | null>(null)

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const [workspace, setWorkspace] = useState<WorkspaceRow | null>(null)
  const [role, setRole] = useState<UserRole>("firm_owner_admin")
  const [members, setMembers] = useState<WorkspaceMemberRow[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const loadWorkspace = useCallback(async () => {
    if (!user) {
      setWorkspace(null)
      setMembers([])
      setIsLoading(false)
      return
    }

    try {
      const sb = createBrowserSupabaseClient()
      
      // 1. Get user's active membership
      const { data: memberData, error: memberErr } = await sb
        .from("workspace_members")
        .select("*, workspaces(*)")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .limit(1)
        .single()

      if (memberErr || !memberData) {
        // Fallback: Create default workspace if none found
        const { data: newWs } = await sb
          .from("workspaces")
          .insert({
            name: `${user.email?.split("@")[0] || "My"}'s Firm`,
            plan: "starter",
            seat_limit: 3,
            created_by: user.id,
          })
          .select()
          .single()

        if (newWs) {
          await sb.from("workspace_members").insert({
            workspace_id: newWs.id,
            user_id: user.id,
            role: "firm_owner_admin",
            is_active: true,
          })
          setWorkspace(newWs)
          setRole("firm_owner_admin")
          if (typeof window !== "undefined" && newWs?.id) {
            localStorage.setItem("llp_active_workspace_id", newWs.id)
          }
        }
      } else {
        const ws = (memberData.workspaces as unknown) as WorkspaceRow
        const uRole = (memberData.role as UserRole) || "firm_owner_admin"
        setWorkspace(ws)
        setRole(uRole)
        if (typeof window !== "undefined" && ws?.id) {
          localStorage.setItem("llp_active_workspace_id", ws.id)
        }

        // 2. Fetch all members in this workspace
        if (ws?.id) {
          const { data: allMembers } = await sb
            .from("workspace_members")
            .select("*")
            .eq("workspace_id", ws.id)
            .order("joined_at", { ascending: true })

          setMembers((allMembers ?? []) as WorkspaceMemberRow[])
        }
      }
    } catch (e) {
      console.error("Workspace context load error:", e)
    } finally {
      setIsLoading(false)
    }
  }, [user])

  useEffect(() => {
    loadWorkspace()
  }, [loadWorkspace])

  const activeSeatsCount = useMemo(
    () => members.filter((m) => m.is_active).length,
    [members]
  )
  const seatLimit = workspace?.seat_limit ?? 3

  const value = useMemo(
    () => ({
      workspace,
      role,
      members,
      activeSeatsCount,
      seatLimit,
      isLoading,
      refetchWorkspace: loadWorkspace,
    }),
    [workspace, role, members, activeSeatsCount, seatLimit, isLoading, loadWorkspace]
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error("useWorkspace must be used within WorkspaceProvider")
  return ctx
}
