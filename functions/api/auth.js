const encoder = new TextEncoder();

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64Url(str) {
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  return atob(padded);
}

async function hashPassword(password, saltHex) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode(saltHex),
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return toHex(bits);
}

function getSigningSecret(env, request = null) {
  const configured = env?.AUTH_SECRET || env?.SYNC_TOKEN_HASH;
  if (configured) return configured;
  if (request) {
    try {
      const host = new URL(request.url).hostname;
      if (host === "localhost" || host === "127.0.0.1") {
        return "notepad-local-dev-secret";
      }
    } catch {
      // ignore invalid URL
    }
  }
  throw new Error("Server signing secret (AUTH_SECRET) is not configured.");
}

async function checkAccountLimit(env, key, maxHits, windowMs) {
  if (!env.DB) return { allowed: true };
  const now = Date.now();
  try {
    const row = await env.DB.prepare("SELECT hits, window_start FROM rate_limits WHERE ip_key = ?")
      .bind(key)
      .first();
    if (!row || now - row.window_start > windowMs) {
      return { allowed: true, hits: 0 };
    }
    if (row.hits >= maxHits) {
      const retrySec = Math.max(1, Math.ceil((windowMs - (now - row.window_start)) / 1000));
      return { allowed: false, retrySec, hits: row.hits };
    }
    return { allowed: true, hits: row.hits };
  } catch {
    return { allowed: true, hits: 0 };
  }
}

async function recordAccountFailure(env, key, windowMs) {
  if (!env.DB) return 0;
  const now = Date.now();
  try {
    const row = await env.DB.prepare("SELECT hits, window_start FROM rate_limits WHERE ip_key = ?")
      .bind(key)
      .first();
    if (!row || now - row.window_start > windowMs) {
      await env.DB.prepare(
        "INSERT INTO rate_limits (ip_key, hits, window_start) VALUES (?, 1, ?) ON CONFLICT(ip_key) DO UPDATE SET hits = 1, window_start = excluded.window_start"
      )
        .bind(key, now)
        .run();
      return 1;
    }
    const nextHits = row.hits + 1;
    await env.DB.prepare("UPDATE rate_limits SET hits = ? WHERE ip_key = ?")
      .bind(nextHits, key)
      .run();
    return nextHits;
  } catch {
    return 0;
  }
}

async function clearAccountLimit(env, key) {
  if (!env.DB) return;
  try {
    await env.DB.prepare("DELETE FROM rate_limits WHERE ip_key = ?").bind(key).run();
  } catch {
    // ignore
  }
}

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function getServerWrapKey(env) {
  const secretHash = await crypto.subtle.digest("SHA-256", encoder.encode(getSigningSecret(env)));
  return crypto.subtle.importKey("raw", secretHash, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function wrapDataKey(rawB64, env) {
  const key = await getServerWrapKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(rawB64));
  return `${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipher))}`;
}

async function unwrapDataKey(wrapped, env) {
  if (!wrapped || !wrapped.includes(":")) return null;
  const [ivB64, cipherB64] = wrapped.split(":");
  try {
    const key = await getServerWrapKey(env);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(ivB64) },
      key,
      base64ToBytes(cipherB64)
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return toHex(buf);
}

async function sendNoticeToAllEmails(env, userRow, subject, textBody) {
  if (!env.EMAIL_WEBHOOK_URL) return;
  const targets = [userRow.username, userRow.recovery_email, userRow.recovery_email_2].filter(Boolean);
  await Promise.allSettled(
    targets.map((to) =>
      fetch(env.EMAIL_WEBHOOK_URL, {
        method: "POST",
        signal: AbortSignal.timeout(12000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret: (env.EMAIL_WEBHOOK_SECRET || "").trim(),
          to,
          subject,
          text: textBody,
          code: subject,
        }),
      })
    )
  );
}

export async function runAccountLifecycleMaintenance(env) {
  if (!env.DB) return;
  const nowIso = new Date().toISOString();
  try {
    // 1. Permanently delete accounts whose 30-day deactivation window has expired
    const { results: expired } = await env.DB.prepare(
      "SELECT id, username, recovery_email, recovery_email_2 FROM users WHERE delete_scheduled_at IS NOT NULL AND delete_scheduled_at <= ?"
    )
      .bind(nowIso)
      .all();

    for (const u of expired || []) {
      await sendNoticeToAllEmails(
        env,
        u,
        "my-notes Account Deleted",
        "Your 30-day deactivation period ended and your my-notes account and data have been permanently deleted."
      );
      await env.DB.batch([
        env.DB.prepare("DELETE FROM entries WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM books WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM dictionary_words WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM users WHERE id = ?").bind(u.id),
      ]);
    }

    // 2. Send 28th-day reminder (<= 2 days remaining before deletion)
    const twoDaysAhead = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const { results: reminders } = await env.DB.prepare(
      "SELECT id, username, recovery_email, recovery_email_2, delete_scheduled_at FROM users WHERE delete_scheduled_at IS NOT NULL AND delete_scheduled_at > ? AND delete_scheduled_at <= ? AND reminder_sent = 0"
    )
      .bind(nowIso, twoDaysAhead)
      .all();

    for (const u of reminders || []) {
      await sendNoticeToAllEmails(
        env,
        u,
        "my-notes Account Reminder: 2 Days Left to Recover",
        `Your deactivated my-notes account is scheduled for permanent deletion on ${u.delete_scheduled_at.slice(0, 10)}. Sign in before then to recover your account and notes.`
      );
      await env.DB.prepare("UPDATE users SET reminder_sent = 1 WHERE id = ?").bind(u.id).run();
    }
  } catch {
    // Non-fatal maintenance error
  }
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function signUserToken(user, env, request = null) {
  const payload = toBase64Url(
    JSON.stringify({
      uid: user.id,
      usr: user.email || user.username,
      name: user.name || "",
      rec: user.recovery_email || "",
      rec2: user.recovery_email_2 || "",
      iat: Date.now(),
    })
  );
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(getSigningSecret(env, request)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `u:${payload}.${toHex(sig)}`;
}

export async function verifyUserToken(token, env, request = null) {
  if (!token || !token.startsWith("u:")) return null;
  const raw = token.slice(2);
  const dotIdx = raw.indexOf(".");
  if (dotIdx <= 0) return null;
  const payloadB64 = raw.slice(0, dotIdx);
  const sigHex = raw.slice(dotIdx + 1);

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(getSigningSecret(env, request)),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const expectedSig = toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64)));
    if (expectedSig.length !== sigHex.length) return null;
    let diff = 0;
    for (let i = 0; i < expectedSig.length; i++) {
      diff |= expectedSig.charCodeAt(i) ^ sigHex.charCodeAt(i);
    }
    if (diff !== 0) return null;

    const parsed = JSON.parse(fromBase64Url(payloadB64));
    if (!parsed || !parsed.uid) return null;
    if (parsed.exp && Date.now() > parsed.exp) return null;

    if (env && env.DB) {
      const user = await env.DB.prepare(
        "SELECT id, deactivated_at FROM users WHERE id = ?"
      )
        .bind(parsed.uid)
        .first();
      if (!user || user.deactivated_at) {
        return null;
      }
    }

    return parsed;
  } catch {
    return null;
  }
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const auth = request.headers.get("Authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const token = m ? m[1].trim() : "";
  const user = await verifyUserToken(token, env, request);
  if (!user) {
    return Response.json({ error: "Not authenticated" }, { status: 401 });
  }
  return Response.json({
    ok: true,
    user: {
      id: user.uid,
      name: user.name || user.usr,
      email: user.usr,
      username: user.usr,
      recovery_email: user.rec || "",
      recovery_email_2: user.rec2 || "",
    },
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return Response.json({ error: "D1 binding DB is not configured." }, { status: 500 });
  }
  if (context.waitUntil) {
    context.waitUntil(runAccountLifecycleMaintenance(env));
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = body.action;
  const displayName = typeof body.name === "string" ? body.name.trim() : "";
  const rawEmail = typeof body.email === "string" ? body.email : body.username;
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  const rawRecovery = typeof body.recovery_email === "string" ? body.recovery_email.trim().toLowerCase() : "";
  const recoveryEmail = rawRecovery || null;
  const rawRecovery2 = typeof body.recovery_email_2 === "string" ? body.recovery_email_2.trim().toLowerCase() : "";
  const recoveryEmail2 = rawRecovery2 || null;
  const password = typeof body.password === "string" ? body.password : "";
  const isValidEmail = (v) => Boolean(v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));

  if (action === "register") {
    if (!displayName) {
      return Response.json({ error: "Please enter your name." }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return Response.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }
    if (recoveryEmail) {
      if (!isValidEmail(recoveryEmail)) {
        return Response.json({ error: "Please enter a valid recovery email address." }, { status: 400 });
      }
      if (recoveryEmail === email) {
        return Response.json({ error: "Recovery email must be different from your primary email." }, { status: 400 });
      }
    }
    if (password.length < 6) {
      return Response.json({ error: "Password must be at least 6 characters." }, { status: 400 });
    }

    const existing = await env.DB.prepare(
      "SELECT id, deactivated_at, delete_scheduled_at FROM users WHERE username = ? OR recovery_email = ? OR recovery_email_2 = ?"
    )
      .bind(email, email, email)
      .first();

    if (existing) {
      if (existing.deactivated_at) {
        if (existing.delete_scheduled_at && existing.delete_scheduled_at <= new Date().toISOString()) {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM entries WHERE user_id = ?").bind(existing.id),
            env.DB.prepare("DELETE FROM books WHERE user_id = ?").bind(existing.id),
            env.DB.prepare("DELETE FROM dictionary_words WHERE user_id = ?").bind(existing.id),
            env.DB.prepare("DELETE FROM users WHERE id = ?").bind(existing.id),
          ]);
        } else {
          return Response.json(
            { error: "This account is currently deactivated. Please sign in to reactivate your account." },
            { status: 409 }
          );
        }
      } else {
        return Response.json({ error: "An account with this email already exists." }, { status: 409 });
      }
    }

    for (const recCandidate of [recoveryEmail, recoveryEmail2].filter(Boolean)) {
      const existingRec = await env.DB.prepare(
        "SELECT id, deactivated_at FROM users WHERE username = ? OR recovery_email = ? OR recovery_email_2 = ?"
      )
        .bind(recCandidate, recCandidate, recCandidate)
        .first();
      if (existingRec) {
        if (existingRec.deactivated_at) {
          return Response.json(
            { error: "This recovery email belongs to a deactivated account. Please sign in to reactivate it." },
            { status: 409 }
          );
        }
        return Response.json(
          { error: "This recovery email is already linked to another account." },
          { status: 409 }
        );
      }
    }

    const saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const saltHex = toHex(saltBytes);
    const pwdHash = await hashPassword(password, saltHex);
    const rawDataKey = bytesToBase64(crypto.getRandomValues(new Uint8Array(32)));
    const dataKeyEnc = await wrapDataKey(rawDataKey, env);
    const now = new Date().toISOString();
    const user = {
      id: crypto.randomUUID(),
      name: displayName,
      email,
      username: email,
      recovery_email: recoveryEmail || "",
    };

    await env.DB.prepare(
      "INSERT INTO users (id, username, display_name, recovery_email, password_hash, password_salt, data_key_enc, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(user.id, user.email, user.name, recoveryEmail, pwdHash, saltHex, dataKeyEnc, now, now)
      .run();

    const token = await signUserToken(user, env, request);
    return Response.json({ ok: true, user, token, data_key: rawDataKey });
  }

  if (action === "login") {
    if (!email || !password) {
      return Response.json({ error: "Email and password are required." }, { status: 400 });
    }
    const loginLimitKey = `login_fail:${email}`;
    const loginLimit = await checkAccountLimit(env, loginLimitKey, 10, 15 * 60 * 1000);
    if (!loginLimit.allowed) {
      return Response.json(
        { error: `Too many failed sign-in attempts. Wait ${loginLimit.retrySec}s and try again.` },
        { status: 429, headers: { "Retry-After": String(loginLimit.retrySec) } }
      );
    }

    const row = await env.DB.prepare(
      "SELECT id, username, display_name, recovery_email, recovery_email_2, password_hash, password_salt, data_key_enc, deactivated_at, delete_scheduled_at FROM users WHERE username = ? OR recovery_email = ? OR recovery_email_2 = ?"
    )
      .bind(email, email, email)
      .first();

    if (!row) {
      await recordAccountFailure(env, loginLimitKey, 15 * 60 * 1000);
      return Response.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const computed = await hashPassword(password, row.password_salt);
    if (!timingSafeHexEqual(computed, row.password_hash)) {
      await recordAccountFailure(env, loginLimitKey, 15 * 60 * 1000);
      return Response.json({ error: "Invalid email or password." }, { status: 401 });
    }
    await clearAccountLimit(env, loginLimitKey);

    if (row.delete_scheduled_at && row.delete_scheduled_at <= new Date().toISOString()) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM entries WHERE user_id = ?").bind(row.id),
        env.DB.prepare("DELETE FROM books WHERE user_id = ?").bind(row.id),
        env.DB.prepare("DELETE FROM dictionary_words WHERE user_id = ?").bind(row.id),
        env.DB.prepare("DELETE FROM users WHERE id = ?").bind(row.id),
      ]);
      return Response.json({ error: "This account's 30-day recovery window has expired." }, { status: 403 });
    }

    if (row.deactivated_at) {
      await env.DB.prepare(
        "UPDATE users SET deactivated_at = NULL, delete_scheduled_at = NULL, reminder_sent = 0 WHERE id = ?"
      )
        .bind(row.id)
        .run();
    }

    const user = {
      id: row.id,
      name: row.display_name || row.username,
      email: row.username,
      username: row.username,
      recovery_email: row.recovery_email || "",
      recovery_email_2: row.recovery_email_2 || "",
    };
    const token = await signUserToken(user, env, request);
    const dataKey = row.data_key_enc ? await unwrapDataKey(row.data_key_enc, env) : null;
    return Response.json({ ok: true, user, token, data_key: dataKey });
  }

  if (action === "get_recovery_options") {
    if (!isValidEmail(email)) {
      return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    const row = await env.DB.prepare(
      "SELECT username, recovery_email, recovery_email_2 FROM users WHERE username = ? OR recovery_email = ? OR recovery_email_2 = ?"
    )
      .bind(email, email, email)
      .first();

    const mask = (addr) => {
      const [local, dom] = addr.split("@");
      const vis = local.slice(0, Math.min(2, local.length));
      return `${vis}***@${dom}`;
    };

    if (!row) {
      return Response.json({ ok: true, options: [] });
    }

    const options = [{ key: "primary", label: `Primary: ${mask(row.username)}` }];
    if (row.recovery_email) {
      options.push({ key: "recovery1", label: `Recovery 1: ${mask(row.recovery_email)}` });
    }
    if (row.recovery_email_2) {
      options.push({ key: "recovery2", label: `Recovery 2: ${mask(row.recovery_email_2)}` });
    }
    return Response.json({ ok: true, options });
  }

  if (action === "forgot_password") {
    if (!isValidEmail(email)) {
      return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (!env.EMAIL_WEBHOOK_URL) {
      return Response.json(
        { error: "Email OTP sender (EMAIL_WEBHOOK_URL) is not configured yet on Cloudflare." },
        { status: 503 }
      );
    }

    const row = await env.DB.prepare(
      "SELECT id, username, recovery_email, recovery_email_2 FROM users WHERE username = ? OR recovery_email = ? OR recovery_email_2 = ?"
    )
      .bind(email, email, email)
      .first();
    if (!row) {
      return Response.json({ ok: true });
    }

    const target = body.target || "primary";
    let destination = row.username;
    if (target === "recovery1" && row.recovery_email) destination = row.recovery_email;
    if (target === "recovery2" && row.recovery_email_2) destination = row.recovery_email_2;

    const rand = new Uint32Array(1);
    crypto.getRandomValues(rand);
    const otp = String(100000 + (rand[0] % 900000));
    const otpHash = await sha256Hex(`${getSigningSecret(env, request)}:${row.username}:${otp}`);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await clearAccountLimit(env, `otp_fail:${row.username}`);

    await env.DB.prepare(
      "INSERT INTO password_resets (email, otp_hash, expires_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET otp_hash = excluded.otp_hash, expires_at = excluded.expires_at"
    )
      .bind(row.username, otpHash, expiresAt)
      .run();

    const emailRes = await fetch(env.EMAIL_WEBHOOK_URL, {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: (env.EMAIL_WEBHOOK_SECRET || "").trim(),
        to: destination,
        code: otp,
      }),
    });

    const emailReply = (await emailRes.text()).trim();
    if (
      !emailRes.ok ||
      /unauthorized|syntaxerror|referenceerror|typeerror|exception|<!doctype|<html|servicelogin/i.test(
        emailReply
      )
    ) {
      console.error("OTP webhook error:", emailRes.status, emailReply.slice(0, 200));
      return Response.json({ error: "Failed to send OTP email." }, { status: 502 });
    }
    return Response.json({ ok: true });
  }

  if (action === "verify_otp") {
    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    if (!email || !/^\d{6}$/.test(otp)) {
      return Response.json({ error: "Please enter your email and 6-digit OTP." }, { status: 400 });
    }
    const userRow = await env.DB.prepare(
      "SELECT username FROM users WHERE username = ? OR recovery_email = ? OR recovery_email_2 = ?"
    )
      .bind(email, email, email)
      .first();
    if (!userRow) {
      return Response.json({ error: "OTP is invalid or has expired." }, { status: 400 });
    }
    const otpLimitKey = `otp_fail:${userRow.username}`;
    const otpLimit = await checkAccountLimit(env, otpLimitKey, 5, 10 * 60 * 1000);
    if (!otpLimit.allowed) {
      return Response.json({ error: "Too many wrong OTP attempts. Please request a new OTP." }, { status: 429 });
    }
    const resetRow = await env.DB.prepare(
      "SELECT otp_hash, expires_at FROM password_resets WHERE email = ?"
    )
      .bind(userRow.username)
      .first();
    if (!resetRow || resetRow.expires_at < new Date().toISOString()) {
      return Response.json({ error: "OTP is invalid or has expired." }, { status: 400 });
    }
    const expectedHash = await sha256Hex(`${getSigningSecret(env, request)}:${userRow.username}:${otp}`);
    if (!timingSafeHexEqual(expectedHash, resetRow.otp_hash)) {
      const fails = await recordAccountFailure(env, otpLimitKey, 10 * 60 * 1000);
      if (fails >= 5) {
        await env.DB.prepare("DELETE FROM password_resets WHERE email = ?").bind(userRow.username).run();
        return Response.json({ error: "Too many wrong OTP attempts. Please request a new OTP." }, { status: 429 });
      }
      return Response.json({ error: "Incorrect OTP." }, { status: 400 });
    }
    return Response.json({ ok: true });
  }

  if (action === "reset_password") {
    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    const newPassword = typeof body.new_password === "string" ? body.new_password : "";
    if (!email || !/^\d{6}$/.test(otp)) {
      return Response.json({ error: "Please enter your email and 6-digit OTP." }, { status: 400 });
    }
    if (newPassword.length < 6) {
      return Response.json({ error: "New password must be at least 6 characters." }, { status: 400 });
    }

    const userRow = await env.DB.prepare(
      "SELECT id, username, display_name, recovery_email, recovery_email_2, data_key_enc FROM users WHERE username = ? OR recovery_email = ? OR recovery_email_2 = ?"
    )
      .bind(email, email, email)
      .first();
    if (!userRow) {
      return Response.json({ error: "OTP is invalid or has expired." }, { status: 400 });
    }

    const otpLimitKey = `otp_fail:${userRow.username}`;
    const otpLimit = await checkAccountLimit(env, otpLimitKey, 5, 10 * 60 * 1000);
    if (!otpLimit.allowed) {
      return Response.json({ error: "Too many wrong OTP attempts. Please request a new OTP." }, { status: 429 });
    }

    const resetRow = await env.DB.prepare(
      "SELECT otp_hash, expires_at FROM password_resets WHERE email = ?"
    )
      .bind(userRow.username)
      .first();

    if (!resetRow || resetRow.expires_at < new Date().toISOString()) {
      return Response.json({ error: "OTP is invalid or has expired." }, { status: 400 });
    }

    const expectedHash = await sha256Hex(`${getSigningSecret(env, request)}:${userRow.username}:${otp}`);
    if (!timingSafeHexEqual(expectedHash, resetRow.otp_hash)) {
      const fails = await recordAccountFailure(env, otpLimitKey, 10 * 60 * 1000);
      if (fails >= 5) {
        await env.DB.prepare("DELETE FROM password_resets WHERE email = ?").bind(userRow.username).run();
        return Response.json({ error: "Too many wrong OTP attempts. Please request a new OTP." }, { status: 429 });
      }
      return Response.json({ error: "Incorrect OTP." }, { status: 400 });
    }
    await clearAccountLimit(env, otpLimitKey);

    const newSalt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const newHash = await hashPassword(newPassword, newSalt);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?").bind(
        newHash,
        newSalt,
        new Date().toISOString(),
        userRow.id
      ),
      env.DB.prepare("DELETE FROM password_resets WHERE email = ?").bind(userRow.username),
    ]);

    const user = {
      id: userRow.id,
      name: userRow.display_name || userRow.username,
      email: userRow.username,
      username: userRow.username,
      recovery_email: userRow.recovery_email || "",
      recovery_email_2: userRow.recovery_email_2 || "",
    };
    const token = await signUserToken(user, env, request);
    const dataKey = userRow.data_key_enc ? await unwrapDataKey(userRow.data_key_enc, env) : null;
    return Response.json({ ok: true, user, token, data_key: dataKey });
  }

  // Authenticated account control actions
  const auth = request.headers.get("Authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const session = await verifyUserToken(m ? m[1].trim() : "", env, request);
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (action === "update_profile") {
    const newName = displayName;
    if (!newName) {
      return Response.json({ error: "Name cannot be empty." }, { status: 400 });
    }
    const primaryEmail = session.usr;
    if (recoveryEmail) {
      if (!isValidEmail(recoveryEmail)) {
        return Response.json({ error: "Please enter a valid Recovery Email 1." }, { status: 400 });
      }
      if (recoveryEmail === primaryEmail) {
        return Response.json({ error: "Recovery Email 1 must be different from primary email." }, { status: 400 });
      }
    }
    if (recoveryEmail2) {
      if (!isValidEmail(recoveryEmail2)) {
        return Response.json({ error: "Please enter a valid Recovery Email 2." }, { status: 400 });
      }
      if (recoveryEmail2 === primaryEmail || (recoveryEmail && recoveryEmail2 === recoveryEmail)) {
        return Response.json({ error: "Recovery Email 2 must be different from your other emails." }, { status: 400 });
      }
    }

    for (const candidate of [recoveryEmail, recoveryEmail2].filter(Boolean)) {
      const conflict = await env.DB.prepare(
        "SELECT id FROM users WHERE (username = ? OR recovery_email = ? OR recovery_email_2 = ?) AND id != ?"
      )
        .bind(candidate, candidate, candidate, session.uid)
        .first();
      if (conflict) {
        return Response.json({ error: `${candidate} is already linked to another account.` }, { status: 409 });
      }
    }

    await env.DB.prepare(
      "UPDATE users SET display_name = ?, recovery_email = ?, recovery_email_2 = ?, updated_at = ? WHERE id = ?"
    )
      .bind(newName, recoveryEmail, recoveryEmail2, new Date().toISOString(), session.uid)
      .run();

    const updatedUser = {
      id: session.uid,
      name: newName,
      email: primaryEmail,
      username: primaryEmail,
      recovery_email: recoveryEmail || "",
      recovery_email_2: recoveryEmail2 || "",
    };
    const token = await signUserToken(updatedUser, env);
    return Response.json({ ok: true, user: updatedUser, token });
  }

  if (action === "change_password") {
    const newPassword = typeof body.new_password === "string" ? body.new_password : "";
    if (newPassword.length < 6) {
      return Response.json({ error: "New password must be at least 6 characters." }, { status: 400 });
    }
    const row = await env.DB.prepare("SELECT password_hash, password_salt FROM users WHERE id = ?")
      .bind(session.uid)
      .first();
    if (!row) return Response.json({ error: "User not found." }, { status: 404 });

    const computed = await hashPassword(password, row.password_salt);
    if (!timingSafeHexEqual(computed, row.password_hash)) {
      return Response.json({ error: "Current password is incorrect." }, { status: 401 });
    }

    const newSalt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const newHash = await hashPassword(newPassword, newSalt);
    await env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?")
      .bind(newHash, newSalt, new Date().toISOString(), session.uid)
      .run();

    return Response.json({ ok: true });
  }

  if (action === "deactivate_account") {
    if (!password) {
      return Response.json({ error: "Password is required to disable your account." }, { status: 400 });
    }
    const row = await env.DB.prepare(
      "SELECT id, username, recovery_email, recovery_email_2, password_hash, password_salt FROM users WHERE id = ?"
    )
      .bind(session.uid)
      .first();
    if (!row) return Response.json({ error: "User not found." }, { status: 404 });

    const computed = await hashPassword(password, row.password_salt);
    if (!timingSafeHexEqual(computed, row.password_hash)) {
      return Response.json({ error: "Incorrect password." }, { status: 401 });
    }

    const now = new Date();
    const deleteAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare(
      "UPDATE users SET deactivated_at = ?, delete_scheduled_at = ?, reminder_sent = 0 WHERE id = ?"
    )
      .bind(now.toISOString(), deleteAt, session.uid)
      .run();

    await sendNoticeToAllEmails(
      env,
      row,
      "my-notes Account Disabled (30-Day Recovery)",
      `Your my-notes account has been disabled. It will be permanently deleted on ${deleteAt.slice(0, 10)} (in 30 days). Sign in anytime before then to recover your account and notes.`
    );
    return Response.json({ ok: true, delete_scheduled_at: deleteAt });
  }

  if (action === "delete_account") {
    if (!password) {
      return Response.json({ error: "Password is required to delete your account." }, { status: 400 });
    }
    const row = await env.DB.prepare(
      "SELECT id, username, recovery_email, recovery_email_2, password_hash, password_salt FROM users WHERE id = ?"
    )
      .bind(session.uid)
      .first();
    if (!row) return Response.json({ error: "User not found." }, { status: 404 });

    const computed = await hashPassword(password, row.password_salt);
    if (!timingSafeHexEqual(computed, row.password_hash)) {
      return Response.json({ error: "Incorrect password." }, { status: 401 });
    }

    await sendNoticeToAllEmails(
      env,
      row,
      "my-notes Account Permanently Deleted",
      "Your my-notes account and all associated notes, books, and dictionary words have been permanently deleted."
    );

    await env.DB.batch([
      env.DB.prepare("DELETE FROM entries WHERE user_id = ?").bind(session.uid),
      env.DB.prepare("DELETE FROM books WHERE user_id = ?").bind(session.uid),
      env.DB.prepare("DELETE FROM dictionary_words WHERE user_id = ?").bind(session.uid),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(session.uid),
    ]);
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown auth action." }, { status: 400 });
}
