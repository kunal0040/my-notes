# my-notes — Private, Encrypted Personal Notes & Books

> **A quiet niche for your thoughts.** *(`aala` — a small niche in a wall for keeping things.)*

**my-notes** (`v1 - aala`) is an offline-first, client-side encrypted personal notes and book-writing Progressive Web App designed for calm, distraction-free writing across desktop, tablet, and phone.

- **Live Website:** https://my-notes-a4x.pages.dev/
- **GitHub (Public Showcase):** https://github.com/kunal0040/my-notes *(application source code is kept private in `my-notes-source`)*

---

## Philosophy & Story

Most note apps today feel cluttered, slow, or store your private thoughts in plain sight. **my-notes** was built from the ground up with zero third-party UI frameworks to feel like a quiet sheet of paper—fast, minimal, private by default, and always available even without an internet connection.

---

## Features

- **Offline-First Workspace & Hybrid Versioned Sync:** Instant local reads and writes via IndexedDB with a Network-First app shell (offline cache fallback), automatic background sync when online, field-level metadata merging, server-authoritative clock-skew-safe updates (`(Conflict Copy)` created only on simultaneous content conflicts), and cross-device permanent deletion tombstones.
- **Client-Side Encryption (with OTP Recovery):** Notes, books, titles, tags, dictionary words, and file attachments are encrypted client-side with AES-256-GCM before syncing, with server-assisted OTP password recovery (up to two optional recovery emails).
- **Private Locker (In-App Privacy Lock):** Organize standalone notes or multi-chapter Books, reorder pages, pin favorites, bookmark chapters, and hide private books or notes inside separate **Locked Books** and **Locked Notes** cards behind a salted per-PIN PBKDF2-SHA256 passcode (isolated per user, with Forgot Passcode support and dedicated Locker `.zip` / `.pdf` exports).
- **Rich Writing Tools:** Ruled paper editor, **Dark** & **Warm Cream Open-Book Light** themes, `#tags`, Personal Dictionary (with floating selection bubble), 9 App-Wide Fonts + per-note/selection **`Aa`** font picker, **English / हिन्दी / Español** interface languages, floating **Note History** (up to 10 saved versions with live Undo/Redo), whole-word Find & Replace (per note or across an entire Book), Voice-to-Text dictation, custom themed Calendar & Time Picker, word/character/reading-time stats, and distraction-free fullscreen.
- **MS Word-Style Media & Attachments:** Embed passport-sized images with left/right newspaper text wrapping (switchable via double-tap, long-press, or `←`/`→` button) and `✕` removal, plus encrypted PDF and document attachments per account.
- **Multi-Page PDF & Attachment-Aware `.zip` Exports:** Export individual notes as `.pdf` or `.txt`, individual books as `.zip` or multi-page `.pdf` (with centered cover title, creation date, and chapter index with exact page numbers), or full `.zip` backups that bundle and restore embedded images and PDFs.
- **Activity Heatmap, Bulk Actions & Recovery:** Track daily writing activity across `Mon`–`Sun` weekday rows with 14-week `<` / `>` date-range navigation (starting from your account or guest creation date), long-press to select multiple items (Export, Lock/Unlock, Restore, Delete), and recover deleted notes from the password-protected **Deleted Notes** table/modal for up to 30 days.
- **Ask AI, Sharing & Guest Mode:** Query your active note with AI assistance, generate isolated read-only share links, or start immediately in Guest Mode with inline **Create Your Account** and automatic Guest-to-account migration.

---

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3, ES Modules (Zero external UI frameworks)
- **Local Storage & Offline:** IndexedDB (`notepad-db`), Service Worker (Network-First app shell with offline cache fallback; Cache-First static assets)
- **Security & Crypto:** Web Crypto API (`AES-256-GCM`, `PBKDF2-SHA256`, `HMAC-SHA256` 30-day sessions with password-change invalidation), Private Locker salted PBKDF2 passcode
- **Voice Input:** Browser Web Speech API (`SpeechRecognition`)
- **Backend & Database:** Cloudflare Pages Functions + Cloudflare D1 (SQLite)
- **AI Integration:** Cloudflare Workers AI / OpenRouter API

---

## Screenshots

### Desktop (`1280×800`) — Dark & Light Themes
| Landing (Dark) | Landing (Light) |
|---|---|
| ![Desktop Dark Landing](docs/screenshots/01-desktop-dark-landing.jpg) | ![Desktop Light Landing](docs/screenshots/02-desktop-light-landing.jpg) |

| Dashboard (Dark) | Dashboard (Light) |
|---|---|
| ![Desktop Dark Dashboard](docs/screenshots/03-desktop-dark-dashboard.jpg) | ![Desktop Light Dashboard](docs/screenshots/04-desktop-light-dashboard.jpg) |

| Editor with Image & PDF (Dark) | Editor with Image & PDF (Light) |
|---|---|
| ![Desktop Dark Editor](docs/screenshots/05-desktop-dark-editor.jpg) | ![Desktop Light Editor](docs/screenshots/06-desktop-light-editor.jpg) |

| Books & Chapters (Dark) | Settings & Backup (Dark) | Private Locker (Dark) |
|---|---|---|
| ![Desktop Dark Books](docs/screenshots/07-desktop-dark-books.jpg) | ![Desktop Dark Settings](docs/screenshots/08-desktop-dark-settings.jpg) | ![Desktop Dark Locker](docs/screenshots/09-desktop-dark-locker.jpg) |

### Tablet (`768×1024`)
| Tablet Dashboard (Dark) | Tablet Editor (Light) |
|---|---|
| ![Tablet Dark Dashboard](docs/screenshots/10-tablet-dark-dashboard.jpg) | ![Tablet Light Editor](docs/screenshots/11-tablet-light-editor.jpg) |

### Mobile (`390×844`)
| Mobile Dashboard (Dark) | Mobile Dashboard (Light) |
|---|---|
| ![Mobile Dark Dashboard](docs/screenshots/12-mobile-dark-dashboard.jpg) | ![Mobile Light Dashboard](docs/screenshots/13-mobile-light-dashboard.jpg) |

| Mobile Editor (Dark) | Mobile Editor (Light) | Mobile Private Locker (Dark) |
|---|---|---|
| ![Mobile Dark Editor](docs/screenshots/14-mobile-dark-editor.jpg) | ![Mobile Light Editor](docs/screenshots/15-mobile-light-editor.jpg) | ![Mobile Dark Locker](docs/screenshots/16-mobile-dark-locker.jpg) |

---

## Version

**`v1 - aala`** — *"a small niche in a wall for keeping things."*

See [CHANGELOG.md](CHANGELOG.md) for what's included in `v1 - aala`.

---

## License

Copyright © 2026 **Kunal Bhargav**.
This project is published as the official showcase for **my-notes** ([my-notes-a4x.pages.dev](https://my-notes-a4x.pages.dev/)). See [LICENSE](LICENSE) for license details.

---

## Author

**Kunal Bhargav**
GitHub: [kunal0040](https://github.com/kunal0040)

Built from scratch as a personal privacy-first notes & book-writing workspace.

**my-notes `v1 - aala`**
