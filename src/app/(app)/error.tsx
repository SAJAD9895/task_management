"use client"

import { useEffect } from "react"

import { PageContainer } from "@/components/shared/page"
import { ErrorState } from "@/components/shared/states"

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Monitoring hook-up lands in Phase 10; keep the digest visible in logs for now.
    console.error(error)
  }, [error])

  return (
    <PageContainer>
      <ErrorState
        description={error.digest ? `We couldn't load this page. Reference: ${error.digest}` : undefined}
        onRetry={reset}
        className="min-h-80"
      />
    </PageContainer>
  )
}
