# Changelog

## v1 - aala
> *aala* — a small niche in a wall for keeping things.

- **Offline-First & Encrypted Sync**: Instant IndexedDB reads and writes with per-entry version conflict preservation (`(Conflict Copy)`), clock-skew-safe remote sync, permanent Trash deletion tombstones across devices, client-side AES-256-GCM encryption, and server-assisted OTP password recovery.
- **Books, Chapters & Rich Writing**: Multi-chapter/part Books with smooth expand/collapse, purple chapter bookmarks, Note History (floating popover with up to 10 saved versions and live Undo/Redo), whole-word Find & Replace (per note or entire Book), 9 App-Wide Fonts + per-note/selection `Aa` font picker, Ruled Paper Lines, Dark & Warm Cream Light themes, Voice-to-Text dictation, Personal Dictionary (with floating selection bubble), and MS Word-style left/right newspaper image wrapping (double-tap, long-press, or button) with `✕` removal.
- **Private Locker**: Separate **Locked Books** and **Locked Notes** cards protected by a salted per-PIN PBKDF2-SHA256 passcode (isolated per user) with Forgot Passcode recovery, smooth workspace enter/exit sync, and dedicated Locker `.zip` / `.pdf` exports.
- **Multi-Language UI (`EN / HI / ES`)**: Interface support for **English**, **हिन्दी (Hindi)**, and **Español (Spanish)**.
- **Multi-Page PDF & Attachment-Aware `.zip` Backups**: Export individual notes as `.pdf` or `.txt`, individual books as `.zip` or multi-page `.pdf` (with centered title, creation date, and chapter index with exact page numbers), or full `.zip` backups that bundle and restore embedded images and PDFs.
- **Bulk Multi-Select & 30-Day Trash Recovery**: Long-press on mobile or desktop for bulk Export, Lock/Unlock, Restore, and Delete across Manage Notes, Books, Book Chapters, Private Locker, and the responsive **Deleted Notes** table/modal (with confirmation warnings for Recover All, Delete All, and multi-select Restore).
- **Accounts & Guest Mode**: Guest Mode with inline **Create Your Account**, automatic Guest-to-account migration, optional Date of Birth & Gender (with 7-day profile reminders, 10-day recovery email reminders, and Birthday greetings), two optional recovery emails, and 30-day account deactivation/recovery.
