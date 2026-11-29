"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** From/to date filter stored in the URL (?from=&to=) so views are shareable. */
export function DateRangeFilter({ from, to }: { from: string; to: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const update = (key: "from" | "to", value: string) => {
    const next = new URLSearchParams(params.toString())
    if (value) next.set(key, value)
    else next.delete(key)
    router.replace(`${pathname}?${next.toString()}`)
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="grid gap-1">
        <Label htmlFor="range-from" className="text-xs text-muted-foreground">From</Label>
        <Input id="range-from" type="date" defaultValue={from} max={to} onChange={(e) => update("from", e.target.value)} className="h-8 w-40" />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="range-to" className="text-xs text-muted-foreground">To</Label>
        <Input id="range-to" type="date" defaultValue={to} min={from} onChange={(e) => update("to", e.target.value)} className="h-8 w-40" />
      </div>
    </div>
  )
}
