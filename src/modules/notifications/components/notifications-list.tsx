"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTransition } from "react"

import { Button } from "@/components/ui/button"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { NotificationRow } from "../server/queries"
import { markNotificationsRead } from "../server/actions"

export function NotificationsList({ notifications }: { notifications: NotificationRow[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const unread = notifications.filter((n) => !n.readAt).length
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{unread > 0 ? `${unread} unread` : "All caught up"}</p>
        <Button variant="outline" size="sm" disabled={unread === 0 || pending} onClick={() => start(async () => { await markNotificationsRead(); router.refresh() })}>
          Mark all as read
        </Button>
      </div>
      <ul className="divide-y overflow-hidden rounded-lg border bg-surface">
        {notifications.map((n) => (
          <li key={n.id}>
            <Link
              href={n.link ?? "/notifications"}
              onClick={() => { if (!n.readAt) void markNotificationsRead([n.id]) }}
              className={cn("flex gap-3 px-4 py-3 text-sm hover:bg-muted/50", !n.readAt && "bg-accent/40")}
            >
              <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} />
              <span className="grid flex-1 gap-0.5">
                <span className="font-medium">{n.title}</span>
                {n.message ? <span className="text-muted-foreground">{n.message}</span> : null}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(n.createdAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
