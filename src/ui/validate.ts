const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** An email address, or a phone number with at least seven digits and nothing but digits and separators. */
export function isReachable(value: string): boolean {
  const text = value.trim();
  if (EMAIL.test(text)) return true;
  return /^[+()\d\s./-]+$/.test(text) && text.replace(/\D/g, '').length >= 7;
}
