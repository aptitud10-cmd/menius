/**
 * Titular mientras se cocina, según el plato principal (el de mayor importe):
 * "Your omelette is on the griddle", "Your burger's on the grill"… Si no se
 * reconoce, "Your order's on the line" (la línea de cocina del diner).
 *
 * Lo usan el seguimiento (TicketTracker) y la tarjeta de Apple Wallet, para que
 * los dos digan lo mismo.
 */
export function cookingHeadline(items: { name: string; total: number }[]): string {
  const main = [...items].sort((a, b) => b.total - a.total)[0]?.name.toLowerCase() ?? "";
  if (/omelet/.test(main)) return "Your omelette is on the griddle";
  if (/pancake|waffle|french toast/.test(main)) return "Breakfast is on the griddle";
  if (/\beggs?\b|benedict/.test(main)) return "Your eggs are on the griddle";
  if (/burger/.test(main)) return "Your burger's on the grill";
  if (/steak|sirloin|chop|ribs?\b|lamb/.test(main)) return "Your steak's on the grill";
  return "Your order's on the line";
}
