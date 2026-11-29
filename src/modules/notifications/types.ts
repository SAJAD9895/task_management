/** In-app notification types users can switch off (shared by server and client). */
export const NOTIFICATION_TYPES = [
  { type: "task.assigned", label: "A task is assigned to me" },
  { type: "task.overdue", label: "My task is overdue" },
  { type: "task.review", label: "A task is ready for my review" },
  { type: "task.reviewed", label: "My task was verified or sent back" },
  { type: "task.comment", label: "Someone comments on my task" },
  { type: "approval.pending", label: "Something needs my approval" },
  { type: "approval.decided", label: "My request was decided" },
  { type: "inventory.low_stock", label: "A product runs low" },
  { type: "audit.alert", label: "A high-severity alert needs review" },
  { type: "support.reply", label: "Support replies to my ticket" },
] as const
