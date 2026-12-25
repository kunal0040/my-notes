export async function onRequestGet(context) {
  const { request, env, data } = context;
  if (!env.DB) {
    return Response.json({ error: "D1 binding DB is not configured." }, { status: 500 });
  }
  const userId = data.userId;
  const url = new URL(request.url);
  const entryId = (url.searchParams.get("entry_id") || "").trim();
  if (entryId) {
    const { results } = await env.DB.prepare(
      `SELECT id, entry_id, name, mime_type, size_bytes, created_at, updated_at
       FROM attachments
       WHERE entry_id = ? AND user_id = ? AND deleted_at IS NULL
       ORDER BY created_at ASC`
    )
      .bind(entryId, userId)
      .all();
    return Response.json({ ok: true, files: results || [] });
  }

  const id = (url.searchParams.get("id") || "").trim();
  if (!id) {
    return Response.json({ error: "Missing file id." }, { status: 400 });
  }

  const row = await env.DB.prepare(
    `SELECT id, entry_id, name, mime_type, size_bytes, data_enc, created_at, updated_at
     FROM attachments
     WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
  )
    .bind(id, userId)
    .first();

  if (!row) {
    return Response.json({ error: "File not found." }, { status: 404 });
  }
  return Response.json({ ok: true, file: row });
}

export async function onRequestPost(context) {
  const { request, env, data } = context;
  if (!env.DB) {
    return Response.json({ error: "D1 binding DB is not configured." }, { status: 500 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const userId = data.userId;
  const action = body?.action || "upload";
  const now = new Date().toISOString();

  if (action === "delete") {
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) return Response.json({ error: "Missing file id." }, { status: 400 });
    await env.DB.prepare(
      "UPDATE attachments SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?"
    )
      .bind(now, now, id, userId)
      .run();
    return Response.json({ ok: true });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const entryId = typeof body.entry_id === "string" && body.entry_id.trim() ? body.entry_id.trim() : null;
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : "file";
  const mimeType = typeof body.mime_type === "string" ? body.mime_type.trim().slice(0, 120) : "application/octet-stream";
  const sizeBytes = Number.isFinite(Number(body.size_bytes)) ? Number(body.size_bytes) : 0;
  const dataEnc = typeof body.data_enc === "string" ? body.data_enc : "";

  if (!id || !dataEnc) {
    return Response.json({ error: "Missing file id or encrypted data." }, { status: 400 });
  }
  if (sizeBytes > 1_100_000 || dataEnc.length > 1_750_000) {
    return Response.json({ error: "File exceeds 1 MB encrypted attachment limit." }, { status: 413 });
  }

  await env.DB.prepare(
    `INSERT INTO attachments (id, user_id, entry_id, name, mime_type, size_bytes, data_enc, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       mime_type = excluded.mime_type,
       size_bytes = excluded.size_bytes,
       data_enc = excluded.data_enc,
       updated_at = excluded.updated_at,
       deleted_at = NULL
     WHERE attachments.user_id = excluded.user_id`
  )
    .bind(id, userId, entryId, name, mimeType, sizeBytes, dataEnc, now, now)
    .run();

  return Response.json({ ok: true, id });
}
