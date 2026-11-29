"use client"

import Link from "next/link"
import { useMemo } from "react"

import { DataTable, dataTableColumnHelper } from "@/components/shared/data-table"
import { Money } from "@/components/shared/money"
import { StatusBadge } from "@/components/shared/status-badge"
import { formatDate, humanize } from "@/lib/format"
import type { ApprovalRow } from "../server/queries"
import { ENTITY_LABELS } from "../types"

const col = dataTableColumnHelper<ApprovalRow>()

export function ApprovalsTable({ rows, currency, caption, empty }: { rows: ApprovalRow[]; currency: string; caption: string; empty: string }) {
  const columns = useMemo(
    () =>
      col.columns([
        col.accessor("title", {
          header: "Request",
          cell: (i) => (
            <Link href={`/approvals/${i.row.original.id}`} className="grid font-medium hover:underline">
              {i.getValue()}
              <span className="text-xs font-normal text-muted-foreground">{ENTITY_LABELS[i.row.original.entityType] ?? humanize(i.row.original.entityType)}</span>
            </Link>
          ),
        }),
        col.accessor("amount", {
          header: "Amount",
          enableSorting: false,
          cell: (i) => (i.getValue() ? <Money amount={i.getValue()!} currency={currency} /> : <span className="text-muted-foreground">—</span>),
        }),
        col.accessor("requesterName", { header: "Requested by" }),
        col.accessor("status", {
          header: "Status",
          cell: (i) => {
            const r = i.row.original
            return r.status === "pending" ? (
              <StatusBadge status="pending" label={`Step ${r.currentStep}/${r.totalSteps} · ${humanize(r.currentRole ?? "")}`} />
            ) : (
              <StatusBadge status={r.status} />
            )
          },
        }),
        col.accessor("createdAt", { header: "Submitted", sortFn: "datetime", cell: (i) => <span className="numeric whitespace-nowrap">{formatDate(i.getValue())}</span> }),
      ]),
    [currency],
  )
  return <DataTable caption={caption} columns={columns} data={rows} getRowId={(r) => r.id} empty={empty} />
}
