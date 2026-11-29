import { format, isValid, parseISO, subDays } from "date-fns"

/** Read a ?from=&to= date range with sane defaults (last 30 days) and bounds. */
export function dateRange(params: Record<string, string | string[] | undefined>, days = 30) {
  const today = new Date()
  const read = (key: string) => {
    const v = params[key]
    const d = typeof v === "string" ? parseISO(v) : null
    return d && isValid(d) ? d : null
  }
  let to = read("to") ?? today
  let from = read("from") ?? subDays(to, days)
  if (from > to) [from, to] = [to, from]
  return { from: format(from, "yyyy-MM-dd"), to: format(to, "yyyy-MM-dd") }
}

export function param(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = params[key]
  return typeof v === "string" && v.length > 0 && v.length < 200 ? v : undefined
}
