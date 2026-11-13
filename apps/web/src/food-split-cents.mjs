// Divide em centavos inteiros, distribuindo os centavos residuais
// entre as primeiras pessoas. A soma nunca muda (sem arredondamento perdido).
export function splitCents(totalCents, people) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0 || totalCents > 10_000_000_000
    || !Number.isInteger(people) || people < 1 || people > 30)
    throw new RangeError('INVALID_SPLIT');
  const base = Math.floor(totalCents / people);
  const remainder = totalCents % people;
  return Array.from({ length: people }, (_, index) => base + (index < remainder ? 1 : 0));
}
