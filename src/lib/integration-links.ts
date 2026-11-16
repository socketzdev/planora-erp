// WhatsApp click-to-chat is a URL integration, not WhatsApp API or OTP/login.
// For Brazilian national phones (DDD + number), assume country code +55.
// Other countries require an explicit +country code to avoid wrong recipients.
export function whatsappChatUrl(phone: string): string | null {
  const input = phone.trim()
  if (!/^\+?[0-9()\s-]{8,25}$/.test(input)) return null
  const digits = input.replace(/\D/g, "")
  let international: string
  if (input.startsWith("+")) {
    if (digits.length < 10 || digits.length > 15 || digits.startsWith("0")) return null
    international = digits
  } else if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    international = digits
  } else if (digits.length === 10 || digits.length === 11) {
    international = "55" + digits
  } else {
    return null
  }
  return "https://wa.me/" + international
}
