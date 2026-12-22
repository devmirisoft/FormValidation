type Recipient = { email: string; name: string };

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

async function deliver(to: Recipient, subject: string, text: string, required = false): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (apiKey && from) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to.email], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Mail provider returned HTTP ${response.status}`);
    return;
  }
  if (process.env.NODE_ENV !== "production") {
    console.log(`[mailer] ${subject} → ${to.name} <${to.email}>\n[mailer] ${text}`);
    return;
  }
  if (required) throw new Error("Signing email delivery is not configured");
  console.warn(`[mailer] no mail provider configured; "${subject}" for ${to.email} was not sent`);
}

export function sendInviteEmail(to: Recipient, rawToken: string): Promise<void> {
  return deliver(to, "Set your Omsons Filter Validation password", `${appUrl()}/set-password/${rawToken}`);
}

export function sendResetEmail(to: Recipient, rawToken: string): Promise<void> {
  return deliver(to, "Reset your Omsons Filter Validation password", `${appUrl()}/reset-password/${rawToken}`);
}

export function sendSignatureRequestEmail(to: Recipient, rawToken: string, requestNo: string): Promise<void> {
  return deliver(to, `Please sign filter validation request ${requestNo}`, `${appUrl()}/sign/${rawToken}\n\nThis signing link is valid for 72 hours.`, true);
}

/** An in-app notification, also by email. `href` is an app path. */
export function sendNoticeEmail(to: Recipient, title: string, body: string | null, href: string): Promise<void> {
  return deliver(to, title, [body, `${appUrl()}${href}`].filter(Boolean).join("\n\n"));
}

export function sendSignCodeEmail(to: Recipient, code: string, requestNo: string): Promise<void> {
  return deliver(to, `Your code to sign ${requestNo}`, `Your one-time code is ${code}. It expires in 10 minutes.`, true);
}
