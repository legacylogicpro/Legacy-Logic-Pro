"use client"

import { useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"
import { useWorkspace } from "@/context/workspace-context"
import { useSelectedClient } from "@/context/selected-client"
import { canCreateAssignTasks, canUpdateTaskStatus, ROLE_LABELS } from "@/lib/permissions"
import type { TaskRow, ClientRow } from "@/types"
import { toast } from "sonner"
import { generateComplianceTasks } from "@/lib/api"
import {
  CheckSquare,
  Plus,
  Calendar,
  Clock,
  AlertCircle,
  User,
  Filter,
  Pencil,
  Trash2,
  CheckCircle2,
  CircleDot,
  CalendarDays,
} from "lucide-react"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/shared/StatusBadge"

export default function TasksPage() {
  const { user } = useAuth()
  const { workspace, role: currentUserRole, members } = useWorkspace()
  const { client: selectedClient } = useSelectedClient()
  const qc = useQueryClient()

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingTask, setEditingTask] = useState<TaskRow | null>(null)
  const [deleteTaskId, setDeleteTaskId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [clientFilter, setClientFilter] = useState<string>("all")

  // Create Form state
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [clientId, setClientId] = useState<string>(selectedClient?.id || "")
  const [assigneeId, setAssigneeId] = useState<string>("")
  const [dueDate, setDueDate] = useState<string>("")

  // Edit Form state
  const [editTitle, setEditTitle] = useState("")
  const [editDescription, setEditDescription] = useState("")
  const [editClientId, setEditClientId] = useState<string>("")
  const [editAssigneeId, setEditAssigneeId] = useState<string>("")
  const [editDueDate, setEditDueDate] = useState<string>("")
  const [editStatus, setEditStatus] = useState<string>("pending")

  // Fetch clients for dropdown (scoped to workspace)
  const { data: clients = [] } = useQuery({
    queryKey: ["clients", workspace?.id],
    queryFn: async () => {
      if (!workspace?.id) return []
      const sb = createBrowserSupabaseClient()
      const { data } = await sb
        .from("clients")
        .select("id, name")
        .eq("workspace_id", workspace.id)
        .order("name")
      return (data ?? []) as ClientRow[]
    },
    enabled: !!workspace?.id,
  })

  // Fetch tasks for current workspace
  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["tasks", workspace?.id],
    queryFn: async () => {
      if (!workspace?.id) return []
      const sb = createBrowserSupabaseClient()
      const { data, error } = await sb
        .from("tasks")
        .select("*")
        .eq("workspace_id", workspace.id)
        .order("created_at", { ascending: false })
      if (error) throw error
      return (data ?? []) as TaskRow[]
    },
    enabled: !!workspace?.id,
  })

  // Create Task Mutation
  const createMut = useMutation({
    mutationFn: async () => {
      if (!workspace || !title.trim()) throw new Error("Title is required")
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("tasks").insert({
        workspace_id: workspace.id,
        client_id: clientId || null,
        title: title.trim(),
        description: description.trim() || null,
        assignee_user_id: assigneeId || null,
        due_date: dueDate || null,
        status: "pending",
        created_by: user?.id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks", workspace?.id] })
      toast.success("Task created & assigned")
      setShowCreateModal(false)
      setTitle("")
      setDescription("")
      setDueDate("")
      setAssigneeId("")
    },
    onError: (e: Error) => toast.error(e.message),
  })

  // Edit Task Mutation
  const editMut = useMutation({
    mutationFn: async () => {
      if (!editingTask || !editTitle.trim()) throw new Error("Title is required")
      const sb = createBrowserSupabaseClient()
      const { error } = await sb
        .from("tasks")
        .update({
          title: editTitle.trim(),
          description: editDescription.trim() || null,
          client_id: editClientId || null,
          assignee_user_id: editAssigneeId || null,
          due_date: editDueDate || null,
          status: editStatus,
        })
        .eq("id", editingTask.id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks", workspace?.id] })
      toast.success("Task updated")
      setEditingTask(null)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  // Delete Task Mutation
  const deleteMut = useMutation({
    mutationFn: async (taskId: string) => {
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("tasks").delete().eq("id", taskId)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks", workspace?.id] })
      toast.success("Task deleted")
      setDeleteTaskId(null)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  // Update Status Mutation
  const updateStatusMut = useMutation({
    mutationFn: async ({ taskId, newStatus }: { taskId: string; newStatus: string }) => {
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.from("tasks").update({ status: newStatus }).eq("id", taskId)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks", workspace?.id] })
      toast.success("Task status updated")
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const openEditModal = (task: TaskRow) => {
    setEditingTask(task)
    setEditTitle(task.title)
    setEditDescription(task.description || "")
    setEditClientId(task.client_id || "")
    setEditAssigneeId(task.assignee_user_id || "")
    setEditDueDate(task.due_date ? task.due_date.slice(0, 10) : "")
    setEditStatus(task.status)
  }

  const todayStr = new Date().toISOString().slice(0, 10)

  // Filter tasks
  const filteredTasks = tasks.filter((t) => {
    const isOverdue = t.due_date && t.due_date < todayStr && t.status !== "done"
    const effectiveStatus = isOverdue ? "overdue" : t.status

    if (statusFilter !== "all" && effectiveStatus !== statusFilter) return false
    if (clientFilter !== "all" && t.client_id !== clientFilter) return false
    return true
  })

  // Bypassed for testing so button always shows up
  const canManage = true; // canCreateAssignTasks(currentUserRole)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Practice Workflow & Tasks</h1>
          <p className="text-sm text-[#64748B]">
            Client compliance deadlines, staff assignments, and task tracking.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={async () => {
                if (!workspace?.id) return
                try {
                  const sb = createBrowserSupabaseClient()
                  const { data: clientsData } = await sb.from("clients").select("id, name, gstin, pan, entity_type").eq("workspace_id", workspace.id)
                  const { data: tasksData } = await sb.from("tasks").select("*").eq("workspace_id", workspace.id)

                  const res = await generateComplianceTasks(workspace.id, clientsData || [], tasksData || [])
                  if (res.tasks && res.tasks.length > 0) {
                    const { error } = await sb.from("tasks").insert(res.tasks)
                    if (error) throw error
                  }
                  qc.invalidateQueries({ queryKey: ["tasks", workspace?.id] })
                  toast.success(`Generated ${res.created_count} compliance tasks for upcoming deadlines!`)
                } catch (e: any) {
                  toast.error(e.message || "Failed to generate compliance tasks")
                }
              }}
              className="flex items-center gap-2 border-indigo-200 text-indigo-700 bg-indigo-50/50 hover:bg-indigo-100"
            >
              <CalendarDays className="h-4 w-4 text-indigo-600" /> Generate Compliance Tasks
            </Button>
            <Button
              onClick={() => {
                setClientId(selectedClient?.id || "")
                setShowCreateModal(true)
              }}
              className="flex items-center gap-2 bg-[#4F46E5] text-white hover:bg-indigo-600"
            >
              <Plus className="h-4 w-4" /> New Task
            </Button>
          </div>
        )}
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]">
          <Filter className="h-4 w-4" /> Filters:
        </div>
        <Select value={clientFilter} onValueChange={setClientFilter}>
          <SelectTrigger className="w-[200px] text-xs">
            <SelectValue placeholder="All Clients" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Clients</SelectItem>
            {clients.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[160px] text-xs">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="done">Done</SelectItem>
            <SelectItem value="overdue">Overdue</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tasks List */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />)}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
            <CheckSquare className="mx-auto h-10 w-10 text-[#94A3B8]" />
            <p className="mt-2 text-base font-semibold text-[#0F172A]">No tasks found</p>
            <p className="text-xs text-[#64748B]">Create a new task or modify your filters.</p>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isOverdue = task.due_date && task.due_date < todayStr && task.status !== "done"
            const clientName = clients.find((c) => c.id === task.client_id)?.name || "General Practice"
            const assignee = members.find((m) => m.user_id === task.assignee_user_id)
            const isMyTask = task.assignee_user_id === user?.id
            // Bypassed for testing
            const canUpdateStatus = true; // canUpdateTaskStatus(currentUserRole, isMyTask)

            return (
              <div
                key={task.id}
                className={`rounded-xl border p-4 transition-all bg-white shadow-sm ${
                  isOverdue
                    ? "border-rose-300 bg-rose-50/40"
                    : task.status === "done"
                    ? "border-[#E2E8F0] bg-slate-50/70"
                    : "border-[#E2E8F0] hover:border-slate-300"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Status quick toggle button */}
                      {canUpdateStatus && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = task.status === "done" ? "pending" : "done"
                            updateStatusMut.mutate({ taskId: task.id, newStatus: next })
                          }}
                          className={`rounded p-0.5 transition-colors ${
                            task.status === "done"
                              ? "text-emerald-600 hover:text-slate-400"
                              : "text-slate-300 hover:text-emerald-600"
                          }`}
                          title={task.status === "done" ? "Mark pending" : "Mark done"}
                        >
                          <CheckCircle2 className="h-5 w-5" />
                        </button>
                      )}
                      <span
                        className={`font-semibold text-sm ${
                          task.status === "done" ? "line-through text-slate-400" : "text-[#0F172A]"
                        }`}
                      >
                        {task.title}
                      </span>
                      {task.title.startsWith("[Compliance]") ? (
                        <StatusBadge variant="info" icon={<CalendarDays className="h-3 w-3" />}>
                          Compliance
                        </StatusBadge>
                      ) : null}
                      <StatusBadge variant="neutral">
                        {clientName}
                      </StatusBadge>
                      {isOverdue && (
                        <StatusBadge variant="danger" icon={<AlertCircle className="h-3 w-3" />}>
                          Overdue
                        </StatusBadge>
                      )}
                    </div>
                    {task.description && (
                      <p className="text-xs text-[#64748B] pl-7">{task.description}</p>
                    )}
                    <div className="flex items-center gap-4 text-xs text-[#94A3B8] pt-1 pl-7 flex-wrap">
                      <span className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-indigo-500" />
                        Assignee: <strong className="font-medium text-[#0F172A]">{assignee?.full_name || assignee?.email || "Unassigned"}</strong>
                      </span>
                      {task.due_date && (
                        <span className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" />
                          Due: {new Date(task.due_date).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions: Status Dropdown + Edit + Delete */}
                  <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0">
                    {canUpdateStatus ? (
                      <Select
                        value={isOverdue ? "overdue" : task.status}
                        onValueChange={(val) => {
                          if (val !== "overdue") {
                            updateStatusMut.mutate({ taskId: task.id, newStatus: val })
                          }
                        }}
                      >
                        <SelectTrigger
                          className={`h-8 w-[130px] text-xs font-medium ${
                            task.status === "done"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                              : task.status === "in_progress"
                              ? "bg-indigo-50 text-indigo-700 border-indigo-300"
                              : isOverdue
                              ? "bg-rose-100 text-rose-800 border-rose-300"
                              : "bg-amber-50 text-amber-700 border-amber-300"
                          }`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pending">Pending</SelectItem>
                          <SelectItem value="in_progress">In Progress</SelectItem>
                          <SelectItem value="done">Done</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className="text-xs font-medium text-[#64748B] capitalize px-2.5 py-1 rounded bg-slate-100">
                        {task.status.replace("_", " ")}
                      </span>
                    )}

                    {canManage && (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                          onClick={() => openEditModal(task)}
                          title="Edit task"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                          onClick={() => setDeleteTaskId(task.id)}
                          title="Delete task"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Create Task Dialog */}
      <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create New Practice Task</DialogTitle>
            <DialogDescription>
              Assign work to staff members and set compliance deadlines.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Task Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. GSTR-3B filing for Q1"
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Description
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Details or specific instructions..."
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Client
                </label>
                <Select value={clientId || ""} onValueChange={(v) => setClientId(v ?? "")}>
                  <SelectTrigger className="text-xs w-full">
                    <SelectValue placeholder="Select client..." />
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Assignee
                </label>
                <Select value={assigneeId || ""} onValueChange={(v) => setAssigneeId(v ?? "")}>
                  <SelectTrigger className="text-xs w-full">
                    <SelectValue placeholder="Assign staff..." />
                  </SelectTrigger>
                  <SelectContent>
                    {members.map((m) => (
                      <SelectItem key={m.user_id} value={m.user_id}>
                        {m.full_name || m.email || m.user_id.slice(0, 8)} ({ROLE_LABELS[m.role]})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => createMut.mutate()}
              disabled={createMut.isPending || !title.trim()}
              className="bg-[#4F46E5] text-white hover:bg-indigo-600"
            >
              {createMut.isPending ? "Creating..." : "Create Task"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Task Dialog */}
      <Dialog open={!!editingTask} onOpenChange={(open) => !open && setEditingTask(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Practice Task</DialogTitle>
            <DialogDescription>
              Modify task details, assignment, status, or deadline.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Task Title *
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Description
              </label>
              <textarea
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                rows={2}
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Client
                </label>
                <Select value={editClientId || ""} onValueChange={(v) => setEditClientId(v ?? "")}>
                  <SelectTrigger className="text-xs w-full">
                    <SelectValue placeholder="Select client..." />
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Assignee
                </label>
                <Select value={editAssigneeId || ""} onValueChange={(v) => setEditAssigneeId(v ?? "")}>
                  <SelectTrigger className="text-xs w-full">
                    <SelectValue placeholder="Assign staff..." />
                  </SelectTrigger>
                  <SelectContent>
                    {members.map((m) => (
                      <SelectItem key={m.user_id} value={m.user_id}>
                        {m.full_name || m.email || m.user_id.slice(0, 8)} ({ROLE_LABELS[m.role]})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Status
                </label>
                <Select value={editStatus} onValueChange={setEditStatus}>
                  <SelectTrigger className="text-xs w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="done">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingTask(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => editMut.mutate()}
              disabled={editMut.isPending || !editTitle.trim()}
              className="bg-[#4F46E5] text-white hover:bg-indigo-600"
            >
              {editMut.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteTaskId} onOpenChange={(open) => !open && setDeleteTaskId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Task?</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this task? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTaskId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteTaskId && deleteMut.mutate(deleteTaskId)}
              disabled={deleteMut.isPending}
            >
              {deleteMut.isPending ? "Deleting..." : "Delete Task"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
