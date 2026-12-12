/**
 * Computes total booking price in integer cents (`Math.round(ticketPrice * 100) * tickets / 100`)
 * to prevent IEEE-754 floating-point drift (e.g. `19.99 * 3 === 59.97`, `0.1 * 3 === 0.3`).
 */
export function calculateTotalPrice(ticketPrice: number, tickets: number): number {
  const unitPriceCents = Math.round(ticketPrice * 100);
  return (unitPriceCents * tickets) / 100;
}
