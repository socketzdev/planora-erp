// Normalize international numbers without guessing a country code.
export function normalizeLoginPhone(value) {
  if (typeof value !== 'string' || value.length > 32 || !/^\+[0-9().\s-]+$/.test(value)) return null;
  const digits=value.replace(/[().\s-]/g,'');
  return /^\+[1-9][0-9]{7,14}$/.test(digits) ? digits : null;
}
