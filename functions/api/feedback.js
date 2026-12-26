const OWNER_EMAIL = "kuja1739@gmail.com";

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env.EMAIL_WEBHOOK_URL) {
    return Response.json(
      { error: "Feedback email sender is not configured yet. Use 'Email me' below." },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 100) : "";
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, 160) : "";
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, 4000) : "";

  if (!name) {
    return Response.json({ error: "Please enter your name." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
  }
  if (message.length < 3) {
    return Response.json({ error: "Please write a short message." }, { status: 400 });
  }

  const now = new Date();
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  const sentFormatted = `${parts.day} ${parts.month}, ${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;

  const subject = `my-notes Feedback from ${name}`;
  const text = [
    `Name: ${name}`,
    `Reply-To Email: ${email}`,
    `Sent: ${sentFormatted}`,
    "",
    message,
  ].join("\n");

  try {
    const res = await fetch(env.EMAIL_WEBHOOK_URL, {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: (env.EMAIL_WEBHOOK_SECRET || "").trim(),
        to: OWNER_EMAIL,
        subject,
        text,
        code: subject,
      }),
    });
    const reply = (await res.text()).trim();
    if (!res.ok || /unauthorized|syntaxerror|referenceerror|typeerror/i.test(reply)) {
      return Response.json(
        { error: "Could not deliver feedback right now. Please use 'Email me' below." },
        { status: 502 }
      );
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json(
      { error: "Network error delivering feedback. Please use 'Email me' below." },
      { status: 502 }
    );
  }
}
