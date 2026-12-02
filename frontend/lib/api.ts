import type {
  AgeingRow,
  BalanceSheetResult,
  BankReconciliation,
  BRSItem,
  BRSResult,
  ClientMISSummaryResult,
  ClientRow,
  ComparativeStatementsPayload,
  ComparativeStatementsResult,
  CreateInvoiceRequest,
  DepreciationResult,
  Entry,
  FeeItem,
  FixedAssetRow,
  Form16APayload,
  Form16Payload,
  GenerateComplianceTasksResponse,
  GSTSummary,
  Invoice,
  ITRComputePayload,
  ITRComputeResult,
  ProcessingResponse,
  ProfitLossResult,
  TDSSummaryResult,
  TrialBalanceResult,
} from "@/types"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "")

// ─── Auth helpers ────────────────────────────────────────────────────────────

/** Returns the current Supabase session's access token, or null if not signed in. */
async function getAccessToken(): Promise<string | null> {
  const sb = createBrowserSupabaseClient()
  const { data, error } = await sb.auth.getSession()
  
  if (error || !data.session) {
    console.warn("Supabase active session missing or expired:", error)
    return null
  }
  return data.session.access_token ?? null
}

/** Build headers common to all authenticated API calls. */
export async function authHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const token = await getAccessToken()
  const headers: Record<string, string> = { "Content-Type": "application/json", ...extra }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`
  }
  return headers
}

/** Build headers for multipart form requests (no Content-Type — browser sets it with boundary). */
async function authFormHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken()
  const headers: Record<string, string> = {}
  if (token) {
    headers["Authorization"] = `Bearer ${token}`
  } else {
    throw new Error("User session expired. Please re-login to process files.")
  }
  return headers
}

/** Get the active workspace ID from cache, Supabase metadata, or active membership. */
export async function getWorkspaceId(): Promise<string | null> {
  if (typeof window !== "undefined") {
    const cached = localStorage.getItem("llp_active_workspace_id")
    if (cached) return cached
  }
  const sb = createBrowserSupabaseClient()
  const { data } = await sb.auth.getSession()
  const metaWs = data.session?.user?.user_metadata?.workspace_id as string
  if (metaWs) {
    if (typeof window !== "undefined") localStorage.setItem("llp_active_workspace_id", metaWs)
    return metaWs
  }
  const userId = data.session?.user?.id
  if (userId) {
    const { data: member } = await sb
      .from("workspace_members")
      .select("workspace_id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle()
    if (member?.workspace_id) {
      if (typeof window !== "undefined") {
        localStorage.setItem("llp_active_workspace_id", member.workspace_id)
      }
      return member.workspace_id
    }
  }
  return null
}

// ─── API functions ───────────────────────────────────────────────────────────

export async function processFiles(
  formData: FormData
): Promise<ProcessingResponse> {
  const headers = await authFormHeaders()
  const res = await fetch(`${API_BASE_URL}/api/process`, {
    method: "POST",
    headers,
    body: formData,
  })
  if (!res.ok) {
    const t = await res.text()
    throw new Error(t || `Process failed (${res.status})`)
  }
  return res.json() as Promise<ProcessingResponse>
}

export async function computeTrialBalance(
  entries: Entry[],
  openingByKey?: Record<string, { debit: number; credit: number }>
): Promise<TrialBalanceResult> {
  const wsId = (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/compute/trial-balance`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify({ entries, opening_by_key: openingByKey }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<TrialBalanceResult>
}

export async function computeBalanceSheet(
  entries: Entry[],
  openingByKey?: Record<string, { debit: number; credit: number }>
): Promise<BalanceSheetResult> {
  const res = await fetch(`${API_BASE_URL}/api/compute/balance-sheet`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ entries, opening_by_key: openingByKey }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<BalanceSheetResult>
}

export async function computeProfitLoss(
  entries: Entry[],
  openingByKey?: Record<string, { debit: number; credit: number }>,
  depreciationAmount?: number
): Promise<ProfitLossResult> {
  const res = await fetch(`${API_BASE_URL}/api/compute/profit-loss`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({
      entries,
      opening_by_key: openingByKey,
      depreciation_amount: depreciationAmount,
    }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<ProfitLossResult>
}

export async function computeDepreciation(
  assets: Partial<FixedAssetRow>[],
  financialYear?: string
): Promise<DepreciationResult> {
  const res = await fetch(`${API_BASE_URL}/api/compute/depreciation`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ assets, financial_year: financialYear }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<DepreciationResult>
}

export async function computeTds(entries: Entry[]): Promise<TDSSummaryResult> {
  const res = await fetch(`${API_BASE_URL}/api/compute/tds`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ entries }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<TDSSummaryResult>
}

export async function getFixedAssets(
  clientId: string,
  workspaceId?: string
): Promise<{ status: string; assets: FixedAssetRow[] }> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const headers = await authHeaders({ "X-Workspace-Id": wsId })
  const res = await fetch(`${API_BASE_URL}/api/depreciation/assets`, {
    method: "POST",
    headers,
    body: JSON.stringify({ action: "list", client_id: clientId }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function addFixedAsset(
  clientId: string,
  asset: Partial<FixedAssetRow>,
  workspaceId?: string
): Promise<{ status: string; asset: FixedAssetRow; assets: FixedAssetRow[] }> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const headers = await authHeaders({ "X-Workspace-Id": wsId })
  const res = await fetch(`${API_BASE_URL}/api/depreciation/assets`, {
    method: "POST",
    headers,
    body: JSON.stringify({ action: "add", client_id: clientId, asset }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function computeGst(entries: Entry[]): Promise<GSTSummary> {
  const wsId = (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/compute/gst`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify({ entries }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<GSTSummary>
}

export async function computeAgeing(
  entries: Entry[],
  asOf: string,
  kind: "receivables" | "payables"
): Promise<{ kind: string; as_of: string; rows: AgeingRow[] }> {
  const res = await fetch(`${API_BASE_URL}/api/compute/ageing`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({
      entries,
      as_of_date: asOf,
      kind,
    }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<{ kind: string; as_of: string; rows: AgeingRow[] }>
}

export async function downloadServerPdf(payload: {
  title: string
  client_name: string
  financial_year?: string | null
  columns: string[]
  rows: (string | number)[][]
  totals_row?: (string | number)[]
  watermark_draft?: boolean
}): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/export/pdf`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.blob()
}

export const downloadPdfReport = downloadServerPdf

export async function downloadForm16APdf(payload: Form16APayload): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/export/form16a`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.blob()
}

export async function downloadTallyXml(entries: Entry[]): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/export/tally-xml`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ entries }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.blob()
}

export async function computeBrs(
  entries: Entry[],
  bank_gl_code: string,
  as_of_date?: string,
  bank_statement_balance: number = 0,
  manual_items: BRSItem[] = []
): Promise<BRSResult> {
  const res = await fetch(`${API_BASE_URL}/api/compute/brs`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({
      entries,
      bank_gl_code,
      as_of_date,
      bank_statement_balance,
      manual_items,
    }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function getBankReconciliations(
  workspace_id: string,
  client_id: string,
  bank_gl_code?: string
): Promise<BankReconciliation[]> {
  const params = new URLSearchParams({ client_id })
  if (bank_gl_code) params.append("bank_gl_code", bank_gl_code)
  const headers = await authHeaders({ "X-Workspace-Id": workspace_id })
  // Remove Content-Type for GET request
  delete (headers as Record<string, string>)["Content-Type"]
  const res = await fetch(`${API_BASE_URL}/api/bank-reconciliation?${params.toString()}`, { headers })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function saveBankReconciliation(rec: BankReconciliation, workspaceId?: string): Promise<BankReconciliation> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/bank-reconciliation`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify(rec),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function addBrsItem(item: BRSItem, workspaceId?: string): Promise<BRSItem> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/bank-reconciliation/items`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify(item),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function generateComplianceTasks(
  workspace_id: string,
  clients: any[],
  existing_tasks: any[]
): Promise<GenerateComplianceTasksResponse> {
  const res = await fetch(`${API_BASE_URL}/api/compliance/generate-tasks`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": workspace_id }),
    body: JSON.stringify({ workspace_id, clients, existing_tasks }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function getClientMisSummary(
  entries: Entry[],
  client_id?: string,
  opening_balances?: any,
  depreciation_amount?: number
): Promise<ClientMISSummaryResult> {
  const wsId = (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/mis/client-summary`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify({
      entries,
      client_id,
      opening_balances,
      depreciation_amount,
    }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function computeItrWorking(payload: ITRComputePayload): Promise<ITRComputeResult> {
  const res = await fetch(`${API_BASE_URL}/api/compute/itr-working`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function downloadForm16Pdf(payload: Form16Payload): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/export/form16`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.blob()
}

export async function computeComparativeStatements(
  payload: ComparativeStatementsPayload
): Promise<ComparativeStatementsResult> {
  const res = await fetch(`${API_BASE_URL}/api/compute/comparative-statements`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function fetchFeeItems(workspaceId?: string): Promise<FeeItem[]> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const headers = await authHeaders({ "X-Workspace-Id": wsId })
  delete (headers as Record<string, string>)["Content-Type"]
  const res = await fetch(`${API_BASE_URL}/api/fee-items`, { headers })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function createFeeItem(item: Partial<FeeItem>, workspaceId?: string): Promise<FeeItem> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/fee-items`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify(item),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function fetchInvoices(workspaceId?: string): Promise<Invoice[]> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const headers = await authHeaders({ "X-Workspace-Id": wsId })
  delete (headers as Record<string, string>)["Content-Type"]
  const res = await fetch(`${API_BASE_URL}/api/invoices`, { headers })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function createInvoice(payload: CreateInvoiceRequest, workspaceId?: string): Promise<Invoice> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/invoices`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function updateInvoiceStatus(id: string, status: string, workspaceId?: string): Promise<Invoice> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/invoices/${id}`, {
    method: "PATCH",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify({ status }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function fetchClients(): Promise<ClientRow[]> {
  const sb = createBrowserSupabaseClient()
  const { data, error } = await sb.from("clients").select("*").order("name")
  if (error) throw error
  return (data || []) as ClientRow[]
}

export async function downloadInvoicePdf(invoiceId: string, workspaceId?: string): Promise<Blob> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const headers = await authHeaders({ "X-Workspace-Id": wsId })
  delete (headers as Record<string, string>)["Content-Type"]
  const res = await fetch(`${API_BASE_URL}/api/invoices/${invoiceId}/pdf`, {
    method: "POST",
    headers,
  })
  if (!res.ok) throw new Error(await res.text())
  return res.blob()
}

export async function fetchWorkspaceMembers(workspaceId?: string): Promise<any[]> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const headers = await authHeaders({ "X-Workspace-Id": wsId })
  delete (headers as Record<string, string>)["Content-Type"]
  const res = await fetch(`${API_BASE_URL}/api/workspace/members`, { headers })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function createWorkspaceMember(
  payload: { email: string; full_name?: string; role: string },
  workspaceId?: string
): Promise<{ user_id: string; email: string; temporary_password: string; role: string; message: string }> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/workspace/members`, {
    method: "POST",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.detail || `Failed to create member (${res.status})`)
  }
  return res.json()
}

export async function updateWorkspaceMember(
  userId: string,
  payload: { role?: string; is_active?: boolean },
  workspaceId?: string
): Promise<{ status: string; message: string }> {
  const wsId = workspaceId ?? (await getWorkspaceId()) ?? ""
  const res = await fetch(`${API_BASE_URL}/api/workspace/members/${userId}`, {
    method: "PATCH",
    headers: await authHeaders({ "X-Workspace-Id": wsId }),
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.detail || `Failed to update member (${res.status})`)
  }
  return res.json()
}