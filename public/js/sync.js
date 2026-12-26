import {
  getSyncQueue,
  clearSyncQueueItems,
  applyRemoteChanges,
  getBookSyncQueue,
  clearBookSyncQueueItems,
  applyRemoteBookChanges,
  getDictionarySyncQueue,
  clearDictionarySyncQueueItems,
  applyRemoteDictionaryChanges,
  getMeta,
  setMeta,
} from "./db.js";
import { getSession, getActiveUserId } from "./auth.js";
import { getE2EEKey, encryptString, decryptString } from "./crypto.js";

async function encryptEntryForRemote(entry, aesKey) {
  if (!aesKey) throw new Error("Missing E2EE encryption key.");
  const tagsJson = JSON.stringify(Array.isArray(entry.tags) ? entry.tags : []);
  const encTags = tagsJson === "[]" ? [] : [await encryptString(tagsJson, aesKey)];
  return {
    ...entry,
    title: await encryptString(entry.title || "", aesKey),
    content_html: await encryptString(entry.content_html || "", aesKey),
    content_text: await encryptString(entry.content_text || "", aesKey),
    mood: await encryptString(entry.mood || "", aesKey),
    part_title: await encryptString(entry.part_title || "", aesKey),
    chapter_title: await encryptString(entry.chapter_title || "", aesKey),
    tags: encTags,
  };
}

async function decryptEntryFromRemote(entry, aesKey) {
  if (!aesKey) throw new Error("Missing E2EE encryption key.");
  let tags = Array.isArray(entry.tags) ? entry.tags : [];
  if (tags.length === 1 && typeof tags[0] === "string" && tags[0].startsWith("enc:v1:")) {
    const dec = await decryptString(tags[0], aesKey);
    try {
      const parsed = JSON.parse(dec);
      tags = Array.isArray(parsed) ? parsed : [];
    } catch {
      tags = [];
    }
  }
  return {
    ...entry,
    title: await decryptString(entry.title || "", aesKey),
    content_html: await decryptString(entry.content_html || "", aesKey),
    content_text: await decryptString(entry.content_text || "", aesKey),
    mood: await decryptString(entry.mood || "", aesKey),
    part_title: await decryptString(entry.part_title || "", aesKey),
    chapter_title: await decryptString(entry.chapter_title || "", aesKey),
    tags,
  };
}

async function encryptBookForRemote(book, aesKey) {
  if (!aesKey) throw new Error("Missing E2EE encryption key.");
  return {
    ...book,
    title: await encryptString(book.title || "", aesKey),
    description: await encryptString(book.description || "", aesKey),
  };
}

async function decryptBookFromRemote(book, aesKey) {
  if (!aesKey) throw new Error("Missing E2EE encryption key.");
  return {
    ...book,
    title: await decryptString(book.title || "", aesKey),
    description: await decryptString(book.description || "", aesKey),
  };
}

async function encryptDictForRemote(item, aesKey) {
  if (!aesKey) throw new Error("Missing E2EE encryption key.");
  return {
    ...item,
    word: await encryptString(item.word || "", aesKey),
  };
}

async function decryptDictFromRemote(item, aesKey) {
  if (!aesKey) throw new Error("Missing E2EE encryption key.");
  return {
    ...item,
    word: await decryptString(item.word || "", aesKey),
  };
}

export function createSyncEngine({ onStatusChange, onRemoteApplied }) {
  let inFlight = false;
  let intervalId = null;
  let realtimeTimer = null;

  function setStatus(status, label) {
    if (onStatusChange) onStatusChange(status, label);
  }

  function getAuthToken() {
    const session = getSession();
    return session && session.token ? session.token : "";
  }

  function chunkArray(items, size) {
    const chunks = [];
    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }
    return chunks;
  }

  async function syncNow({ keepalive = false } = {}) {
    if (inFlight) return;

    if (!navigator.onLine) {
      setStatus("offline", "Offline");
      return;
    }

    const token = getAuthToken();
    if (!token) {
      setStatus("hidden", "");
      return;
    }

    inFlight = true;
    const userId = getActiveUserId();

    try {
      const aesKey = await getE2EEKey();
      if (!aesKey) {
        setStatus("auth", "Sign in");
        return;
      }
      setStatus("syncing", "Syncing...");

      const [queue, bookQueue, dictQueue, lastSyncedAt, purgeEntryIds] = await Promise.all([
        getSyncQueue(userId),
        getBookSyncQueue(userId),
        getDictionarySyncQueue(userId),
        getMeta(`last_synced_at:${userId}`),
        getMeta(`purge_entry_ids:${userId}`),
      ]);
      const pendingPurgeIds = Array.isArray(purgeEntryIds) ? purgeEntryIds : [];

      // Chunk entries (max 5), books/dictionary/purges (max 50) to stay well below payload & D1 batch limits
      const entryChunks = chunkArray(queue, 5);
      const bookChunks = chunkArray(bookQueue, 50);
      const dictChunks = chunkArray(dictQueue, 50);
      const purgeChunks = chunkArray(pendingPurgeIds, 50);
      const totalBatches = Math.max(
        1,
        entryChunks.length,
        bookChunks.length,
        dictChunks.length,
        purgeChunks.length
      );

      let localActivityMap = {};
      const activityKey = `mynotes_activity_entries_${userId || "default"}`;
      try {
        const rawAct = localStorage.getItem(activityKey);
        const parsedAct = rawAct ? JSON.parse(rawAct) : {};
        if (parsedAct && typeof parsedAct === "object") localActivityMap = parsedAct;
      } catch {
        localActivityMap = {};
      }

      let latestData = null;
      const ackedPurgeIds = new Set();
      for (let idx = 0; idx < totalBatches; idx++) {
        const isLast = idx === totalBatches - 1;
        const chunk = entryChunks[idx] || [];
        const bChunk = bookChunks[idx] || [];
        const dChunk = dictChunks[idx] || [];
        const pChunk = purgeChunks[idx] || [];

        const [encryptedMutations, encryptedBookMutations, encryptedDictMutations] = await Promise.all([
          Promise.all(chunk.map((item) => encryptEntryForRemote(item, aesKey))),
          Promise.all(bChunk.map((item) => encryptBookForRemote(item, aesKey))),
          Promise.all(dChunk.map((item) => encryptDictForRemote(item, aesKey))),
        ]);

        const payloadStr = JSON.stringify({
          last_synced_at: lastSyncedAt,
          mutations: encryptedMutations,
          book_mutations: encryptedBookMutations,
          dictionary_mutations: encryptedDictMutations,
          purge_entry_ids: pChunk,
          ...(isLast ? { activity_map: localActivityMap } : {}),
        });

        const res = await fetch("/api/sync", {
          method: "POST",
          keepalive: keepalive && payloadStr.length < 60000,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: payloadStr,
        });

        if (res.status === 401) {
          setStatus("auth", "Sign in");
          return;
        }

        if (!res.ok) {
          setStatus("error", "Sync error");
          return;
        }

        latestData = await res.json();

        if (chunk.length > 0) {
          const currentQueue = await getSyncQueue(userId);
          const sentMap = new Map(chunk.map((q) => [q.id, q.updated_at]));
          const toClear = currentQueue
            .filter((item) => sentMap.get(item.id) === item.updated_at)
            .map((item) => item.id);
          await clearSyncQueueItems(toClear);
        }

        if (bChunk.length > 0) {
          const currentBookQueue = await getBookSyncQueue(userId);
          const sentBookMap = new Map(bChunk.map((q) => [q.id, q.updated_at]));
          const toClearBooks = currentBookQueue
            .filter((item) => sentBookMap.get(item.id) === item.updated_at)
            .map((item) => item.id);
          await clearBookSyncQueueItems(toClearBooks);
        }

        if (dChunk.length > 0) {
          const currentDictQueue = await getDictionarySyncQueue(userId);
          const sentDictMap = new Map(dChunk.map((q) => [q.id, q.updated_at]));
          const toClearDict = currentDictQueue
            .filter((item) => sentDictMap.get(item.id) === item.updated_at)
            .map((item) => item.id);
          await clearDictionarySyncQueueItems(toClearDict);
        }

        if (pChunk.length > 0) {
          const serverPurged = Array.isArray(latestData.purged_entry_ids)
            ? latestData.purged_entry_ids
            : pChunk;
          for (const pid of serverPurged) {
            ackedPurgeIds.add(pid);
          }
        }
      }

      const data = latestData;

      const decryptedChanges = await Promise.all(
        (data.changes || []).map((c) => decryptEntryFromRemote(c, aesKey))
      );
      const decryptedBookChanges = await Promise.all(
        (data.book_changes || []).map((b) => decryptBookFromRemote(b, aesKey))
      );
      const decryptedDictChanges = await Promise.all(
        (data.dictionary_changes || []).map((d) => decryptDictFromRemote(d, aesKey))
      );

      const [hadEntryChanges, hadBookChanges, hadDictChanges] = await Promise.all([
        applyRemoteChanges(decryptedChanges, userId),
        applyRemoteBookChanges(decryptedBookChanges, userId),
        applyRemoteDictionaryChanges(decryptedDictChanges, userId),
      ]);

      if (data.server_time) {
        await setMeta(`last_synced_at:${userId}`, data.server_time);
      }
      if (ackedPurgeIds.size > 0) {
        const currentPurgeIds = await getMeta(`purge_entry_ids:${userId}`);
        const remainingPurgeIds = (Array.isArray(currentPurgeIds) ? currentPurgeIds : []).filter(
          (id) => !ackedPurgeIds.has(id)
        );
        await setMeta(`purge_entry_ids:${userId}`, remainingPurgeIds);
      }

      let hadActivityChanges = false;
      if (data.activity_map && typeof data.activity_map === "object") {
        const mergedStr = JSON.stringify(data.activity_map);
        if (mergedStr !== JSON.stringify(localActivityMap)) {
          try {
            localStorage.setItem(activityKey, mergedStr);
            hadActivityChanges = true;
          } catch {
            // ignore quota errors
          }
        }
      }

      if ((hadEntryChanges || hadBookChanges || hadDictChanges || hadActivityChanges) && onRemoteApplied) {
        await onRemoteApplied();
      }

      setStatus("synced", "Synced");
    } catch {
      setStatus("offline", "Offline");
    } finally {
      inFlight = false;
    }
  }

  function scheduleRealtimeSync() {
    if (!navigator.onLine || !getAuthToken()) return;
    if (realtimeTimer) clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(() => {
      syncNow();
    }, 1500);
  }

  function start() {
    window.addEventListener("online", () => syncNow());
    window.addEventListener("offline", () => setStatus("offline", "Offline"));
    syncNow();
    // Periodic cross-device sync every 60 seconds (within 1–5 min window)
    intervalId = window.setInterval(() => {
      if (navigator.onLine) {
        syncNow();
      } else {
        setStatus("offline", "Offline");
      }
    }, 60000);
  }

  function stop() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (realtimeTimer) {
      clearTimeout(realtimeTimer);
      realtimeTimer = null;
    }
  }

  return { start, stop, syncNow, scheduleRealtimeSync };
}
