import { getAllEntries, saveEntry, getAllBooks, saveBook } from "./db.js";
import { getActiveUserId } from "./auth.js";

function downloadFile(filename, content, mimeType) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Build a standard Store-mode (uncompressed) ZIP Blob in pure JS with zero dependencies.
 */
function buildZipBlob(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression method: 0 (store)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0, true); // Mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], { type: "application/zip" });
}

function slugify(str, fallback = "item") {
  return (str || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || fallback;
}

function appendBookFolderFiles(files, baseDir, book, bookEntries) {
  const sorted = [...bookEntries].sort((a, b) => {
    const orderCmp = (a.chapter_order || 0) - (b.chapter_order || 0);
    if (orderCmp !== 0) return orderCmp;
    return (a.entry_date || "").localeCompare(b.entry_date || "");
  });
  const cleanDesc =
    typeof book.description === "string" && book.description.startsWith("[[LOCKED]]")
      ? book.description.slice("[[LOCKED]]".length)
      : (book.description || "");
  const indexLines = [`# ${book.title || "Untitled Book"}`];
  if (cleanDesc) indexLines.push("", cleanDesc);
  indexLines.push("", "## Index");

  const chapterFiles = [];
  sorted.forEach((ch, idx) => {
    const num = ch.chapter_order || idx + 1;
    const labelType = ch.chapter_title === "Part" ? "Part" : "Chapter";
    const label = ch.title || `${labelType} ${num}`;
    const fname = `${String(num).padStart(2, "0")}-${labelType.toLowerCase()}-${num}.md`;
    indexLines.push(`- ${label} (${fname})`);
    chapterFiles.push({
      name: `${baseDir}/${fname}`,
      content: `# ${label}\n\n${ch.content_text || ""}\n`,
    });
  });

  files.push({
    name: `${baseDir}/INDEX.md`,
    content: indexLines.join("\n") + "\n",
  });
  files.push(...chapterFiles);
}

export function exportBookZip(book, bookEntries) {
  const safeSlug = slugify(book.title, "book");
  const files = [];
  appendBookFolderFiles(files, safeSlug, book, bookEntries);
  const zipBlob = buildZipBlob(files);
  downloadFile(`${safeSlug}.zip`, zipBlob, "application/zip");
}

export async function exportAllZip() {
  const userId = getActiveUserId();
  const [entries, books] = await Promise.all([
    getAllEntries({ includeDeleted: false, userId }),
    getAllBooks({ includeDeleted: false, userId }),
  ]);
  const isBookLocked = (b) => typeof b.description === "string" && b.description.startsWith("[[LOCKED]]");
  const isEntryLocked = (e) => typeof e.mood === "string" && e.mood.startsWith("[[LOCKED]]");
  const lockedBookIds = new Set(books.filter(isBookLocked).map((b) => b.id));

  const files = [
    {
      name: "backup.json",
      content: JSON.stringify(
        { app: "my-notes", exported_at: new Date().toISOString(), entries, books },
        null,
        2
      ),
    },
  ];

  // Standalone notes -> notes/ or Locker/notes/
  for (const e of entries) {
    if (e.book_id) continue;
    const label = e.title || "untitled";
    const safe = slugify(label, "note");
    const folder = isEntryLocked(e) ? "Locker/notes" : "notes";
    files.push({
      name: `${folder}/${safe}-${e.id.slice(0, 6)}.md`,
      content: `# ${label}\n\n${e.content_text || ""}\n`,
    });
  }

  // Books & their pages -> books/<book>/ or Locker/books/<book>/
  for (const b of books) {
    const bookPages = entries.filter((e) => e.book_id === b.id);
    const basePrefix = isBookLocked(b) || lockedBookIds.has(b.id) ? "Locker/books" : "books";
    const bookSlug = `${slugify(b.title, "book")}-${b.id.slice(0, 4)}`;
    appendBookFolderFiles(files, `${basePrefix}/${bookSlug}`, b, bookPages);
  }

  downloadFile(`my-notes-backup-${dateStamp()}.zip`, buildZipBlob(files), "application/zip");
}

export async function exportLockerZip() {
  const userId = getActiveUserId();
  const [entries, books] = await Promise.all([
    getAllEntries({ includeDeleted: false, userId }),
    getAllBooks({ includeDeleted: false, userId }),
  ]);
  const lockedBooks = books.filter(
    (b) => typeof b.description === "string" && b.description.startsWith("[[LOCKED]]")
  );
  const lockedBookIds = new Set(lockedBooks.map((b) => b.id));
  const lockedEntries = entries.filter(
    (e) =>
      (typeof e.mood === "string" && e.mood.startsWith("[[LOCKED]]")) ||
      (e.book_id && lockedBookIds.has(e.book_id))
  );
  const files = [
    {
      name: "Locker/locker-backup.json",
      content: JSON.stringify(
        { app: "my-notes-locker", exported_at: new Date().toISOString(), entries: lockedEntries, books: lockedBooks },
        null,
        2
      ),
    },
  ];
  for (const e of lockedEntries) {
    if (e.book_id) continue;
    const label = e.title || "untitled";
    const safe = slugify(label, "note");
    files.push({
      name: `Locker/notes/${safe}-${e.id.slice(0, 6)}.md`,
      content: `# ${label}\n\n${e.content_text || ""}\n`,
    });
  }
  for (const b of lockedBooks) {
    const bookPages = lockedEntries.filter((e) => e.book_id === b.id);
    const bookSlug = `${slugify(b.title, "book")}-${b.id.slice(0, 4)}`;
    appendBookFolderFiles(files, `Locker/books/${bookSlug}`, b, bookPages);
  }
  downloadFile(`my-notes-locker-${dateStamp()}.zip`, buildZipBlob(files), "application/zip");
}

function readZipTextFiles(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);
  const decoder = new TextDecoder();
  const files = [];
  let offset = 0;

  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;
    const compMethod = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const fileName = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    if (compMethod === 0 && dataStart + compSize <= bytes.length) {
      files.push({
        name: fileName,
        content: decoder.decode(bytes.subarray(dataStart, dataStart + compSize)),
      });
    }
    offset = dataStart + compSize;
  }
  return files;
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function formatReadableDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 16).replace("T", " ");
}

export async function exportJson() {
  const userId = getActiveUserId();
  const entries = await getAllEntries({ includeDeleted: false, userId });
  entries.sort((a, b) => (b.entry_date || "").localeCompare(a.entry_date || ""));
  const payload = {
    app: "my-notes",
    exported_at: new Date().toISOString(),
    count: entries.length,
    entries,
  };
  downloadFile(`my-notes-backup-${dateStamp()}.json`, JSON.stringify(payload, null, 2), "application/json");
}

export async function exportTxt() {
  const userId = getActiveUserId();
  const entries = await getAllEntries({ includeDeleted: false, userId });
  entries.sort((a, b) => (b.entry_date || "").localeCompare(a.entry_date || ""));
  const blocks = entries.map((e) => {
    const lines = [`=== ${formatReadableDate(e.entry_date)} ===`];
    if (e.title) lines.push(`Title: ${e.title}`);
    if (e.mood) lines.push(`Mood: ${e.mood}`);
    if (Array.isArray(e.tags) && e.tags.length > 0) lines.push(`Tags: ${e.tags.join(", ")}`);
    lines.push("");
    lines.push(e.content_text || "");
    return lines.join("\n");
  });
  const text = blocks.join("\n\n----------------------------------------\n\n") + "\n";
  downloadFile(`my-notes-${dateStamp()}.txt`, text, "text/plain;charset=utf-8");
}

export async function exportMarkdown() {
  const userId = getActiveUserId();
  const entries = await getAllEntries({ includeDeleted: false, userId });
  entries.sort((a, b) => (b.entry_date || "").localeCompare(a.entry_date || ""));
  const blocks = entries.map((e) => {
    const title = e.title ? `# ${e.title}` : `# Untitled (${formatReadableDate(e.entry_date)})`;
    const meta = [`**Date:** ${formatReadableDate(e.entry_date)}`];
    if (e.mood) meta.push(`**Mood:** ${e.mood}`);
    if (Array.isArray(e.tags) && e.tags.length > 0) meta.push(`**Tags:** ${e.tags.map((t) => `\`${t}\``).join(" ")}`);
    return `${title}\n\n${meta.join(" · ")}\n\n${e.content_text || ""}`;
  });
  downloadFile(`my-notes-${dateStamp()}.md`, blocks.join("\n\n---\n\n") + "\n", "text/markdown;charset=utf-8");
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function textToHtml(text) {
  if (!text) return "";
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function fingerprint(entry) {
  return `${(entry.entry_date || "").slice(0, 16)}|${(entry.title || "").trim()}|${(entry.content_text || "").trim()}`;
}

function parseTxtBackup(raw) {
  const sections = raw.split(/\n-{20,}\n/).map((s) => s.trim()).filter(Boolean);
  const parsed = [];
  for (const sec of sections) {
    const lines = sec.split(/\r?\n/);
    let entryDate = new Date().toISOString();
    let title = "";
    let mood = "";
    let tags = [];
    let bodyStart = 0;

    if (lines[0] && /^===\s*(.+?)\s*===$/.test(lines[0])) {
      const m = lines[0].match(/^===\s*(.+?)\s*===$/);
      const d = new Date(m[1].replace(" ", "T"));
      if (!Number.isNaN(d.getTime())) entryDate = d.toISOString();
      bodyStart = 1;
    }

    while (bodyStart < lines.length) {
      const line = lines[bodyStart];
      if (line.startsWith("Title: ")) {
        title = line.slice(7).trim();
        bodyStart++;
      } else if (line.startsWith("Mood: ")) {
        mood = line.slice(6).trim();
        bodyStart++;
      } else if (line.startsWith("Tags: ")) {
        tags = line.slice(6).split(",").map((t) => t.trim()).filter(Boolean);
        bodyStart++;
      } else if (line.trim() === "") {
        bodyStart++;
        break;
      } else {
        break;
      }
    }

    const contentText = lines.slice(bodyStart).join("\n").trim();
    if (!title && !contentText) continue;

    parsed.push({
      id: crypto.randomUUID(),
      title,
      content_text: contentText,
      content_html: textToHtml(contentText),
      entry_date: entryDate,
      mood,
      tags,
      created_at: entryDate,
    });
  }
  return parsed;
}

function parseMdBackup(raw) {
  const sections = raw.split(/\n---\n/).map((s) => s.trim()).filter(Boolean);
  const parsed = [];
  for (const sec of sections) {
    const lines = sec.split(/\r?\n/);
    let title = "";
    let bodyStart = 0;
    if (lines[0] && /^#{1,3}\s+(.+)$/.test(lines[0])) {
      title = lines[0].replace(/^#{1,3}\s+/, "").trim();
      bodyStart = 1;
    }
    const contentText = lines.slice(bodyStart).join("\n").trim();
    if (!title && !contentText) continue;
    const now = new Date().toISOString();
    parsed.push({
      id: crypto.randomUUID(),
      title,
      content_text: contentText,
      content_html: textToHtml(contentText),
      entry_date: now,
      mood: "",
      tags: [],
      created_at: now,
    });
  }
  return parsed;
}

/**
 * Restore .json, .txt, .md, or .zip backup with duplicate detection.
 */
export async function importBackupFile(file) {
  const lowerName = file.name.toLowerCase();
  const userId = getActiveUserId();
  let incoming = [];
  let incomingBooks = [];

  if (lowerName.endsWith(".zip")) {
    const buf = await file.arrayBuffer();
    const zipFiles = readZipTextFiles(buf);
    const jsonFile = zipFiles.find((f) => f.name.endsWith("backup.json") || f.name.endsWith(".json"));
    if (jsonFile) {
      const data = JSON.parse(jsonFile.content);
      incoming = Array.isArray(data) ? data : Array.isArray(data.entries) ? data.entries : [];
      incomingBooks = Array.isArray(data.books) ? data.books : [];
    } else {
      for (const f of zipFiles) {
        if (f.name.endsWith(".md") && !f.name.endsWith("INDEX.md")) {
          incoming.push(...parseMdBackup(f.content));
        } else if (f.name.endsWith(".txt")) {
          incoming.push(...parseTxtBackup(f.content));
        }
      }
    }
  } else {
    const raw = await file.text();
    if (lowerName.endsWith(".json")) {
      const data = JSON.parse(raw);
      incoming = Array.isArray(data) ? data : Array.isArray(data.entries) ? data.entries : [];
      incomingBooks = Array.isArray(data.books) ? data.books : [];
    } else if (lowerName.endsWith(".md")) {
      incoming = parseMdBackup(raw);
    } else {
      incoming = parseTxtBackup(raw);
    }
  }

  for (const b of incomingBooks) {
    if (b && b.id && b.title) {
      await saveBook(b, userId);
    }
  }

  const existing = await getAllEntries({ includeDeleted: true, userId });
  const existingIds = new Set(existing.map((e) => e.id));
  const existingFingerprints = new Set(existing.map(fingerprint));

  let imported = 0;
  let skipped = 0;

  for (const item of incoming) {
    if (!item) continue;
    const candidate = {
      id: item.id || crypto.randomUUID(),
      title: item.title || "",
      content_html: item.content_html || textToHtml(item.content_text || ""),
      content_text: item.content_text || "",
      entry_date: item.entry_date || item.created_at || new Date().toISOString(),
      mood: item.mood || "",
      tags: Array.isArray(item.tags) ? item.tags : [],
      book_id: item.book_id || null,
      part_title: item.part_title || "",
      chapter_title: item.chapter_title || "",
      chapter_order: Number.isFinite(Number(item.chapter_order)) ? Number(item.chapter_order) : 0,
      is_pinned: Boolean(item.is_pinned),
      created_at: item.created_at || item.entry_date || new Date().toISOString(),
      deleted_at: item.deleted_at || null,
    };

    if (existingIds.has(candidate.id) || existingFingerprints.has(fingerprint(candidate))) {
      skipped++;
      continue;
    }

    await saveEntry(candidate, userId);
    existingIds.add(candidate.id);
    existingFingerprints.add(fingerprint(candidate));
    imported++;
  }

  return { imported, skipped };
}
