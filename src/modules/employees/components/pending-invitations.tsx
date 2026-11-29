"use client"

import { ConfirmButton } from "@/components/shared/confirm-button"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDate } from "@/lib/format"
import type { InvitationRow } from "../server/queries"
import { revokeInvitation } from "../server/actions"

export function PendingInvitations({ invitations }: { invitations: InvitationRow[] }) {
  if (invitations.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pending invitations</CardTitle>
        <CardDescription>People who have been invited but haven&apos;t joined yet.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <ul className="divide-y border-t">
          {invitations.map((inv) => {
            const expired = new Date(inv.expiresAt) <= new Date()
            return (
              <li key={inv.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-3 text-sm">
                <span className="min-w-48 flex-1 font-medium">{inv.email}</span>
                <span className="text-muted-foreground">
                  {inv.roleName}
                  {inv.departmentName ? ` · ${inv.departmentName}` : ""}
                </span>
                <span className={expired ? "text-destructive" : "text-muted-foreground"}>
                  {expired ? "Expired" : `Expires ${formatDate(inv.expiresAt)}`}
                </span>
                <ConfirmButton
                  title={`Revoke the invitation for ${inv.email}?`}
                  description="The link stops working immediately. You can send a new invitation later."
                  confirmLabel="Revoke"
                  destructive
                  action={() => revokeInvitation(inv.id)}
                >
                  <Button variant="ghost" size="sm">
                    Revoke
                  </Button>
                </ConfirmButton>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
