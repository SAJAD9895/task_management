"use client"

import { MoreHorizontal } from "lucide-react"
import { useMemo, useState } from "react"

import { ConfirmDialog } from "@/components/shared/confirm-button"
import { DataTable, dataTableColumnHelper } from "@/components/shared/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { formatDate } from "@/lib/format"
import type { MemberRow } from "../server/queries"
import { setMemberStatus } from "../server/actions"
import { EditMemberDialog } from "./edit-member-dialog"
import type { Option } from "./options"

type MembersTableProps = {
  members: MemberRow[]
  roles: Option[]
  departments: Option[]
  canManage: boolean
  currentUserId: string
}

const col = dataTableColumnHelper<MemberRow>()

export function MembersTable({ members, roles, departments, canManage, currentUserId }: MembersTableProps) {
  const [editing, setEditing] = useState<MemberRow | null>(null)
  const [confirming, setConfirming] = useState<MemberRow | null>(null)
  const confirmingSuspended = confirming?.status === "suspended"

  const columns = useMemo(
    () =>
      col.columns([
        col.accessor("fullName", {
          header: "Name",
          cell: (info) => (
            <div className="grid min-w-40">
              <span className="font-medium">
                {info.getValue()}
                {info.row.original.userId === currentUserId ? (
                  <span className="text-muted-foreground"> (you)</span>
                ) : null}
              </span>
              <span className="text-xs text-muted-foreground">{info.row.original.email}</span>
            </div>
          ),
        }),
        col.accessor((m) => m.role.name, { id: "role", header: "Role" }),
        col.accessor((m) => m.department?.name ?? "", {
          id: "department",
          header: "Department",
          cell: (info) => info.getValue() || <span className="text-muted-foreground">—</span>,
        }),
        col.accessor("status", {
          header: "Status",
          cell: (info) =>
            info.getValue() === "active" ? (
              <Badge variant="outline" className="border-success/40 text-success">
                Active
              </Badge>
            ) : (
              <Badge variant="outline" className="text-muted-foreground">
                Suspended
              </Badge>
            ),
        }),
        col.accessor("joinedAt", {
          header: "Joined",
          sortFn: "datetime",
          cell: (info) => <span className="numeric whitespace-nowrap">{formatDate(info.getValue())}</span>,
        }),
        col.display({
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          cell: (info) => {
            const m = info.row.original
            if (!canManage || m.userId === currentUserId) return null
            const suspended = m.status === "suspended"
            return (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${m.fullName}`}>
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setEditing(m)}>Change role or department</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant={suspended ? "default" : "destructive"} onSelect={() => setConfirming(m)}>
                    {suspended ? "Restore access" : "Suspend access"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )
          },
        }),
      ]),
    [canManage, currentUserId],
  )

  return (
    <>
      <DataTable caption="Employees" columns={columns} data={members} getRowId={(m) => m.membershipId} />
      {editing ? (
        <EditMemberDialog
          member={editing}
          roles={roles}
          departments={departments}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
        />
      ) : null}
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null)
        }}
        title={confirmingSuspended ? `Restore access for ${confirming?.fullName}?` : `Suspend ${confirming?.fullName}?`}
        description={
          confirmingSuspended
            ? "They will be able to sign in to this business again with their current role."
            : "They will immediately lose access to this business. Their history is kept and access can be restored later."
        }
        confirmLabel={confirmingSuspended ? "Restore access" : "Suspend access"}
        destructive={!confirmingSuspended}
        action={() =>
          setMemberStatus({
            membershipId: confirming?.membershipId ?? "",
            status: confirmingSuspended ? "active" : "suspended",
          })
        }
      />
    </>
  )
}
