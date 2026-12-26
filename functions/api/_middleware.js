import { verifyUserToken } from "./auth.js";

const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Permitted-Cross-Domain-Policies": "none",
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function checkRateLimit(env, key, maxHits, windowMs) {
  if (!env.DB) return { allowed: true };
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
      return { allowed: true };
    }

    if (row.hits >= maxHits) {
      const retrySec = Math.max(1, Math.ceil((windowMs - (now - row.window_start)) / 1000));
      return { allowed: false, retrySec };
    }

    await env.DB.prepare("UPDATE rate_limits SET hits = hits + 1 WHERE ip_key = ?")
      .bind(key)
      .run();
    return { allowed: true };
  } catch {
    // Fail open if rate_limits table isn't migrated yet
    return { allowed: true };
  }
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...SECURITY_HEADERS,
        "Access-Control-Allow-Origin": url.origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
    });
  }

  // Firewall: Origin guard & size cap for state-changing requests
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) {
      return withSecurityHeaders(
        Response.json({ error: "Forbidden: cross-origin request blocked." }, { status: 403 })
      );
    }
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > 2_000_000) {
      return withSecurityHeaders(
        Response.json({ error: "Payload too large." }, { status: 413 })
      );
    }
  }

  const clientIp =
    request.headers.get("CF-Connecting-IP") ||
    (request.headers.get("X-Forwarded-For") || "").split(",")[0].trim() ||
    "local";

  // Firewall: Brute-force rate limit on /api/auth (15 requests / 10 min per IP)
  if (url.pathname === "/api/auth" && request.method === "POST") {
    const rl = await checkRateLimit(env, `auth:${clientIp}`, 15, 10 * 60 * 1000);
    if (!rl.allowed) {
      return withSecurityHeaders(
        Response.json(
          { error: `Too many attempts. Please wait ${rl.retrySec}s and try again.` },
          { status: 429, headers: { "Retry-After": String(rl.retrySec) } }
        )
      );
    }
  }

  // Firewall: Rate limit on /api/ask (30 requests / 10 min per IP)
  if (url.pathname === "/api/ask" && request.method === "POST") {
    const rl = await checkRateLimit(env, `ask:${clientIp}`, 30, 10 * 60 * 1000);
    if (!rl.allowed) {
      return withSecurityHeaders(
        Response.json(
          { error: `AI rate limit reached. Try again in ${rl.retrySec}s.` },
          { status: 429, headers: { "Retry-After": String(rl.retrySec) } }
        )
      );
    }
  }

  // Firewall: Rate limit on /api/sync (120 requests / 1 min per IP)
  if (url.pathname === "/api/sync" && request.method === "POST") {
    const rl = await checkRateLimit(env, `sync:${clientIp}`, 120, 60 * 1000);
    if (!rl.allowed) {
      return withSecurityHeaders(
        Response.json(
          { error: `Sync rate limit reached. Try again in ${rl.retrySec}s.` },
          { status: 429, headers: { "Retry-After": String(rl.retrySec) } }
        )
      );
    }
  }

  // Firewall: Rate limit on /api/feedback (6 requests / 10 min per IP)
  if (url.pathname === "/api/feedback" && request.method === "POST") {
    const rl = await checkRateLimit(env, `feedback:${clientIp}`, 6, 10 * 60 * 1000);
    if (!rl.allowed) {
      return withSecurityHeaders(
        Response.json(
          { error: `Please wait ${rl.retrySec}s before sending more feedback.` },
          { status: 429, headers: { "Retry-After": String(rl.retrySec) } }
        )
      );
    }
  }

  // Health, auth, and feedback endpoints handle their own auth
  if (url.pathname === "/api/health" || url.pathname === "/api/auth" || url.pathname === "/api/feedback") {
    return withSecurityHeaders(await next());
  }

  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const providedToken = match ? match[1].trim() : "";

  if (!providedToken || !providedToken.startsWith("u:")) {
    return withSecurityHeaders(
      Response.json({ error: "Unauthorized: please sign in." }, { status: 401 })
    );
  }

  const session = await verifyUserToken(providedToken, env, request);
  if (!session) {
    return withSecurityHeaders(
      Response.json({ error: "Unauthorized: invalid session." }, { status: 401 })
    );
  }

  context.data.userId = session.uid;
  return withSecurityHeaders(await next());
}
