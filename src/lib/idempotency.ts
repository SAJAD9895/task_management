/** Client-generated idempotency key: a retried submit never posts twice. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID()
}
