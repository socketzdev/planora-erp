export function cleanVerificationCode(value) {
  return value.replace(/[^0-9]/g, '').slice(0, 6);
}

export function pasteVerificationCode(current, clipboard, start, end) {
  const digits = clipboard.replace(/[^0-9]/g, '');
  if (!digits) return { value: current, start, end };
  if (digits.length >= 6) return { value: digits.slice(0, 6), start: 6, end: 6 };
  const capacity = Math.max(0, 6 - (current.length - (end - start)));
  const inserted = digits.slice(0, capacity);
  if (!inserted) return { value: current, start, end };
  const value = current.slice(0, start) + inserted + current.slice(end);
  const cursor = start + inserted.length;
  return { value, start: cursor, end: cursor };
}
