# my-notes — Private, Encrypted Personal Notes & Books

> **Quiet pages. Private thoughts.**

**my-notes** is an offline-first, end-to-end encrypted personal notes and book-writing Progressive Web App designed for calm, distraction-free writing across desktop, tablet, and phone.

- **Live Website:** https://my-notes-a4x.pages.dev/
- **GitHub:** https://github.com/kunal0040/my-notes

---

## Philosophy & Story

Most note apps today feel cluttered, slow, or store your private thoughts in plain sight. **my-notes** was built from the ground up with zero third-party UI frameworks to feel like a quiet sheet of paper—fast, minimal, private by default, and always available even without an internet connection.

---

## Features

- **Offline-First Workspace:** Instant local reads and writes via IndexedDB with a Cache-First PWA shell and automatic background sync when online.
- **End-to-End Encryption (E2EE):** Notes, books, titles, tags, and attachments are encrypted client-side with AES-256-GCM before syncing.
- **Books, Chapters & Parts:** Organize standalone notes or multi-chapter Books, reorder pages, pin favorites, and lock private books behind a personal PIN.
- **Rich Writing Tools:** Ruled paper editor, dark & light themes, `#tags`, Personal Dictionary, Find & Replace, Voice-to-Text dictation, word/character/reading-time stats, and distraction-free fullscreen.
- **Encrypted Media & Attachments:** Embed images and attach PDFs or documents encrypted per account.
- **Activity Heatmap & Recovery:** Track daily writing activity across devices and recover deleted notes from Trash for up to 30 days.
- **Ask AI & Sharing:** Query your active note with AI assistance, copy clean note text in one click, or generate isolated read-only share links.
- **Guest Mode:** Start writing immediately without creating an account, with seamless upgrade & sync later.

---

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3, ES Modules (Zero external UI frameworks)
- **Local Storage & Offline:** IndexedDB (`notepad-db`), Service Worker (Cache-First app shell)
- **Security & Crypto:** Web Crypto API (`AES-256-GCM`, `PBKDF2-SHA256`, `HMAC-SHA256`), Local App Lock PIN
- **Voice Input:** Browser Web Speech API (`SpeechRecognition`)
- **Backend & Database:** Cloudflare Pages Functions + Cloudflare D1 (SQLite)
- **AI Integration:** Cloudflare Workers AI / OpenRouter API

---

## Screenshots

> Live preview available at **[my-notes-a4x.pages.dev](https://my-notes-a4x.pages.dev/)** across desktop, tablet, and mobile viewports.

<!-- Add screenshot images in docs/screenshots/ when ready:
![Dashboard](docs/screenshots/dashboard.png)
![Editor](docs/screenshots/editor.png)
-->

---

## How to Run Locally

```bash
# 1. Install dependencies (Wrangler CLI)
npm install

# 2. Apply local D1 database migrations
npx wrangler d1 migrations apply notepad-db --local

# 3. Start the local Cloudflare Pages dev server
npx wrangler pages dev --port 8788
```

Open `http://localhost:8788` in your browser.

---

## Versioning

Current release:

**`V1.1`**

Built on top of `V1` with smoother transitions, skeleton loading states, custom `404` page, separate Share & Copy actions, a compact mobile note menu, and Voice-to-Text dictation.

---

## License

Copyright © 2026 **Kunal Bhargav**.
This project is published as the official source showcase for **my-notes** ([my-notes-a4x.pages.dev](https://my-notes-a4x.pages.dev/)). See [LICENSE](LICENSE) for license details.

---

## Author

**Kunal Bhargav**
GitHub: [kunal0040](https://github.com/kunal0040) · Contact: `kuja1739@gmail.com`

Built from scratch as a personal privacy-first notes & book-writing workspace.

**my-notes `V1.1`**
