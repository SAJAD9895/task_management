import { Badge } from "@/components/ui/badge"
import { humanize } from "@/lib/format"
import { cn } from "@/lib/utils"

type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "muted"

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "border-border text-foreground",
  info: "border-info/40 bg-info/10 text-info",
  success: "border-success/40 bg-success/10 text-success",
  warning: "border-warning/50 bg-warning/15 text-warning-foreground",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
  muted: "border-border bg-muted text-muted-foreground",
}

/** Status → tone. Colour carries meaning only; unknown values stay neutral. */
const STATUS_TONES: Record<string, Tone> = {
  // generic
  active: "success", archived: "muted", draft: "muted", cancelled: "muted", closed: "muted",
  pending: "warning", pending_approval: "warning", changes_requested: "warning", trialing: "info",
  approved: "success", posted: "success", completed: "success", resolved: "success", verified: "success", succeeded: "success",
  rejected: "danger", reversed: "muted", failed: "danger", past_due: "danger", suspended: "danger", disputed: "danger",
  // tasks
  assigned: "info", in_progress: "info", in_review: "warning",
  // alerts & findings
  new: "danger", under_investigation: "warning", confirmed_issue: "danger", false_positive: "muted", open: "warning", accepted_risk: "muted",
  // severity / priority
  low: "muted", medium: "info", high: "warning", critical: "danger", urgent: "danger", normal: "neutral",
  submitted: "success", in_progress_audit: "info",
}

export function StatusBadge({ status, label, tone, className }: { status: string; label?: string; tone?: Tone; className?: string }) {
  return (
    <Badge variant="outline" className={cn("font-medium whitespace-nowrap", TONE_CLASSES[tone ?? STATUS_TONES[status] ?? "neutral"], className)}>
      {label ?? humanize(status)}
    </Badge>
  )
}
