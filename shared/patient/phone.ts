/**
 * Indian mobile numbers (CH-09). A number is kept as its 10 digits, starting 6–9, so "+91 98450 12345",
 * "098450-12345" and "9845012345" are one number. Anything else (a landline, an ABHA number, a typo)
 * is not a phone.
 */
const PREFIXES = ["", "0", "91", "091", "0091"];

export function normalizePhone(input: string): string | null {
  if (input.length > 24 || /[^\d\s+().-]/.test(input)) return null;
  const digits = input.replace(/\D/g, "");
  for (const p of PREFIXES) {
    if (digits.length === p.length + 10 && digits.startsWith(p)) {
      const rest = digits.slice(p.length);
      return /^[6-9]\d{9}$/.test(rest) ? rest : null;
    }
  }
  return null;
}

/** A phone as logs and screens show it: "98xxxxxx21". Never log the full number. */
export function maskedPhone(phone: string): string {
  return phone.length < 4 ? "xxxx" : `${phone.slice(0, 2)}${"x".repeat(phone.length - 4)}${phone.slice(-2)}`;
}
