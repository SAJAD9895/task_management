"use client"

import Link from "next/link"
import { Bell, BellOff } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { formatRelative } from "@/lib/format"
import type { ShellNotification } from "./types"

type NotificationsMenuProps = {
  notifications: ShellNotification[]
  unreadCount: number
  /** Server Action marking notifications read (all when ids are omitted). */
  onRead?: (ids?: string[]) => Promise<unknown>
}

export function NotificationsMenu({ notifications, unreadCount, onRead }: NotificationsMenuProps) {
  const label = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={label}>
          <Bell aria-hidden />
          {unreadCount > 0 ? (
            <span
              aria-hidden
              className="numeric absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-medium">Notifications</p>
          {unreadCount > 0 ? (
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => void onRead?.()}>
              Mark all read
            </button>
          ) : null}
        </div>
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <BellOff className="size-5 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">You&apos;re all caught up</p>
            <p className="text-xs text-muted-foreground">Approvals, overdue tasks and alerts will show up here.</p>
          </div>
        ) : (
          <ScrollArea className="max-h-96">
            <ul className="divide-y">
              {notifications.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.href ?? "/notifications"}
                    onClick={() => {
                      if (!n.readAt) void onRead?.([n.id])
                    }}
                    className={cn(
                      "flex gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
                      !n.readAt && "bg-accent/40",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")}
                    />
                    <span className="grid gap-0.5">
                      <span className="font-medium">{n.title}</span>
                      <span className="line-clamp-2 text-muted-foreground">{n.message}</span>
                      <span className="text-xs text-muted-foreground">{formatRelative(n.createdAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
        <div className="border-t p-2">
          <Button variant="ghost" size="sm" className="w-full" asChild>
            <Link href="/notifications">View all notifications</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
