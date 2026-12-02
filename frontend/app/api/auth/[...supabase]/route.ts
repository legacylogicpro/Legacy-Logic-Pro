import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

/**
 * Supabase auth callback / catch-all for OAuth or magic links.
 * Email + password sign-in does not require this route during normal use.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ supabase: string[] }> }
) {
  const { supabase: segments } = await context.params
  const path = segments?.join("/") ?? ""
  const url = new URL(request.url)
  const code = url.searchParams.get("code")

  if (path === "callback" && code) {
    const cookieStore = await cookies()
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ error: "Missing Supabase env" }, { status: 500 })
    }
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(list) {
          list.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        },
      },
    })
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) {
      return NextResponse.redirect(new URL(`/sign-in?error=${encodeURIComponent(error.message)}`, url.origin))
    }
    return NextResponse.redirect(new URL("/dashboard", url.origin))
  }

  return NextResponse.json({ ok: true, path }, { status: 200 })
}
