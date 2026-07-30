/**
 * Templates are pure JSON (no functions, dates as ISO strings), so a
 * JSON round-trip is a safe and dependency-free deep clone.
 */
export const deepClone = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value)) as T
