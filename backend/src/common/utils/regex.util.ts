/**
 * Escapes all regular expression metacharacters so user-supplied strings are
 * matched literally in MongoDB `$regex` queries without ReDoS or syntax crashes.
 */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
