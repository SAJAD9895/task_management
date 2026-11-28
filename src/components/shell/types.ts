/** Data the application shell needs. Serializable: passed from Server to Client Components. */

export type BusinessRole = "owner" | "manager" | "employee" | "auditor"

export type ShellUser = {
  id: string
  fullName: string
  email: string
  avatarUrl: string | null
}

export type ShellBusiness = {
  id: string
  name: string
  logoUrl: string | null
  role: BusinessRole
}

export type ShellNotification = {
  id: string
  title: string
  message: string
  createdAt: string
  readAt: string | null
  href?: string
}

export type ShellContext = {
  user: ShellUser | null
  businesses: ShellBusiness[]
  activeBusinessId: string | null
  notifications: ShellNotification[]
  unreadCount: number
}

export const ROLE_LABELS: Record<BusinessRole, string> = {
  owner: "Owner",
  manager: "Manager",
  employee: "Employee",
  auditor: "Auditor",
}
