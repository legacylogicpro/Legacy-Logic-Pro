"use client"

import { ProcessedEntriesProvider } from "@/context/processed-entries"
import { SelectedClientProvider } from "@/context/selected-client"
import { WorkspaceProvider } from "@/context/workspace-context"
import { MobileNav } from "@/components/layout/MobileNav"
import { Sidebar } from "@/components/layout/Sidebar"
import { Topbar } from "@/components/layout/Topbar"

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider>
      <SelectedClientProvider>
        <ProcessedEntriesProvider>
          <div className="flex min-h-screen bg-[#F7F8FA] text-[#111827]">
            <Sidebar />
            <div className="flex flex-1 flex-col min-w-0">
              <div className="md:hidden">
                <MobileNav />
              </div>
              <Topbar />
              <main className="flex-1 overflow-auto p-4 md:p-6 w-full">{children}</main>
            </div>
          </div>
        </ProcessedEntriesProvider>
      </SelectedClientProvider>
    </WorkspaceProvider>
  )
}
