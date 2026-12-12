import { calculateTotalPrice } from './bookings.helpers';

describe('calculateTotalPrice', () => {
  it('computes exact totals in integer cents without floating point drift', () => {
    expect(calculateTotalPrice(19.99, 3)).toBe(59.97);
    expect(calculateTotalPrice(0.1, 3)).toBe(0.3);
    expect(calculateTotalPrice(10.1, 7)).toBe(70.7);
  });

  it('handles zero price, single ticket, and large values accurately', () => {
    expect(calculateTotalPrice(0, 5)).toBe(0);
    expect(calculateTotalPrice(42.5, 1)).toBe(42.5);
    expect(calculateTotalPrice(99999.99, 100)).toBe(9999999);
  });
});
