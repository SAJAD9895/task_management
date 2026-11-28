import { Construction } from "lucide-react"

import type { Phase } from "@/config/navigation"
import { PageContainer, PageHeader } from "./page"
import { EmptyState } from "./states"

const PHASE_NAMES: Record<Phase, string> = {
  1: "Project foundation",
  2: "Authentication and multi-tenancy",
  3: "Main dashboard",
  4: "Task management",
  5: "Daily finance",
  6: "Inventory management",
  7: "Approval engine",
  8: "Auditing and fraud detection",
  9: "Super Admin and SaaS",
  10: "Testing and deployment",
}

type ModulePlaceholderProps = {
  title: string
  phase: Phase
  section?: string
  description?: string
}

/**
 * Honest stand-in for a screen whose phase has not shipped. Shows no sample data.
 */
export function ModulePlaceholder({ title, phase, section, description }: ModulePlaceholderProps) {
  return (
    <PageContainer>
      <PageHeader title={title} description={description ?? (section ? `${section}` : undefined)} />
      <EmptyState
        icon={Construction}
        title="Not built yet"
        description={`This screen is delivered in Phase ${phase} — ${PHASE_NAMES[phase]}. It will show live data from your business once that phase is complete.`}
        className="min-h-72 flex-none py-16"
      />
    </PageContainer>
  )
}
