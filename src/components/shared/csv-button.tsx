"use client"

import { Download } from "lucide-react"

import { Button } from "@/components/ui/button"

type Row = Record<string, string | number | boolean | null | undefined>

function escape(value: Row[string]): string {
  const text = value === null || value === undefined ? "" : String(value)
  // Neutralise spreadsheet formula injection and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function toCsv(rows: Row[]): string {
  if (rows.length === 0) return ""
  const headers = Object.keys(rows[0]!)
  return [headers.join(","), ...rows.map((r) => headers.map((h) => escape(r[h])).join(","))].join("\n")
}

/** Download the given rows as CSV (built in the browser; nothing leaves the page). */
export function CsvButton({ rows, filename }: { rows: Row[]; filename: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={rows.length === 0}
      onClick={() => {
        const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`
        a.click()
        URL.revokeObjectURL(url)
      }}
    >
      <Download aria-hidden />
      Export CSV
    </Button>
  )
}
