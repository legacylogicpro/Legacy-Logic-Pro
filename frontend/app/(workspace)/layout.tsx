import { DashboardShell } from "@/components/layout/DashboardShell"
import { AuthGuard } from "@/components/shared/AuthGuard"

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <AuthGuard>
      <DashboardShell>{children}</DashboardShell>
    </AuthGuard>
  )
}