"use client"

import { usePlan } from "@/hooks/usePlan"
import { useProcessedEntries } from "@/context/processed-entries"
import { useState, useRef, useEffect } from "react"
import { Sparkles, X, Send, Loader2, ChevronDown } from "lucide-react"
import { authHeaders, getWorkspaceId } from "@/lib/api"

interface Message {
  role: "user" | "assistant"
  content: string
}

interface AIChatPanelProps {
  entries: any[]
  clientName: string
}

const SUGGESTED = [
  "Which ledger has the most anomalies?",
  "What is the net GST liability?",
  "Are there any duplicate entries?",
  "Summarise this client's financial position",
]

export function AIChatPanel({ entries, clientName }: AIChatPanelProps) {
  const { limits } = usePlan()
  const { useAi } = useProcessedEntries()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages, open])

  async function send(question: string) {
    if (!useAi || !limits.aiChat) return
    if (!question.trim() || loading) return
    const userMsg: Message = { role: "user", content: question }
    setMessages((prev) => [...prev, userMsg])
    setInput("")
    setLoading(true)

  try {
    const apiUrl = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "")
    const wsId = await getWorkspaceId()
    const headers = await authHeaders(
      wsId ? { "X-Workspace-Id": wsId } : {}
    )
    const res = await fetch(`${apiUrl}/api/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        question,
        context: entries,
        client_name: clientName,
      }),
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.detail || `Server error ${res.status}`)
    }

    const data = await res.json()
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: data.answer },
    ])
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Something went wrong"
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: `Error: ${msg}` },
    ])
  } finally {
    setLoading(false)
  }
}
  

  // Handle disabled AI session view
  if (!useAi) {
    return (
      <div className="fixed bottom-6 right-6 z-50">
        <div
          className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-300 cursor-not-allowed shadow"
          title="AI assistant disabled for this session — re-process files with AI enabled to use it"
        >
          <Sparkles className="h-5 w-5 text-slate-500" />
        </div>
      </div>
    )
  }

  // Handle restricted access view
  if (!limits.aiChat) {
    return (
      <div className="fixed bottom-6 right-6 z-50">
        <div
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[#94A3B8] cursor-not-allowed shadow-lg"
          title="AI Assistant — upgrade to Pro or Elite"
        >
          <Sparkles className="h-5 w-5 text-white" />
        </div>
        <div className="absolute -top-8 right-0 whitespace-nowrap rounded bg-[#0F1729] px-2 py-1 text-xs text-white">
          Pro+ only
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Floating Button */}
      <button
        onClick={() => setOpen((p) => !p)}
        className="fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#4F46E5] text-white shadow-lg hover:bg-indigo-600 transition-all"
        aria-label="Open AI Assistant"
      >
        {open ? (
          <ChevronDown className="h-5 w-5" />
        ) : (
          <Sparkles className="h-5 w-5" />
        )}
      </button>

      {/* Chat Panel */}
      {open && (
        <div 
          className="fixed bottom-20 right-4 z-50 flex w-96 max-h-[420px] flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl"
          style={{ top: "auto" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between rounded-t-2xl bg-[#0F1729] px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-400" />
              <span className="text-sm font-semibold text-white">AI Assistant</span>
              {clientName && (
                <span className="rounded-full bg-indigo-900 px-2 py-0.5 text-xs text-indigo-300">
                  {clientName}
                </span>
              )}
            </div>
            <button
              onClick={() => setOpen(false)}
              className="text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs text-[#64748B] text-center">
                  {entries.length > 0
                    ? `${entries.length} entries loaded. Ask me anything about this client's data.`
                    : "No data loaded yet. Upload and process files first."}
                </p>
                <p className="text-xs font-medium text-[#94A3B8] text-center">
                  Suggested questions:
                </p>
                <div className="flex flex-col gap-2">
                  {SUGGESTED.map((q) => (
                    <button
                      key={q}
                      onClick={() => send(q)}
                      className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-left text-xs text-[#0F172A] hover:bg-indigo-50 hover:border-indigo-300 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, i) => (
                <div
                  key={i}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-[#4F46E5] text-white rounded-br-sm"
                        : "border border-[#E2E8F0] bg-white text-[#0F172A] rounded-bl-sm shadow-sm"
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#E2E8F0] bg-white px-3 py-2 shadow-sm">
                  <Loader2 className="h-3 w-3 animate-spin text-indigo-500" />
                  <span className="text-xs text-[#64748B]">Thinking...</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="border-t border-[#E2E8F0] p-3">
            {messages.length > 0 && (
              <button
                onClick={() => setMessages([])}
                className="mb-2 text-xs text-[#94A3B8] hover:text-[#64748B]"
              >
                Clear chat
              </button>
            )}
            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    send(input)
                  }
                }}
                placeholder="Ask about this client's data..."
                className="flex-1 rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100"
              />
              <button
                onClick={() => send(input)}
                disabled={!input.trim() || loading}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#4F46E5] text-white hover:bg-indigo-600 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Powered by Groq — responses are advisory only
            </p>
          </div>
        </div>
      )}
    </>
  )
}
