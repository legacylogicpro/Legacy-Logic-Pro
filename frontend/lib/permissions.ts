export type UserRole = "firm_owner_admin" | "senior_associate" | "junior_associate"

export const ROLE_LABELS: Record<UserRole, string> = {
  firm_owner_admin: "Firm Owner / Admin",
  senior_associate: "Senior Associate",
  junior_associate: "Junior Associate",
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  firm_owner_admin: "Full administrative access, user management, billing, and client deletion.",
  senior_associate: "Upload, ledger mapping, rules configuration, review sign-off, and task assignment.",
  junior_associate: "Upload documents, view reports (read-only), and update assigned tasks.",
}

export const ROLE_COLORS: Record<UserRole, { bg: string; text: string; border: string }> = {
  firm_owner_admin: { bg: "bg-transparent", text: "text-[#4F46E5]", border: "border-[#4F46E5]" },
  senior_associate: { bg: "bg-transparent", text: "text-[#059669]", border: "border-[#059669]" },
  junior_associate: { bg: "bg-transparent", text: "text-[#64748B]", border: "border-[#94A3B8]" },
}

export function canInviteMembers(role: UserRole): boolean {
  return role === "firm_owner_admin"
}

export function canChangeRoles(role: UserRole): boolean {
  return role === "firm_owner_admin"
}

export function canManageSeats(role: UserRole): boolean {
  return role === "firm_owner_admin"
}

export function canCreateClients(role: UserRole): boolean {
  return role === "firm_owner_admin" || role === "senior_associate"
}

export function canDeleteClients(role: UserRole): boolean {
  return role === "firm_owner_admin"
}

export function canUploadFiles(role: UserRole): boolean {
  return true
}

export function canEditMappings(role: UserRole): boolean {
  return role === "firm_owner_admin" || role === "senior_associate"
}

export function canManageRules(role: UserRole): boolean {
  return role === "firm_owner_admin" || role === "senior_associate"
}

export function canSignOffReviews(role: UserRole): boolean {
  return role === "firm_owner_admin" || role === "senior_associate"
}

export function canMarkReviewed(role: UserRole): boolean {
  return role === "firm_owner_admin" || role === "senior_associate"
}

export function canExportReports(role: UserRole): boolean {
  return true
}
