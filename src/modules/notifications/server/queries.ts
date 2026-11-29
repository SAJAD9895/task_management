import "server-only"

import { createClient } from "@/lib/supabase/server"

export type NotificationRow = {
  id: string
  type: string
  title: string
  message: string
  link: string | null
  readAt: string | null
  createdAt: string
}

export async function listNotifications(businessId: string, limit = 50): Promise<NotificationRow[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, message, link, read_at, created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit)
  return (data ?? []).map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    link: n.link,
    readAt: n.read_at,
    createdAt: n.created_at,
  }))
}

export async function unreadCount(businessId: string): Promise<number> {
  const supabase = await createClient()
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .is("read_at", null)
  return count ?? 0
}



export async function getPreferences(): Promise<Record<string, boolean>> {
  const supabase = await createClient()
  const { data } = await supabase.from("notification_preferences").select("notification_type, enabled")
  return Object.fromEntries((data ?? []).map((p) => [p.notification_type, p.enabled]))
}
