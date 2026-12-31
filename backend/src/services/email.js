/**
 * Lightweight email dispatcher.
 * Uses Resend API when RESEND_API_KEY is configured; otherwise logs a clean preview
 * so local demos work reliably without external email credentials.
 */
async function sendQueueEmail({ to, subject, text }) {
  if (!to) return { sent: false, mode: 'skipped' };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log(`[Email Preview] To: ${to} | Subject: ${subject} | Body: ${text}`);
    return { sent: true, mode: 'console-preview' };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'BasFive <alerts@basfive.app>',
        to: [to],
        subject,
        text,
      }),
    });
    if (!res.ok) {
      console.warn('[Email] Resend request failed:', res.status);
      return { sent: false, mode: 'resend-error' };
    }
    return { sent: true, mode: 'resend' };
  } catch (err) {
    console.warn('[Email] Send error:', err.message);
    return { sent: false, mode: 'error' };
  }
}

module.exports = { sendQueueEmail };
