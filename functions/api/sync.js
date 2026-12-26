function parseTags(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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
    return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const userId = data.userId || "default";
  const lastSyncedAt =
    typeof body.last_synced_at === "string" && body.last_synced_at.trim()
      ? body.last_synced_at.trim()
      : null;
  const mutations = Array.isArray(body.mutations) ? body.mutations : [];
  const bookMutations = Array.isArray(body.book_mutations) ? body.book_mutations : [];
  const dictMutations = Array.isArray(body.dictionary_mutations) ? body.dictionary_mutations : [];
  const serverTime = new Date().toISOString();

  try {
    const batch = [];

    if (mutations.length > 0) {
      const entryStmt = env.DB.prepare(`
        INSERT INTO entries (
          id, user_id, title, content_html, content_text, entry_date, mood, tags,
          book_id, part_title, chapter_title, chapter_order, is_pinned, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          content_html = excluded.content_html,
          content_text = excluded.content_text,
          entry_date = excluded.entry_date,
          mood = excluded.mood,
          tags = excluded.tags,
          book_id = excluded.book_id,
          part_title = excluded.part_title,
          chapter_title = excluded.chapter_title,
          chapter_order = excluded.chapter_order,
          is_pinned = excluded.is_pinned,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at
        WHERE entries.user_id = excluded.user_id AND excluded.updated_at > entries.updated_at
      `);

      for (const m of mutations) {
        if (!m || typeof m.id !== "string" || !m.id.trim()) continue;
        const now = serverTime;
        const tagsJson = JSON.stringify(parseTags(m.tags));
        batch.push(
          entryStmt.bind(
            m.id.trim(),
            userId,
            typeof m.title === "string" ? m.title : "",
            typeof m.content_html === "string" ? m.content_html : "",
            typeof m.content_text === "string" ? m.content_text : "",
            typeof m.entry_date === "string" && m.entry_date ? m.entry_date : now,
            typeof m.mood === "string" ? m.mood : "",
            tagsJson,
            typeof m.book_id === "string" && m.book_id ? m.book_id : null,
            typeof m.part_title === "string" ? m.part_title : "",
            typeof m.chapter_title === "string" ? m.chapter_title : "",
            Number.isFinite(Number(m.chapter_order)) ? Number(m.chapter_order) : 0,
            m.is_pinned ? 1 : 0,
            typeof m.created_at === "string" && m.created_at ? m.created_at : now,
            typeof m.updated_at === "string" && m.updated_at ? m.updated_at : now,
            typeof m.deleted_at === "string" && m.deleted_at ? m.deleted_at : null
          )
        );
      }
    }

    if (bookMutations.length > 0) {
      const bookStmt = env.DB.prepare(`
        INSERT INTO books (id, user_id, title, description, is_pinned, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          description = excluded.description,
          is_pinned = excluded.is_pinned,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at
        WHERE books.user_id = excluded.user_id AND excluded.updated_at > books.updated_at
      `);

      for (const b of bookMutations) {
        if (!b || typeof b.id !== "string" || !b.id.trim()) continue;
        const now = serverTime;
        batch.push(
          bookStmt.bind(
            b.id.trim(),
            userId,
            typeof b.title === "string" ? b.title : "Untitled Book",
            typeof b.description === "string" ? b.description : "",
            b.is_pinned ? 1 : 0,
            typeof b.created_at === "string" && b.created_at ? b.created_at : now,
            typeof b.updated_at === "string" && b.updated_at ? b.updated_at : now,
            typeof b.deleted_at === "string" && b.deleted_at ? b.deleted_at : null
          )
        );
      }
    }

    if (dictMutations.length > 0) {
      const dictStmt = env.DB.prepare(`
        INSERT INTO dictionary_words (id, user_id, word, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          word = excluded.word,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at
        WHERE dictionary_words.user_id = excluded.user_id AND excluded.updated_at > dictionary_words.updated_at
      `);

      for (const d of dictMutations) {
        if (!d || typeof d.id !== "string" || !d.id.trim()) continue;
        const now = serverTime;
        batch.push(
          dictStmt.bind(
            d.id.trim(),
            userId,
            typeof d.word === "string" ? d.word : "",
            typeof d.created_at === "string" && d.created_at ? d.created_at : now,
            typeof d.updated_at === "string" && d.updated_at ? d.updated_at : now,
            typeof d.deleted_at === "string" && d.deleted_at ? d.deleted_at : null
          )
        );
      }
    }

    if (batch.length > 0) {
      await env.DB.batch(batch);
    }

    // Permanent deletion of user-requested Trash items + automatic 30-day purge
    const purgeIds = Array.isArray(body?.purge_entry_ids) ? body.purge_entry_ids.slice(0, 100) : [];
    const purgedIds = [];
    const purgeBatch = [];
    for (const pid of purgeIds) {
      if (typeof pid === "string" && pid) {
        purgedIds.push(pid);
        purgeBatch.push(
          env.DB.prepare("DELETE FROM entries WHERE id = ? AND user_id = ?").bind(pid, userId)
        );
      }
    }
    const cutoff30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    purgeBatch.push(
      env.DB.prepare("DELETE FROM entries WHERE user_id = ? AND deleted_at IS NOT NULL AND deleted_at < ?").bind(userId, cutoff30d),
      env.DB.prepare("DELETE FROM books WHERE user_id = ? AND deleted_at IS NOT NULL AND deleted_at < ?").bind(userId, cutoff30d),
      env.DB.prepare("DELETE FROM dictionary_words WHERE user_id = ? AND deleted_at IS NOT NULL AND deleted_at < ?").bind(userId, cutoff30d)
    );
    await env.DB.batch(purgeBatch);

    const entriesQuery = lastSyncedAt
      ? env.DB.prepare(
          `SELECT id, title, content_html, content_text, entry_date, mood, tags,
                  book_id, part_title, chapter_title, chapter_order, is_pinned, created_at, updated_at, deleted_at
           FROM entries
           WHERE user_id = ? AND updated_at > ?
           ORDER BY updated_at ASC`
        ).bind(userId, lastSyncedAt)
      : env.DB.prepare(
          `SELECT id, title, content_html, content_text, entry_date, mood, tags,
                  book_id, part_title, chapter_title, chapter_order, is_pinned, created_at, updated_at, deleted_at
           FROM entries
           WHERE user_id = ?
           ORDER BY updated_at ASC`
        ).bind(userId);

    const booksQuery = lastSyncedAt
      ? env.DB.prepare(
          `SELECT id, title, description, is_pinned, created_at, updated_at, deleted_at
           FROM books
           WHERE user_id = ? AND updated_at > ?
           ORDER BY updated_at ASC`
        ).bind(userId, lastSyncedAt)
      : env.DB.prepare(
          `SELECT id, title, description, is_pinned, created_at, updated_at, deleted_at
           FROM books
           WHERE user_id = ?
           ORDER BY updated_at ASC`
        ).bind(userId);

    const dictQuery = lastSyncedAt
      ? env.DB.prepare(
          `SELECT id, word, created_at, updated_at, deleted_at
           FROM dictionary_words
           WHERE user_id = ? AND updated_at > ?
           ORDER BY updated_at ASC`
        ).bind(userId, lastSyncedAt)
      : env.DB.prepare(
          `SELECT id, word, created_at, updated_at, deleted_at
           FROM dictionary_words
           WHERE user_id = ?
           ORDER BY updated_at ASC`
        ).bind(userId);

    const [{ results: entryRows }, { results: bookRows }, { results: dictRows }] = await Promise.all([
      entriesQuery.all(),
      booksQuery.all(),
      dictQuery.all(),
    ]);

    let mergedActivity = null;
    try {
      const userActRow = await env.DB.prepare("SELECT activity_json FROM users WHERE id = ?")
        .bind(userId)
        .first();
      if (userActRow) {
        let serverMap = {};
        try {
          const parsed = JSON.parse(userActRow.activity_json || "{}");
          if (parsed && typeof parsed === "object") serverMap = parsed;
        } catch {
          serverMap = {};
        }

        const clientMap =
          body?.activity_map && typeof body.activity_map === "object" && !Array.isArray(body.activity_map)
            ? body.activity_map
            : null;

        const { results: deletedRows } = await env.DB.prepare(
          "SELECT id FROM entries WHERE user_id = ? AND deleted_at IS NOT NULL UNION ALL SELECT id FROM books WHERE user_id = ? AND deleted_at IS NOT NULL"
        )
          .bind(userId, userId)
          .all();
        const deletedIds = new Set((deletedRows || []).map((r) => r.id));

        const nextMap = {};
        const mergeSource = (src) => {
          if (!src || typeof src !== "object") return;
          for (const [eid, days] of Object.entries(src)) {
            if (!eid || deletedIds.has(eid) || !days || typeof days !== "object") continue;
            if (!nextMap[eid]) nextMap[eid] = {};
            for (const [dayKey, cnt] of Object.entries(days)) {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) continue;
              const n = Math.max(0, Math.floor(Number(cnt) || 0));
              if (n > 0) {
                nextMap[eid][dayKey] = Math.max(nextMap[eid][dayKey] || 0, n);
              }
            }
            if (Object.keys(nextMap[eid]).length === 0) delete nextMap[eid];
          }
        };

        mergeSource(serverMap);
        if (clientMap) mergeSource(clientMap);

        const nextJson = JSON.stringify(nextMap);
        if (clientMap || nextJson !== (userActRow.activity_json || "{}")) {
          await env.DB.prepare("UPDATE users SET activity_json = ? WHERE id = ?")
            .bind(nextJson, userId)
            .run();
        }
        mergedActivity = nextMap;
      }
    } catch {
      // Non-fatal if 0012_activity_sync.sql hasn't been applied yet
    }

    const changes = (entryRows || []).map((row) => ({
      ...row,
      is_pinned: Boolean(row.is_pinned),
      tags: parseTags(row.tags),
    }));

    return Response.json({
      ok: true,
      server_time: serverTime,
      purged_entry_ids: purgedIds,
      changes,
      book_changes: (bookRows || []).map((b) => ({ ...b, is_pinned: Boolean(b.is_pinned) })),
      dictionary_changes: dictRows || [],
      ...(mergedActivity ? { activity_map: mergedActivity } : {}),
    });
  } catch (err) {
    console.error("Sync error:", err);
    return Response.json(
      { error: "Database sync failed." },
      { status: 500 }
    );
  }
}
