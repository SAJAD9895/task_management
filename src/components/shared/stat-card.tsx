import Link from "next/link"
import type { LucideIcon } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

type StatCardProps = {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  icon?: LucideIcon
  href?: string
  tone?: "default" | "warning" | "danger" | "success"
  className?: string
}

const TONES = {
  default: "text-muted-foreground",
  warning: "text-warning-foreground bg-warning/15",
  danger: "text-destructive bg-destructive/10",
  success: "text-success bg-success/10",
} as const

/** One number with a label. Links when `href` is given. No decorative trends. */
export function StatCard({ label, value, hint, icon: Icon, href, tone = "default", className }: StatCardProps) {
  const body = (
    <CardContent className="flex items-start justify-between gap-3">
      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="numeric text-2xl font-semibold tracking-tight">{value}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {Icon ? (
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md bg-muted", TONES[tone])}>
          <Icon className="size-4" aria-hidden />
        </span>
      ) : null}
    </CardContent>
  )
  return (
    <Card className={cn("gap-0 py-5", href && "transition-colors hover:border-primary/40", className)}>
      {href ? (
        <Link href={href} className="rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          {body}
        </Link>
      ) : (
        body
      )}
    </Card>
  )
}
