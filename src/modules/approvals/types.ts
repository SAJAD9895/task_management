export const ENTITY_LABELS: Record<string, string> = {
  expense: "Expense",
  income: "Income",
  transfer: "Transfer",
  daily_closing: "Daily closing",
  stock_adjustment: "Stock adjustment",
  task_completion: "Task completion",
}

/** Where the underlying record lives in the app. */
export function entityHref(entityType: string, entityId: string): string | null {
  switch (entityType) {
    case "expense":
    case "income":
      return `/finance/transactions?id=${entityId}`
    case "transfer":
      return "/finance/transfers"
    case "daily_closing":
      return "/finance/daily-closing"
    case "stock_adjustment":
      return "/inventory/adjustments"
    case "task_completion":
      return `/tasks/${entityId}`
    default:
      return null
  }
}
