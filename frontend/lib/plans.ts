export type PlanName = "starter" | "pro" | "elite"

export const PLAN_LIMITS: Record<PlanName, {
  label: string
  price: string
  maxClients: number
  maxUploadsPerMonth: number
  maxUsers: number
  aiChat: boolean
  rulesEngine: boolean
  apiAccess: boolean
}> = {
  starter: {
    label: "Starter",
    price: "₹999/month",
    maxClients: 20,
    maxUploadsPerMonth: 100,
    maxUsers: 2,
    aiChat: false,
    rulesEngine: true,
    apiAccess: false,
  },
  pro: {
    label: "Pro",
    price: "₹1,999/month",
    maxClients: 75,
    maxUploadsPerMonth: 500,
    maxUsers: 8,
    aiChat: true,
    rulesEngine: true,
    apiAccess: false,
  },
  elite: {
    label: "Elite",
    price: "₹4,499/month",
    maxClients: Infinity,
    maxUploadsPerMonth: Infinity,
    maxUsers: Infinity,
    aiChat: true,
    rulesEngine: true,
    apiAccess: true,
  },
}

export function getPlanLimits(plan: string) {
  return PLAN_LIMITS[(plan as PlanName)] ?? PLAN_LIMITS.starter
}

export function isUnlimited(val: number) {
  return val === Infinity
}