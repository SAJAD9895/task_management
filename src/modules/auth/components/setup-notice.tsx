import { Settings2 } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

/** Shown on auth pages while the Supabase project credentials are not configured. */
export function SupabaseSetupNotice() {
  return (
    <Alert>
      <Settings2 aria-hidden />
      <AlertTitle>Supabase is not connected yet</AlertTitle>
      <AlertDescription>
        Add <code className="text-xs">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code className="text-xs">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to{" "}
        <code className="text-xs">.env.local</code> and restart the server. See{" "}
        <code className="text-xs">docs/SUPABASE_SETUP.md</code>.
      </AlertDescription>
    </Alert>
  )
}
