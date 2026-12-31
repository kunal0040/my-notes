# my-notes — Private, Encrypted Personal Notes & Books

> **A quiet niche for your thoughts.** *(`aala` — a small niche in a wall for keeping things.)*

**my-notes** is an offline-first, client-side encrypted personal notes and book-writing Progressive Web App designed for calm, distraction-free writing across desktop, tablet, and phone.

- **Live Website:** https://my-notes-a4x.pages.dev/
- **GitHub (Public Showcase):** https://github.com/kunal0040/my-notes *(application source code is kept private in `my-notes-source`)*

---

## Philosophy & Story

Most note apps today feel cluttered, slow, or store your private thoughts in plain sight. **my-notes** was built from the ground up with zero third-party UI frameworks to feel like a quiet sheet of paper—fast, minimal, private by default, and always available even without an internet connection.

---

## Features

- **Offline-First Workspace:** Instant local reads and writes via IndexedDB with a Network-First app shell (offline cache fallback) and automatic background sync when online.
- **Client-Side Encryption (with OTP Recovery):** Notes, books, titles, tags, dictionary words, and attachments are encrypted client-side with AES-256-GCM before syncing, with server-assisted OTP password recovery.
- **Private Locker (In-App Privacy Lock):** Organize standalone notes or multi-chapter Books, reorder pages, pin favorites, bookmark chapters, and hide private books or notes inside separate **Locked Books** and **Locked Notes** cards behind one shared 4–6 digit passcode (isolated per user, with Forgot Passcode support).
- **Rich Writing Tools:** Ruled paper editor, dark & warm cream open-book light themes, `#tags`, Personal Dictionary, 9 App-Wide Fonts + per-note/selection **`Aa`** font picker, **English / हिन्दी / Español** interface languages, Note History (up to 10 saved versions with live Undo/Redo), whole-word Find & Replace (per note or across an entire Book), Voice-to-Text dictation, custom themed Calendar & Time Picker, word/character/reading-time stats, and distraction-free fullscreen.
- **Encrypted Media & Attachments:** Embed passport-sized images with newspaper-style text wrapping and one-click `✕` removal, and attach encrypted PDFs or documents per account.
- **Activity Heatmap, Bulk Actions & Recovery:** Track daily writing activity across devices, select multiple items via long-press or **Select** mode (Export, Lock/Unlock, Restore, Delete), and recover deleted notes from the password-protected **Deleted Notes** popup for up to 30 days.
- **Ask AI & Sharing:** Query your active note with AI assistance, copy clean note text in one click, or generate isolated read-only share links.
- **Guest Mode & Account Safety:** Try writing immediately without an account with inline **Create Your Account** in Settings and Dashboard sync prompts, migrate Guest notes & encrypted attachments automatically on signup, set optional Date of Birth & Gender (with 7-day profile and 10-day recovery email reminders plus birthday greetings), clear entire account notes with 30-day Trash recovery (`Recover All`), or export `.zip`/`.json`/`.txt` backups anytime.

---

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3, ES Modules (Zero external UI frameworks)
- **Local Storage & Offline:** IndexedDB (`notepad-db`), Service Worker (Network-First app shell with offline cache fallback; Cache-First static assets)
- **Security & Crypto:** Web Crypto API (`AES-256-GCM`, `PBKDF2-SHA256`, `HMAC-SHA256` 30-day sessions with password-change invalidation), Private Locker passcode
- **Voice Input:** Browser Web Speech API (`SpeechRecognition`)
- **Backend & Database:** Cloudflare Pages Functions + Cloudflare D1 (SQLite)
- **AI Integration:** Cloudflare Workers AI / OpenRouter API

---

## Screenshots

### Desktop (`1280×800`)
| Landing & Sign In | Dashboard |
|---|---|
| ![Desktop Landing](docs/screenshots/01-desktop-landing.png) | ![Desktop Dashboard](docs/screenshots/02-desktop-dashboard.png) |

| Editor (Write Mode) | Manage Books |
|---|---|
| ![Desktop Editor](docs/screenshots/03-desktop-editor.png) | ![Desktop Books](docs/screenshots/04-desktop-books.png) |

| Private Locker |
|---|
| ![Desktop Private Locker](docs/screenshots/05-desktop-locker.png) |

### Tablet (`768×1024`)
| Tablet Dashboard | Tablet Editor (View Mode) |
|---|---|
| ![Tablet Dashboard](docs/screenshots/06-tablet-dashboard.png) | ![Tablet Editor](docs/screenshots/07-tablet-editor.png) |

### Mobile (`390×844`)
| Mobile Dashboard | Mobile Editor (`f` / `≡` / `Aa`) | Mobile Private Locker |
|---|---|---|
| ![Mobile Dashboard](docs/screenshots/08-mobile-dashboard.png) | ![Mobile Editor](docs/screenshots/09-mobile-editor.png) | ![Mobile Private Locker](docs/screenshots/10-mobile-locker.png) |

### Feature Highlights
| Desktop Settings Grid & Inline Export | Editor (`Aa` Font Picker) | Warm Cream Light Theme |
|---|---|---|
| ![Settings](docs/screenshots/v13-settings-grid.png) | ![Editor Font](docs/screenshots/v13-editor-font-img.png) | ![Light Theme](docs/screenshots/v13-light-theme.png) |

---

## Version

**`v1 - aala`** — *"a small niche in a wall for keeping things."*

See [CHANGELOG.md](CHANGELOG.md) for what's included in `v1 - aala`.

---

## License

Copyright © 2026 **Kunal Bhargav**.
This project is published as the official source showcase for **my-notes** ([my-notes-a4x.pages.dev](https://my-notes-a4x.pages.dev/)). See [LICENSE](LICENSE) for license details.

---

## Author

**Kunal Bhargav**
GitHub: [kunal0040](https://github.com/kunal0040)

Built from scratch as a personal privacy-first notes & book-writing workspace.

**my-notes `v1 - aala`**
