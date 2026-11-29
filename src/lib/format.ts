import { format as formatDateFns, formatDistanceToNowStrict, isValid, parseISO } from "date-fns"

/**
 * Money arrives from Postgres NUMERIC(18,2) as a decimal string (e.g. "-1234.50").
 * We never convert it to a JS float for arithmetic. For display we split the
 * string into integer and fraction parts and format the integer part with
 * BigInt, so values beyond Number.MAX_SAFE_INTEGER stay exact.
 */
const DECIMAL_PATTERN = /^(-)?(\d+)(?:\.(\d{1,2}))?$/

export function isDecimalString(value: string): boolean {
  return DECIMAL_PATTERN.test(value.trim())
}

export function formatMoney(amount: string | number, currency: string, locale = "en-IN"): string {
  // Numbers are accepted defensively (e.g. a column not selected as ::text) and fixed to 2 places.
  const text = typeof amount === "number" ? amount.toFixed(2) : amount
  const match = DECIMAL_PATTERN.exec(text.trim())
  if (!match) {
    throw new Error(`Invalid money amount "${amount}": expected a decimal string with up to 2 places`)
  }
  const [, sign, integerPart, fractionPart = ""] = match
  const fraction = fractionPart.padEnd(2, "0")
  const isNegative = sign === "-" && (BigInt(integerPart) !== BigInt(0) || fraction !== "00")

  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

  // Format the integer magnitude exactly via BigInt, then splice in the fraction.
  const parts = formatter.formatToParts(BigInt(integerPart))
  let out = ""
  for (const part of parts) {
    if (part.type === "fraction") out += fraction
    else out += part.value
  }
  return isNegative ? `-${out}` : out
}

export function formatDate(value: string | Date, pattern = "d MMM yyyy"): string {
  const date = typeof value === "string" ? parseISO(value) : value
  return isValid(date) ? formatDateFns(date, pattern) : "—"
}

export function formatRelative(value: string | Date): string {
  const date = typeof value === "string" ? parseISO(value) : value
  return isValid(date) ? `${formatDistanceToNowStrict(date)} ago` : "—"
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return "?"
  const first = words[0]?.[0] ?? ""
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : ""
  return (first + last).toUpperCase()
}

/** Quantities arrive as NUMERIC(18,3) strings; show without trailing zeros. */
export function formatQuantity(value: string | number, unit?: string): string {
  const text = typeof value === "number" ? String(value) : value
  const [int = "0", frac = ""] = text.split(".")
  const trimmed = frac.replace(/0+$/, "")
  const grouped = BigInt(int.replace("-", "") || "0").toLocaleString("en-IN")
  const out = `${int.startsWith("-") ? "-" : ""}${grouped}${trimmed ? `.${trimmed}` : ""}`
  return unit ? `${out} ${unit}` : out
}

/** "in_progress" → "In progress". */
export function humanize(value: string): string {
  const s = value.replaceAll("_", " ").replaceAll(".", " ")
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function toDateInput(date: Date): string {
  return formatDateFns(date, "yyyy-MM-dd")
}
