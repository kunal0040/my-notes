const DB_NAME = "notepad-db";
const DB_VERSION = 4;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("entries")) {
        const entries = db.createObjectStore("entries", { keyPath: "id" });
        entries.createIndex("entry_date", "entry_date", { unique: false });
        entries.createIndex("updated_at", "updated_at", { unique: false });
      }
      if (!db.objectStoreNames.contains("sync_queue")) {
        db.createObjectStore("sync_queue", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("books")) {
        db.createObjectStore("books", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("book_sync_queue")) {
        db.createObjectStore("book_sync_queue", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("dictionary")) {
        db.createObjectStore("dictionary", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("dictionary_sync_queue")) {
        db.createObjectStore("dictionary_sync_queue", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("files")) {
        db.createObjectStore("files", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("file_sync_queue")) {
        db.createObjectStore("file_sync_queue", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllEntries({ includeDeleted = false, userId = "default" } = {}) {
  const db = await openDB();
  const tx = db.transaction("entries", "readonly");
  const all = await reqPromise(tx.objectStore("entries").getAll());
  return all.filter((e) => {
    const owner = e.user_id || "default";
    if (owner !== userId) return false;
    return includeDeleted ? true : !e.deleted_at;
  });
}

export async function getEntry(id) {
  const db = await openDB();
  const tx = db.transaction("entries", "readonly");
  return reqPromise(tx.objectStore("entries").get(id));
}

export async function saveEntry(entry, userId = "default") {
  const db = await openDB();
  const now = new Date().toISOString();
  const record = {
    id: entry.id,
    user_id: entry.user_id || userId,
    title: entry.title || "",
    content_html: entry.content_html || "",
    content_text: entry.content_text || "",
    entry_date: entry.entry_date || now,
    mood: entry.mood || "",
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    book_id: entry.book_id || null,
    part_title: entry.part_title || "",
    chapter_title: entry.chapter_title || "",
    chapter_order: Number.isFinite(Number(entry.chapter_order)) ? Number(entry.chapter_order) : 0,
    is_pinned: Boolean(entry.is_pinned),
    created_at: entry.created_at || now,
    updated_at: now,
    deleted_at: entry.deleted_at || null,
  };

  const tx = db.transaction(["entries", "sync_queue"], "readwrite");
  tx.objectStore("entries").put(record);
  tx.objectStore("sync_queue").put(record);
  await txDone(tx);
  return record;
}

export async function softDeleteEntry(id, userId = "default") {
  const existing = await getEntry(id);
  const now = new Date().toISOString();
  const tombstone = {
    ...(existing || {
      id,
      user_id: userId,
      title: "",
      content_html: "",
      content_text: "",
      entry_date: now,
      mood: "",
      tags: [],
      book_id: null,
      part_title: "",
      chapter_title: "",
      chapter_order: 0,
      created_at: now,
    }),
    updated_at: now,
    deleted_at: now,
  };

  const db = await openDB();
  const tx = db.transaction(["entries", "sync_queue"], "readwrite");
  tx.objectStore("entries").put(tombstone);
  tx.objectStore("sync_queue").put(tombstone);
  await txDone(tx);
  return tombstone;
}

export async function getSyncQueue(userId = "default") {
  const db = await openDB();
  const tx = db.transaction("sync_queue", "readonly");
  const all = await reqPromise(tx.objectStore("sync_queue").getAll());
  return all.filter((item) => (item.user_id || "default") === userId);
}

export async function clearSyncQueueItems(ids) {
  if (!ids || ids.length === 0) return;
  const db = await openDB();
  const tx = db.transaction("sync_queue", "readwrite");
  const store = tx.objectStore("sync_queue");
  for (const id of ids) {
    store.delete(id);
  }
  await txDone(tx);
}

export async function restoreEntry(id, userId = "default") {
  const existing = await getEntry(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  const restored = {
    ...existing,
    user_id: userId,
    updated_at: now,
    deleted_at: null,
  };
  const db = await openDB();
  const tx = db.transaction(["entries", "sync_queue"], "readwrite");
  tx.objectStore("entries").put(restored);
  tx.objectStore("sync_queue").put(restored);
  await txDone(tx);
  return restored;
}

export async function permanentlyDeleteEntry(id, userId = "default") {
  const db = await openDB();
  const tx = db.transaction(["entries", "sync_queue", "meta"], "readwrite");
  tx.objectStore("entries").delete(id);
  tx.objectStore("sync_queue").delete(id);
  const metaStore = tx.objectStore("meta");
  const metaKey = `purge_entry_ids:${userId}`;
  const existingMeta = await reqPromise(metaStore.get(metaKey));
  const ids = Array.isArray(existingMeta?.value) ? existingMeta.value : [];
  if (!ids.includes(id)) ids.push(id);
  metaStore.put({ key: metaKey, value: ids });
  await txDone(tx);
}

export async function purgeExpiredDeleted(userId = "default", days = 30) {
  const cutoffIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const db = await openDB();
  const tx = db.transaction(
    ["entries", "books", "dictionary", "sync_queue", "book_sync_queue", "dictionary_sync_queue"],
    "readwrite"
  );
  const eStore = tx.objectStore("entries");
  const bStore = tx.objectStore("books");
  const dStore = tx.objectStore("dictionary");
  const sqStore = tx.objectStore("sync_queue");
  const bqStore = tx.objectStore("book_sync_queue");
  const dqStore = tx.objectStore("dictionary_sync_queue");

  const [allEntries, allBooks, allDict] = await Promise.all([
    reqPromise(eStore.getAll()),
    reqPromise(bStore.getAll()),
    reqPromise(dStore.getAll()),
  ]);

  let purged = 0;
  for (const e of allEntries) {
    if ((e.user_id || "default") === userId && e.deleted_at && e.deleted_at < cutoffIso) {
      eStore.delete(e.id);
      sqStore.delete(e.id);
      purged += 1;
    }
  }
  for (const b of allBooks) {
    if ((b.user_id || "default") === userId && b.deleted_at && b.deleted_at < cutoffIso) {
      bStore.delete(b.id);
      bqStore.delete(b.id);
      purged += 1;
    }
  }
  for (const d of allDict) {
    if ((d.user_id || "default") === userId && d.deleted_at && d.deleted_at < cutoffIso) {
      dStore.delete(d.id);
      dqStore.delete(d.id);
      purged += 1;
    }
  }
  await txDone(tx);
  return purged;
}

function entriesDiffer(local, remote) {
  if ((local.title || "") !== (remote.title || "")) return true;
  if ((local.content_text || "") !== (remote.content_text || "")) return true;
  if ((local.mood || "") !== (remote.mood || "")) return true;
  if ((local.book_id || null) !== (remote.book_id || null)) return true;
  if ((local.part_title || "") !== (remote.part_title || "")) return true;
  if ((local.chapter_title || "") !== (remote.chapter_title || "")) return true;
  if (Number(local.chapter_order || 0) !== Number(remote.chapter_order || 0)) return true;
  if (Boolean(local.is_pinned) !== Boolean(remote.is_pinned)) return true;
  const localTags = JSON.stringify(Array.isArray(local.tags) ? local.tags : []);
  const remoteTags = JSON.stringify(Array.isArray(remote.tags) ? remote.tags : []);
  return localTags !== remoteTags;
}

export async function applyRemoteChanges(changes, userId = "default") {
  if (!Array.isArray(changes) || changes.length === 0) return false;
  const db = await openDB();
  const tx = db.transaction(["entries", "sync_queue"], "readwrite");
  const store = tx.objectStore("entries");
  const sqStore = tx.objectStore("sync_queue");

  let changed = false;
  for (const remote of changes) {
    if (!remote || !remote.id) continue;
    const local = await reqPromise(store.get(remote.id));
    if (!local || (remote.updated_at && remote.updated_at > (local.updated_at || ""))) {
      // If local also has unsynced edits in sync_queue and meaningful fields differ, preserve a Conflict Copy
      const pendingLocal = local ? await reqPromise(sqStore.get(remote.id)) : null;
      if (
        pendingLocal &&
        !local.deleted_at &&
        !remote.deleted_at &&
        entriesDiffer(local, remote)
      ) {
        const conflictNow = new Date().toISOString();
        const conflictCopy = {
          ...local,
          id: crypto.randomUUID(),
          user_id: userId,
          title: `${local.title || "Untitled"} (Conflict Copy)`,
          created_at: conflictNow,
          updated_at: conflictNow,
          deleted_at: null,
        };
        store.put(conflictCopy);
        sqStore.put(conflictCopy);
      }

      store.put({
        id: remote.id,
        user_id: userId,
        title: remote.title || "",
        content_html: remote.content_html || "",
        content_text: remote.content_text || "",
        entry_date: remote.entry_date || remote.created_at,
        mood: remote.mood || "",
        tags: Array.isArray(remote.tags) ? remote.tags : [],
        book_id: remote.book_id || null,
        part_title: remote.part_title || "",
        chapter_title: remote.chapter_title || "",
        chapter_order: Number.isFinite(Number(remote.chapter_order)) ? Number(remote.chapter_order) : 0,
        is_pinned: Boolean(remote.is_pinned),
        created_at: remote.created_at,
        updated_at: remote.updated_at,
        deleted_at: remote.deleted_at || null,
      });
      changed = true;
    }
  }
  await txDone(tx);
  return changed;
}

// --- Books Store ---
export async function getAllBooks({ includeDeleted = false, userId = "default" } = {}) {
  const db = await openDB();
  const tx = db.transaction("books", "readonly");
  const all = await reqPromise(tx.objectStore("books").getAll());
  return all.filter((b) => {
    const owner = b.user_id || "default";
    if (owner !== userId) return false;
    return includeDeleted ? true : !b.deleted_at;
  });
}

export async function saveBook(book, userId = "default") {
  const db = await openDB();
  const now = new Date().toISOString();
  const record = {
    id: book.id || crypto.randomUUID(),
    user_id: book.user_id || userId,
    title: book.title || "Untitled Book",
    description: book.description || "",
    is_pinned: Boolean(book.is_pinned),
    created_at: book.created_at || now,
    updated_at: now,
    deleted_at: book.deleted_at || null,
  };
  const tx = db.transaction(["books", "book_sync_queue"], "readwrite");
  tx.objectStore("books").put(record);
  tx.objectStore("book_sync_queue").put(record);
  await txDone(tx);
  return record;
}

export async function softDeleteBook(id, userId = "default") {
  const db = await openDB();
  const now = new Date().toISOString();
  const existing = await reqPromise(db.transaction("books", "readonly").objectStore("books").get(id));
  const tombstone = {
    ...(existing || { id, user_id: userId, title: "", description: "", created_at: now }),
    updated_at: now,
    deleted_at: now,
  };
  const tx = db.transaction(["books", "book_sync_queue"], "readwrite");
  tx.objectStore("books").put(tombstone);
  tx.objectStore("book_sync_queue").put(tombstone);
  await txDone(tx);
  return tombstone;
}

export async function getBookSyncQueue(userId = "default") {
  const db = await openDB();
  const tx = db.transaction("book_sync_queue", "readonly");
  const all = await reqPromise(tx.objectStore("book_sync_queue").getAll());
  return all.filter((item) => (item.user_id || "default") === userId);
}

export async function clearBookSyncQueueItems(ids) {
  if (!ids || ids.length === 0) return;
  const db = await openDB();
  const tx = db.transaction("book_sync_queue", "readwrite");
  const store = tx.objectStore("book_sync_queue");
  for (const id of ids) {
    store.delete(id);
  }
  await txDone(tx);
}

export async function applyRemoteBookChanges(changes, userId = "default") {
  if (!Array.isArray(changes) || changes.length === 0) return false;
  const db = await openDB();
  const tx = db.transaction(["books", "book_sync_queue"], "readwrite");
  const store = tx.objectStore("books");
  const bqStore = tx.objectStore("book_sync_queue");
  let changed = false;
  for (const remote of changes) {
    if (!remote || !remote.id) continue;
    const local = await reqPromise(store.get(remote.id));
    if (!local || (remote.updated_at && remote.updated_at > (local.updated_at || ""))) {
      const pendingLocal = local ? await reqPromise(bqStore.get(remote.id)) : null;
      if (
        pendingLocal &&
        !local.deleted_at &&
        !remote.deleted_at &&
        ((local.title || "") !== (remote.title || "") ||
          (local.description || "") !== (remote.description || ""))
      ) {
        const conflictNow = new Date().toISOString();
        const conflictBook = {
          ...local,
          id: crypto.randomUUID(),
          user_id: userId,
          title: `${local.title || "Untitled Book"} (Conflict Copy)`,
          created_at: conflictNow,
          updated_at: conflictNow,
          deleted_at: null,
        };
        store.put(conflictBook);
        bqStore.put(conflictBook);
      }

      store.put({
        id: remote.id,
        user_id: userId,
        title: remote.title || "Untitled Book",
        description: remote.description || "",
        is_pinned: Boolean(remote.is_pinned),
        created_at: remote.created_at,
        updated_at: remote.updated_at,
        deleted_at: remote.deleted_at || null,
      });
      changed = true;
    }
  }
  await txDone(tx);
  return changed;
}

export async function clearUserData(userId) {
  const db = await openDB();
  const tx = db.transaction(
    ["entries", "sync_queue", "books", "book_sync_queue", "dictionary", "dictionary_sync_queue", "meta"],
    "readwrite"
  );
  for (const storeName of [
    "entries",
    "sync_queue",
    "books",
    "book_sync_queue",
    "dictionary",
    "dictionary_sync_queue",
  ]) {
    const store = tx.objectStore(storeName);
    const all = await reqPromise(store.getAll());
    for (const row of all) {
      if ((row.user_id || "default") === userId) {
        store.delete(row.id);
      }
    }
  }
  tx.objectStore("meta").delete(`last_synced_at:${userId}`);
  await txDone(tx);
}

// --- Personal Dictionary Store ---
export async function getAllDictionaryWords({ includeDeleted = false, userId = "default" } = {}) {
  const db = await openDB();
  const tx = db.transaction("dictionary", "readonly");
  const all = await reqPromise(tx.objectStore("dictionary").getAll());
  return all.filter((d) => {
    const owner = d.user_id || "default";
    if (owner !== userId) return false;
    return includeDeleted ? true : !d.deleted_at;
  });
}

export async function saveDictionaryWord(wordText, userId = "default") {
  const clean = (wordText || "").trim();
  if (!clean) return null;
  const existing = await getAllDictionaryWords({ includeDeleted: false, userId });
  const dup = existing.find((w) => w.word.toLowerCase() === clean.toLowerCase());
  if (dup) return dup;

  const db = await openDB();
  const now = new Date().toISOString();
  const record = {
    id: crypto.randomUUID(),
    user_id: userId,
    word: clean,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  const tx = db.transaction(["dictionary", "dictionary_sync_queue"], "readwrite");
  tx.objectStore("dictionary").put(record);
  tx.objectStore("dictionary_sync_queue").put(record);
  await txDone(tx);
  return record;
}

export async function softDeleteDictionaryWord(id, userId = "default") {
  const db = await openDB();
  const now = new Date().toISOString();
  const existing = await reqPromise(db.transaction("dictionary", "readonly").objectStore("dictionary").get(id));
  const tombstone = {
    ...(existing || { id, user_id: userId, word: "", created_at: now }),
    updated_at: now,
    deleted_at: now,
  };
  const tx = db.transaction(["dictionary", "dictionary_sync_queue"], "readwrite");
  tx.objectStore("dictionary").put(tombstone);
  tx.objectStore("dictionary_sync_queue").put(tombstone);
  await txDone(tx);
  return tombstone;
}

export async function getDictionarySyncQueue(userId = "default") {
  const db = await openDB();
  const tx = db.transaction("dictionary_sync_queue", "readonly");
  const all = await reqPromise(tx.objectStore("dictionary_sync_queue").getAll());
  return all.filter((item) => (item.user_id || "default") === userId);
}

export async function clearDictionarySyncQueueItems(ids) {
  if (!ids || ids.length === 0) return;
  const db = await openDB();
  const tx = db.transaction("dictionary_sync_queue", "readwrite");
  const store = tx.objectStore("dictionary_sync_queue");
  for (const id of ids) {
    store.delete(id);
  }
  await txDone(tx);
}

export async function applyRemoteDictionaryChanges(changes, userId = "default") {
  if (!Array.isArray(changes) || changes.length === 0) return false;
  const db = await openDB();
  const tx = db.transaction("dictionary", "readwrite");
  const store = tx.objectStore("dictionary");
  let changed = false;
  for (const remote of changes) {
    if (!remote || !remote.id) continue;
    const local = await reqPromise(store.get(remote.id));
    if (!local || (remote.updated_at && remote.updated_at > (local.updated_at || ""))) {
      store.put({
        id: remote.id,
        user_id: userId,
        word: remote.word || "",
        created_at: remote.created_at,
        updated_at: remote.updated_at,
        deleted_at: remote.deleted_at || null,
      });
      changed = true;
    }
  }
  await txDone(tx);
  return changed;
}

export async function getMeta(key) {
  const db = await openDB();
  const tx = db.transaction("meta", "readonly");
  const row = await reqPromise(tx.objectStore("meta").get(key));
  return row ? row.value : null;
}

export async function setMeta(key, value) {
  const db = await openDB();
  const tx = db.transaction("meta", "readwrite");
  tx.objectStore("meta").put({ key, value });
  await txDone(tx);
}

export async function migrateGuestDataToUser(newUserId) {
  if (!newUserId || newUserId === "default") return 0;
  const db = await openDB();
  const tx = db.transaction(
    ["entries", "sync_queue", "books", "book_sync_queue", "dictionary", "dictionary_sync_queue"],
    "readwrite"
  );
  const eStore = tx.objectStore("entries");
  const sqStore = tx.objectStore("sync_queue");
  const bStore = tx.objectStore("books");
  const bqStore = tx.objectStore("book_sync_queue");
  const dStore = tx.objectStore("dictionary");
  const dqStore = tx.objectStore("dictionary_sync_queue");

  const [allEntries, allBooks, allDict] = await Promise.all([
    reqPromise(eStore.getAll()),
    reqPromise(bStore.getAll()),
    reqPromise(dStore.getAll()),
  ]);

  let migrated = 0;
  for (const e of allEntries) {
    if ((e.user_id || "default") === "default" && !e.deleted_at) {
      const updated = { ...e, user_id: newUserId };
      eStore.put(updated);
      sqStore.put(updated);
      migrated += 1;
    }
  }
  for (const b of allBooks) {
    if ((b.user_id || "default") === "default" && !b.deleted_at) {
      const updated = { ...b, user_id: newUserId };
      bStore.put(updated);
      bqStore.put(updated);
      migrated += 1;
    }
  }
  for (const d of allDict) {
    if ((d.user_id || "default") === "default" && !d.deleted_at) {
      const updated = { ...d, user_id: newUserId };
      dStore.put(updated);
      dqStore.put(updated);
      migrated += 1;
    }
  }
  await txDone(tx);
  return migrated;
}

// --- Encrypted Local File Cache (Images & Small PDFs) ---
export async function saveLocalFile(fileRecord) {
  const db = await openDB();
  const tx = db.transaction("files", "readwrite");
  tx.objectStore("files").put(fileRecord);
  await txDone(tx);
  return fileRecord;
}

export async function getLocalFile(id) {
  const db = await openDB();
  const tx = db.transaction("files", "readonly");
  return reqPromise(tx.objectStore("files").get(id));
}

export async function getEntryFiles(entryId, userId = "default") {
  if (!entryId) return [];
  const db = await openDB();
  const tx = db.transaction("files", "readonly");
  const all = await reqPromise(tx.objectStore("files").getAll());
  return all.filter(
    (f) => (f.user_id || "default") === userId && f.entry_id === entryId && !f.deleted_at
  );
}

export async function deleteLocalFile(id) {
  const db = await openDB();
  const tx = db.transaction("files", "readwrite");
  tx.objectStore("files").delete(id);
  await txDone(tx);
}

export async function getPendingLocalFiles(userId = "default") {
  const db = await openDB();
  const tx = db.transaction("files", "readonly");
  const all = await reqPromise(tx.objectStore("files").getAll());
  return all.filter(
    (f) => (f.user_id || "default") === userId && f.pending_upload && !f.deleted_at
  );
}
