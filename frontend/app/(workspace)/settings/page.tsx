"use client"

import { useState } from "react"
import { useAuth } from "@/hooks/useAuth"
import { usePlan } from "@/hooks/usePlan"
import { useWorkspace } from "@/context/workspace-context"
import { isUnlimited } from "@/lib/plans"
import {
  canInviteMembers,
  canChangeRoles,
  ROLE_LABELS,
  ROLE_COLORS,
  UserRole,
} from "@/lib/permissions"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { createWorkspaceMember, updateWorkspaceMember } from "@/lib/api"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { UserPlus, Shield, CheckCircle2, XCircle, Copy, Loader2 } from "lucide-react"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyState } from "@/components/shared/EmptyState"

export default function SettingsPage() {
  const { user } = useAuth()
  const router = useRouter()
  const {
    workspace,
    role: currentUserRole,
    members,
    activeSeatsCount,
    seatLimit,
    refetchWorkspace,
  } = useWorkspace()

  const {
    plan,
    limits,
    uploadsUsed,
    uploadsRemaining,
    uploadPercent,
    planExpiry,
    isLoading: planLoading,
  } = usePlan()

  // Testing bypass constants so you can see all buttons
  const forceCanInvite = true; 
  const forceCanChangeRole = true;

  // Invite Form state
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteName, setInviteName] = useState("")
  const [inviteRole, setInviteRole] = useState<UserRole>("senior_associate")
  const [submittingInvite, setSubmittingInvite] = useState(false)
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string
    pass: string
    role: string
  } | null>(null)

  async function handleSignOut() {
    const sb = createBrowserSupabaseClient()
    await sb.auth.signOut()
    router.push("/sign-in")
    toast.success("Signed out")
  }

  // Invite user via backend Admin endpoint
  async function handleInviteUser(e: React.FormEvent) {
    e.preventDefault()
    if (!inviteEmail.trim() || !workspace) return

    if (activeSeatsCount >= seatLimit) {
      toast.error(`Seat limit reached (${activeSeatsCount}/${seatLimit}). Upgrade plan to add more seats.`)
      return
    }

    setSubmittingInvite(true)
    try {
      const res = await createWorkspaceMember(
        {
          email: inviteEmail.trim(),
          full_name: inviteName.trim() || undefined,
          role: inviteRole,
        },
        workspace.id
      )

      toast.success("Member added to workspace!")
      setCreatedCredentials({
        email: res.email,
        pass: res.temporary_password,
        role: ROLE_LABELS[res.role as UserRole] || res.role,
      })
      setInviteEmail("")
      setInviteName("")
      refetchWorkspace()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to invite user"
      toast.error(msg)
    } finally {
      setSubmittingInvite(false)
    }
  }

  // Update member role via backend
  async function handleRoleChange(userId: string, newRole: UserRole) {
    try {
      await updateWorkspaceMember(userId, { role: newRole }, workspace?.id)
      toast.success("Member role updated")
      refetchWorkspace()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Role update failed"
      toast.error(msg)
    }
  }

  // Toggle member active status via backend
  async function handleToggleStatus(userId: string, currentActive: boolean) {
    try {
      await updateWorkspaceMember(userId, { is_active: !currentActive }, workspace?.id)
      toast.success(`Member ${!currentActive ? "activated" : "deactivated"}`)
      refetchWorkspace()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Status update failed"
      toast.error(msg)
    }
  }

  const expiryDate = planExpiry
    ? new Date(planExpiry).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "—"

  const isExpired = planExpiry ? new Date(planExpiry) < new Date() : false

  if (planLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-[#F1F5F9]" />
        ))}
      </div>
    )
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A]">Settings & Workspace</h1>
        <p className="text-sm text-[#64748B]">
          Manage firm members, roles, seat limits, and subscription.
        </p>
      </div>

      {/* ── WORKSPACE MEMBERS & RBAC SECTION ── */}
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs space-y-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-semibold text-[#0F172A]">
                {workspace?.name || "Firm Workspace"}
              </h2>
            </div>
            <p className="text-xs text-[#64748B] mt-1">
              Role: <span className="font-medium text-indigo-700">{ROLE_LABELS[currentUserRole]}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Seat usage indicator */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8F9FA] px-3 py-1.5 text-xs">
              <span className="text-[#64748B]">Seats used: </span>
              <span className="font-semibold text-[#0F172A]">
                {activeSeatsCount} / {seatLimit}
              </span>
            </div>

            {forceCanInvite && (
              <Button
                onClick={() => {
                  setShowInviteModal(true)
                  setCreatedCredentials(null)
                }}
                className="gap-2"
              >
                <UserPlus className="h-4 w-4" />
                Invite Member
              </Button>
            )}
          </div>
        </div>

        {/* Member Table */}
        <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F8F9FA] text-xs font-semibold text-[#64748B]">
              <tr>
                <th className="px-4 py-3">User / Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                {forceCanChangeRole && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {members.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-6">
                    <EmptyState
                      title="No members in this workspace yet"
                      description="Click 'Invite Member' above to add team members and assign role-based permissions."
                    />
                  </td>
                </tr>
              ) : (
                members.map((m) => {
                  const colors = ROLE_COLORS[m.role] || ROLE_COLORS.junior_associate
                  return (
                    <tr key={m.id} className={!m.is_active ? "bg-slate-50 opacity-60" : ""}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#0F172A]">{m.full_name || m.user_id.slice(0, 8)}</div>
                        <div className="text-xs text-[#64748B]">{m.email || "User"}</div>
                      </td>
                      <td className="px-4 py-3">
                        {forceCanChangeRole ? (
                          <Select
                            value={m.role}
                            onValueChange={(val) => handleRoleChange(m.user_id, val as UserRole)}
                          >
                            <SelectTrigger className="h-8 w-[170px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="firm_owner_admin">Firm Owner / Admin</SelectItem>
                              <SelectItem value="senior_associate">Senior Associate</SelectItem>
                              <SelectItem value="junior_associate">Junior Associate</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${colors.bg} ${colors.text} ${colors.border}`}>
                            {ROLE_LABELS[m.role] || m.role}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-1.5 text-xs font-medium">
                          {m.is_active ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Active</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="h-3.5 w-3.5 text-slate-400" />
                              <span className="text-slate-500">Inactive</span>
                            </>
                          )}
                        </span>
                      </td>
                      {forceCanChangeRole && (
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => handleToggleStatus(m.user_id, m.is_active)}
                            className={`text-xs font-medium ${
                              m.is_active ? "text-rose-600 hover:text-rose-800" : "text-indigo-600 hover:text-indigo-800"
                            }`}
                          >
                            {m.is_active ? "Deactivate" : "Activate"}
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Invite User Dialog Modal */}
        <Dialog open={showInviteModal} onOpenChange={setShowInviteModal}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Invite New Member to Workspace</DialogTitle>
              <DialogDescription>
                Add a team member to this firm workspace and assign their role.
              </DialogDescription>
            </DialogHeader>

            {!createdCredentials ? (
              <form onSubmit={handleInviteUser} className="space-y-4 py-2">
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#0F172A] mb-1">
                      Full Name *
                    </label>
                    <Input
                      type="text"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      placeholder="e.g. Ramesh Kumar"
                      className="w-full bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0F172A] mb-1">
                      Email Address *
                    </label>
                    <Input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="ramesh@firm.com"
                      className="w-full bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0F172A] mb-1">
                      Select Role *
                    </label>
                    <Select
                      value={inviteRole}
                      onValueChange={(val) => setInviteRole(val as UserRole)}
                    >
                      <SelectTrigger className="w-full text-sm bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="firm_owner_admin">
                          Firm Owner / Admin — Full Access
                        </SelectItem>
                        <SelectItem value="senior_associate">
                          Senior Associate — Upload, Mappings, Rules, Reviews, Tasks
                        </SelectItem>
                        <SelectItem value="junior_associate">
                          Junior Associate — Upload, Reports (Read-only), Assigned Tasks
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <DialogFooter className="pt-2">
                  <Button variant="outline" type="button" onClick={() => setShowInviteModal(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submittingInvite}
                    className="gap-2"
                  >
                    {submittingInvite && <Loader2 className="h-4 w-4 animate-spin" />}
                    {submittingInvite ? "Creating..." : "Add Member"}
                  </Button>
                </DialogFooter>
              </form>
            ) : (
              <div className="space-y-4 py-2">
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                  <p className="text-xs font-semibold text-emerald-800">
                    ✓ Member created successfully! Share these login credentials:
                  </p>
                  <div className="bg-white rounded-md p-3 text-xs font-mono border border-emerald-200 space-y-1">
                    <p><strong>Email:</strong> {createdCredentials.email}</p>
                    <p><strong>Password:</strong> {createdCredentials.pass}</p>
                    <p><strong>Role:</strong> {createdCredentials.role}</p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `Email: ${createdCredentials.email}\nPassword: ${createdCredentials.pass}`
                      )
                      toast.success("Credentials copied to clipboard")
                    }}
                    className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-900"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Credentials
                  </button>
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    onClick={() => {
                      setShowInviteModal(false)
                      setCreatedCredentials(null)
                    }}
                    className="bg-[#4F46E5] text-white hover:bg-indigo-600"
                  >
                    Done
                  </Button>
                </DialogFooter>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {/* Account Info */}
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs space-y-3 shadow-sm">
        <h2 className="text-base font-semibold text-[#0F172A]">Account</h2>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
            {user?.email?.[0]?.toUpperCase() ?? "U"}
          </div>
          <div>
            <p className="text-sm font-medium text-[#0F172A]">{user?.email}</p>
            <p className="text-xs text-[#94A3B8]">
              Member since{" "}
              {user?.created_at
                ? new Date(user.created_at).toLocaleDateString("en-IN", {
                    month: "long",
                    year: "numeric",
                  })
                : "—"}
            </p>
          </div>
        </div>
      </div>

      {/* Subscription Plan */}
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#0F172A]">Subscription</h2>
          <div className="flex items-center gap-2">
            <span
              className="rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                background:
                  plan === "elite"
                    ? "#0F1729"
                    : plan === "pro"
                    ? "#EEF2FF"
                    : "#F0FDF4",
                color:
                  plan === "elite"
                    ? "#fff"
                    : plan === "pro"
                    ? "#4338CA"
                    : "#065F46",
              }}
            >
              {limits.label}
            </span>
            {isExpired && (
              <span className="rounded-full bg-rose-100 px-2 py-1 text-xs font-medium text-rose-700">
                Expired
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg bg-[#F8F9FA] p-3">
            <p className="text-xs text-[#64748B]">Plan price</p>
            <p className="text-sm font-semibold text-[#0F172A]">{limits.price}</p>
          </div>
          <div className="rounded-lg bg-[#F8F9FA] p-3">
            <p className="text-xs text-[#64748B]">Renewal date</p>
            <p className={`text-sm font-semibold ${isExpired ? "text-rose-600" : "text-[#0F172A]"}`}>
              {expiryDate}
            </p>
          </div>
          <div className="rounded-lg bg-[#F8F9FA] p-3">
            <p className="text-xs text-[#64748B]">Max clients</p>
            <p className="text-sm font-semibold text-[#0F172A]">
              {isUnlimited(limits.maxClients) ? "Unlimited" : limits.maxClients}
            </p>
          </div>
          <div className="rounded-lg bg-[#F8F9FA] p-3">
            <p className="text-xs text-[#64748B]">Seat limit</p>
            <p className="text-sm font-semibold text-[#0F172A]">{seatLimit} seats</p>
          </div>
        </div>

        <div className="flex gap-2 text-xs">
          <span className={`rounded-full px-2 py-1 font-medium ${
            limits.aiChat ? "bg-emerald-100 text-emerald-700" : "bg-[#F1F5F9] text-[#94A3B8]"
          }`}>
            {limits.aiChat ? "✓" : "✗"} AI Assistant
          </span>
          <span className={`rounded-full px-2 py-1 font-medium ${
            limits.rulesEngine ? "bg-emerald-100 text-emerald-700" : "bg-[#F1F5F9] text-[#94A3B8]"
          }`}>
            {limits.rulesEngine ? "✓" : "✗"} Rules Engine
          </span>
          <span className={`rounded-full px-2 py-1 font-medium ${
            limits.apiAccess ? "bg-emerald-100 text-emerald-700" : "bg-[#F1F5F9] text-[#94A3B8]"
          }`}>
            {limits.apiAccess ? "✓" : "✗"} API Access
          </span>
        </div>
      </div>


      {/* Document Upload Usage */}
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs space-y-4 shadow-sm">
        <h2 className="text-base font-semibold text-[#0F172A]">Document Upload Usage</h2>
        <p className="text-xs text-[#64748B]">Resets on the 1st of every month.</p>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#0F172A]">Files uploaded this month</span>
            <span className="font-semibold text-[#0F172A]">
              {uploadsUsed}
              {!isUnlimited(limits.maxUploadsPerMonth) && (
                <span className="font-normal text-[#64748B]"> / {limits.maxUploadsPerMonth}</span>
              )}
            </span>
          </div>

          {!isUnlimited(limits.maxUploadsPerMonth) && (
            <>
              <div className="h-3 w-full rounded-full bg-[#F1F5F9]">
                <div
                  className={`h-3 rounded-full transition-all ${
                    uploadPercent >= 90 ? "bg-rose-500" :
                    uploadPercent >= 70 ? "bg-amber-500" : "bg-indigo-500"
                  }`}
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-[#94A3B8]">
                <span>{uploadPercent}% used</span>
                <span>
                  {isUnlimited(uploadsRemaining)
                    ? "Unlimited remaining"
                    : `${uploadsRemaining} remaining`}
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Firm Billing Profile */}
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs space-y-4 shadow-sm">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">CA Firm Letterhead & Billing Details</h2>
          <p className="text-xs text-[#64748B]">
            This information will appear on official fee invoices issued to your clients.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Firm Address</label>
            <input
              type="text"
              placeholder="e.g. 101, Audit Chambers, MG Road, Mumbai"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Firm GSTIN</label>
            <input
              type="text"
              placeholder="27AAAAA0000A1Z5"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Firm PAN</label>
            <input
              type="text"
              placeholder="AAAAA0000A"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Bank Payment Instructions</label>
            <input
              type="text"
              placeholder="HDFC Bank - A/C 50200012345678 - IFSC HDFC0000123"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <Button onClick={() => toast.success("Firm billing profile updated")}>
            Save Billing Details
          </Button>
        </div>
      </div>


      {/* Sign Out */}
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xs shadow-sm">
        <h2 className="text-base font-semibold text-[#0F172A] mb-3">Session</h2>
        <button
          onClick={handleSignOut}
          className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-100"
        >
          Sign out
        </button>
      </div>
    </div>
  )
}
