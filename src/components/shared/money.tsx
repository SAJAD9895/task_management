import { formatMoney } from "@/lib/format"
import { cn } from "@/lib/utils"

type MoneyProps = {
  /** Decimal string straight from NUMERIC(18,2), e.g. "1250.00". Never a JS float. */
  amount: string
  currency: string
  locale?: string
  /** Colour negative values as losses. Off by default: colour should carry meaning. */
  signed?: boolean
  className?: string
}

export function Money({ amount, currency, locale, signed = false, className }: MoneyProps) {
  const text = formatMoney(amount, currency, locale)
  const negative = text.startsWith("-")
  return (
    <span className={cn("numeric whitespace-nowrap", signed && negative && "text-destructive", className)}>{text}</span>
  )
}
