"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"
import { useWorkspace } from "@/context/workspace-context"
import { useClients } from "@/hooks/useClients"
import { cn } from "@/lib/utils"
import { Loader2 } from "lucide-react"

interface ClientForm {
  name: string
  entity_type: string
  pan?: string
  gstin?: string
  contact_email?: string
  contact_phone?: string
}

const clientSchema = z.object({
  name: z.string().min(1, "Name is required"),
  entity_type: z.string(),
  pan: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  contact_email: z.string().optional().nullable(),
  contact_phone: z.string().optional().nullable(),
})

export default function ClientsPage() {
  const { user } = useAuth()
  const { workspace } = useWorkspace()
  const qc = useQueryClient()
  const { data: clients, isLoading } = useClients()
  const [q, setQ] = useState("")
  const [open, setOpen] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const list = clients ?? []
    if (!q.trim()) return list
    const s = q.toLowerCase()
    return list.filter((c) => c.name.toLowerCase().includes(s))
  }, [clients, q])

  const form = useForm<ClientForm>({
    resolver: zodResolver(clientSchema) as any,
    defaultValues: {
      name: "",
      entity_type: "company",
      pan: "",
      gstin: "",
      contact_email: "",
      contact_phone: "",
    },
  })

  const createMut = useMutation({
    mutationFn: async (values: ClientForm) => {
      if (!user) throw new Error("Not signed in")
      const supabase = createBrowserSupabaseClient()
      const { error } = await supabase.from("clients").insert({
        firm_user_id: user.id,
        workspace_id: workspace?.id,
        name: values.name,
        entity_type: values.entity_type,
        pan: values.pan?.trim() || null,
        gstin: values.gstin?.trim() || null,
        contact_email: values.contact_email?.trim() || null,
        contact_phone: values.contact_phone?.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clients"] })
      toast.success("Client added")
      setOpen(false)
      form.reset()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const supabase = createBrowserSupabaseClient()
      const { error } = await supabase.from("clients").delete().eq("id", id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clients"] })
      toast.success("Client deleted")
      setDeleteId(null)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Clients</h1>
          <p className="text-sm text-[#64748B]">Manage client profiles.</p>
        </div>
        <Button
          type="button"
          onClick={() => setOpen(true)}
        >
          + Add Client
        </Button>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>New Client</DialogTitle>
              <DialogDescription>
                Create a new client record in your firm workspace.
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4 py-2"
              onSubmit={form.handleSubmit((v) => createMut.mutate(v))}
            >
              <div>
                <Label htmlFor="name">Client name *</Label>
                <Input
                  id="name"
                  className="mt-1"
                  {...form.register("name")}
                />
                {form.formState.errors.name && (
                  <p className="mt-1 text-xs text-rose-600">{form.formState.errors.name.message}</p>
                )}
              </div>

              <div>
                <Label htmlFor="entity_type">Entity Type</Label>
                <select
                  id="entity_type"
                  className="mt-1 flex h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  {...form.register("entity_type")}
                >
                  <option value="company">Private Limited Company / Public Ltd</option>
                  <option value="llp">Limited Liability Partnership (LLP)</option>
                  <option value="partnership">Partnership Firm</option>
                  <option value="proprietorship">Sole Proprietorship</option>
                  <option value="individual">Individual Taxpayer</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="pan">PAN</Label>
                  <Input
                    id="pan"
                    placeholder="ABCDE1234F"
                    className="mt-1 uppercase"
                    {...form.register("pan")}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">(optional)</p>
                </div>
                <div>
                  <Label htmlFor="gstin">GSTIN</Label>
                  <Input
                    id="gstin"
                    placeholder="27ABCDE1234F1Z5"
                    className="mt-1 uppercase"
                    {...form.register("gstin")}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">(optional)</p>
                </div>
              </div>

              <div>
                <Label htmlFor="contact_email">Contact email</Label>
                <Input
                  id="contact_email"
                  type="email"
                  className="mt-1"
                  {...form.register("contact_email")}
                />
                {form.formState.errors.contact_email && (
                  <p className="mt-1 text-xs text-rose-600">{form.formState.errors.contact_email.message}</p>
                )}
              </div>

              <div>
                <Label htmlFor="contact_phone">Contact phone</Label>
                <Input
                  id="contact_phone"
                  type="tel"
                  className="mt-1"
                  {...form.register("contact_phone")}
                />
              </div>

              <DialogFooter className="pt-2">
                <Button variant="outline" type="button" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={createMut.isPending}
                  className="gap-2"
                >
                  {createMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  {createMut.isPending ? "Saving..." : "Save Client"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Input
        placeholder="Search by name…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="max-w-md"
        aria-label="Search clients"
      />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center text-sm text-[#64748B]">
          No clients yet. Click &quot;+ Add Client&quot; to get started.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => (
            <Card key={c.id} className="border-[#E2E8F0]">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{c.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm text-[#64748B]">
                <p>{c.contact_email ?? "—"}</p>
                <p>{c.contact_phone ?? "—"}</p>
                <div className="flex flex-wrap gap-2 pt-3">
                  <Link href={`/clients/${c.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                    View
                  </Link>
                  <Link href="/upload" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                    Upload
                  </Link>
                  <Button size="sm" variant="ghost" onClick={() => setDeleteId(c.id)}>
                    Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete client?</DialogTitle>
            <DialogDescription>
              This will delete all templates and rules for this client. Audit logs are retained.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => deleteId && deleteMut.mutate(deleteId)}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
