"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Eye, EyeOff, Loader2, Mail, QrCode, Shield } from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"

const schema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
})

type Form = z.infer<typeof schema>

const PLANS = [
  {
    name: "Starter",
    price: "₹999/month",
    color: "#059669",
    bg: "#F0FDF4",
    border: "#86EFAC",
    desc: "Solo CAs. 20 clients, 100 uploads/month, 2 users, all core reports included.",
    qr: "/qr-starter.png",
  },
  {
    name: "Pro",
    price: "₹1,999/month",
    color: "#4F46E5",
    bg: "#EEF2FF",
    border: "#A5B4FC",
    desc: "Growing firms. 75 clients, 500 uploads/month, 8 users, AI Assistant + Rules Engine.",
    popular: true,
    qr: "/qr-pro.png",
  },
  {
    name: "Elite",
    price: "₹4,499/month",
    color: "#0F1729",
    bg: "#F8FAFC",
    border: "#CBD5E1",
    desc: "Unlimited clients, uploads, and users. Priority support + API access.",
    qr: "/qr-elite.png",
  },
]

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center" />}>
      <SignInInner />
    </Suspense>
  )
}

function SignInInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const returnTo = searchParams.get("returnTo") || "/dashboard"
  const [show, setShow] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [forgotLoading, setForgotLoading] = useState(false)
  const [tab, setTab] = useState<"signin" | "plans">("signin")
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  })

  async function onSubmit(values: Form) {
    setSubmitting(true)
    try {
      const sb = createBrowserSupabaseClient()
      const { error } = await sb.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      })
      if (error) {
        toast.error(error.message || "Invalid credentials")
        setSubmitting(false)
        return
      }
      router.push(returnTo.startsWith("/") ? returnTo : "/dashboard")
      router.refresh()
    } catch {
      toast.error("Network error. Try again.")
      setSubmitting(false)
    }
  }

  async function handleForgotPassword() {
    const email = getValues("email")?.trim()
    if (!email) {
      toast.error("Please enter your email address first")
      return
    }

    setForgotLoading(true)
    try {
      const sb = createBrowserSupabaseClient()
      const redirectTo = `${window.location.origin}/reset-password`
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo,
      })

      if (error) {
        toast.error(error.message)
      } else {
        toast.success("Password reset link sent to your email!")
      }
    } catch {
      toast.error("Failed to send reset email. Please try again.")
    } finally {
      setForgotLoading(false)
    }
  }

  const activePlan = PLANS.find((p) => p.name === selectedPlan)

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* ── LEFT HALF: Brand Atmosphere & Abstract Ledger Illustration ── */}
      <div className="relative flex flex-col justify-between bg-[#0F1729] px-8 py-10 text-white md:w-1/2 md:p-14 lg:p-20 overflow-hidden">
        {/* Abstract Accounting / Ledger SVG Background */}
        <div className="pointer-events-none absolute inset-0 select-none opacity-20" aria-hidden="true">
          <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" viewBox="0 0 600 800">
            <defs>
              <pattern id="ledgerGrid" width="40" height="24" patternUnits="userSpaceOnUse">
                <line x1="0" y1="24" x2="40" y2="24" stroke="#6366F1" strokeWidth="0.5" strokeOpacity="0.4" />
                <line x1="40" y1="0" x2="40" y2="24" stroke="#6366F1" strokeWidth="0.5" strokeOpacity="0.2" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#ledgerGrid)" />
            {/* Geometric translucent document overlays */}
            <g transform="translate(140, 200) rotate(-6)">
              <rect width="260" height="340" rx="4" fill="#1E293B" stroke="#6366F1" strokeWidth="1.5" strokeOpacity="0.5" fillOpacity="0.6" />
              <line x1="30" y1="50" x2="230" y2="50" stroke="#818CF8" strokeWidth="2" strokeOpacity="0.4" />
              <line x1="30" y1="80" x2="180" y2="80" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.3" />
              <line x1="30" y1="105" x2="210" y2="105" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.3" />
              <line x1="30" y1="130" x2="150" y2="130" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.3" />
              <line x1="30" y1="170" x2="230" y2="170" stroke="#818CF8" strokeWidth="1.5" strokeOpacity="0.3" />
              <line x1="30" y1="200" x2="190" y2="200" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.25" />
              <line x1="30" y1="225" x2="220" y2="225" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.25" />
            </g>
            <g transform="translate(200, 260) rotate(4)">
              <rect width="250" height="330" rx="4" fill="#312E81" stroke="#818CF8" strokeWidth="1.5" strokeOpacity="0.6" fillOpacity="0.5" />
              <line x1="25" y1="45" x2="225" y2="45" stroke="#A5B4FC" strokeWidth="2" strokeOpacity="0.5" />
              <line x1="25" y1="75" x2="160" y2="75" stroke="#CBD5E1" strokeWidth="1" strokeOpacity="0.35" />
              <line x1="25" y1="100" x2="200" y2="100" stroke="#CBD5E1" strokeWidth="1" strokeOpacity="0.35" />
              <line x1="25" y1="140" x2="225" y2="140" stroke="#A5B4FC" strokeWidth="1" strokeOpacity="0.4" />
              <line x1="25" y1="170" x2="180" y2="170" stroke="#CBD5E1" strokeWidth="1" strokeOpacity="0.3" />
              <line x1="25" y1="195" x2="140" y2="195" stroke="#CBD5E1" strokeWidth="1" strokeOpacity="0.3" />
              <line x1="25" y1="240" x2="225" y2="240" stroke="#A5B4FC" strokeWidth="1" strokeOpacity="0.3" />
            </g>
          </svg>
        </div>

        {/* Brand header / Monogram */}
        <div className="relative z-10 flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-[#6366F1] text-xs font-bold text-white shadow-xs">
            LLP
          </div>
          <span className="font-serif text-lg tracking-tight text-white/90">
            Legacy Logic Pro
          </span>
        </div>

        {/* Central Brand Moment */}
        <div className="relative z-10 my-auto py-12 md:py-0">
          <p className="mb-3 text-xs uppercase tracking-widest text-[#818CF8] font-semibold">
            Practitioner Platform
          </p>
          <h1 className="font-serif text-4xl lg:text-5xl font-normal tracking-tight text-white leading-tight">
            Legacy Logic Pro
          </h1>
          <p className="mt-4 text-base text-[#94A3B8] font-normal max-w-sm leading-relaxed">
            Document intelligence for Indian CA practices.
          </p>
          <div className="mt-8 flex items-center gap-2 text-xs text-[#64748B]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            <span>Trusted by chartered accounting firms nationwide</span>
          </div>
        </div>

        {/* Bottom domain mark */}
        <div className="relative z-10 pt-6">
          <span className="text-xs font-mono tracking-wider text-[#64748B]">
            legacylogicpro.me
          </span>
        </div>
      </div>

      {/* ── RIGHT HALF: Editorial Underline Form (Left-Aligned, No Boxed Card) ── */}
      <div className="flex flex-1 flex-col justify-between bg-white px-6 py-10 md:w-1/2 md:p-14 lg:p-20">
        <div className="mx-auto w-full max-w-[380px] md:mx-0 md:ml-[10%] lg:ml-[15%]">
          {/* Subtle text-link tabs */}
          <div className="mb-10 flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => {
                setTab("signin")
                setSelectedPlan(null)
              }}
              className={`font-medium transition-colors ${
                tab === "signin"
                  ? "text-[#0F1729] font-semibold"
                  : "text-[#94A3B8] hover:text-[#64748B]"
              }`}
            >
              Sign In
            </button>
            <span className="text-[#CBD5E1]" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => {
                setTab("plans")
                setSelectedPlan(null)
              }}
              className={`font-medium transition-colors ${
                tab === "plans"
                  ? "text-[#0F1729] font-semibold"
                  : "text-[#94A3B8] hover:text-[#64748B]"
              }`}
            >
              Plans &amp; Pricing
            </button>
          </div>

          {/* ── SIGN IN TAB ── */}
          {tab === "signin" && (
            <div>
              <div className="mb-8">
                <h2 className="text-2xl font-bold tracking-tight text-[#0F1729]">
                  Sign in
                </h2>
                <p className="mt-1.5 text-xs text-[#64748B]">
                  Access your CA practice workspace and client records.
                </p>
              </div>

              <form className="space-y-6" onSubmit={handleSubmit(onSubmit)} noValidate>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Email address
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="partner@cafirm.in"
                    className="mt-1 block w-full border-b-[1.5px] border-[#D1D5DB] bg-transparent py-2 text-sm text-[#111827] placeholder:text-[#9CA3AF] outline-none transition-colors focus:border-b-2 focus:border-[#4F46E5] rounded-none"
                    {...register("email")}
                  />
                  {errors.email && (
                    <p className="mt-1.5 text-xs text-[#DC2626]">{errors.email.message}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={forgotLoading}
                      className="text-xs text-[#4F46E5] hover:text-[#4338CA] disabled:opacity-50"
                    >
                      {forgotLoading ? "Sending..." : "Forgot password?"}
                    </button>
                  </div>
                  <div className="relative mt-1">
                    <input
                      type={show ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="••••••••••••"
                      className="block w-full border-b-[1.5px] border-[#D1D5DB] bg-transparent py-2 pr-8 text-sm text-[#111827] placeholder:text-[#9CA3AF] outline-none transition-colors focus:border-b-2 focus:border-[#4F46E5] rounded-none"
                      {...register("password")}
                    />
                    <button
                      type="button"
                      onClick={() => setShow((s) => !s)}
                      className="absolute right-0 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#64748B]"
                      tabIndex={-1}
                    >
                      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="mt-1.5 text-xs text-[#DC2626]">{errors.password.message}</p>
                  )}
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex h-10 items-center justify-center rounded-sm bg-[#0F1729] px-8 text-xs font-semibold uppercase tracking-wider text-white shadow-xs transition-colors hover:bg-[#1E293B] disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                        Signing in…
                      </>
                    ) : (
                      "Sign In"
                    )}
                  </button>
                </div>
              </form>

              <p className="mt-8 text-xs text-[#6B7280]">
                Need firm onboarding?{" "}
                <button
                  type="button"
                  onClick={() => setTab("plans")}
                  className="font-medium text-[#4F46E5] hover:underline"
                >
                  Explore Practice Plans
                </button>
              </p>
            </div>
          )}

          {/* ── PLANS TAB ── */}
          {tab === "plans" && (
            <div className="space-y-3">
              {!selectedPlan ? (
                <>
                  <div className="mb-4">
                    <h2 className="text-xl font-bold tracking-tight text-[#0F1729]">
                      Practice Plans
                    </h2>
                    <p className="mt-1 text-xs text-[#64748B]">
                      Scale seamlessly with dedicated multi-seat licenses.
                    </p>
                  </div>

                  {PLANS.map((plan) => (
                    <div
                      key={plan.name}
                      onClick={() => setSelectedPlan(plan.name)}
                      style={{
                        borderColor: plan.popular ? "#6366F1" : "#E5E7EB",
                        background: plan.popular ? "#F8FAFC" : "white",
                      }}
                      className="cursor-pointer rounded-md border p-3.5 transition-all hover:border-[#6366F1] hover:shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold" style={{ color: plan.color }}>
                            {plan.name}
                          </span>
                          {plan.popular && (
                            <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-semibold text-[#4F46E5]">
                              Most popular
                            </span>
                          )}
                        </div>
                        <span className="text-sm font-semibold text-[#111827]">
                          {plan.price}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#64748B] leading-relaxed">{plan.desc}</p>
                      <div className="mt-2.5 flex items-center justify-between text-[11px]">
                        <span className="text-[#9CA3AF]">Click to view QR payment</span>
                        <span className="flex items-center gap-1 font-medium text-[#4F46E5]">
                          <QrCode className="h-3 w-3" /> Pay / Activate
                        </span>
                      </div>
                    </div>
                  ))}

                  <div className="rounded-md border border-[#E5E7EB] bg-[#FAFBFC] p-3 text-xs">
                    <p className="font-semibold text-[#0F1729]">Schedule a Firm Demo</p>
                    <p className="mt-0.5 text-[#64748B]">
                      We walk you through rules setup and batch OCR pipelines.
                    </p>
                    <a
                      href="mailto:support@legacylogicpro.me?subject=Demo Request — Legacy Logic Pro"
                      className="mt-2 inline-flex items-center gap-1.5 text-[#4F46E5] hover:underline font-medium"
                    >
                      <Mail className="h-3.5 w-3.5" /> support@legacylogicpro.me
                    </a>
                  </div>
                </>
              ) : (
                <div className="text-center py-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPlan(null)}
                    className="mb-4 inline-flex items-center text-xs text-[#64748B] hover:text-[#0F1729]"
                  >
                    ← Back to plans
                  </button>

                  <div className="mb-2 inline-block rounded-full px-3 py-1 text-xs font-semibold bg-[#EEF2FF] text-[#4F46E5]">
                    {selectedPlan} — {activePlan?.price}
                  </div>

                  <p className="mb-4 text-xs text-[#64748B]">
                    Scan QR to activate your firm subscription
                  </p>

                  <div className="mx-auto h-48 w-48 overflow-hidden rounded-md border border-[#E5E7EB] bg-[#F8FAFC]">
                    <img
                      src={activePlan?.qr}
                      alt={`${selectedPlan} payment QR`}
                      className="h-full w-full object-contain"
                      onError={(e) => {
                        const t = e.currentTarget
                        t.style.display = "none"
                        if (t.parentElement) {
                          t.parentElement.innerHTML =
                            `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:#94A3B8;font-size:11px;padding:12px"><span>QR image: ${activePlan?.qr}</span></div>`
                        }
                      }}
                    />
                  </div>

                  <p className="mt-4 text-xs text-[#64748B]">
                    After payment, send UTR / Txn ID to
                  </p>
                  <a
                    href="mailto:support@legacylogicpro.me"
                    className="text-xs font-medium text-[#4F46E5] underline hover:text-[#4338CA]"
                  >
                    support@legacylogicpro.me
                  </a>
                  <p className="mt-1 text-[11px] text-[#9CA3AF]">
                    Activated within 9am-9pm IST
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Reassuring privacy footer */}
        <div className="mx-auto mt-12 flex w-full max-w-[380px] items-center gap-2 pt-6 text-xs text-[#9CA3AF] md:mx-0 md:ml-[10%] lg:ml-[15%]">
          <Shield className="h-3.5 w-3.5 text-[#9CA3AF] shrink-0" />
          <span>Files processed in memory. Nothing stored.</span>
        </div>
      </div>
    </div>
  )
}
