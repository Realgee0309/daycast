export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() || process.env.SMTP_URL?.trim());
}

/** Sends mail only when an email provider is configured. Otherwise the caller keeps the on-screen fallback. */
export async function sendMail(message: MailMessage): Promise<{ sent: boolean; reason?: string }> {
  const resend = process.env.RESEND_API_KEY?.trim();
  if (resend) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${resend}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.MAIL_FROM?.trim() || "Daycast <noreply@daycast.app>",
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
    });
    if (!response.ok) return { sent: false, reason: "The email provider refused the message." };
    return { sent: true };
  }
  if (process.env.SMTP_URL?.trim()) {
    return { sent: false, reason: "SMTP_URL is set, but this build sends mail through Resend when RESEND_API_KEY is present." };
  }
  return { sent: false, reason: "Email is not configured." };
}
