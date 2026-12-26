import {
  getAllEntries,
  getEntry,
  saveEntry,
  softDeleteEntry,
  restoreEntry,
  permanentlyDeleteEntry,
  purgeExpiredDeleted,
  getAllBooks,
  saveBook,
  softDeleteBook,
  getAllDictionaryWords,
  saveDictionaryWord,
  softDeleteDictionaryWord,
  clearUserData,
  migrateGuestDataToUser,
  saveLocalFile,
  getLocalFile,
  getEntryFiles,
  deleteLocalFile,
  getPendingLocalFiles,
} from "./db.js";
import { createSyncEngine } from "./sync.js";
import { initEditor, sanitizeHtml } from "./editor.js";
import { hashPin, verifyPin, getE2EEKey, encryptString, decryptString, encryptBytes, decryptBytes } from "./crypto.js";
import { exportJson, exportTxt, exportMarkdown, exportBookZip, exportAllZip, exportLockerZip, importBackupFile } from "./backup.js";
import {
  getSession,
  getActiveUserId,
  registerUser,
  loginUser,
  getRecoveryOptions,
  requestPasswordOtp,
  verifyPasswordOtp,
  resetPasswordWithOtp,
  updateUserProfile,
  changeUserPassword,
  verifyUserPassword,
  deactivateUserAccount,
  deleteUserAccount,
  logoutUser,
  touchSessionActivity,
} from "./auth.js";

// --- State ---
let entries = [];
let books = [];
let dictionaryWords = [];
let selectedDictWord = "";
let openBookId = null;
let openLockedBookId = null;
let lastNonInfoView = null;
let openedFromNotePage = false;
let vaultUnlocked = false;
let isLockerMode = false;
let isLockerSettings = false;
let trashUnlocked = false;
let lockedActionMode = null;
let currentEntry = null;
let autosaveTimer = null;
let editorCtrl = null;
let syncEngine = null;

// --- DOM Elements ---
const el = {
  html: document.documentElement,
  body: document.body,
  sidebar: document.getElementById("sidebar"),
  btnToggleSidebar: document.getElementById("btn-toggle-sidebar"),
  btnNewEntry: document.getElementById("btn-new-entry"),
  brandHome: document.getElementById("brand-home"),
  syncPill: document.getElementById("sync-status-pill"),
  syncLabel: document.querySelector("#sync-status-pill .sync-label"),
  btnAccountTop: document.getElementById("btn-account-top"),
  btnLogoutTop: document.getElementById("btn-logout-top"),
  btnAboutTop: document.getElementById("btn-about-top"),
  btnPrivacyTop: document.getElementById("btn-privacy-top"),

  // Header controls
  btnDashboardTop: document.getElementById("btn-dashboard-top"),
  btnBooksTop: document.getElementById("btn-books-top"),
  btnLockerBackMain: document.getElementById("btn-locker-back-main"),
  btnBackToLocker: document.getElementById("btn-back-to-locker"),
  btnSettingsTop: document.getElementById("btn-settings-top"),
  mobileLockerNav: document.getElementById("mobile-locker-nav"),

  // Views
  views: {
    welcome: document.getElementById("view-welcome"),
    dashboard: document.getElementById("view-dashboard"),
    write: document.getElementById("view-write"),
    books: document.getElementById("view-books"),
    archive: document.getElementById("view-archive"),
    settings: document.getElementById("view-settings"),
    locker: document.getElementById("view-locker"),
    lockedBook: document.getElementById("view-locked-book"),
    login: document.getElementById("view-login"),
    shared: document.getElementById("view-shared"),
    about: document.getElementById("view-about"),
    privacy: document.getElementById("view-privacy"),
  },
  sharedMeta: document.getElementById("shared-meta"),
  sharedTitle: document.getElementById("shared-title"),
  sharedContent: document.getElementById("shared-content"),
  btnSharedOpenApp: document.getElementById("btn-shared-open-app"),
  btnAboutBack: document.getElementById("btn-about-back"),
  btnPrivacyBack: document.getElementById("btn-privacy-back"),
  btnSettingsAbout: document.getElementById("btn-settings-about"),
  btnSettingsPrivacy: document.getElementById("btn-settings-privacy"),
  settingsLogoutCard: document.getElementById("settings-logout-card"),
  btnSettingsLogout: document.getElementById("btn-settings-logout"),
  // Dashboard elements
  dashWelcome: document.getElementById("dash-welcome"),
  dashStatNotes: document.getElementById("dash-stat-notes"),
  dashStatBooks: document.getElementById("dash-stat-books"),
  dashStatWords: document.getElementById("dash-stat-words"),
  dashStatDict: document.getElementById("dash-stat-dict"),
  dashBooksList: document.getElementById("dash-books-list"),
  dashRecentList: document.getElementById("dash-recent-list"),
  dashHeatmap: document.getElementById("dash-heatmap"),
  dashActivityCard: document.getElementById("dash-activity-card"),
  dashBtnActivity: document.getElementById("dash-btn-activity"),
  dashBtnNewNote: document.getElementById("dash-btn-new-note"),
  dashBtnNewBook: document.getElementById("dash-btn-new-book"),
  dashBtnAddNoteIcon: document.getElementById("dash-btn-add-note-icon"),
  dashBtnAddBookIcon: document.getElementById("dash-btn-add-book-icon"),
  dashBtnSettings: document.getElementById("dash-btn-settings"),
  dashBtnAllBooks: document.getElementById("dash-btn-all-books"),
  dashBtnAllLookup: document.getElementById("dash-btn-all-lookup"),
  mobileNavBtns: document.querySelectorAll(".mobile-nav-btn"),

  // Sidebar & Archive widgets
  quickSearch: document.getElementById("quick-search"),
  quickSearchResults: document.getElementById("quick-search-results"),
  btnSidebarBooks: document.getElementById("btn-sidebar-books"),
  btnSidebarBooksSearch: document.getElementById("btn-sidebar-books-search"),
  sidebarBooksSearch: document.getElementById("sidebar-books-search"),
  sidebarBooksHeading: document.getElementById("sidebar-books-heading"),
  sidebarRecentHeading: document.getElementById("sidebar-recent-heading"),
  btnSidebarAddBook: document.getElementById("btn-sidebar-add-book"),
  btnSidebarAddNote: document.getElementById("btn-sidebar-add-note"),
  sidebarBooksList: document.getElementById("sidebar-books-list"),
  totalEntriesBadge: document.getElementById("total-entries-badge"),
  calendarHeatmap: document.getElementById("calendar-heatmap"),
  btnSidebarRecentSearch: document.getElementById("btn-sidebar-recent-search"),
  btnSidebarNotes: document.getElementById("btn-sidebar-notes"),
  sidebarRecentSearch: document.getElementById("sidebar-recent-search"),
  recentNotesList: document.getElementById("recent-notes-list"),
  manageNotesSearch: document.getElementById("manage-notes-search"),
  manageNotesContainer: document.getElementById("manage-notes-container"),
  btnManageNotesNew: document.getElementById("btn-manage-notes-new"),

  // Editor
  paperSheet: document.getElementById("paper-sheet"),
  entryDate: document.getElementById("entry-date"),
  viewModeMeta: document.getElementById("view-mode-meta"),
  viewModeTitle: document.getElementById("view-mode-title"),
  btnWriteMode: document.getElementById("btn-write-mode"),
  entryBook: document.getElementById("entry-book"),
  entryChapterType: document.getElementById("entry-chapter-type"),
  entryChapterOrder: document.getElementById("entry-chapter-order"),
  entryTitle: document.getElementById("entry-title"),
  editorToolbar: document.getElementById("editor-toolbar"),
  btnFindReplace: document.getElementById("btn-find-replace"),
  findReplaceBar: document.getElementById("find-replace-bar"),
  frFind: document.getElementById("fr-find"),
  frReplace: document.getElementById("fr-replace"),
  frCount: document.getElementById("fr-count"),
  btnFrNext: document.getElementById("btn-fr-next"),
  btnFrReplace: document.getElementById("btn-fr-replace"),
  btnFrAll: document.getElementById("btn-fr-all"),
  btnFrClose: document.getElementById("btn-fr-close"),
  btnMoveToDict: document.getElementById("btn-move-to-dict"),
  entryEditor: document.getElementById("entry-editor"),
  statWords: document.getElementById("stat-words"),
  statChars: document.getElementById("stat-chars"),
  statRead: document.getElementById("stat-read"),
  saveIndicator: document.getElementById("save-indicator"),
  btnSaveNow: document.getElementById("btn-save-now"),
  btnAddNextPage: document.getElementById("btn-add-next-page"),
  bookPager: document.getElementById("book-pager"),
  btnPrevPage: document.getElementById("btn-prev-page"),
  btnNextPage: document.getElementById("btn-next-page"),
  bookPagerInfo: document.getElementById("book-pager-info"),
  btnPrevPageBottom: document.getElementById("btn-prev-page-bottom"),
  btnNextPageBottom: document.getElementById("btn-next-page-bottom"),
  btnAddNextPageBottom: document.getElementById("btn-add-next-page-bottom"),
  btnWriteModeBottom: document.getElementById("btn-write-mode-bottom"),
  btnSaveNowBottom: document.getElementById("btn-save-now-bottom"),
  btnCopyContent: document.getElementById("btn-copy-content"),
  btnCopyLink: document.getElementById("btn-copy-link"),
  btnNoteMobileMenu: document.getElementById("btn-note-mobile-menu"),
  btnVoiceDictate: document.getElementById("btn-voice-dictate"),
  micPermModal: document.getElementById("mic-permission-modal"),
  micPermTitle: document.getElementById("mic-perm-title"),
  micPermDesc: document.getElementById("mic-perm-desc"),
  micPermDontAskWrap: document.getElementById("mic-perm-dont-ask-wrap"),
  micPermDontAsk: document.getElementById("mic-perm-dont-ask"),
  btnMicAllow: document.getElementById("btn-mic-allow"),
  btnMicCancel: document.getElementById("btn-mic-cancel"),
  btnMicPermClose: document.getElementById("btn-mic-perm-close"),
  entryTagsList: document.getElementById("entry-tags-list"),
  entryTagInput: document.getElementById("entry-tag-input"),
  btnInsertImage: document.getElementById("btn-insert-image"),
  btnAttachFile: document.getElementById("btn-attach-file"),
  inputInsertImage: document.getElementById("input-insert-image"),
  inputAttachFile: document.getElementById("input-attach-file"),
  entryAttachmentsBar: document.getElementById("entry-attachments-bar"),
  btnAskAi: document.getElementById("btn-ask-ai"),
  btnFullscreen: document.getElementById("btn-fullscreen"),
  btnDeleteEntry: document.getElementById("btn-delete-entry"),

  // Books View
  createBookForm: document.getElementById("create-book-form"),
  newBookTitle: document.getElementById("new-book-title"),
  newBookDesc: document.getElementById("new-book-desc"),
  booksContainer: document.getElementById("books-container"),

  // Settings Account & Guest
  settingsAccountCard: document.getElementById("settings-account-card"),
  guestAccountCard: document.getElementById("guest-account-card"),
  btnGuestCreateAccount: document.getElementById("btn-guest-create-account"),
  btnGuestClearNotes: document.getElementById("btn-guest-clear-notes"),
  accountStatusText: document.getElementById("account-status-text"),
  accountDangerZone: document.getElementById("account-danger-zone"),
  btnDeactivateAccount: document.getElementById("btn-deactivate-account"),
  btnDeleteAccount: document.getElementById("btn-delete-account"),
  profileWrap: document.getElementById("profile-wrap"),
  profileName: document.getElementById("profile-name"),
  profileEmail: document.getElementById("profile-email"),
  profileRecoveryEmail: document.getElementById("profile-recovery-email"),
  profileRecoveryEmail2: document.getElementById("profile-recovery-email-2"),
  btnSaveProfile: document.getElementById("btn-save-profile"),
  changePasswordWrap: document.getElementById("change-password-wrap"),
  cpCurrent: document.getElementById("cp-current"),
  cpNew: document.getElementById("cp-new"),
  cpConfirm: document.getElementById("cp-confirm"),
  btnChangePassword: document.getElementById("btn-change-password"),
  btnSettingsForgot: document.getElementById("btn-settings-forgot"),
  accountActionMsg: document.getElementById("account-action-msg"),
  settingFont: document.getElementById("setting-font"),
  settingLang: document.getElementById("setting-lang"),
  settingRuled: document.getElementById("setting-ruled"),
  settingDark: document.getElementById("setting-dark"),
  dictAddForm: document.getElementById("dict-add-form"),
  dictAddInput: document.getElementById("dict-add-input"),
  dictWordsList: document.getElementById("dict-words-list"),
  btnShowDictionary: document.getElementById("btn-show-dictionary"),
  dictionaryModal: document.getElementById("dictionary-modal"),
  btnExportDictionary: document.getElementById("btn-export-dictionary"),
  btnClearDictionary: document.getElementById("btn-clear-dictionary"),
  btnDictModalClose: document.getElementById("btn-dict-modal-close"),
  // Secret Locker
  btnOpenLocker: document.getElementById("btn-open-locker"),
  btnLockerChangePasscode: document.getElementById("btn-locker-change-passcode"),
  lockerSettingsStatus: document.getElementById("locker-settings-status"),
  lockerGoofyMsg: document.getElementById("locker-goofy-msg"),
  btnLockerBack: document.getElementById("btn-locker-back"),
  btnLockerPasscode: document.getElementById("btn-locker-passcode"),
  btnLockerBackup: document.getElementById("btn-locker-backup"),
  btnLockerUnlockAll: document.getElementById("btn-locker-unlock-all"),
  btnLockerLockExit: document.getElementById("btn-locker-lock-exit"),
  lockerBooksCount: document.getElementById("locker-books-count"),
  lockerNotesCount: document.getElementById("locker-notes-count"),
  lockerBooksIndex: document.getElementById("locker-books-index"),
  lockerNotesIndex: document.getElementById("locker-notes-index"),
  lockerMainContent: document.getElementById("locker-main-content"),
  btnLockerNewBook: document.getElementById("btn-locker-new-book"),
  btnLockerNewNote: document.getElementById("btn-locker-new-note"),
  lockerNewBookModal: document.getElementById("locker-new-book-modal"),
  lockerNewBookForm: document.getElementById("locker-new-book-form"),
  lockerNewBookName: document.getElementById("locker-new-book-name"),
  lockerNewBookDesc: document.getElementById("locker-new-book-desc"),
  btnLockerNewBookClose: document.getElementById("btn-locker-new-book-close"),
  btnLockerNewBookCancel: document.getElementById("btn-locker-new-book-cancel"),
  lockerAuthModal: document.getElementById("locker-auth-modal"),
  lockerAuthTitle: document.getElementById("locker-auth-title"),
  lockerAuthDesc: document.getElementById("locker-auth-desc"),
  lockerAuthForm: document.getElementById("locker-auth-form"),
  lockerAuthOldPin: document.getElementById("locker-auth-old-pin"),
  lockerAuthPin: document.getElementById("locker-auth-pin"),
  lockerAuthPassword: document.getElementById("locker-auth-password"),
  btnLockerAuthSubmit: document.getElementById("btn-locker-auth-submit"),
  btnLockerForgotPasscode: document.getElementById("btn-locker-forgot-passcode"),
  btnLockerForgotCreateAccount: document.getElementById("btn-locker-forgot-create-account"),
  btnLockerAuthLeave: document.getElementById("btn-locker-auth-leave"),
  btnLockerAuthClose: document.getElementById("btn-locker-auth-close"),
  lockerAuthError: document.getElementById("locker-auth-error"),
  // Deleted Notes (30-Day Trash)
  trashGate: document.getElementById("trash-gate"),
  trashGatePassword: document.getElementById("trash-gate-password"),
  trashBody: document.getElementById("trash-body"),
  trashNotesList: document.getElementById("trash-notes-list"),
  btnTrashClose: document.getElementById("btn-trash-close"),
  trashStatusMsg: document.getElementById("trash-status-msg"),
  // Locked Book View
  lockedBookTitle: document.getElementById("locked-book-title"),
  lockedBookSubtitle: document.getElementById("locked-book-subtitle"),
  btnLockedAddPage: document.getElementById("btn-locked-add-page"),
  btnLockedDownload: document.getElementById("btn-locked-download"),
  btnLockedUnlock: document.getElementById("btn-locked-unlock"),
  btnLockedChangePin: document.getElementById("btn-locked-change-pin"),
  btnLockedDelete: document.getElementById("btn-locked-delete"),
  btnLockedBack: document.getElementById("btn-locked-back"),
  lockedActionForm: document.getElementById("locked-action-form"),
  lockedActionLabel: document.getElementById("locked-action-label"),
  lockedActionVerify: document.getElementById("locked-action-verify"),
  lockedActionNewPin: document.getElementById("locked-action-new-pin"),
  btnLockedActionSubmit: document.getElementById("btn-locked-action-submit"),
  btnLockedActionCancel: document.getElementById("btn-locked-action-cancel"),
  lockedActionMsg: document.getElementById("locked-action-msg"),
  lockedBookPages: document.getElementById("locked-book-pages"),
  btnExportZip: document.getElementById("btn-export-zip"),
  btnExportJson: document.getElementById("btn-export-json"),
  btnExportTxt: document.getElementById("btn-export-txt"),
  btnExportMd: document.getElementById("btn-export-md"),
  inputImportFile: document.getElementById("input-import-file"),
  importStatus: document.getElementById("import-status"),

  // Login Page
  authTabsRow: document.getElementById("auth-tabs-row"),
  tabSignin: document.getElementById("tab-signin"),
  tabRegister: document.getElementById("tab-register"),
  authHeading: document.getElementById("auth-heading"),
  authSubtitle: document.getElementById("auth-subtitle"),
  authForm: document.getElementById("auth-form"),
  authName: document.getElementById("auth-name"),
  authEmail: document.getElementById("auth-email"),
  authRecoveryEmail: document.getElementById("auth-recovery-email"),
  authPassword: document.getElementById("auth-password"),
  authConfirmPassword: document.getElementById("auth-confirm-password"),
  authStayLogged: document.getElementById("auth-stay-logged"),
  authGuestNote: document.getElementById("auth-guest-note"),
  btnAuthSubmit: document.getElementById("btn-auth-submit"),
  btnForgotPassword: document.getElementById("btn-forgot-password"),
  btnGuestLogin: document.getElementById("btn-guest-login"),
  forgotForm: document.getElementById("forgot-form"),
  forgotEmail: document.getElementById("forgot-email"),
  btnCheckRecovery: document.getElementById("btn-check-recovery"),
  forgotTargetSelect: document.getElementById("forgot-target-select"),
  btnSendOtp: document.getElementById("btn-send-otp"),
  forgotOtp: document.getElementById("forgot-otp"),
  forgotOtpActions: document.getElementById("forgot-otp-actions"),
  btnVerifyOtp: document.getElementById("btn-verify-otp"),
  btnResendOtp: document.getElementById("btn-resend-otp"),
  forgotNewPwd: document.getElementById("forgot-new-pwd"),
  forgotConfirmPwd: document.getElementById("forgot-confirm-pwd"),
  btnResetPwd: document.getElementById("btn-reset-pwd"),
  btnForgotBack: document.getElementById("btn-forgot-back"),
  forgotInfo: document.getElementById("forgot-info"),
  authError: document.getElementById("auth-error"),

  // Ask AI Modal
  askModal: document.getElementById("ask-modal"),
  askForm: document.getElementById("ask-form"),
  askPrompt: document.getElementById("ask-prompt"),
  btnAskSubmit: document.getElementById("btn-ask-submit"),
  btnAskClose: document.getElementById("btn-ask-close"),
  askAnswer: document.getElementById("ask-answer"),

  // Feedback Modal
  feedbackModal: document.getElementById("feedback-modal"),
  feedbackForm: document.getElementById("feedback-form"),
  feedbackName: document.getElementById("feedback-name"),
  feedbackEmail: document.getElementById("feedback-email"),
  feedbackMessage: document.getElementById("feedback-message"),
  btnFeedbackSubmit: document.getElementById("btn-feedback-submit"),
  btnFeedbackClose: document.getElementById("btn-feedback-close"),
  btnRevealEmail: document.getElementById("btn-reveal-email"),
  revealedEmail: document.getElementById("revealed-email"),
  feedbackStatus: document.getElementById("feedback-status"),

  // Confirm Glass Modal
  confirmModal: document.getElementById("confirm-modal"),
  confirmTitle: document.getElementById("confirm-title"),
  confirmMessage: document.getElementById("confirm-message"),
  btnConfirmDownloadDelete: document.getElementById("btn-confirm-download-delete"),
  btnConfirmDeleteOnly: document.getElementById("btn-confirm-delete-only"),
  btnConfirmCancel: document.getElementById("btn-confirm-cancel"),

  // Account Danger Modal
  accountDangerModal: document.getElementById("account-danger-modal"),
  accountDangerTitle: document.getElementById("account-danger-title"),
  accountDangerMessage: document.getElementById("account-danger-message"),
  btnDangerDownloadZip: document.getElementById("btn-danger-download-zip"),
  accountDangerForm: document.getElementById("account-danger-form"),
  accountDangerPassword: document.getElementById("account-danger-password"),
  btnDangerConfirm: document.getElementById("btn-danger-confirm"),
  btnDangerCancel: document.getElementById("btn-danger-cancel"),
  accountDangerError: document.getElementById("account-danger-error"),

  // Lock Book Modal
  lockBookModal: document.getElementById("lock-book-modal"),
  lockBookTitle: document.getElementById("lock-book-title"),
  lockBookDesc: document.getElementById("lock-book-desc"),
  lockBookForm: document.getElementById("lock-book-form"),
  lockBookPin: document.getElementById("lock-book-pin"),
  btnLockBookSubmit: document.getElementById("btn-lock-book-submit"),
  btnLockBookClose: document.getElementById("btn-lock-book-close"),
  lockBookError: document.getElementById("lock-book-error"),

  // Rename Modal
  renameModal: document.getElementById("rename-modal"),
  renameModalTitle: document.getElementById("rename-modal-title"),
  renameForm: document.getElementById("rename-form"),
  renameInput: document.getElementById("rename-input"),
  btnRenameClose: document.getElementById("btn-rename-close"),
  btnRenameCancel: document.getElementById("btn-rename-cancel"),

  // Welcome Page & Guest Logout Modal
  welcomeKicker: document.getElementById("welcome-kicker"),
  welcomeTitle: document.getElementById("welcome-title"),
  welcomeSubtitle: document.getElementById("welcome-subtitle"),
  welcomeTipsGrid: document.getElementById("welcome-tips-grid"),
  btnWelcomeStart: document.getElementById("btn-welcome-start"),
  guestLogoutModal: document.getElementById("guest-logout-modal"),
  btnGuestLogoutClose: document.getElementById("btn-guest-logout-close"),
  btnGuestLogoutSignup: document.getElementById("btn-guest-logout-signup"),
  btnGuestLogoutDownload: document.getElementById("btn-guest-logout-download"),
  btnGuestLogoutClear: document.getElementById("btn-guest-logout-clear"),
  btnGuestLogoutLeave: document.getElementById("btn-guest-logout-leave"),
};

// --- Helpers ---
let toastTimer = null;
function showToast(message) {
  let toast = document.getElementById("app-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "app-toast";
    toast.className = "app-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("visible");
  }, 2400);
}

function toLocalDatetimeInput(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalDatetimeInput(val) {
  if (!val) return new Date().toISOString();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function formatDisplayDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDisplayDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = formatDisplayDate(iso);
  const timePart = d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${datePart} · ${timePart}`;
}

const BOOK_ICON_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px;color:var(--accent);flex-shrink:0;" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`;
const PIN_ICON_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px;color:var(--accent);flex-shrink:0;" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`;

function escapeHtml(str) {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightText(text, query) {
  const safe = escapeHtml(text);
  if (!query) return safe;
  const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escapedQuery})`, "gi");
  return safe.replace(regex, "<mark>$1</mark>");
}

// --- Preferences ---
function loadPreferences() {
  const theme = localStorage.getItem("notepad_theme") || "dark";
  const font = localStorage.getItem("notepad_font") || "serif";
  const lang = localStorage.getItem("notepad_lang") || "english";
  const ruled = localStorage.getItem("notepad_ruled") === "true";
  const collapsed = localStorage.getItem("notepad_sidebar_collapsed") === "true";

  applyTheme(theme);
  applyFont(font);
  applyLanguage(lang);
  applyRuled(ruled);
  el.sidebar.classList.toggle("collapsed", collapsed);
  updateVaultUI();
  updateAccountUI();
}

const COMMON_HINGLISH_WORDS = new Set([
  "kya", "hai", "hain", "ho", "tha", "thi", "the", "aaj", "kal", "parso", "abhi",
  "accha", "acha", "theek", "thik", "nahi", "nhi", "haan", "han", "aur", "ya",
  "lekin", "magar", "kyunki", "kyuki", "isliye", "agar", "toh", "to", "bhi",
  "karna", "karo", "kiya", "karein", "hoga", "hogi", "honge", "raha", "rahi",
  "rahe", "mein", "me", "par", "pe", "se", "ko", "ka", "ki", "ke", "ye", "yeh",
  "woh", "wo", "kuch", "sab", "bahut", "bohot", "thoda", "zyada", "kam",
  "bhai", "yaar", "dost", "ghar", "kaam", "paisa", "paise", "waqt", "samay",
  "baat", "baatein", "soch", "samajh", "dekho", "dekhna", "suno", "sunna",
  "likhna", "likha", "padhna", "padha", "chal", "chalo", "aana", "jaana",
  "milna", "milte", "subah", "shaam", "raat", "din", "saal", "mahina",
  "mera", "meri", "mere", "tera", "teri", "tere", "hum", "humara", "aap",
  "aapka", "tum", "tumhara", "unka", "unki", "apna", "apni", "apne",
  "kyu", "kyun", "kaise", "kaisa", "kaisi", "kahan", "kaha", "kab", "kaun",
  "kitna", "kitni", "kitne", "bilkul", "shukriya", "dhanyawad", "namaste",
  "zaroor", "zaroori", "mushkil", "aasan", "jaldi", "dhire", "pehle", "baad"
]);

function applyLanguage(lang) {
  const isHinglish = lang === "hinglish";
  localStorage.setItem("notepad_lang", isHinglish ? "hinglish" : "english");
  if (el.settingLang) el.settingLang.value = isHinglish ? "hinglish" : "english";
  el.entryEditor.setAttribute("spellcheck", isHinglish ? "false" : "true");
  el.entryTitle.setAttribute("spellcheck", isHinglish ? "false" : "true");
  updateAccountUI();
}

function applyTheme(theme) {
  el.html.setAttribute("data-theme", theme);
  localStorage.setItem("notepad_theme", theme);
  el.settingDark.checked = theme === "dark";
}

function applyFont(font) {
  el.html.setAttribute("data-font", font);
  localStorage.setItem("notepad_font", font);
  el.settingFont.value = font;
}

function applyRuled(ruled) {
  el.html.setAttribute("data-ruled", ruled ? "true" : "false");
  localStorage.setItem("notepad_ruled", ruled ? "true" : "false");
  el.settingRuled.checked = ruled;
}

function isGuestMode() {
  return localStorage.getItem("notepad_guest_mode") === "true";
}

function setGuestMode(active) {
  if (active) {
    localStorage.setItem("notepad_guest_mode", "true");
  } else {
    localStorage.removeItem("notepad_guest_mode");
  }
}

function updateAccountUI() {
  const session = getSession();
  const guest = !session && isGuestMode();
  if (session) {
    const email = session.user.email || session.user.username;
    const name = session.user.name || email;
    const rec = session.user.recovery_email || "";
    const rec2 = session.user.recovery_email_2 || "";
    const isPhone = window.innerWidth < 768;
    const firstName = String(name).trim().split(/\s+/)[0] || name;
    el.btnDashboardTop.classList.remove("hidden");
    el.btnAccountTop.classList.remove("hidden");
    el.btnAccountTop.textContent = isPhone ? `Welcome ${firstName}` : `Welcome ${name}`;
    el.btnLogoutTop.classList.remove("hidden");
    el.btnAboutTop?.classList.add("hidden");
    el.btnPrivacyTop?.classList.add("hidden");
    el.settingsAccountCard.classList.remove("hidden");
    el.settingsLogoutCard?.classList.remove("hidden");
    el.guestAccountCard.classList.add("hidden");
    el.accountStatusText.textContent = `Welcome, ${name}`;
    el.accountDangerZone.classList.remove("hidden");
    el.profileWrap.classList.remove("hidden");
    el.profileName.value = name;
    el.profileEmail.value = email;
    el.profileRecoveryEmail.value = rec;
    el.profileRecoveryEmail2.value = rec2;
    el.changePasswordWrap.classList.remove("hidden");
  } else if (guest) {
    el.btnDashboardTop.classList.remove("hidden");
    el.btnAccountTop.classList.remove("hidden");
    el.btnAccountTop.textContent = "Guest";
    el.btnLogoutTop.classList.remove("hidden");
    el.btnAboutTop?.classList.add("hidden");
    el.btnPrivacyTop?.classList.add("hidden");
    el.settingsAccountCard.classList.add("hidden");
    el.settingsLogoutCard?.classList.add("hidden");
    el.guestAccountCard.classList.remove("hidden");
  } else {
    el.btnDashboardTop.classList.add("hidden");
    el.btnAccountTop.classList.add("hidden");
    el.btnLogoutTop.classList.add("hidden");
    el.btnAboutTop?.classList.remove("hidden");
    el.btnPrivacyTop?.classList.remove("hidden");
    el.settingsAccountCard.classList.add("hidden");
    el.settingsLogoutCard?.classList.add("hidden");
    el.guestAccountCard.classList.add("hidden");
  }
}

const LOCK_PREFIX = "[[LOCKED]]";

function isBookLocked(book) {
  return Boolean(book && typeof book.description === "string" && book.description.startsWith(LOCK_PREFIX));
}

function getBookDescription(book) {
  if (!book || typeof book.description !== "string") return "";
  return book.description.startsWith(LOCK_PREFIX)
    ? book.description.slice(LOCK_PREFIX.length)
    : book.description;
}

function setBookLockedDesc(desc, locked) {
  const clean = typeof desc === "string" && desc.startsWith(LOCK_PREFIX) ? desc.slice(LOCK_PREFIX.length) : (desc || "");
  return locked ? `${LOCK_PREFIX}${clean}` : clean;
}

function isEntryLocked(entry) {
  return Boolean(entry && typeof entry.mood === "string" && entry.mood.startsWith(LOCK_PREFIX));
}

function setEntryLockedMood(mood, locked) {
  const clean = typeof mood === "string" && mood.startsWith(LOCK_PREFIX) ? mood.slice(LOCK_PREFIX.length) : (mood || "");
  return locked ? `${LOCK_PREFIX}${clean}` : clean;
}

function getVisibleBooks() {
  return books.filter((b) => !isBookLocked(b));
}

function getLockedBooks() {
  return books.filter((b) => isBookLocked(b));
}

function getLockedEntries() {
  return entries.filter((e) => isEntryLocked(e) && !e.book_id);
}

function getVisibleEntries() {
  const activeBookIds = new Set(books.map((b) => b.id));
  const lockedIds = new Set(getLockedBooks().map((b) => b.id));
  return entries.filter(
    (e) => !isEntryLocked(e) && (!e.book_id || (activeBookIds.has(e.book_id) && !lockedIds.has(e.book_id)))
  );
}

function updateEditingHeaderState() {
  const isWriting =
    el.views.write.classList.contains("active") &&
    !el.paperSheet.classList.contains("is-view-mode");
  el.body.classList.toggle("is-editing-note", isWriting);
}

// --- View Switching ---
function switchView(name, { updateUrl = true, suppressBackToNote = false } = {}) {
  const prevActive =
    Object.entries(el.views).find(([, section]) => section.classList.contains("active"))?.[0] || null;
  if (name === "locker" && !vaultUnlocked) {
    name = "dashboard";
  }
  const willBeLockerMode =
    name === "locker" || (isLockerMode && (name === "settings" || name === "write"));

  if (suppressBackToNote) {
    openedFromNotePage = false;
  } else if (
    prevActive === "write" &&
    (willBeLockerMode
      ? (name === "settings" || name === "locker")
      : (name === "settings" || name === "dashboard" || name === "books" || name === "archive"))
  ) {
    openedFromNotePage = true;
  } else if (name === "write" || name === "login" || name === "shared" || !willBeLockerMode && isLockerMode) {
    openedFromNotePage = false;
  }

  el.html.classList.remove("is-landing-boot", "is-share-boot");
  if (name !== "about" && name !== "privacy") {
    lastNonInfoView = name;
  }
  if (name === "locker") {
    isLockerMode = true;
    isLockerSettings = false;
  } else if (name === "settings" && isLockerMode) {
    isLockerSettings = true;
  } else if (name === "dashboard" || name === "books" || name === "archive" || name === "login" || name === "welcome") {
    isLockerMode = false;
    isLockerSettings = false;
    vaultUnlocked = false;
  } else if (name === "settings") {
    isLockerSettings = false;
    vaultUnlocked = false;
  }
  for (const [key, section] of Object.entries(el.views)) {
    section.classList.toggle("active", key === name);
  }
  for (const btn of document.querySelectorAll(".btn-back-to-note")) {
    btn.classList.toggle("hidden", !openedFromNotePage);
  }
  updateEditingHeaderState();
  for (const btn of el.mobileNavBtns) {
    btn.classList.toggle("active", btn.dataset.view === name);
  }
  el.body.classList.toggle("is-locker-mode", isLockerMode);
  el.body.classList.toggle("is-locker-settings", isLockerSettings);
  if (el.sidebarBooksHeading) el.sidebarBooksHeading.textContent = isLockerMode ? "Locked Books" : "Books";
  if (el.sidebarRecentHeading) el.sidebarRecentHeading.textContent = isLockerMode ? "Locked Notes" : "Recent";
  el.body.classList.toggle("is-landing", name === "login");
  el.body.classList.toggle("is-share", name === "shared");
  el.body.classList.toggle("is-info", name === "about" || name === "privacy");
  el.body.classList.toggle("is-write-view", name === "write");
  el.body.classList.toggle("is-welcome", name === "welcome");
  if (name === "settings") {
    trashUnlocked = false;
    updateVaultUI();
    updateTrashUI();
  }
  if (isLockerMode) {
    renderBooksTree(el.sidebarBooksList, el.sidebarBooksSearch?.value || "");
    renderRecentNotes(el.recentNotesList, el.sidebarRecentSearch?.value || "");
  }
  // Collapse left sidebar by default on Dashboard, Settings, and Welcome, while still allowing user to open/close it via the toggle button
  el.sidebar.classList.remove("hidden");
  if (name === "settings" || name === "dashboard" || name === "welcome") {
    el.sidebar.classList.add("collapsed");
  } else {
    const savedCollapsed = localStorage.getItem("notepad_sidebar_collapsed") === "true";
    el.sidebar.classList.toggle("collapsed", savedCollapsed);
  }
  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.delete("r");
    window.history.replaceState({}, "", url.toString());
  }
  if (name === "dashboard") {
    renderDashboardSkeleton();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (el.views.dashboard.classList.contains("active")) {
          renderDashboard();
        }
      });
    });
  }
  if (name === "books") renderBooksView();
  if (name === "archive") renderManageNotesView();
  if (name === "locker") renderLockerView();
  if (name === "lockedBook") renderLockedBookView();
}

function renderDashboardSkeleton() {
  const cardSkeleton = `
    <div class="skeleton-card">
      <div class="skeleton-line w-60"></div>
      <div class="skeleton-line w-40"></div>
    </div>
  `;
  if (el.dashBooksList) el.dashBooksList.innerHTML = cardSkeleton + cardSkeleton;
  if (el.dashRecentList) el.dashRecentList.innerHTML = cardSkeleton + cardSkeleton;
  if (el.dashHeatmap && el.dashHeatmap.children.length === 0) {
    el.dashHeatmap.innerHTML = `<div class="skeleton-line skeleton-heatmap" style="width:100%;"></div>`;
  }
}

function renderDashboard() {
  const session = getSession();
  const name = session ? session.user.name || session.user.email || "Writer" : "Guest";
  el.dashWelcome.textContent = `Welcome, ${name}`;

  const visibleEntries = getVisibleEntries();
  const visibleBooks = getVisibleBooks();

  let totalWords = 0;
  for (const e of visibleEntries) {
    const txt = (e.content_text || "").trim();
    if (txt) totalWords += txt.split(/\s+/).filter(Boolean).length;
  }
  el.dashStatNotes.textContent = String(visibleEntries.length);
  el.dashStatBooks.textContent = String(visibleBooks.length);
  el.dashStatWords.textContent = totalWords.toLocaleString();
  el.dashStatDict.textContent = String(dictionaryWords.length);

  // Render Books & Indexes (up to 3 unlocked books, up to 3 pages each)
  el.dashBooksList.innerHTML = "";
  if (el.dashBtnAllBooks) {
    el.dashBtnAllBooks.textContent =
      visibleBooks.length > 3 ? `All Books (${visibleBooks.length}) →` : "Manage Books →";
  }
  if (visibleBooks.length === 0) {
    el.dashBooksList.innerHTML = `<p class="muted-text">Start with a quick note or create your first Book.</p>`;
  } else {
    for (const book of visibleBooks.slice(0, 3)) {
      const pages = getSortedBookPages(book.id);
      const card = document.createElement("div");
      card.className = "dash-book-card";
      card.innerHTML = `
        <div class="entry-meta-row">
          <strong style="cursor:pointer;" data-open-book="${book.id}">${BOOK_ICON_SVG}${escapeHtml(book.title)} <span class="muted-badge">${pages.length}</span></strong>
          <button type="button" class="btn btn-primary btn-sm dash-add-page-btn">+ Add Page</button>
        </div>
        <div class="dash-index-pills"></div>
      `;
      card.querySelector("[data-open-book]").addEventListener("click", () => {
        openBookId = book.id;
        switchView("books");
      });
      card.querySelector(".dash-add-page-btn").addEventListener("click", () => {
        openBookId = book.id;
        handleNewEntry({
          book_id: book.id,
          chapter_title: "Chapter",
          chapter_order: pages.length + 1,
        });
      });
      const pillsWrap = card.querySelector(".dash-index-pills");
      if (pages.length === 0) {
        pillsWrap.innerHTML = `<span class="muted-text" style="font-size:12px;">No pages yet.</span>`;
      } else {
        pages.slice(0, 3).forEach((p, idx) => {
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = "dash-index-pill";
          pill.textContent = p.title || `${p.chapter_title === "Part" ? "Part" : "Chapter"} ${p.chapter_order || idx + 1}`;
          pill.addEventListener("click", async () => {
            const fresh = (await getEntry(p.id)) || p;
            loadEntryIntoEditor(fresh, { mode: "view" });
            switchView("write");
          });
          pillsWrap.appendChild(pill);
        });
        if (pages.length > 3) {
          const morePill = document.createElement("button");
          morePill.type = "button";
          morePill.className = "dash-index-pill";
          morePill.textContent = `All ${pages.length} pages →`;
          morePill.addEventListener("click", () => {
            openBookId = book.id;
            switchView("books");
          });
          pillsWrap.appendChild(morePill);
        }
      }
      el.dashBooksList.appendChild(card);
    }
  }

  // Render Recent Pages (up to 3 unlocked pages, title + date only)
  el.dashRecentList.innerHTML = "";
  if (el.dashBtnAllLookup) {
    el.dashBtnAllLookup.textContent =
      visibleEntries.length > 3 ? `All Notes (${visibleEntries.length}) →` : "All Notes →";
  }
  const recent = visibleEntries.slice(0, 3);
  if (recent.length === 0) {
    el.dashRecentList.innerHTML = `<p class="muted-text">Start with a quick note or create your first Book.</p>`;
  } else {
    for (const item of recent) {
      const card = document.createElement("div");
      card.className = "dash-book-card";
      card.style.cursor = "pointer";
      card.innerHTML = `
        <div class="entry-meta-row">
          <strong>${escapeHtml(formatEntryDisplayTitle(item))}</strong>
          <span class="sidebar-entry-date">${formatDisplayDate(item.entry_date)}</span>
        </div>
      `;
      card.addEventListener("click", async () => {
        const fresh = (await getEntry(item.id)) || item;
        loadEntryIntoEditor(fresh, { mode: "view" });
        switchView("write");
      });
      el.dashRecentList.appendChild(card);
    }
  }

  renderHeatmap(el.dashHeatmap);
}

// --- Entry Lifecycle ---
function createBlankEntry(bookDefaults = {}) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    user_id: getActiveUserId(),
    title: "",
    content_html: "",
    content_text: "",
    entry_date: now,
    mood: "",
    tags: [],
    book_id: bookDefaults.book_id || null,
    part_title: bookDefaults.part_title || "",
    chapter_title: bookDefaults.chapter_title || "",
    chapter_order: bookDefaults.chapter_order || 0,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

function populateBookSelect() {
  const prev = el.entryBook.value;
  el.entryBook.innerHTML = `<option value="">Standalone Note (No Book)</option>`;
  const selectBooks = isLockerMode ? getLockedBooks() : getVisibleBooks();
  for (const b of selectBooks) {
    const opt = document.createElement("option");
    opt.value = b.id;
    opt.textContent = `Book: ${b.title}`;
    el.entryBook.appendChild(opt);
  }
  if (currentEntry && currentEntry.book_id) {
    el.entryBook.value = currentEntry.book_id;
  } else if (prev) {
    el.entryBook.value = prev;
  }
}

function getSortedBookPages(bookId) {
  if (!bookId) return [];
  return entries
    .filter((e) => e.book_id === bookId)
    .sort((a, b) => {
      const orderCmp = (a.chapter_order || 0) - (b.chapter_order || 0);
      if (orderCmp !== 0) return orderCmp;
      return (a.entry_date || "").localeCompare(b.entry_date || "");
    });
}

function updateBookPageNav(isView) {
  if (!currentEntry || !currentEntry.book_id) {
    el.btnAddNextPage.classList.add("hidden");
    el.btnAddNextPageBottom.classList.add("hidden");
    el.bookPager.classList.add("hidden");
    el.btnPrevPageBottom.classList.add("hidden");
    el.btnNextPageBottom.classList.add("hidden");
    return;
  }

  const pages = getSortedBookPages(currentEntry.book_id);
  const idx = pages.findIndex((p) => p.id === currentEntry.id);
  const hasPrev = idx > 0;
  const hasNext = idx >= 0 && idx < pages.length - 1;
  const isLast = idx === -1 || idx === pages.length - 1;

  // Show "+ Add Page" on top (left of Ask) and bottom when in View Mode on the last/latest page
  const showAdd = isView && isLast;
  el.btnAddNextPage.classList.toggle("hidden", !showAdd);
  el.btnAddNextPageBottom.classList.toggle("hidden", !showAdd);

  // Show Prev / Next pager (top & bottom) only if adjacent pages are available
  el.bookPager.classList.toggle("hidden", !(hasPrev || hasNext));
  el.btnPrevPage.classList.toggle("hidden", !hasPrev);
  el.btnNextPage.classList.toggle("hidden", !hasNext);
  el.btnPrevPageBottom.classList.toggle("hidden", !hasPrev);
  el.btnNextPageBottom.classList.toggle("hidden", !hasNext);
  el.bookPagerInfo.textContent = idx >= 0 ? `Page ${idx + 1} of ${pages.length}` : "";

  const goPrev = hasPrev
    ? async () => {
        const fresh = (await getEntry(pages[idx - 1].id)) || pages[idx - 1];
        loadEntryIntoEditor(fresh, { mode: "view" });
      }
    : null;

  const goNext = hasNext
    ? async () => {
        const fresh = (await getEntry(pages[idx + 1].id)) || pages[idx + 1];
        loadEntryIntoEditor(fresh, { mode: "view" });
      }
    : null;

  el.btnPrevPage.onclick = goPrev;
  el.btnPrevPageBottom.onclick = goPrev;
  el.btnNextPage.onclick = goNext;
  el.btnNextPageBottom.onclick = goNext;
}

function setEditorMode(mode) {
  const isView = mode === "view";
  el.paperSheet.classList.toggle("is-view-mode", isView);
  el.entryEditor.setAttribute("contenteditable", isView ? "false" : "true");

  if (isView && currentEntry) {
    const book = books.find((b) => b.id === currentEntry.book_id);
    const metaParts = [formatDisplayDate(currentEntry.entry_date)];
    if (book) metaParts.push(`Book: ${book.title}`);
    el.viewModeMeta.textContent = metaParts.join(" · ");
    el.viewModeTitle.textContent = currentEntry.title || "Untitled";
  }
  updateBookPageNav(isView);
  updateEditingHeaderState();
}

function syncBookPageUI() {
  const hasBook = Boolean(el.entryBook.value);
  el.entryTitle.classList.remove("hidden");
  el.entryTitle.placeholder = hasBook ? "Page name (optional)" : "Untitled";
  el.entryChapterType.classList.toggle("hidden", !hasBook);
  el.entryChapterOrder.classList.toggle("hidden", !hasBook);
}

function renderEntryTags() {
  if (!el.entryTagsList || !currentEntry) return;
  el.entryTagsList.innerHTML = "";
  const tags = Array.isArray(currentEntry.tags) ? currentEntry.tags : [];
  for (const tag of tags) {
    const clean = String(tag || "").replace(/^#/, "").trim();
    if (!clean) continue;
    const pill = document.createElement("span");
    pill.className = "note-tag-pill";
    pill.title = `Filter notes by #${clean}`;
    const label = document.createElement("span");
    label.textContent = `#${clean}`;
    label.addEventListener("click", () => {
      if (window.innerWidth >= 768) {
        el.sidebar.classList.remove("collapsed");
        if (el.quickSearch) {
          el.quickSearch.value = `#${clean}`;
          renderQuickSearch();
          el.quickSearch.focus();
        }
      } else {
        switchView("archive");
        if (el.mobileRecentSearch) {
          el.mobileRecentSearch.classList.remove("hidden");
          el.mobileRecentSearch.value = `#${clean}`;
          renderRecentNotes(el.mobileRecentList, `#${clean}`);
        }
      }
    });
    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "note-tag-remove";
    rm.textContent = "×";
    rm.setAttribute("aria-label", `Remove #${clean}`);
    rm.addEventListener("click", (e) => {
      e.stopPropagation();
      currentEntry.tags = (currentEntry.tags || []).filter((t) => String(t).replace(/^#/, "") !== clean);
      renderEntryTags();
      scheduleAutosave();
    });
    pill.appendChild(label);
    pill.appendChild(rm);
    el.entryTagsList.appendChild(pill);
  }
}

function bytesToBase64Str(bytes) {
  let bin = "";
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64StrToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function compressImageFile(file) {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1200;
  let { width, height } = bitmap;
  if (width > maxDim || height > maxDim) {
    const scale = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/webp", 0.8)
  );
  const finalBlob = blob || (await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82)));
  const buf = await finalBlob.arrayBuffer();
  return {
    bytes: new Uint8Array(buf),
    mimeType: finalBlob.type || "image/jpeg",
    name: (file.name || "image").replace(/\.[^.]+$/, "") + (finalBlob.type === "image/webp" ? ".webp" : ".jpg"),
  };
}

async function encryptAndStoreAttachment({ bytes, name, mimeType, entryId }) {
  const userId = getActiveUserId();
  const session = getSession();
  const aesKey = await getE2EEKey();
  if (session && !aesKey) {
    throw new Error("Encryption key missing. Please sign in again.");
  }
  const dataEnc = aesKey
    ? await encryptBytes(bytes, aesKey)
    : `plain:${bytesToBase64Str(bytes)}`;
  const now = new Date().toISOString();
  const record = {
    id: crypto.randomUUID(),
    user_id: userId,
    entry_id: entryId,
    name,
    mime_type: mimeType,
    size_bytes: bytes.byteLength,
    data_enc: dataEnc,
    pending_upload: Boolean(session),
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  await saveLocalFile(record);

  if (session && session.token && navigator.onLine) {
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          action: "upload",
          id: record.id,
          entry_id: record.entry_id,
          name: record.name,
          mime_type: record.mime_type,
          size_bytes: record.size_bytes,
          data_enc: record.data_enc,
        }),
      });
      if (res.ok) {
        record.pending_upload = false;
        await saveLocalFile(record);
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Saved locally; cloud file sync failed.");
      }
    } catch {
      // Will retry automatically when online
    }
  }
  return record;
}

async function syncPendingAttachments() {
  const session = getSession();
  if (!session || !session.token || !navigator.onLine) return;
  const userId = getActiveUserId();
  const pending = await getPendingLocalFiles(userId);
  for (const record of pending) {
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          action: "upload",
          id: record.id,
          entry_id: record.entry_id,
          name: record.name,
          mime_type: record.mime_type,
          size_bytes: record.size_bytes,
          data_enc: record.data_enc,
        }),
      });
      if (res.ok) {
        await saveLocalFile({ ...record, pending_upload: false });
      }
    } catch {
      // retry next sync
    }
  }
}

const fileBlobUrlCache = new Map();

async function fetchAndDecryptAttachmentUrl(fileId) {
  if (fileBlobUrlCache.has(fileId)) return fileBlobUrlCache.get(fileId);
  let rec = await getLocalFile(fileId);
  const session = getSession();
  if ((!rec || !rec.data_enc) && session && session.token && navigator.onLine) {
    const res = await fetch(`/api/files?id=${encodeURIComponent(fileId)}`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    if (res.ok) {
      const data = await res.json();
      if (data.file) {
        rec = { ...data.file, user_id: getActiveUserId(), deleted_at: null };
        await saveLocalFile(rec);
      }
    }
  }
  if (!rec || !rec.data_enc) return null;
  let fileBytes = null;
  if (rec.data_enc.startsWith("plain:")) {
    fileBytes = base64StrToBytes(rec.data_enc.slice(6));
  } else if (rec.data_enc.startsWith("enc:b1:")) {
    const aesKey = await getE2EEKey();
    if (!aesKey) return null;
    fileBytes = await decryptBytes(rec.data_enc, aesKey);
  } else if (rec.data_enc.startsWith("enc:v1:")) {
    const aesKey = await getE2EEKey();
    if (!aesKey) return null;
    const b64 = await decryptString(rec.data_enc, aesKey);
    if (b64 && !b64.startsWith("[Encrypted")) {
      fileBytes = base64StrToBytes(b64);
    }
  }
  if (!fileBytes) return null;
  const blob = new Blob([fileBytes], { type: rec.mime_type || "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  fileBlobUrlCache.set(fileId, { url, record: rec });
  return { url, record: rec };
}

async function resolveEditorImages() {
  const imgs = el.entryEditor.querySelectorAll("img[data-file-id]");
  for (const img of imgs) {
    const fid = img.getAttribute("data-file-id");
    if (!fid) continue;
    const resolved = await fetchAndDecryptAttachmentUrl(fid);
    if (resolved?.url) img.src = resolved.url;
  }
}

async function renderEntryAttachments() {
  if (!el.entryAttachmentsBar || !currentEntry) return;
  const entryId = currentEntry.id;
  const userId = getActiveUserId();
  const session = getSession();
  if (session && session.token && navigator.onLine) {
    try {
      const res = await fetch(`/api/files?entry_id=${encodeURIComponent(entryId)}`, {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (res.ok) {
        const data = await res.json();
        for (const rf of data.files || []) {
          const existing = await getLocalFile(rf.id);
          if (!existing) {
            await saveLocalFile({
              ...rf,
              user_id: userId,
              data_enc: "",
              deleted_at: null,
            });
          }
        }
      }
    } catch {
      // offline fallback to local IndexedDB files
    }
  }
  if (!currentEntry || currentEntry.id !== entryId) return;
  const files = await getEntryFiles(entryId, userId);
  const nonInlineFiles = files.filter((f) => !(f.mime_type || "").startsWith("image/"));
  el.entryAttachmentsBar.innerHTML = "";
  el.entryAttachmentsBar.classList.toggle("hidden", nonInlineFiles.length === 0);
  for (const f of nonInlineFiles) {
    const chip = document.createElement("div");
    chip.className = "attachment-chip";
    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "attachment-open-btn";
    const kb = Math.max(1, Math.round((f.size_bytes || 0) / 1024));
    openBtn.textContent = `📎 ${f.name} (${kb} KB)`;
    openBtn.addEventListener("click", async () => {
      const resolved = await fetchAndDecryptAttachmentUrl(f.id);
      if (!resolved?.url) {
        showToast("Could not decrypt attachment.");
        return;
      }
      const a = document.createElement("a");
      a.href = resolved.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.download = f.name;
      a.click();
    });
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "attachment-del-btn";
    delBtn.textContent = "✕";
    delBtn.setAttribute("aria-label", `Remove ${f.name}`);
    delBtn.addEventListener("click", async () => {
      await deleteLocalFile(f.id);
      const session = getSession();
      if (session && session.token && navigator.onLine) {
        fetch("/api/files", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({ action: "delete", id: f.id }),
        }).catch(() => {});
      }
      renderEntryAttachments();
    });
    chip.appendChild(openBtn);
    chip.appendChild(delBtn);
    el.entryAttachmentsBar.appendChild(chip);
  }
}

function getCleanEditorHtmlForStorage() {
  const clone = el.entryEditor.cloneNode(true);
  clone.querySelectorAll("img[data-file-id]").forEach((img) => {
    img.removeAttribute("src");
  });
  return clone.innerHTML;
}

function loadEntryIntoEditor(entry, { mode = "view" } = {}) {
  currentEntry = {
    ...entry,
    is_pinned: Boolean(entry.is_pinned),
    tags: Array.isArray(entry.tags) ? [...entry.tags] : [],
  };
  el.entryDate.value = toLocalDatetimeInput(currentEntry.entry_date);
  el.entryTitle.value = currentEntry.title || "";
  populateBookSelect();
  el.entryBook.value = currentEntry.book_id || "";
  el.entryChapterType.value = currentEntry.chapter_title === "Part" ? "Part" : "Chapter";
  el.entryChapterOrder.value = currentEntry.chapter_order ? String(currentEntry.chapter_order) : "1";
  syncBookPageUI();
  renderEntryTags();
  editorCtrl.setContent(currentEntry.content_html || "");
  resolveEditorImages();
  renderEntryAttachments();
  setEditorMode(mode);

  el.saveIndicator.textContent = "Saved locally";
  const currentBookObj = currentEntry.book_id ? books.find((b) => b.id === currentEntry.book_id) : null;
  const inLockedItem = isEntryLocked(currentEntry) || (currentBookObj && isBookLocked(currentBookObj));
  el.btnBackToLocker?.classList.toggle("hidden", !(vaultUnlocked && inLockedItem));
  highlightActiveSidebarEntry();
}

function scheduleAutosave() {
  if (!currentEntry) return;
  el.saveIndicator.textContent = "Saving…";
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    autosaveTimer = null;
    persistCurrentEntry();
  }, 250);
}

async function persistCurrentEntry({ force = false } = {}) {
  if (!currentEntry) return;
  try {
    const userId = getActiveUserId();
    const { text } = editorCtrl.getContent();
    const html = getCleanEditorHtmlForStorage();
    currentEntry.entry_date = fromLocalDatetimeInput(el.entryDate.value);
    currentEntry.book_id = el.entryBook.value || null;
    if (currentEntry.book_id) {
      const chType = el.entryChapterType.value === "Part" ? "Part" : "Chapter";
      const chNum = Math.max(1, Number(el.entryChapterOrder.value) || 1);
      currentEntry.part_title = "";
      currentEntry.chapter_title = chType;
      currentEntry.chapter_order = chNum;
      currentEntry.title = el.entryTitle.value.trim() || `${chType} ${chNum}`;
    } else {
      currentEntry.part_title = "";
      currentEntry.chapter_title = "";
      currentEntry.chapter_order = 0;
      currentEntry.title = el.entryTitle.value.trim();
    }
    currentEntry.content_html = html;
    currentEntry.content_text = text;

    const attachedFiles = await getEntryFiles(currentEntry.id, userId);
    const hasInlineImg = /<img\b/i.test(html || "");
    const hasContent =
      force ||
      currentEntry.title ||
      currentEntry.content_text ||
      hasInlineImg ||
      attachedFiles.length > 0 ||
      currentEntry.mood ||
      currentEntry.book_id ||
      currentEntry.tags.length > 0;
    const alreadyExists = entries.some((e) => e.id === currentEntry.id);
    if (!hasContent && !alreadyExists) {
      el.saveIndicator.textContent = "Ready";
      return;
    }

    const saved = await saveEntry(currentEntry, userId);
    currentEntry = saved;
    if (!force && !alreadyExists) {
      const existingAct = getEntryActivityMap(userId);
      if (!existingAct[saved.id]) markDraftUnconfirmed(userId, saved.id);
    }
    el.saveIndicator.textContent = "Saved locally";
    await refreshDataFromDB();
    if (syncEngine) syncEngine.scheduleRealtimeSync();
  } catch (err) {
    console.error("Save error:", err);
    el.saveIndicator.textContent = "Saved locally";
  }
}

function getActivityStorageKey(userId) {
  return `mynotes_activity_entries_${userId || "default"}`;
}

function getEntryActivityMap(userId) {
  try {
    const raw = localStorage.getItem(getActivityStorageKey(userId));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function toLocalDayKey(dateOrIso = new Date()) {
  const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getDraftUnconfirmedKey(userId) {
  return `mynotes_draft_unconfirmed_${userId || "default"}`;
}

function getDraftUnconfirmedSet(userId) {
  try {
    const raw = localStorage.getItem(getDraftUnconfirmedKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function markDraftUnconfirmed(userId, entryId) {
  if (!entryId) return;
  const set = getDraftUnconfirmedSet(userId);
  set.add(entryId);
  try {
    localStorage.setItem(getDraftUnconfirmedKey(userId), JSON.stringify([...set]));
  } catch {
    // ignore
  }
}

function clearDraftUnconfirmed(userId, entryId) {
  if (!entryId) return;
  const set = getDraftUnconfirmedSet(userId);
  if (set.delete(entryId)) {
    try {
      localStorage.setItem(getDraftUnconfirmedKey(userId), JSON.stringify([...set]));
    } catch {
      // ignore
    }
  }
}

function recordSaveActivity(userId, entryId) {
  if (!entryId) return;
  clearDraftUnconfirmed(userId, entryId);
  const todayKey = toLocalDayKey(new Date());
  if (!todayKey) return;
  const map = getEntryActivityMap(userId);
  const entryDays = map[entryId] && typeof map[entryId] === "object" ? map[entryId] : {};
  entryDays[todayKey] = (Number(entryDays[todayKey]) || 0) + 1;
  map[entryId] = entryDays;
  try {
    localStorage.setItem(getActivityStorageKey(userId), JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function removeEntryActivity(userId, entryId) {
  if (!entryId) return;
  clearDraftUnconfirmed(userId, entryId);
  const map = getEntryActivityMap(userId);
  if (map[entryId]) {
    delete map[entryId];
    try {
      localStorage.setItem(getActivityStorageKey(userId), JSON.stringify(map));
    } catch {
      // ignore
    }
  }
}

async function handleNewEntry(bookDefaults = {}) {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    await persistCurrentEntry();
  }
  const blank = createBlankEntry(bookDefaults);
  loadEntryIntoEditor(blank, { mode: "write" });
  switchView("write");
  if (blank.book_id) {
    el.entryEditor.focus();
  } else {
    el.entryTitle.focus();
  }
}

function formatEntryDisplayTitle(entry) {
  const base = entry.title || entry.chapter_title || "Untitled";
  if (entry.book_id) {
    const book = books.find((b) => b.id === entry.book_id);
    if (book && book.title) {
      return `${base} - ${book.title}`;
    }
  }
  return base;
}

function downloadSingleEntryMd(entry) {
  const title = formatEntryDisplayTitle(entry);
  const md = `# ${title}\n\n_${formatDisplayDate(entry.entry_date)}_\n\n${entry.content_text || ""}\n`;
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "note"}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

function showDeleteConfirmModal({ title, message, downloadLabel, deleteLabel, onDownload, onDelete }) {
  el.confirmTitle.textContent = title;
  el.confirmMessage.textContent = message;
  el.btnConfirmDownloadDelete.textContent = downloadLabel || "Download File & Delete";
  el.btnConfirmDeleteOnly.textContent = deleteLabel || "Delete Without Downloading";
  el.confirmModal.classList.remove("hidden");

  const cleanup = () => {
    el.confirmModal.classList.add("hidden");
    el.btnConfirmDownloadDelete.textContent = "Download File & Delete";
    el.btnConfirmDeleteOnly.textContent = "Delete Without Downloading";
    el.btnConfirmDownloadDelete.onclick = null;
    el.btnConfirmDeleteOnly.onclick = null;
    el.btnConfirmCancel.onclick = null;
  };

  el.btnConfirmDownloadDelete.onclick = async () => {
    cleanup();
    if (onDownload) onDownload();
    await onDelete();
  };

  el.btnConfirmDeleteOnly.onclick = async () => {
    cleanup();
    await onDelete();
  };

  el.btnConfirmCancel.onclick = cleanup;
}

async function handleDeleteEntry(id) {
  const targetId = id || (currentEntry && currentEntry.id);
  if (!targetId) return;
  const target = (currentEntry && currentEntry.id === targetId ? currentEntry : entries.find((e) => e.id === targetId)) || null;
  const isBookPage = Boolean(target && target.book_id);
  const label = target ? formatEntryDisplayTitle(target) : "this note";

  const isGuestOnly = isGuestMode() && !getSession();
  showDeleteConfirmModal({
    title: isBookPage ? `Delete Book Page "${label}"?` : `Delete "${label}"?`,
    message: isGuestOnly
      ? "Warning: Deleting this note will move it to your local Trash (recoverable for 30 days)."
      : isBookPage
        ? "Warning: Deleting this book page will remove it across all your synced devices. If possible, download its file first before deleting."
        : "Warning: Deleting this note will remove it across all your synced devices. You can download a copy first or delete it directly.",
    onDownload: () => {
      if (target) downloadSingleEntryMd(target);
    },
    onDelete: async () => {
      if (autosaveTimer) clearTimeout(autosaveTimer);
      const uid = getActiveUserId();
      await softDeleteEntry(targetId, uid);
      removeEntryActivity(uid, targetId);
      await refreshDataFromDB();

      if (currentEntry && currentEntry.id === targetId) {
        if (entries.length > 0) {
          loadEntryIntoEditor(entries[0], { mode: "view" });
        } else {
          loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
        }
      }
      renderBooksView();
      if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
    },
  });
}

// --- Data Refresh & Rendering ---
async function refreshDataFromDB() {
  if (!getSession() && !isGuestMode()) {
    entries = [];
    books = [];
    dictionaryWords = [];
    el.totalEntriesBadge.textContent = "0 notes";
    return;
  }
  const userId = getActiveUserId();
  await purgeExpiredDeleted(userId, 30);
  [entries, books, dictionaryWords] = await Promise.all([
    getAllEntries({ includeDeleted: false, userId }),
    getAllBooks({ includeDeleted: false, userId }),
    getAllDictionaryWords({ includeDeleted: false, userId }),
  ]);
  entries.sort((a, b) => {
    const pinCmp = (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
    if (pinCmp !== 0) return pinCmp;
    return (b.entry_date || "").localeCompare(a.entry_date || "");
  });
  books.sort((a, b) => {
    const pinCmp = (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
    if (pinCmp !== 0) return pinCmp;
    return (a.title || "").localeCompare(b.title || "");
  });
  dictionaryWords.sort((a, b) => (a.word || "").localeCompare(b.word || ""));

  const visibleEntries = getVisibleEntries();
  el.totalEntriesBadge.textContent = `${visibleEntries.length} ${visibleEntries.length === 1 ? "note" : "notes"}`;
  const activityDetails = el.calendarHeatmap?.closest("details");
  if (activityDetails) {
    activityDetails.open = visibleEntries.length > 0;
  }
  populateBookSelect();
  renderBooksTree(el.sidebarBooksList, el.sidebarBooksSearch?.value || "");
  renderDictionaryList();
  renderHeatmap(el.calendarHeatmap);
  renderHeatmap(el.dashHeatmap);
  renderRecentNotes(el.recentNotesList, el.sidebarRecentSearch?.value || "");
  renderDashboard();
  if (el.views.books.classList.contains("active")) renderBooksView();
  if (el.views.archive.classList.contains("active")) renderManageNotesView();
  if (el.views.settings.classList.contains("active")) {
    updateVaultUI();
    if (trashUnlocked) renderTrashNotes();
  }
  if (el.views.lockedBook.classList.contains("active")) renderLockedBookView();
  highlightActiveSidebarEntry();
}

function renderDictionaryList() {
  if (el.btnShowDictionary) {
    el.btnShowDictionary.textContent = `Show Dictionary (${dictionaryWords.length})`;
  }
  if (!el.dictWordsList) return;
  el.dictWordsList.innerHTML = "";
  if (dictionaryWords.length === 0) {
    el.dictWordsList.innerHTML = `<span class="muted-text" style="font-size:12.5px;">No custom words saved yet.</span>`;
    return;
  }
  for (const item of dictionaryWords) {
    const pill = document.createElement("span");
    pill.className = "tag-pill";
    pill.innerHTML = `<span>${escapeHtml(item.word)}</span>`;
    const rm = document.createElement("button");
    rm.type = "button";
    rm.setAttribute("aria-label", `Remove ${item.word}`);
    rm.textContent = "×";
    rm.addEventListener("click", async () => {
      await softDeleteDictionaryWord(item.id, getActiveUserId());
      await refreshDataFromDB();
      if (syncEngine) syncEngine.scheduleRealtimeSync();
    });
    pill.appendChild(rm);
    el.dictWordsList.appendChild(pill);
  }
}

let activeKebabMenu = null;

function closeKebabMenu() {
  if (activeKebabMenu) {
    activeKebabMenu.remove();
    activeKebabMenu = null;
  }
}

document.addEventListener("click", (e) => {
  if (activeKebabMenu && !e.target.closest(".kebab-menu") && !e.target.closest(".kebab-btn")) {
    closeKebabMenu();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && activeKebabMenu) {
    closeKebabMenu();
  }
});

function openItemMenu(anchorBtn, { onAddPage, onPin, pinLabel, onRename, onLock, lockLabel, onDownload, onExportMd, onDelete }) {
  closeKebabMenu();
  const rect = anchorBtn.getBoundingClientRect();
  const menu = document.createElement("div");
  menu.className = "kebab-menu";

  const items = [];
  if (onAddPage) items.push({ label: "Add Page", fn: onAddPage });
  if (onPin) items.push({ label: pinLabel || "Pin", fn: onPin });
  if (onRename) items.push({ label: "Rename", fn: onRename });
  if (onLock) items.push({ label: lockLabel || "Lock Book", fn: onLock });
  if (onDownload) items.push({ label: onExportMd ? "Download .zip" : "Download", fn: onDownload });
  if (onExportMd) items.push({ label: "Export .md", fn: onExportMd });
  if (onDelete) items.push({ label: "Delete", fn: onDelete, danger: true });

  for (const item of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = item.label;
    if (item.danger) btn.className = "danger-text";
    btn.addEventListener("click", () => {
      closeKebabMenu();
      item.fn();
    });
    menu.appendChild(btn);
  }
  document.body.appendChild(menu);

  const bottomPad = window.innerWidth < 768 ? 72 : 10;
  const left = Math.min(window.innerWidth - 156, Math.max(8, rect.right - 144));
  const top = Math.min(window.innerHeight - menu.offsetHeight - bottomPad, rect.bottom + 4);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(8, top)}px`;

  activeKebabMenu = menu;
}

function renderBooksTree(container, query = "") {
  if (!container) return;
  container.innerHTML = "";
  const visibleBooks = isLockerMode ? getLockedBooks() : getVisibleBooks();
  const q = (query || "").trim().toLowerCase();
  if (visibleBooks.length === 0) {
    container.innerHTML = `<p class="muted-text" style="font-size:12px;">${isLockerMode ? "No locked books." : "No books yet."}</p>`;
    return;
  }
  let renderedCount = 0;
  for (const b of visibleBooks) {
    const allPages = getSortedBookPages(b.id);
    const bookTitleMatches = !q || (b.title || "").toLowerCase().includes(q);
    const matchingPages = q
      ? allPages.filter((p) => {
          const hay = `${formatEntryDisplayTitle(p)} ${p.title || ""} ${p.chapter_title || ""} ${p.part_title || ""}`.toLowerCase();
          return hay.includes(q);
        })
      : allPages;

    if (q && !bookTitleMatches && matchingPages.length === 0) continue;
    renderedCount++;

    const bookPages = q && !bookTitleMatches ? matchingPages : allPages;
    const details = document.createElement("details");
    if (q || visibleBooks.length === 1 || (currentEntry && currentEntry.book_id === b.id)) {
      details.open = true;
    }

    const summary = document.createElement("summary");
    summary.style.alignItems = "center";
    const bookPinPrefix = b.is_pinned ? PIN_ICON_SVG : "";
    summary.innerHTML = `
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${BOOK_ICON_SVG}${bookPinPrefix}${escapeHtml(b.title)}</span>
      <span class="activity-right">
        <span class="muted-badge">${bookPages.length}</span>
      </span>
    `;

    const kebab = document.createElement("button");
    kebab.type = "button";
    kebab.className = "kebab-btn";
    kebab.title = "Book options";
    kebab.setAttribute("aria-label", `Options for ${b.title}`);
    kebab.textContent = "⋯";
    kebab.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openItemMenu(kebab, {
        onAddPage: () => {
          handleNewEntry({
            book_id: b.id,
            chapter_title: "Chapter",
            chapter_order: allPages.length + 1,
          });
        },
        onPin: async () => {
          await saveBook({ ...b, is_pinned: !b.is_pinned }, getActiveUserId());
          await refreshDataFromDB();
          renderBooksView();
          if (syncEngine) syncEngine.scheduleRealtimeSync();
        },
        pinLabel: b.is_pinned ? "Unpin Book" : "Pin Book",
        onRename: async () => {
          const nextTitle = await openRenameModal({ title: "Rename Book", value: b.title || "", placeholder: "Enter book name" });
          if (nextTitle === null || !nextTitle.trim()) return;
          await saveBook({ ...b, title: nextTitle.trim() }, getActiveUserId());
          await refreshDataFromDB();
          renderBooksView();
          if (syncEngine) syncEngine.scheduleRealtimeSync();
        },
        onLock: () => (isBookLocked(b) ? unlockBookById(b.id) : lockBookById(b.id)),
        lockLabel: isBookLocked(b) ? "Unlock Book" : "Lock Book",
        onDownload: () => exportBookZip(b, bookPages),
        onDelete: () => {
          showDeleteConfirmModal({
            title: `Delete Book "${b.title}"?`,
            message:
              "Warning: Deleting this book will remove the book container across your devices. If possible, download the book .zip file first before deleting.",
            onDownload: () => exportBookZip(b, bookPages),
            onDelete: async () => {
              const uid = getActiveUserId();
              await softDeleteBook(b.id, uid);
              removeEntryActivity(uid, b.id);
              for (const p of bookPages) {
                await softDeleteEntry(p.id, uid);
                removeEntryActivity(uid, p.id);
              }
              await refreshDataFromDB();
              if (currentEntry && currentEntry.book_id === b.id) {
                const visible = getVisibleEntries();
                if (visible.length > 0) loadEntryIntoEditor(visible[0], { mode: "view" });
                else loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
              }
              renderBooksView();
              if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
            },
          });
        },
      });
    });

    summary.querySelector(".activity-right").appendChild(kebab);
    details.appendChild(summary);

    const pagesWrap = document.createElement("div");
    pagesWrap.className = "archive-months";
    if (bookPages.length === 0) {
      pagesWrap.innerHTML = `<p class="muted-text" style="font-size:12px;padding:4px 6px;">No pages yet.</p>`;
    } else {
      for (const page of bookPages) {
        pagesWrap.appendChild(makeSidebarEntryBtn(page));
      }
    }
    details.appendChild(pagesWrap);
    container.appendChild(details);
  }
  if (q && renderedCount === 0) {
    container.innerHTML = `<p class="muted-text" style="font-size:12px;">No matching books or pages.</p>`;
  }
}

function renderManageNotesView() {
  if (!el.manageNotesContainer) return;
  el.manageNotesContainer.innerHTML = "";
  const q = (el.manageNotesSearch?.value || "").trim().toLowerCase();
  const standalone = getVisibleEntries().filter((e) => {
    if (e.book_id) return false;
    if (!q) return true;
    const hay = `${formatEntryDisplayTitle(e)} ${e.title || ""} ${e.content_text || ""} ${(e.tags || []).map((t) => `#${String(t).replace(/^#/, "")}`).join(" ")}`.toLowerCase();
    return hay.includes(q);
  });

  if (standalone.length === 0) {
    el.manageNotesContainer.innerHTML = `<div class="book-card"><p class="muted-text">${q ? "No matching notes." : "No standalone notes yet. Click + New Note to write one."}</p></div>`;
    return;
  }

  for (const note of standalone) {
    const card = document.createElement("div");
    card.className = "book-card manage-note-card";
    const pinBadge = note.is_pinned ? PIN_ICON_SVG : "";
    const preview = (note.content_text || "").trim().slice(0, 100);
    card.innerHTML = `
      <div class="entry-meta-row" style="gap:10px;">
        <div style="min-width:0;flex:1;cursor:pointer;" class="manage-note-open">
          <h3 style="margin:0;font-size:15.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${pinBadge}${escapeHtml(formatEntryDisplayTitle(note))}</h3>
          <p class="muted-text" style="margin:2px 0 0;font-size:11.5px;">${formatDisplayDate(note.entry_date)}</p>
        </div>
        <div class="entry-actions-right desktop-only" style="gap:6px;flex-shrink:0;">
          <button type="button" class="icon-symbol-btn pin-note-btn ${note.is_pinned ? "pinned" : ""}" title="${note.is_pinned ? "Unpin Note" : "Pin Note"}" aria-label="${note.is_pinned ? "Unpin Note" : "Pin Note"}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn rename-note-btn" title="Rename Note" aria-label="Rename Note">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn lock-note-btn" title="Lock Note" aria-label="Lock Note">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn dl-note-btn" title="Download .md" aria-label="Download .md">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn danger-text del-note-btn" title="Delete Note" aria-label="Delete Note">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
        <button type="button" class="icon-symbol-btn mobile-only kebab-btn mobile-note-kebab" title="Note options" aria-label="Note options" style="font-size:18px;">⋯</button>
      </div>
      ${preview ? `<p class="muted-text manage-note-preview">${escapeHtml(preview)}</p>` : ""}
    `;
    const onOpen = async () => {
      const fresh = (await getEntry(note.id)) || note;
      loadEntryIntoEditor(fresh, { mode: "view" });
      switchView("write");
    };
    const onPin = async () => {
      const fresh = (await getEntry(note.id)) || note;
      await saveEntry({ ...fresh, is_pinned: !fresh.is_pinned }, getActiveUserId());
      await refreshDataFromDB();
      renderManageNotesView();
      if (syncEngine) syncEngine.scheduleRealtimeSync();
    };
    const onRename = async () => {
      const fresh = (await getEntry(note.id)) || note;
      const nextTitle = await openRenameModal({ title: "Rename Note", value: fresh.title || "", placeholder: "Enter note name" });
      if (nextTitle === null || !nextTitle.trim()) return;
      await saveEntry({ ...fresh, title: nextTitle.trim() }, getActiveUserId());
      await refreshDataFromDB();
      renderManageNotesView();
      if (syncEngine) syncEngine.scheduleRealtimeSync();
    };
    const onLock = () => lockEntryById(note.id);
    const onDownload = async () => {
      const fresh = (await getEntry(note.id)) || note;
      downloadSingleEntryMd(fresh);
    };
    const onDelete = () => handleDeleteEntry(note.id);

    card.querySelector(".manage-note-open")?.addEventListener("click", onOpen);
    card.querySelector(".manage-note-open-btn")?.addEventListener("click", onOpen);
    card.querySelector(".pin-note-btn")?.addEventListener("click", onPin);
    card.querySelector(".rename-note-btn")?.addEventListener("click", onRename);
    card.querySelector(".lock-note-btn")?.addEventListener("click", onLock);
    card.querySelector(".dl-note-btn")?.addEventListener("click", onDownload);
    card.querySelector(".del-note-btn")?.addEventListener("click", onDelete);
    const mobileKebab = card.querySelector(".mobile-note-kebab");
    mobileKebab?.addEventListener("click", (e) => {
      e.stopPropagation();
      openItemMenu(mobileKebab, {
        onPin,
        pinLabel: note.is_pinned ? "Unpin" : "Pin",
        onRename,
        onLock,
        lockLabel: "Lock Note",
        onDownload,
        onDelete,
      });
    });
    el.manageNotesContainer.appendChild(card);
  }
}

function renderBooksView() {
  el.booksContainer.innerHTML = "";
  const visibleBooks = getVisibleBooks();
  if (visibleBooks.length === 0) {
    el.booksContainer.innerHTML = `<div class="book-card"><p class="muted-text">Create your first Book above to organize pages by Chapter or Part number.</p></div>`;
    return;
  }

  for (const book of visibleBooks) {
    const bookEntries = entries
      .filter((e) => e.book_id === book.id)
      .sort((a, b) => {
        const orderCmp = (a.chapter_order || 0) - (b.chapter_order || 0);
        if (orderCmp !== 0) return orderCmp;
        return (a.entry_date || "").localeCompare(b.entry_date || "");
      });

    const isOpen = openBookId === book.id || visibleBooks.length === 1;
    const bookDesc = getBookDescription(book);
    const card = document.createElement("div");
    card.className = "book-card";
    const bookPinBadge = book.is_pinned ? PIN_ICON_SVG : "";
    card.innerHTML = `
      <div class="entry-meta-row" style="cursor:pointer;" data-toggle-book="${book.id}">
        <div>
          <h2>${BOOK_ICON_SVG}${bookPinBadge}${escapeHtml(book.title)} <span class="muted-badge">${bookEntries.length} ${bookEntries.length === 1 ? "page" : "pages"}</span></h2>
          ${bookDesc ? `<p class="muted-text">${escapeHtml(bookDesc)}</p>` : ""}
        </div>
        <div class="entry-actions-right desktop-only" style="gap:6px;">
          <button type="button" class="icon-symbol-btn pin-book-btn ${book.is_pinned ? "pinned" : ""}" title="${book.is_pinned ? "Unpin Book" : "Pin Book"}" aria-label="${book.is_pinned ? "Unpin Book" : "Pin Book"}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn add-chapter-btn" title="Add Page" aria-label="Add Page">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn rename-book-btn" title="Rename Book" aria-label="Rename Book">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn lock-book-btn" title="Lock Book" aria-label="Lock Book">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn zip-book-btn" title="Download .zip" aria-label="Download .zip">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn export-book-btn" title="Export .md" aria-label="Export .md">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
          </button>
          <button type="button" class="icon-symbol-btn danger-text del-book-btn" title="Delete Book" aria-label="Delete Book">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
        <button type="button" class="icon-symbol-btn mobile-only kebab-btn mobile-book-kebab" title="Book options" aria-label="Book options" style="font-size:18px;">⋯</button>
      </div>
      <div class="book-index-list ${isOpen ? "" : "hidden"}" style="display:flex;flex-direction:column;gap:8px;margin-top:6px;"></div>
    `;

    const indexContainer = card.querySelector(".book-index-list");
    card.querySelector("[data-toggle-book]").addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      openBookId = openBookId === book.id ? null : book.id;
      indexContainer.classList.toggle("hidden", openBookId !== book.id);
    });

    const onPinBook = async () => {
      await saveBook({ ...book, is_pinned: !book.is_pinned }, getActiveUserId());
      await refreshDataFromDB();
      renderBooksView();
      if (syncEngine) syncEngine.scheduleRealtimeSync();
    };
    const onAddPage = () => {
      openBookId = book.id;
      handleNewEntry({
        book_id: book.id,
        chapter_title: "Chapter",
        chapter_order: bookEntries.length + 1,
      });
    };
    const onRename = async () => {
      const nextTitle = await openRenameModal({ title: "Rename Book", value: book.title || "", placeholder: "Enter book name" });
      if (nextTitle === null) return;
      const clean = nextTitle.trim();
      if (!clean) return;
      await saveBook({ ...book, title: clean }, getActiveUserId());
      await refreshDataFromDB();
      renderBooksView();
      if (syncEngine) syncEngine.scheduleRealtimeSync();
    };
    const onLock = () => openLockBookModal(book);
    const onDownload = () => exportBookZip(book, bookEntries);
    const onExportMd = () => {
      const md = [
        `# ${book.title}`,
        bookDesc ? `_${bookDesc}_` : "",
        ...bookEntries.map((c, idx) => {
          const num = c.chapter_order || idx + 1;
          const labelType = c.chapter_title === "Part" ? "Part" : "Chapter";
          return `## ${labelType} ${num}\n\n${c.content_text || ""}`;
        }),
      ]
        .filter(Boolean)
        .join("\n\n---\n\n");
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${book.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "book"}.md`;
      a.click();
      URL.revokeObjectURL(url);
    };
    const onDelete = () => {
      showDeleteConfirmModal({
        title: `Delete Book "${book.title}"?`,
        message:
          "Warning: Deleting this book will remove the book container across your devices. If possible, download the book .zip file first before deleting.",
        onDownload: () => exportBookZip(book, bookEntries),
        onDelete: async () => {
          const uid = getActiveUserId();
          await softDeleteBook(book.id, uid);
          removeEntryActivity(uid, book.id);
          for (const p of bookEntries) {
            await softDeleteEntry(p.id, uid);
            removeEntryActivity(uid, p.id);
          }
          await refreshDataFromDB();
          if (currentEntry && currentEntry.book_id === book.id) {
            const visible = getVisibleEntries();
            if (visible.length > 0) loadEntryIntoEditor(visible[0], { mode: "view" });
            else loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
          }
          renderBooksView();
          if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
        },
      });
    };

    card.querySelector(".pin-book-btn").addEventListener("click", onPinBook);
    card.querySelector(".add-chapter-btn").addEventListener("click", onAddPage);
    card.querySelector(".rename-book-btn").addEventListener("click", onRename);
    card.querySelector(".lock-book-btn").addEventListener("click", onLock);
    card.querySelector(".zip-book-btn").addEventListener("click", onDownload);
    card.querySelector(".export-book-btn").addEventListener("click", onExportMd);
    card.querySelector(".del-book-btn").addEventListener("click", onDelete);
    const mobileKebab = card.querySelector(".mobile-book-kebab");
    mobileKebab?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openItemMenu(mobileKebab, {
        onAddPage,
        onPin: onPinBook,
        pinLabel: book.is_pinned ? "Unpin Book" : "Pin Book",
        onRename,
        onLock,
        onDownload,
        onExportMd,
        onDelete,
      });
    });

    if (bookEntries.length === 0) {
      const empty = document.createElement("p");
      empty.className = "muted-text";
      empty.textContent = "No pages yet.";
      indexContainer.appendChild(empty);
    } else {
      for (let i = 0; i < bookEntries.length; i++) {
        const ch = bookEntries[i];
        const row = document.createElement("div");
        row.className = "book-chapter-row";
        const num = ch.chapter_order || i + 1;
        const labelType = ch.chapter_title === "Part" ? "Part" : "Chapter";
        const label = ch.title || `${labelType} ${num}`;
        const words = (ch.content_text || "").trim() ? ch.content_text.trim().split(/\s+/).length : 0;
        row.innerHTML = `
          <div>
            <strong>${escapeHtml(label)}</strong>
            <div class="sidebar-entry-date">${formatDisplayDate(ch.entry_date)} · ${words} words</div>
          </div>
          <span class="muted-badge">Open →</span>
        `;
        row.addEventListener("click", async () => {
          const fresh = (await getEntry(ch.id)) || ch;
          loadEntryIntoEditor(fresh, { mode: "view" });
          switchView("write");
        });
        indexContainer.appendChild(row);
      }
    }

    el.booksContainer.appendChild(card);
  }
}

function highlightActiveSidebarEntry() {
  if (!currentEntry) return;
  for (const btn of document.querySelectorAll(".sidebar-entry-btn[data-id]")) {
    btn.classList.toggle("active", btn.dataset.id === currentEntry.id);
  }
}

function makeSidebarEntryBtn(entry) {
  const row = document.createElement("div");
  row.className = "sidebar-entry-row";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "sidebar-entry-btn";
  btn.dataset.id = entry.id;
  const pinPrefix = entry.is_pinned ? PIN_ICON_SVG : "";
  btn.innerHTML = `
    <span class="sidebar-entry-title">${pinPrefix}${escapeHtml(formatEntryDisplayTitle(entry))}</span>
    <span class="sidebar-entry-date">${formatDisplayDate(entry.entry_date)}</span>
  `;
  btn.addEventListener("click", async () => {
    const fresh = (await getEntry(entry.id)) || entry;
    loadEntryIntoEditor(fresh, { mode: "view" });
    switchView("write");
  });

  const kebab = document.createElement("button");
  kebab.type = "button";
  kebab.className = "kebab-btn";
  kebab.title = "Page options";
  kebab.setAttribute("aria-label", `Options for ${formatEntryDisplayTitle(entry)}`);
  kebab.textContent = "⋯";
  kebab.addEventListener("click", (e) => {
    e.stopPropagation();
    openItemMenu(kebab, {
      onPin: async () => {
        const fresh = (await getEntry(entry.id)) || entry;
        const updated = await saveEntry({ ...fresh, is_pinned: !fresh.is_pinned }, getActiveUserId());
        if (currentEntry && currentEntry.id === updated.id) {
          currentEntry.is_pinned = updated.is_pinned;
        }
        await refreshDataFromDB();
        renderBooksView();
        if (syncEngine) syncEngine.scheduleRealtimeSync();
      },
      pinLabel: entry.is_pinned ? "Unpin" : "Pin",
      onRename: async () => {
        const fresh = (await getEntry(entry.id)) || entry;
        const nextTitle = await openRenameModal({ title: "Rename Page", value: fresh.title || "", placeholder: "Enter page name" });
        if (nextTitle === null || !nextTitle.trim()) return;
        const updated = await saveEntry({ ...fresh, title: nextTitle.trim() }, getActiveUserId());
        if (currentEntry && currentEntry.id === updated.id) {
          loadEntryIntoEditor(updated, { mode: "view" });
        }
        await refreshDataFromDB();
        renderBooksView();
        if (syncEngine) syncEngine.scheduleRealtimeSync();
      },
      onDownload: async () => {
        const fresh = (await getEntry(entry.id)) || entry;
        downloadSingleEntryMd(fresh);
      },
      onLock: isEntryLocked(entry)
        ? () => unlockEntryById(entry.id)
        : (!entry.book_id ? () => lockEntryById(entry.id) : null),
      lockLabel: isEntryLocked(entry) ? "Unlock Note" : "Lock Note",
      onDelete: () => handleDeleteEntry(entry.id),
    });
  });

  row.appendChild(btn);
  row.appendChild(kebab);
  return row;
}

let heatmapTooltipEl = null;
let heatmapTooltipTimer = null;

function showHeatmapTooltip(cell, text) {
  if (!heatmapTooltipEl) {
    heatmapTooltipEl = document.createElement("div");
    heatmapTooltipEl.className = "heatmap-tooltip";
    document.body.appendChild(heatmapTooltipEl);
    document.addEventListener("pointerdown", (ev) => {
      if (!ev.target.closest?.(".heatmap-cell")) hideHeatmapTooltip();
    });
  }
  if (heatmapTooltipTimer) {
    clearTimeout(heatmapTooltipTimer);
    heatmapTooltipTimer = null;
  }
  heatmapTooltipEl.textContent = text;
  const rect = cell.getBoundingClientRect();
  const clampedX = Math.min(window.innerWidth - 70, Math.max(70, rect.left + rect.width / 2));
  const topY = Math.max(32, rect.top - 6);
  heatmapTooltipEl.style.left = `${clampedX}px`;
  heatmapTooltipEl.style.top = `${topY}px`;
  heatmapTooltipEl.classList.add("visible");
}

function hideHeatmapTooltip() {
  if (heatmapTooltipEl) heatmapTooltipEl.classList.remove("visible");
  if (heatmapTooltipTimer) {
    clearTimeout(heatmapTooltipTimer);
    heatmapTooltipTimer = null;
  }
}

function renderHeatmap(container) {
  if (!container) return;
  container.innerHTML = "";
  const uid = getActiveUserId();
  const visible = getVisibleEntries();
  const visibleBooks = getVisibleBooks();
  const perEntryActivity = getEntryActivityMap(uid);
  const unconfirmedDrafts = getDraftUnconfirmedSet(uid);
  const dayTotals = new Map();

  for (const e of visible) {
    if (unconfirmedDrafts.has(e.id)) continue;
    const daysMap = perEntryActivity[e.id];
    if (daysMap && typeof daysMap === "object") {
      for (const [dayKey, cnt] of Object.entries(daysMap)) {
        dayTotals.set(dayKey, (dayTotals.get(dayKey) || 0) + (Number(cnt) || 0));
      }
    } else {
      const createdDay = toLocalDayKey(e.entry_date || e.created_at);
      if (createdDay) dayTotals.set(createdDay, (dayTotals.get(createdDay) || 0) + 1);
    }
  }

  for (const b of visibleBooks) {
    const daysMap = perEntryActivity[b.id];
    if (daysMap && typeof daysMap === "object") {
      for (const [dayKey, cnt] of Object.entries(daysMap)) {
        dayTotals.set(dayKey, (dayTotals.get(dayKey) || 0) + (Number(cnt) || 0));
      }
    } else {
      const createdDay = toLocalDayKey(b.created_at);
      if (createdDay) dayTotals.set(createdDay, (dayTotals.get(createdDay) || 0) + 1);
    }
  }

  const today = new Date();
  for (let i = 97; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const isoDay = toLocalDayKey(d);
    const count = dayTotals.get(isoDay) || 0;
    const level = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4;

    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "heatmap-cell";
    cell.dataset.level = String(level);
    const tipText = `${isoDay}: ${count} ${count === 1 ? "edit" : "edits"}`;
    cell.setAttribute("aria-label", tipText);
    cell.addEventListener("mouseenter", () => showHeatmapTooltip(cell, tipText));
    cell.addEventListener("mouseleave", hideHeatmapTooltip);
    cell.addEventListener("focus", () => showHeatmapTooltip(cell, tipText));
    cell.addEventListener("blur", hideHeatmapTooltip);
    cell.addEventListener("click", (e) => {
      e.stopPropagation();
      showHeatmapTooltip(cell, tipText);
      heatmapTooltipTimer = setTimeout(hideHeatmapTooltip, 2400);
    });
    container.appendChild(cell);
  }
}

function renderRecentNotes(container, query = "") {
  if (!container) return;
  container.innerHTML = "";
  const q = (query || "").trim().toLowerCase();
  const sourceEntries = isLockerMode ? getLockedEntries() : getVisibleEntries();
  const generalNotes = sourceEntries.filter((e) => {
    if (e.book_id) return false;
    if (!q) return true;
    const hay = `${formatEntryDisplayTitle(e)} ${e.title || ""} ${e.content_text || ""} ${e.entry_date || ""} ${(e.tags || []).map((t) => `#${String(t).replace(/^#/, "")}`).join(" ")}`.toLowerCase();
    return hay.includes(q);
  });
  if (generalNotes.length === 0) {
    container.innerHTML = `<p class="muted-text" style="font-size:12px;margin:2px 0;">${q ? "No matching notes." : (isLockerMode ? "No locked notes." : "No pages yet.")}</p>`;
    return;
  }
  for (const e of generalNotes) {
    container.appendChild(makeSidebarEntryBtn(e));
  }
}

// --- Quick Search & Lookup ---
function filterEntries({ query, from, to, mood, sort }) {
  const q = (query || "").trim().toLowerCase();
  const filtered = getVisibleEntries().filter((e) => {
    const day = (e.entry_date || "").slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (mood && e.mood !== mood) return false;
    if (q) {
      const hay = `${e.title || ""} ${e.content_text || ""} ${e.part_title || ""} ${e.chapter_title || ""} ${(e.tags || []).map((t) => `#${String(t).replace(/^#/, "")}`).join(" ")} ${e.mood || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) =>
    sort === "asc"
      ? (a.entry_date || "").localeCompare(b.entry_date || "")
      : (b.entry_date || "").localeCompare(a.entry_date || "")
  );
  return filtered;
}

function renderQuickSearch() {
  const q = el.quickSearch.value.trim();
  if (!q) {
    el.quickSearchResults.classList.add("hidden");
    el.quickSearchResults.innerHTML = "";
    return;
  }
  const matches = filterEntries({ query: q, sort: "desc" }).slice(0, 8);
  el.quickSearchResults.classList.remove("hidden");
  el.quickSearchResults.innerHTML = "";

  if (matches.length === 0) {
    el.quickSearchResults.innerHTML = `<div class="muted-text" style="padding:6px 8px;font-size:12.5px;">No matches</div>`;
    return;
  }
  for (const m of matches) {
    el.quickSearchResults.appendChild(makeSidebarEntryBtn(m));
  }
}

// --- Security: Locked Books (PIN Vault) ---
function getPinHash() {
  return localStorage.getItem("notepad_pin_hash") || "";
}

function getPinCooldownRemaining() {
  const until = Number(localStorage.getItem("notepad_pin_lock_until") || "0");
  const diff = Math.ceil((until - Date.now()) / 1000);
  return diff > 0 ? diff : 0;
}

function recordPinFailure() {
  const fails = Number(localStorage.getItem("notepad_pin_fails") || "0") + 1;
  if (fails >= 5) {
    localStorage.setItem("notepad_pin_lock_until", String(Date.now() + 30000));
    localStorage.setItem("notepad_pin_fails", "0");
    return 30;
  }
  localStorage.setItem("notepad_pin_fails", String(fails));
  return 0;
}

function clearPinFailures() {
  localStorage.removeItem("notepad_pin_fails");
  localStorage.removeItem("notepad_pin_lock_until");
}

function updateTrashUI() {
  if (!el.trashGate) return;
  el.trashStatusMsg.textContent = "";
  const hasSession = Boolean(getSession());
  if (el.trashGatePassword) {
    el.trashGatePassword.classList.toggle("hidden", !hasSession);
    el.trashGatePassword.required = hasSession;
    const pwdWrap = el.trashGatePassword.closest(".pwd-wrap");
    if (pwdWrap) pwdWrap.classList.toggle("hidden", !hasSession);
  }
  if (!trashUnlocked) {
    el.trashGate.classList.remove("hidden");
    el.trashBody.classList.add("hidden");
    return;
  }
  el.trashGate.classList.add("hidden");
  el.trashBody.classList.remove("hidden");
  renderTrashNotes();
}

async function renderTrashNotes() {
  if (!el.trashNotesList) return;
  const userId = getActiveUserId();
  const all = await getAllEntries({ includeDeleted: true, userId });
  const now = Date.now();
  const maxAgeMs = 30 * 24 * 60 * 60 * 1000;
  const deleted = all
    .filter((e) => e.deleted_at && now - Date.parse(e.deleted_at) < maxAgeMs)
    .sort((a, b) => (b.deleted_at || "").localeCompare(a.deleted_at || ""));

  el.trashNotesList.innerHTML = "";
  if (deleted.length === 0) {
    el.trashNotesList.innerHTML = `<p class="muted-text" style="margin:0;font-size:12.5px;">No deleted notes in the last 30 days.</p>`;
    return;
  }

  for (const item of deleted) {
    const ageMs = now - Date.parse(item.deleted_at);
    const daysLeft = Math.max(1, Math.ceil((maxAgeMs - ageMs) / (24 * 60 * 60 * 1000)));
    const itemBook = item.book_id ? books.find((b) => b.id === item.book_id) : null;
    const wasLocked = isEntryLocked(item) || Boolean(itemBook && isBookLocked(itemBook));
    const lockedBadge = wasLocked ? ` <span class="muted-badge">Locked</span>` : "";
    const row = document.createElement("div");
    row.className = "book-chapter-row";
    row.style.cursor = "default";
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(item.title || "Untitled")}</strong>${lockedBadge}
        <div class="sidebar-entry-date">Deleted ${formatDisplayDate(item.deleted_at)} · ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left</div>
      </div>
      <div class="entry-actions-right" style="flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm trash-restore-btn">Restore</button>
        <button type="button" class="btn btn-ghost btn-sm danger-text trash-purge-btn">Delete Forever</button>
      </div>
    `;
    row.querySelector(".trash-restore-btn").addEventListener("click", async () => {
      await restoreEntry(item.id, userId);
      await refreshDataFromDB();
      if (syncEngine) syncEngine.scheduleRealtimeSync();
      showToast("Note restored.");
    });
    row.querySelector(".trash-purge-btn").addEventListener("click", async () => {
      await permanentlyDeleteEntry(item.id, userId);
      await refreshDataFromDB();
      if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
      showToast("Note permanently deleted.");
    });
    el.trashNotesList.appendChild(row);
  }
}

let lockerSelectedBookId = null;
let lockerShowAllBooks = false;
let lockerShowAllNotes = false;

const LOCK_ICON_SVG = `<svg class="lock-inline-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;

const LOCKER_GOOFY_LINES = [
  "End-to-end encrypted space for your private books and notes.",
  "Protected by your Locker passcode. Everything here stays hidden from your main workspace.",
  "Quiet, encrypted storage for sensitive drafts and personal journals.",
];

function updateVaultUI() {
  if (!el.lockerSettingsStatus) return;
  const hasPin = Boolean(getPinHash());
  const lockedCount = getLockedBooks().length + getLockedEntries().length;
  el.lockerSettingsStatus.textContent = hasPin
    ? `${lockedCount} locked ${lockedCount === 1 ? "item" : "items"} stored in your Locker.`
    : "No Locker passcode set yet. Set a 4–6 digit passcode to start locking notes & books.";
}

function openLockerAuthModal({
  mode = "verify",
  title = "Enter Locker Passcode",
  desc = "",
  submitLabel = "Unlock",
} = {}) {
  return new Promise((resolve) => {
    if (!el.lockerAuthModal) {
      resolve(false);
      return;
    }
    el.lockerAuthTitle.textContent = title;
    el.lockerAuthDesc.textContent = desc;
    el.lockerAuthError.textContent = "";
    el.lockerAuthOldPin.value = "";
    el.lockerAuthPin.value = "";
    el.lockerAuthPassword.value = "";

    let curMode = mode;
    const applyModalMode = (m) => {
      curMode = m;
      const isConfirmOnly = m === "confirmUnlock";
      const isGuestForgot = m === "guestForgot";
      const isForgotReset = m === "forgotReset";
      el.lockerAuthError.textContent = "";
      el.lockerAuthOldPin.classList.toggle("hidden", m !== "change");
      el.lockerAuthPin.classList.toggle("hidden", isConfirmOnly || isGuestForgot);
      el.lockerAuthPin.placeholder =
        m === "set" || m === "change" || isForgotReset
          ? "New 4–6 digit passcode"
          : "Enter 4–6 digit passcode";
      const needsPwd = (m === "unlockAll" || isForgotReset) && Boolean(getSession());
      el.lockerAuthPassword.classList.toggle("hidden", !needsPwd);
      el.btnLockerAuthSubmit.classList.toggle("hidden", isGuestForgot);
      el.btnLockerForgotPasscode?.classList.toggle("hidden", m !== "change" && m !== "verify");
      el.btnLockerForgotCreateAccount?.classList.toggle("hidden", !isGuestForgot);
      el.btnLockerAuthLeave?.classList.toggle("hidden", !isConfirmOnly && !isGuestForgot);
      if (isGuestForgot) {
        el.lockerAuthTitle.textContent = "Create Account to Reset Passcode";
        el.lockerAuthDesc.textContent =
          "Guest passcodes are local to this browser. Create a free account to reset your Locker passcode with your account password and encrypt & sync your notes across devices.";
      } else if (isForgotReset) {
        el.lockerAuthTitle.textContent = "Reset Locker Passcode";
        el.lockerAuthDesc.textContent =
          "Enter your account password and choose a new 4–6 digit Locker passcode.";
        el.btnLockerAuthSubmit.textContent = "Reset Passcode";
      } else {
        el.lockerAuthTitle.textContent = title;
        el.lockerAuthDesc.textContent = desc;
        el.btnLockerAuthSubmit.textContent = submitLabel;
      }
    };

    applyModalMode(mode);
    el.lockerAuthModal.classList.remove("hidden");
    if (curMode === "confirmUnlock") {
      el.btnLockerAuthSubmit.focus();
    } else {
      (curMode === "change" ? el.lockerAuthOldPin : el.lockerAuthPin).focus();
    }

    const finish = (ok) => {
      el.lockerAuthModal.classList.add("hidden");
      el.lockerAuthPin.classList.remove("hidden");
      el.btnLockerAuthSubmit.classList.remove("hidden");
      el.btnLockerForgotPasscode?.classList.add("hidden");
      el.btnLockerForgotCreateAccount?.classList.add("hidden");
      el.btnLockerAuthLeave?.classList.add("hidden");
      el.lockerAuthForm.onsubmit = null;
      el.btnLockerAuthClose.onclick = null;
      if (el.btnLockerAuthLeave) el.btnLockerAuthLeave.onclick = null;
      if (el.btnLockerForgotPasscode) el.btnLockerForgotPasscode.onclick = null;
      if (el.btnLockerForgotCreateAccount) el.btnLockerForgotCreateAccount.onclick = null;
      resolve(ok);
    };

    el.btnLockerAuthClose.onclick = () => finish(false);
    if (el.btnLockerAuthLeave) el.btnLockerAuthLeave.onclick = () => finish(false);
    if (el.btnLockerForgotPasscode) {
      el.btnLockerForgotPasscode.onclick = () => {
        if (getSession()) {
          applyModalMode("forgotReset");
          el.lockerAuthPassword.focus();
        } else {
          applyModalMode("guestForgot");
        }
      };
    }
    if (el.btnLockerForgotCreateAccount) {
      el.btnLockerForgotCreateAccount.onclick = () => {
        finish(false);
        openLoginPage("register");
      };
    }
    el.lockerAuthForm.onsubmit = async (e) => {
      e.preventDefault();
      if (curMode === "confirmUnlock") {
        finish(true);
        return;
      }
      el.lockerAuthError.textContent = "";
      const pin = el.lockerAuthPin.value.trim();

      if (curMode === "forgotReset") {
        const pwd = el.lockerAuthPassword.value;
        if (!pwd) {
          el.lockerAuthError.textContent = "Account password is required.";
          return;
        }
        if (!/^\d{4,6}$/.test(pin)) {
          el.lockerAuthError.textContent = "New passcode must be 4 to 6 digits.";
          return;
        }
        try {
          await verifyUserPassword(pwd);
        } catch (err) {
          el.lockerAuthError.textContent = err.message || "Incorrect account password.";
          return;
        }
        localStorage.setItem("notepad_pin_hash", await hashPin(pin));
        clearPinFailures();
        updateVaultUI();
        showToast("Locker passcode reset.");
        finish(true);
        return;
      }

      if (curMode === "set") {
        if (!/^\d{4,6}$/.test(pin)) {
          el.lockerAuthError.textContent = "Passcode must be 4 to 6 digits.";
          return;
        }
        localStorage.setItem("notepad_pin_hash", await hashPin(pin));
        updateVaultUI();
        finish(true);
        return;
      }

      const waitSec = getPinCooldownRemaining();
      if (waitSec > 0) {
        el.lockerAuthError.textContent = `Too many wrong passcodes. Wait ${waitSec}s.`;
        return;
      }

      const storedHash = getPinHash();
      const checkPin = curMode === "change" ? el.lockerAuthOldPin.value.trim() : pin;
      if (!(await verifyPin(checkPin, storedHash))) {
        const lockSec = recordPinFailure();
        el.lockerAuthError.textContent =
          lockSec > 0 ? `Too many wrong passcodes. Locked for ${lockSec}s.` : "Incorrect passcode.";
        return;
      }
      clearPinFailures();

      if (curMode === "change") {
        if (!/^\d{4,6}$/.test(pin)) {
          el.lockerAuthError.textContent = "New passcode must be 4 to 6 digits.";
          return;
        }
        localStorage.setItem("notepad_pin_hash", await hashPin(pin));
        updateVaultUI();
        showToast("Locker passcode updated.");
        finish(true);
        return;
      }

      if (!storedHash.startsWith("pbkdf2:v1:")) {
        localStorage.setItem("notepad_pin_hash", await hashPin(checkPin));
      }

      if (curMode === "unlockAll" && Boolean(getSession())) {
        const pwd = el.lockerAuthPassword.value;
        if (!pwd) {
          el.lockerAuthError.textContent = "Account password is required to unlock all.";
          return;
        }
        try {
          await verifyUserPassword(pwd);
        } catch (err) {
          el.lockerAuthError.textContent = err.message || "Incorrect account password.";
          return;
        }
      }

      finish(true);
    };
  });
}

async function ensureLockerPasscode() {
  if (getPinHash()) return true;
  return openLockerAuthModal({
    mode: "set",
    title: "🔐 Set Locker Passcode",
    desc: "Create one shared 4–6 digit passcode for all your locked books and notes.",
    submitLabel: "Save Passcode",
  });
}

async function lockBookById(bookId) {
  const book = books.find((b) => b.id === bookId);
  if (!book) return;
  const ready = await ensureLockerPasscode();
  if (!ready) return;
  await saveBook({ ...book, description: setBookLockedDesc(book.description, true) }, getActiveUserId());
  await refreshDataFromDB();
  if (!isLockerMode && currentEntry && currentEntry.book_id === bookId) {
    openedFromNotePage = false;
    const visible = getVisibleEntries();
    if (visible.length > 0) loadEntryIntoEditor(visible[0], { mode: "view" });
    else loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
    if (el.views.write.classList.contains("active")) {
      switchView("dashboard", { suppressBackToNote: true });
    }
  }
  if (syncEngine) {
    await syncPendingAttachments();
    syncEngine.syncNow();
  }
  renderBooksView();
  showToast(`"${book.title}" moved to Private Locker.`);
}

async function lockEntryById(entryId) {
  const fresh = (await getEntry(entryId)) || entries.find((e) => e.id === entryId);
  if (!fresh) return;
  const ready = await ensureLockerPasscode();
  if (!ready) return;
  const updated = await saveEntry({ ...fresh, mood: setEntryLockedMood(fresh.mood, true) }, getActiveUserId());
  if (currentEntry && currentEntry.id === updated.id) {
    currentEntry = updated;
  }
  await refreshDataFromDB();
  if (!isLockerMode && currentEntry && currentEntry.id === entryId) {
    openedFromNotePage = false;
    const visible = getVisibleEntries();
    if (visible.length > 0) loadEntryIntoEditor(visible[0], { mode: "view" });
    else loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
    if (el.views.write.classList.contains("active")) {
      switchView("dashboard", { suppressBackToNote: true });
    }
  }
  if (syncEngine) {
    await syncPendingAttachments();
    syncEngine.syncNow();
  }
  renderBooksView();
  showToast(`"${formatEntryDisplayTitle(updated)}" moved to Private Locker.`);
}

async function unlockBookById(bookId, { skipPrompt = false } = {}) {
  const book = books.find((b) => b.id === bookId);
  if (!book) return;
  if (!skipPrompt) {
    const ok = await openLockerAuthModal({
      mode: "confirmUnlock",
      title: "Unlock Book?",
      desc: `Do you want to unlock "${book.title}" and move it back to your main workspace?`,
      submitLabel: "Unlock",
    });
    if (!ok) return;
  }
  await saveBook({ ...book, description: setBookLockedDesc(book.description, false) }, getActiveUserId());
  if (lockerSelectedBookId === bookId) lockerSelectedBookId = null;
  await refreshDataFromDB();
  if (syncEngine) syncEngine.syncNow();
  renderLockerView();
  showToast(`"${book.title}" unlocked and restored.`);
}

async function unlockEntryById(entryId, { skipPrompt = false } = {}) {
  const fresh = (await getEntry(entryId)) || entries.find((e) => e.id === entryId);
  if (!fresh) return;
  if (!skipPrompt) {
    const ok = await openLockerAuthModal({
      mode: "confirmUnlock",
      title: "Unlock Note?",
      desc: `Do you want to unlock "${formatEntryDisplayTitle(fresh)}" and move it back to your main workspace?`,
      submitLabel: "Unlock",
    });
    if (!ok) return;
  }
  const updated = await saveEntry({ ...fresh, mood: setEntryLockedMood(fresh.mood, false) }, getActiveUserId());
  if (currentEntry && currentEntry.id === updated.id) {
    currentEntry = updated;
  }
  await refreshDataFromDB();
  if (syncEngine) syncEngine.syncNow();
  renderLockerView();
  showToast(`"${formatEntryDisplayTitle(updated)}" unlocked and restored.`);
}

async function unlockAllLocked() {
  const lockedBooks = getLockedBooks();
  const lockedNotes = getLockedEntries();
  if (lockedBooks.length === 0 && lockedNotes.length === 0) {
    showToast("Locker is already empty.");
    return;
  }
  const ok = await openLockerAuthModal({
    mode: "unlockAll",
    title: "🔓 Unlock Everything",
    desc: getSession()
      ? "Enter BOTH your Locker passcode and your account password to unlock all locked books and notes."
      : "Enter your Locker passcode to unlock all locked books and notes.",
    submitLabel: "Unlock All",
  });
  if (!ok) return;
  const uid = getActiveUserId();
  for (const b of lockedBooks) {
    await saveBook({ ...b, description: setBookLockedDesc(b.description, false) }, uid);
  }
  for (const e of lockedNotes) {
    await saveEntry({ ...e, mood: setEntryLockedMood(e.mood, false) }, uid);
  }
  lockerSelectedBookId = null;
  await refreshDataFromDB();
  if (syncEngine) syncEngine.syncNow();
  renderLockerView();
  showToast("All locked books & notes unlocked!");
}

function renderLockerView() {
  if (!el.lockerBooksIndex || !el.lockerNotesIndex || !el.lockerMainContent) return;
  if (el.lockerGoofyMsg) {
    el.lockerGoofyMsg.textContent =
      LOCKER_GOOFY_LINES[Math.floor(Math.random() * LOCKER_GOOFY_LINES.length)];
  }
  const lockedBooks = getLockedBooks();
  const lockedNotes = getLockedEntries();
  el.lockerBooksCount.textContent = String(lockedBooks.length);
  el.lockerNotesCount.textContent = String(lockedNotes.length);

  el.lockerBooksIndex.innerHTML = "";
  if (lockedBooks.length === 0) {
    el.lockerBooksIndex.innerHTML = `<p class="muted-text" style="font-size:12px;margin:2px 0;">No locked books.</p>`;
  } else {
    const shownBooks = lockerShowAllBooks ? lockedBooks : lockedBooks.slice(0, 3);
    for (const book of shownBooks) {
      const row = document.createElement("div");
      row.className = `locker-index-item${lockerSelectedBookId === book.id ? " active" : ""}`;
      const pages = getSortedBookPages(book.id);
      row.innerHTML = `
        <span class="locker-index-title">${LOCK_ICON_SVG}${escapeHtml(book.title)} <span class="muted-badge">${pages.length}</span></span>
      `;
      row.addEventListener("click", () => {
        lockerSelectedBookId = book.id;
        renderLockerView();
      });
      const kebab = document.createElement("button");
      kebab.type = "button";
      kebab.className = "kebab-btn";
      kebab.textContent = "⋯";
      kebab.title = "Locked book options";
      kebab.addEventListener("click", (e) => {
        e.stopPropagation();
        openItemMenu(kebab, {
          onAddPage: () => {
            handleNewEntry({
              book_id: book.id,
              chapter_title: "Chapter",
              chapter_order: pages.length + 1,
            });
          },
          onLock: () => unlockBookById(book.id),
          lockLabel: "Unlock Book",
          onDownload: () => exportBookZip(book, pages),
          onDelete: () => {
            showDeleteConfirmModal({
              title: `Delete Locked Book "${book.title}"?`,
              message: "This will move the locked book and its pages to Trash.",
              onDownload: () => exportBookZip(book, pages),
              onDelete: async () => {
                const uid = getActiveUserId();
                await softDeleteBook(book.id, uid);
                for (const p of pages) await softDeleteEntry(p.id, uid);
                if (lockerSelectedBookId === book.id) lockerSelectedBookId = null;
                await refreshDataFromDB();
                renderLockerView();
                if (syncEngine) syncEngine.syncNow();
              },
            });
          },
        });
      });
      row.appendChild(kebab);
      el.lockerBooksIndex.appendChild(row);
    }
    if (lockedBooks.length > 3) {
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "btn btn-ghost btn-sm";
      toggleBtn.style.alignSelf = "flex-start";
      toggleBtn.textContent = lockerShowAllBooks ? "Show less" : `Show all (${lockedBooks.length}) →`;
      toggleBtn.addEventListener("click", () => {
        lockerShowAllBooks = !lockerShowAllBooks;
        renderLockerView();
      });
      el.lockerBooksIndex.appendChild(toggleBtn);
    }
  }

  el.lockerNotesIndex.innerHTML = "";
  if (lockedNotes.length === 0) {
    el.lockerNotesIndex.innerHTML = `<p class="muted-text" style="font-size:12px;margin:2px 0;">No locked notes.</p>`;
  } else {
    const shownNotes = lockerShowAllNotes ? lockedNotes : lockedNotes.slice(0, 3);
    for (const note of shownNotes) {
      const row = document.createElement("div");
      row.className = "locker-index-item";
      row.innerHTML = `<span class="locker-index-title">${LOCK_ICON_SVG}${escapeHtml(formatEntryDisplayTitle(note))}</span>`;
      row.addEventListener("click", async () => {
        const fresh = (await getEntry(note.id)) || note;
        loadEntryIntoEditor(fresh, { mode: "view" });
        switchView("write");
      });
      const kebab = document.createElement("button");
      kebab.type = "button";
      kebab.className = "kebab-btn";
      kebab.textContent = "⋯";
      kebab.title = "Locked note options";
      kebab.addEventListener("click", (e) => {
        e.stopPropagation();
        openItemMenu(kebab, {
          onLock: () => unlockEntryById(note.id),
          lockLabel: "Unlock Note",
          onDownload: async () => downloadSingleEntryMd((await getEntry(note.id)) || note),
          onDelete: () => handleDeleteEntry(note.id),
        });
      });
      row.appendChild(kebab);
      el.lockerNotesIndex.appendChild(row);
    }
    if (lockedNotes.length > 3) {
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "btn btn-ghost btn-sm";
      toggleBtn.style.alignSelf = "flex-start";
      toggleBtn.textContent = lockerShowAllNotes ? "Show less" : `Show all (${lockedNotes.length}) →`;
      toggleBtn.addEventListener("click", () => {
        lockerShowAllNotes = !lockerShowAllNotes;
        renderLockerView();
      });
      el.lockerNotesIndex.appendChild(toggleBtn);
    }
  }

  // Right pane: show selected locked book's pages, or default Locker welcome
  const activeBook = lockedBooks.find((b) => b.id === lockerSelectedBookId) || null;
  if (!activeBook) {
    el.lockerMainContent.innerHTML = `
      <div class="locker-empty-state">
        <div class="locker-empty-icon" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </div>
        <h3 style="margin:0 0 6px;">No Locked Item Selected</h3>
        <p class="muted-text" style="max-width:380px;margin:0 auto;">
          Select a locked book or note from the index to read &amp; write safely, or lock any item from its <strong>⋯</strong> menu.
        </p>
      </div>
    `;
    return;
  }

  const pages = getSortedBookPages(activeBook.id);
  el.lockerMainContent.innerHTML = `
    <div class="entry-meta-row" style="margin-bottom:12px;flex-wrap:wrap;gap:8px;">
      <div>
        <h3 style="margin:0;font-size:20px;">${LOCK_ICON_SVG}${escapeHtml(activeBook.title)}</h3>
        <p class="muted-text" style="margin:2px 0 0;font-size:12.5px;">${pages.length} ${pages.length === 1 ? "page" : "pages"} · Still locked &amp; hidden outside Locker</p>
      </div>
      <div class="entry-actions-right" style="flex-wrap:wrap;">
        <button type="button" id="locker-book-add-page" class="btn btn-primary btn-sm">+ Add Page</button>
        <button type="button" id="locker-book-unlock" class="btn btn-secondary btn-sm">Unlock Book</button>
      </div>
    </div>
    <div id="locker-book-pages" class="book-chapters-list"></div>
  `;
  el.lockerMainContent.querySelector("#locker-book-add-page")?.addEventListener("click", () => {
    handleNewEntry({
      book_id: activeBook.id,
      chapter_title: "Chapter",
      chapter_order: pages.length + 1,
    });
  });
  el.lockerMainContent.querySelector("#locker-book-unlock")?.addEventListener("click", () => {
    unlockBookById(activeBook.id);
  });

  const pagesEl = el.lockerMainContent.querySelector("#locker-book-pages");
  if (pages.length === 0) {
    pagesEl.innerHTML = `<p class="muted-text">No pages yet. Click + Add Page to write inside this locked book.</p>`;
  } else {
    pages.forEach((p, idx) => {
      const chRow = document.createElement("div");
      chRow.className = "book-chapter-row";
      const label = p.title || `${p.chapter_title === "Part" ? "Part" : "Chapter"} ${p.chapter_order || idx + 1}`;
      chRow.innerHTML = `
        <span>${escapeHtml(label)}</span>
        <span class="sidebar-entry-date">${formatDisplayDate(p.entry_date)}</span>
      `;
      chRow.addEventListener("click", async () => {
        const fresh = (await getEntry(p.id)) || p;
        loadEntryIntoEditor(fresh, { mode: "view" });
        switchView("write");
      });
      pagesEl.appendChild(chRow);
    });
  }
}

let pendingRenameResolve = null;
function openRenameModal({ title = "Rename", value = "", placeholder = "Enter name" } = {}) {
  return new Promise((resolve) => {
    if (pendingRenameResolve) pendingRenameResolve(null);
    pendingRenameResolve = resolve;
    el.renameModalTitle.textContent = title;
    el.renameInput.value = value;
    el.renameInput.placeholder = placeholder;
    el.renameModal.classList.remove("hidden");
    el.renameInput.focus();
    el.renameInput.select();
  });
}

function closeRenameModal(result = null) {
  el.renameModal.classList.add("hidden");
  if (pendingRenameResolve) {
    const fn = pendingRenameResolve;
    pendingRenameResolve = null;
    fn(result);
  }
}

let pendingLockBook = null;
function openLockBookModal(book) {
  pendingLockBook = book;
  const hasPin = Boolean(getPinHash());
  el.lockBookTitle.textContent = `🔒 Lock "${book.title}"`;
  el.lockBookError.textContent = "";
  el.lockBookPin.value = "";
  if (hasPin) {
    el.lockBookDesc.textContent = "Enter your 4–6 digit PIN to lock this book. It will be hidden from History and Activity until unlocked.";
    el.lockBookPin.placeholder = "Enter 4–6 digit PIN";
    el.btnLockBookSubmit.textContent = "Lock Book";
  } else {
    el.lockBookDesc.textContent = "No PIN created yet. Create a 4–6 digit PIN below to lock this book.";
    el.lockBookPin.placeholder = "Create 4–6 digit PIN";
    el.btnLockBookSubmit.textContent = "Create PIN & Lock Book";
  }
  el.lockBookModal.classList.remove("hidden");
  el.lockBookPin.focus();
}

function openLockedAction(mode) {
  lockedActionMode = mode;
  el.lockedActionForm.classList.remove("hidden");
  el.lockedActionVerify.value = "";
  el.lockedActionNewPin.value = "";
  el.lockedActionMsg.textContent = "";
  if (mode === "change_pin") {
    const hasSession = Boolean(getSession());
    el.lockedActionLabel.textContent = hasSession
      ? "Verify your account password to set a new 4–6 digit PIN:"
      : "Enter your current PIN to set a new 4–6 digit PIN:";
    el.lockedActionVerify.placeholder = hasSession ? "Account password" : "Current PIN";
    el.lockedActionNewPin.classList.remove("hidden");
    el.lockedActionNewPin.required = true;
    el.btnLockedActionSubmit.textContent = "Update PIN";
    el.btnLockedActionSubmit.className = "btn btn-primary btn-sm";
  } else if (mode === "delete") {
    el.lockedActionLabel.textContent = "Enter your 4–6 digit PIN to permanently delete this locked book:";
    el.lockedActionVerify.placeholder = "4–6 digit PIN";
    el.lockedActionNewPin.classList.add("hidden");
    el.lockedActionNewPin.required = false;
    el.btnLockedActionSubmit.textContent = "Delete Book";
    el.btnLockedActionSubmit.className = "btn btn-danger btn-sm";
  }
  el.lockedActionVerify.focus();
}

function renderLockedBookView() {
  const book = books.find((b) => b.id === openLockedBookId && isBookLocked(b));
  if (!book) {
    el.lockedBookTitle.textContent = "🔒 Locked Book";
    el.lockedBookSubtitle.textContent = "Book not found or already unlocked.";
    el.lockedBookPages.innerHTML = "";
    return;
  }
  const bookEntries = getSortedBookPages(book.id);
  el.lockedBookTitle.textContent = `🔒 ${book.title}`;
  el.lockedBookSubtitle.textContent = `${bookEntries.length} ${bookEntries.length === 1 ? "page" : "pages"} · Hidden from History & Activity until unlocked`;
  el.lockedActionForm.classList.add("hidden");
  el.lockedBookPages.innerHTML = "";

  if (bookEntries.length === 0) {
    el.lockedBookPages.innerHTML = `<p class="muted-text">No pages yet. Click "+ Add Page" above to start writing privately.</p>`;
    return;
  }
  for (let i = 0; i < bookEntries.length; i++) {
    const ch = bookEntries[i];
    const row = document.createElement("div");
    row.className = "book-chapter-row";
    const num = ch.chapter_order || i + 1;
    const labelType = ch.chapter_title === "Part" ? "Part" : "Chapter";
    const label = ch.title || `${labelType} ${num}`;
    const words = (ch.content_text || "").trim() ? ch.content_text.trim().split(/\s+/).length : 0;
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(label)}</strong>
        <div class="sidebar-entry-date">${formatDisplayDate(ch.entry_date)} · ${words} words</div>
      </div>
      <span class="muted-badge">Open →</span>
    `;
    row.addEventListener("click", async () => {
      const fresh = (await getEntry(ch.id)) || ch;
      loadEntryIntoEditor(fresh, { mode: "view" });
      switchView("write");
    });
    el.lockedBookPages.appendChild(row);
  }
}

function sanitizeSharedHtml(html) {
  return sanitizeHtml(html);
}

function encodeSharePayload(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeSharePayload(token) {
  const b64 = token.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((token.length + 3) % 4);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function renderSharedPageFromHash() {
  const hash = window.location.hash || "";
  if (!hash.startsWith("#share=")) return false;
  try {
    const token = hash.slice("#share=".length);
    const data = decodeSharePayload(token);
    if (!data || typeof data !== "object") return false;
    const metaParts = [];
    if (data.dt) metaParts.push(data.dt);
    else if (data.d) metaParts.push(formatDisplayDate(data.d));
    if (data.b) metaParts.push(`Book: ${data.b}`);
    if (data.c) metaParts.push(data.c);
    el.sharedMeta.textContent = metaParts.join(" · ");
    el.sharedTitle.textContent = data.t || "Untitled";
    el.sharedContent.innerHTML = sanitizeSharedHtml(data.h || "");
    return true;
  } catch {
    return false;
  }
}

// --- Event Wiring ---
function wireEvents() {
  el.btnToggleSidebar.addEventListener("click", () => {
    const collapsed = el.sidebar.classList.toggle("collapsed");
    if (!el.views.dashboard.classList.contains("active") && !el.views.settings.classList.contains("active")) {
      localStorage.setItem("notepad_sidebar_collapsed", collapsed ? "true" : "false");
    }
  });

  const goBackFromInfo = () => {
    const fallback = getSession() ? "dashboard" : isGuestMode() ? "write" : "login";
    switchView(lastNonInfoView || fallback);
  };
  el.btnAboutTop?.addEventListener("click", () => switchView("about"));
  el.btnPrivacyTop?.addEventListener("click", () => switchView("privacy"));
  el.btnSettingsAbout?.addEventListener("click", () => switchView("about"));
  el.btnSettingsPrivacy?.addEventListener("click", () => switchView("privacy"));
  for (const btn of document.querySelectorAll(".btn-back-to-note")) {
    btn.addEventListener("click", () => switchView("write"));
  }

  // Contact & Feedback Modal
  const openFeedbackModal = () => {
    const session = getSession();
    if (session && session.user) {
      el.feedbackName.value = session.user.name || "";
      el.feedbackEmail.value = session.user.email || session.user.username || "";
    }
    el.feedbackStatus.textContent = "";
    el.revealedEmail?.classList.add("hidden");
    el.feedbackModal?.classList.remove("hidden");
    if (!el.feedbackName.value) el.feedbackName.focus();
    else if (!el.feedbackEmail.value) el.feedbackEmail.focus();
    else el.feedbackMessage.focus();
  };
  for (const btn of document.querySelectorAll(".btn-feedback-open")) {
    btn.addEventListener("click", openFeedbackModal);
  }
  el.btnFeedbackClose?.addEventListener("click", () => el.feedbackModal.classList.add("hidden"));
  el.feedbackModal?.addEventListener("click", (e) => {
    if (e.target === el.feedbackModal) el.feedbackModal.classList.add("hidden");
  });
  el.btnRevealEmail?.addEventListener("click", () => {
    el.revealedEmail?.classList.remove("hidden");
  });
  el.feedbackForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.feedbackStatus.textContent = "";
    el.btnFeedbackSubmit.disabled = true;
    el.btnFeedbackSubmit.textContent = "Sending…";
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: el.feedbackName.value.trim(),
          email: el.feedbackEmail.value.trim(),
          message: el.feedbackMessage.value.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send feedback.");
      el.feedbackMessage.value = "";
      el.feedbackStatus.textContent =
        "Feedback sent! Thank you for reaching out. (If you expect a reply, please also check your Spam folder.)";
      showToast("Feedback sent!");
    } catch (err) {
      el.feedbackStatus.textContent = err.message;
    } finally {
      el.btnFeedbackSubmit.disabled = false;
      el.btnFeedbackSubmit.textContent = "Send";
    }
  });
  el.btnAboutBack?.addEventListener("click", goBackFromInfo);
  el.btnPrivacyBack?.addEventListener("click", goBackFromInfo);

  el.btnSharedOpenApp?.addEventListener("click", () => {
    window.history.replaceState({}, "", window.location.pathname + window.location.search);
    if (getSession()) {
      switchView("dashboard");
    } else if (isGuestMode()) {
      handleNewEntry();
    } else {
      switchView("login");
    }
  });

  window.addEventListener("hashchange", () => {
    if (renderSharedPageFromHash()) {
      switchView("shared", { updateUrl: false });
    }
  });

  el.brandHome.addEventListener("click", (e) => {
    e.preventDefault();
    if (getSession()) {
      switchView("dashboard");
    } else if (isGuestMode()) {
      handleNewEntry();
    } else {
      switchView("login");
    }
  });

  el.btnNewEntry.addEventListener("click", () => handleNewEntry());
  el.btnDashboardTop.addEventListener("click", () => switchView("dashboard"));
  el.btnBooksTop?.addEventListener("click", () => switchView("books"));
  el.dashBtnNewNote.addEventListener("click", () => handleNewEntry());
  el.dashBtnAddNoteIcon?.addEventListener("click", () => handleNewEntry());
  const openNewBookFromDash = () => {
    switchView("books");
    el.newBookTitle.focus();
  };
  el.dashBtnNewBook.addEventListener("click", openNewBookFromDash);
  el.dashBtnAddBookIcon?.addEventListener("click", openNewBookFromDash);
  el.dashBtnSettings.addEventListener("click", () => switchView("settings"));
  el.dashBtnAllBooks.addEventListener("click", () => switchView("books"));
  el.dashBtnAllLookup.addEventListener("click", () => switchView("archive"));
  el.btnSidebarBooks.addEventListener("click", () => switchView("books"));
  el.btnSidebarNotes?.addEventListener("click", () => switchView("archive"));
  el.btnManageNotesNew?.addEventListener("click", () => handleNewEntry());
  el.manageNotesSearch?.addEventListener("input", renderManageNotesView);
  el.btnSettingsTop.addEventListener("click", () => switchView("settings"));

  for (const btn of el.mobileNavBtns) {
    btn.addEventListener("click", () => {
      if (btn.dataset.view === "write") {
        handleNewEntry();
      } else {
        switchView(btn.dataset.view);
      }
    });
  }

  // Theme, font, language, ruled lines
  el.settingFont.addEventListener("change", (e) => applyFont(e.target.value));
  el.settingLang.addEventListener("change", (e) => applyLanguage(e.target.value));
  el.settingRuled.addEventListener("change", (e) => applyRuled(e.target.checked));
  el.settingDark.addEventListener("change", (e) => applyTheme(e.target.checked ? "dark" : "light"));

  // Editor & Book/Chapter inputs
  el.entryTitle.addEventListener("input", scheduleAutosave);
  el.entryDate.addEventListener("change", scheduleAutosave);
  el.entryBook.addEventListener("change", () => {
    syncBookPageUI();
    scheduleAutosave();
  });
  el.entryChapterType.addEventListener("change", scheduleAutosave);
  el.entryChapterOrder.addEventListener("input", scheduleAutosave);

  const enterWriteMode = () => {
    setEditorMode("write");
    el.entryEditor.focus();
  };
  el.btnWriteMode.addEventListener("click", enterWriteMode);
  el.btnWriteModeBottom.addEventListener("click", enterWriteMode);

  const addNextBookPage = () => {
    if (!currentEntry || !currentEntry.book_id) return;
    const pages = getSortedBookPages(currentEntry.book_id);
    const maxOrder = pages.reduce((m, p) => Math.max(m, p.chapter_order || 0), 0);
    handleNewEntry({
      book_id: currentEntry.book_id,
      chapter_title: currentEntry.chapter_title === "Part" ? "Part" : "Chapter",
      chapter_order: Math.max(pages.length, maxOrder) + 1,
    });
  };
  el.btnAddNextPage.addEventListener("click", addNextBookPage);
  el.btnAddNextPageBottom.addEventListener("click", addNextBookPage);

  const saveAndSwitchToView = async () => {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    try {
      await persistCurrentEntry({ force: true });
      if (currentEntry?.id) {
        recordSaveActivity(getActiveUserId(), currentEntry.id);
        await refreshDataFromDB();
      }
    } finally {
      setEditorMode("view");
    }
    if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
  };
  el.btnSaveNow.addEventListener("click", saveAndSwitchToView);
  el.btnSaveNowBottom.addEventListener("click", saveAndSwitchToView);

  let copyContentTimer = null;
  const copyNoteContent = async () => {
    if (!currentEntry) return;
    const isView = el.paperSheet.classList.contains("is-view-mode");
    const textToCopy = isView
      ? (currentEntry.content_text || "").trim()
      : ((el.entryEditor.innerText || "").replace(/\u00a0/g, " ").trim());
    if (!textToCopy) {
      showToast("Note is empty");
      return;
    }
    try {
      await navigator.clipboard.writeText(textToCopy);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = textToCopy;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    if (el.btnCopyContent) {
      const label = el.btnCopyContent.querySelector(".copy-link-label");
      el.btnCopyContent.classList.add("is-copied");
      if (label) label.classList.remove("hidden");
      if (copyContentTimer) clearTimeout(copyContentTimer);
      copyContentTimer = setTimeout(() => {
        el.btnCopyContent.classList.remove("is-copied");
        if (label) label.classList.add("hidden");
      }, 2000);
    }
    showToast("Note copied!");
  };
  el.btnCopyContent?.addEventListener("click", copyNoteContent);

  let copyFeedbackTimer = null;
  const shareNoteLink = async () => {
    if (!currentEntry) return;
    const book = currentEntry.book_id ? books.find((b) => b.id === currentEntry.book_id) : null;
    const isView = el.paperSheet.classList.contains("is-view-mode");
    const title = isView ? (currentEntry.title || "Untitled") : (el.entryTitle.value.trim() || "Untitled");
    const html = isView ? (currentEntry.content_html || "") : (el.entryEditor.innerHTML || "");
    const payload = {
      t: title,
      d: currentEntry.entry_date || "",
      dt: el.entryDateTime?.value || "",
      b: book ? book.title : "",
      c: currentEntry.book_id ? `${currentEntry.chapter_type || "Chapter"} ${currentEntry.chapter_order || 1}` : "",
      h: html,
    };
    const shareUrl = `${window.location.origin}/#share=${encodeSharePayload(payload)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = shareUrl;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    const label = el.btnCopyLink.querySelector(".copy-link-label");
    el.btnCopyLink.classList.add("is-copied");
    if (label) label.classList.remove("hidden");
    if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = setTimeout(() => {
      el.btnCopyLink.classList.remove("is-copied");
      if (label) label.classList.add("hidden");
    }, 2000);
    showToast("Share link copied!");
  };
  el.btnCopyLink?.addEventListener("click", shareNoteLink);

  el.btnNoteMobileMenu?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeKebabMenu();
    const rect = el.btnNoteMobileMenu.getBoundingClientRect();
    const menu = document.createElement("div");
    menu.className = "kebab-menu";
    const items = [
      { label: "Copy", fn: copyNoteContent },
      { label: "Share", fn: shareNoteLink },
      {
        label: "Ask AI",
        fn: () => {
          el.askAnswer.textContent = "";
          el.askModal.classList.remove("hidden");
          el.askPrompt.focus();
        },
      },
      { label: "Delete", fn: () => handleDeleteEntry(), danger: true },
    ];
    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = item.label;
      if (item.danger) btn.className = "danger-text";
      btn.addEventListener("click", () => {
        closeKebabMenu();
        item.fn();
      });
      menu.appendChild(btn);
    }
    document.body.appendChild(menu);
    const left = Math.min(window.innerWidth - 156, Math.max(8, rect.right - 144));
    const top = Math.min(window.innerHeight - menu.offsetHeight - 10, rect.bottom + 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${Math.max(8, top)}px`;
    activeKebabMenu = menu;
  });

  // Voice-to-Text Dictation (Web Speech API)
  let voiceRecognition = null;
  let isVoiceListening = false;
  const stopVoiceDictation = () => {
    if (voiceRecognition && isVoiceListening) {
      try { voiceRecognition.stop(); } catch {}
    }
    isVoiceListening = false;
    el.btnVoiceDictate?.classList.remove("is-listening");
  };

  const requestBrowserMicStream = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return true;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return true;
  };

  const showMicPermissionPrompt = ({ blocked = false } = {}) =>
    new Promise((resolve) => {
      if (!el.micPermModal) {
        resolve(false);
        return;
      }
      el.micPermTitle.textContent = blocked ? "Microphone Blocked" : "Allow Microphone Access";
      el.micPermDesc.textContent = blocked
        ? "Microphone access is blocked in your browser settings. Click the site settings icon in your address bar, allow Microphone, then click Try Again."
        : "my-notes uses your microphone for Voice-to-Text dictation directly in your browser. Your audio is never stored.";
      el.micPermDontAskWrap?.classList.toggle("hidden", blocked);
      if (el.micPermDontAsk) el.micPermDontAsk.checked = false;
      el.btnMicAllow.textContent = blocked ? "Try Again" : "Allow Microphone";
      el.micPermModal.classList.remove("hidden");

      const finish = (accepted) => {
        el.micPermModal.classList.add("hidden");
        el.btnMicAllow.onclick = null;
        el.btnMicCancel.onclick = null;
        el.btnMicPermClose.onclick = null;
        resolve(accepted);
      };

      el.btnMicAllow.onclick = async () => {
        if (!blocked && el.micPermDontAsk?.checked) {
          try { localStorage.setItem("notepad_mic_dont_ask", "1"); } catch {}
        }
        try {
          await requestBrowserMicStream();
          finish(true);
        } catch {
          showToast("Please allow microphone access in your browser.");
          finish(false);
        }
      };
      el.btnMicCancel.onclick = () => finish(false);
      el.btnMicPermClose.onclick = () => finish(false);
    });

  const ensureMicPermission = async () => {
    let state = "prompt";
    try {
      if (navigator.permissions?.query) {
        const status = await navigator.permissions.query({ name: "microphone" });
        state = status.state;
      }
    } catch {
      state = "prompt";
    }
    if (state === "granted") return true;
    if (state === "denied") {
      return showMicPermissionPrompt({ blocked: true });
    }
    let skipPrompt = false;
    try { skipPrompt = localStorage.getItem("notepad_mic_dont_ask") === "1"; } catch {}
    if (skipPrompt) {
      try {
        await requestBrowserMicStream();
        return true;
      } catch {
        return showMicPermissionPrompt({ blocked: true });
      }
    }
    return showMicPermissionPrompt({ blocked: false });
  };

  el.btnVoiceDictate?.addEventListener("click", async () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast("Voice-to-text is not supported in this browser.");
      return;
    }
    if (isVoiceListening) {
      stopVoiceDictation();
      showToast("Voice dictation stopped.");
      return;
    }
    const allowed = await ensureMicPermission();
    if (!allowed) return;
    if (el.paperSheet.classList.contains("is-view-mode")) {
      setEditorMode("write");
    }
    if (!voiceRecognition) {
      voiceRecognition = new SpeechRec();
      voiceRecognition.continuous = true;
      voiceRecognition.interimResults = false;
      voiceRecognition.lang = navigator.language || "en-US";
      voiceRecognition.onresult = (event) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            transcript += event.results[i][0].transcript;
          }
        }
        const clean = transcript.trim();
        if (clean) {
          el.entryEditor.focus();
          document.execCommand("insertText", false, `${clean} `);
          editor.computeStats();
          scheduleAutosave();
        }
      };
      voiceRecognition.onerror = (event) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          showMicPermissionPrompt({ blocked: true });
        } else if (event.error !== "aborted") {
          showToast("Voice dictation error. Try again.");
        }
        stopVoiceDictation();
      };
      voiceRecognition.onend = () => {
        isVoiceListening = false;
        el.btnVoiceDictate?.classList.remove("is-listening");
      };
    }
    try {
      voiceRecognition.start();
      isVoiceListening = true;
      el.btnVoiceDictate.classList.add("is-listening");
      showToast("Listening… Speak now.");
    } catch {
      stopVoiceDictation();
    }
  });

  // Ask AI (Cloudflare Workers AI)
  el.btnAskAi.addEventListener("click", () => {
    el.askAnswer.textContent = "";
    el.askModal.classList.remove("hidden");
    el.askPrompt.focus();
  });

  el.btnAskClose.addEventListener("click", () => {
    el.askModal.classList.add("hidden");
  });

  el.askForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const prompt = el.askPrompt.value.trim();
    if (!prompt) return;
    const session = getSession();
    if (!session || !session.token) {
      el.askAnswer.textContent = "Please sign in first to use Ask AI.";
      return;
    }

    el.btnAskSubmit.disabled = true;
    el.askAnswer.textContent = "Thinking…";
    try {
      const { text } = editorCtrl.getContent();
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          content: text,
          prompt,
          lang: localStorage.getItem("notepad_lang") || "english",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI request failed.");
      el.askAnswer.textContent = data.answer;
    } catch (err) {
      el.askAnswer.textContent = err.message;
    } finally {
      el.btnAskSubmit.disabled = false;
    }
  });

  const expandSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
  const shrinkSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
  const updateFullscreenIcon = () => {
    const isFull = el.body.classList.contains("fullscreen-mode");
    el.btnFullscreen.innerHTML = isFull ? shrinkSvg : expandSvg;
    el.btnFullscreen.title = isFull ? "Exit fullscreen" : "Distraction-free fullscreen";
    el.btnFullscreen.setAttribute("aria-label", isFull ? "Exit fullscreen" : "Toggle fullscreen");
  };
  el.btnFullscreen.addEventListener("click", () => {
    el.body.classList.toggle("fullscreen-mode");
    updateFullscreenIcon();
  });

  // Move selected word to Personal Dictionary
  const updateDictSelectionBtn = () => {
    const sel = window.getSelection();
    const raw = sel ? sel.toString().trim() : "";
    const inEditor = sel && sel.rangeCount > 0 && el.entryEditor.contains(sel.anchorNode);
    const isSingleWord = inEditor && /^[A-Za-z0-9'-]{2,40}$/.test(raw);
    const alreadySaved =
      isSingleWord &&
      (dictionaryWords.some((w) => w.word.toLowerCase() === raw.toLowerCase()) ||
        (localStorage.getItem("notepad_lang") === "hinglish" &&
          COMMON_HINGLISH_WORDS.has(raw.toLowerCase())));

    if (isSingleWord && !alreadySaved) {
      selectedDictWord = raw;
      el.btnMoveToDict.textContent = `Move "${raw}" to Dictionary`;
      el.btnMoveToDict.classList.remove("hidden");
    } else {
      selectedDictWord = "";
      el.btnMoveToDict.classList.add("hidden");
    }
  };

  document.addEventListener("selectionchange", updateDictSelectionBtn);
  el.btnMoveToDict.addEventListener("mousedown", async (e) => {
    e.preventDefault();
    if (!selectedDictWord) return;
    await saveDictionaryWord(selectedDictWord, getActiveUserId());
    el.btnMoveToDict.classList.add("hidden");
    el.saveIndicator.textContent = `Added "${selectedDictWord}" to Dictionary`;
    selectedDictWord = "";
    await refreshDataFromDB();
    if (syncEngine) syncEngine.scheduleRealtimeSync();
  });

  el.dictAddForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const word = el.dictAddInput.value.trim();
    if (!word) return;
    await saveDictionaryWord(word, getActiveUserId());
    el.dictAddInput.value = "";
    await refreshDataFromDB();
    if (syncEngine) syncEngine.scheduleRealtimeSync();
  });

  // Find & Replace inside Editor
  let frIndex = -1;
  const getEditorMatches = (query) => {
    if (!query) return [];
    const qLower = query.toLowerCase();
    const matches = [];
    const walker = document.createTreeWalker(el.entryEditor, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = node.nodeValue || "";
      const lower = text.toLowerCase();
      let pos = 0;
      while ((pos = lower.indexOf(qLower, pos)) !== -1) {
        matches.push({ node, start: pos, end: pos + query.length });
        pos += query.length;
      }
    }
    return matches;
  };

  const selectEditorMatch = (m) => {
    if (!m) return;
    const range = document.createRange();
    range.setStart(m.node, m.start);
    range.setEnd(m.node, m.end);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const rectEl = m.node.parentElement;
    if (rectEl) rectEl.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const updateFindUI = ({ advance = false, select = true } = {}) => {
    const query = el.frFind.value;
    const matches = getEditorMatches(query);
    if (matches.length === 0) {
      frIndex = -1;
      el.frCount.textContent = "0/0";
      return matches;
    }
    if (advance) {
      frIndex = (frIndex + 1) % matches.length;
    } else if (frIndex < 0 || frIndex >= matches.length) {
      frIndex = 0;
    }
    el.frCount.textContent = `${frIndex + 1}/${matches.length}`;
    if (select) {
      selectEditorMatch(matches[frIndex]);
    }
    return matches;
  };

  const toggleFindReplace = (forceOpen) => {
    const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : el.findReplaceBar.classList.contains("hidden");
    el.findReplaceBar.classList.toggle("hidden", !shouldOpen);
    el.btnFindReplace.classList.toggle("active", shouldOpen);
    if (shouldOpen) {
      const selText = window.getSelection()?.toString().trim() || "";
      if (selText && !el.frFind.value) el.frFind.value = selText;
      frIndex = -1;
      updateFindUI({ advance: false, select: false });
      el.frFind.focus();
      el.frFind.select();
    }
  };

  el.btnFindReplace?.addEventListener("click", () => toggleFindReplace());
  el.btnFrClose?.addEventListener("click", () => toggleFindReplace(false));
  el.frFind?.addEventListener("input", () => {
    frIndex = -1;
    updateFindUI({ advance: false, select: false });
  });
  el.frFind?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      updateFindUI({ advance: true, select: true });
    } else if (e.key === "Escape") {
      toggleFindReplace(false);
    }
  });
  el.btnFrNext?.addEventListener("click", () => updateFindUI({ advance: true, select: true }));
  el.btnFrReplace?.addEventListener("click", () => {
    const query = el.frFind.value;
    if (!query) return;
    const matches = getEditorMatches(query);
    if (matches.length === 0) return;
    const idx = frIndex >= 0 && frIndex < matches.length ? frIndex : 0;
    const m = matches[idx];
    const replacement = el.frReplace.value;
    m.node.nodeValue =
      m.node.nodeValue.slice(0, m.start) + replacement + m.node.nodeValue.slice(m.end);
    editorCtrl.computeStats();
    scheduleAutosave();
    updateFindUI({ advance: false, select: true });
  });
  el.btnFrAll?.addEventListener("click", () => {
    const query = el.frFind.value;
    if (!query) return;
    const matches = getEditorMatches(query);
    if (matches.length === 0) {
      showToast("No matches found.");
      return;
    }
    const replacement = el.frReplace.value;
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, "gi");
    const walker = document.createTreeWalker(el.entryEditor, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue) {
        node.nodeValue = node.nodeValue.replace(re, replacement);
      }
    }
    frIndex = -1;
    el.frCount.textContent = "0/0";
    editorCtrl.computeStats();
    scheduleAutosave();
    showToast(`Replaced ${matches.length} ${matches.length === 1 ? "match" : "matches"}.`);
  });

  el.btnDeleteEntry.addEventListener("click", () => handleDeleteEntry());

  el.entryTagInput?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== ",") return;
    e.preventDefault();
    if (!currentEntry) return;
    const raw = el.entryTagInput.value.trim().replace(/^#+/, "").replace(/,+$/, "").trim();
    if (!raw) return;
    const tags = Array.isArray(currentEntry.tags) ? currentEntry.tags : [];
    if (!tags.some((t) => String(t).toLowerCase() === raw.toLowerCase())) {
      currentEntry.tags = [...tags, raw];
      renderEntryTags();
      scheduleAutosave();
    }
    el.entryTagInput.value = "";
  });

  el.btnInsertImage?.addEventListener("click", () => el.inputInsertImage?.click());
  el.inputInsertImage?.addEventListener("change", async () => {
    const file = el.inputInsertImage.files?.[0];
    el.inputInsertImage.value = "";
    if (!file || !currentEntry) return;
    try {
      const compressed = await compressImageFile(file);
      const record = await encryptAndStoreAttachment({
        bytes: compressed.bytes,
        name: compressed.name,
        mimeType: compressed.mimeType,
        entryId: currentEntry.id,
      });
      const resolved = await fetchAndDecryptAttachmentUrl(record.id);
      if (resolved?.url) {
        el.entryEditor.focus();
        const img = document.createElement("img");
        img.src = resolved.url;
        img.alt = compressed.name;
        img.className = "note-inline-img";
        img.setAttribute("data-file-id", record.id);
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && el.entryEditor.contains(sel.anchorNode)) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(img);
          range.collapse(false);
        } else {
          el.entryEditor.appendChild(img);
        }
        editorCtrl.computeStats();
        scheduleAutosave();
        showToast("Encrypted image inserted.");
      }
    } catch (err) {
      showToast(err.message || "Could not insert image.");
    }
  });

  el.btnAttachFile?.addEventListener("click", () => el.inputAttachFile?.click());
  el.inputAttachFile?.addEventListener("change", async () => {
    const file = el.inputAttachFile.files?.[0];
    el.inputAttachFile.value = "";
    if (!file || !currentEntry) return;
    if (file.size > 1_000_000) {
      showToast("Please choose a file up to 1 MB.");
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      await encryptAndStoreAttachment({
        bytes: new Uint8Array(buf),
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        entryId: currentEntry.id,
      });
      await renderEntryAttachments();
      await persistCurrentEntry();
      showToast(`Encrypted "${file.name}" attached.`);
    } catch (err) {
      showToast(err.message || "Could not attach file.");
    }
  });

  // Create Book
  el.createBookForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = el.newBookTitle.value.trim();
    if (!title) return;
    const uid = getActiveUserId();
    const createdBook = await saveBook(
      {
        title,
        description: el.newBookDesc.value.trim(),
      },
      uid
    );
    if (createdBook?.id) recordSaveActivity(uid, createdBook.id);
    el.newBookTitle.value = "";
    el.newBookDesc.value = "";
    await refreshDataFromDB();
    renderBooksView();
    if (syncEngine) syncEngine.scheduleRealtimeSync();
  });

  // Sync pill
  el.syncPill.addEventListener("click", async () => {
    if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
  });

  // Quick search & Sidebar/Archive Books & Recent search
  el.quickSearch.addEventListener("input", renderQuickSearch);

  const wireSectionSearch = (btnEl, inputEl, renderFn) => {
    if (!btnEl || !inputEl) return;
    btnEl.addEventListener("click", () => {
      const opening = inputEl.classList.contains("hidden");
      inputEl.classList.toggle("hidden", !opening);
      if (opening) {
        inputEl.focus();
      } else {
        inputEl.value = "";
        renderFn("");
      }
    });
    inputEl.addEventListener("input", () => renderFn(inputEl.value));
  };

  wireSectionSearch(el.btnSidebarBooksSearch, el.sidebarBooksSearch, (q) => renderBooksTree(el.sidebarBooksList, q));
  wireSectionSearch(el.btnSidebarRecentSearch, el.sidebarRecentSearch, (q) => renderRecentNotes(el.recentNotesList, q));

  // Account & Login Page
  let authMode = "signin";
  const setAuthMode = (mode) => {
    authMode = mode;
    const isReg = mode === "register";
    el.tabSignin.className = isReg ? "btn btn-ghost" : "btn btn-primary";
    el.tabRegister.className = isReg ? "btn btn-primary" : "btn btn-ghost";
    el.authHeading.textContent = isReg ? "Create Your Space" : "Welcome Back";
    if (el.authSubtitle) {
      el.authSubtitle.textContent = isReg
        ? "Create an encrypted account to sync your notes & books across devices."
        : "Sign in with your email and password to open your notes & books.";
    }
    el.btnAuthSubmit.textContent = isReg ? "Create Account" : "Sign In";
    el.authName.classList.toggle("hidden", !isReg);
    el.authName.required = isReg;
    el.authRecoveryEmail.classList.toggle("hidden", !isReg);
    el.authConfirmPassword.classList.toggle("hidden", !isReg);
    el.authConfirmPassword.required = isReg;
    el.btnForgotPassword?.classList.toggle("hidden", isReg);
    el.authGuestNote?.classList.toggle("hidden", !(isReg && isGuestMode()));
    el.authError.textContent = "";
  };

  el.tabSignin.addEventListener("click", () => setAuthMode("signin"));
  el.tabRegister.addEventListener("click", () => setAuthMode("register"));
  if (el.btnAuthSubmit) el.btnAuthSubmit.disabled = false;

  el.btnForgotPassword.addEventListener("click", () => {
    el.authTabsRow?.classList.add("hidden");
    el.authForm.classList.add("hidden");
    el.forgotForm.classList.remove("hidden");
    el.forgotInfo.classList.add("hidden");
    el.authError.textContent = "";
    el.authHeading.textContent = "Reset Password";
    if (el.authSubtitle) {
      el.authSubtitle.textContent = "Verify a 6-digit OTP sent to your primary or recovery email.";
    }
    el.forgotEmail.value = el.authEmail.value.trim();
    el.forgotEmail.focus();
  });

  el.btnForgotBack.addEventListener("click", () => {
    el.forgotForm.classList.add("hidden");
    el.authTabsRow?.classList.remove("hidden");
    el.authForm.classList.remove("hidden");
    el.forgotInfo.classList.add("hidden");
    el.authError.textContent = "";
    setAuthMode("signin");
    el.btnForgotPassword?.blur();
    el.btnForgotBack?.blur();
  });

  el.btnCheckRecovery.addEventListener("click", async () => {
    el.authError.textContent = "";
    el.forgotInfo.classList.add("hidden");
    const email = el.forgotEmail.value.trim();
    if (!email) {
      el.authError.textContent = "Please enter your email address.";
      return;
    }
    el.btnCheckRecovery.disabled = true;
    try {
      const options = await getRecoveryOptions(email);
      if (options.length === 0) {
        el.authError.textContent = "No account found with that email.";
        return;
      }
      el.forgotTargetSelect.innerHTML = "";
      for (const opt of options) {
        const o = document.createElement("option");
        o.value = opt.key;
        o.textContent = opt.label;
        el.forgotTargetSelect.appendChild(o);
      }
      el.forgotTargetSelect.classList.remove("hidden");
      el.btnSendOtp.classList.remove("hidden");
      el.forgotInfo.classList.remove("hidden");
      el.forgotInfo.textContent = "Select which email should receive the 6-digit OTP:";
    } catch (err) {
      el.authError.textContent = err.message;
    } finally {
      el.btnCheckRecovery.disabled = false;
    }
  });

  let otpResendInterval = null;
  const stopOtpResendTimer = () => {
    if (otpResendInterval) {
      clearInterval(otpResendInterval);
      otpResendInterval = null;
    }
  };
  const startOtpResendTimer = () => {
    stopOtpResendTimer();
    let remaining = 60;
    el.btnResendOtp.disabled = true;
    el.btnResendOtp.textContent = `Resend OTP (${remaining}s)`;
    otpResendInterval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        stopOtpResendTimer();
        el.btnResendOtp.disabled = false;
        el.btnResendOtp.textContent = "Resend OTP";
      } else {
        el.btnResendOtp.textContent = `Resend OTP (${remaining}s)`;
      }
    }, 1000);
  };

  el.btnSendOtp.addEventListener("click", async () => {
    el.authError.textContent = "";
    el.forgotInfo.classList.add("hidden");
    const email = el.forgotEmail.value.trim();
    const target = el.forgotTargetSelect.value || "primary";
    if (!email) {
      el.authError.textContent = "Please enter your email address.";
      return;
    }
    el.btnSendOtp.disabled = true;
    try {
      await requestPasswordOtp(email, target);
      el.btnSendOtp.classList.add("hidden");
      el.forgotOtp.classList.remove("hidden");
      el.forgotOtpActions.classList.remove("hidden");
      el.forgotNewPwd.classList.add("hidden");
      el.forgotConfirmPwd.classList.add("hidden");
      el.btnResetPwd.classList.add("hidden");
      el.forgotInfo.classList.remove("hidden");
      el.forgotInfo.textContent =
        "6-digit OTP sent to your selected email (valid for 10 minutes). If you don't see it, please check your Spam folder.";
      startOtpResendTimer();
      el.forgotOtp.focus();
    } catch (err) {
      el.authError.textContent = err.message;
    } finally {
      el.btnSendOtp.disabled = false;
    }
  });

  el.btnResendOtp?.addEventListener("click", async () => {
    el.authError.textContent = "";
    const email = el.forgotEmail.value.trim();
    const target = el.forgotTargetSelect.value || "primary";
    if (!email) return;
    el.btnResendOtp.disabled = true;
    try {
      await requestPasswordOtp(email, target);
      el.forgotInfo.classList.remove("hidden");
      el.forgotInfo.textContent =
        "New 6-digit OTP sent to your selected email. If you don't see it, please check your Spam folder.";
      startOtpResendTimer();
    } catch (err) {
      el.authError.textContent = err.message;
      el.btnResendOtp.disabled = false;
    }
  });

  el.btnVerifyOtp?.addEventListener("click", async () => {
    el.authError.textContent = "";
    const email = el.forgotEmail.value.trim();
    const otp = el.forgotOtp.value.trim();
    if (!/^\d{6}$/.test(otp)) {
      el.authError.textContent = "Please enter the 6-digit OTP.";
      return;
    }
    el.btnVerifyOtp.disabled = true;
    try {
      await verifyPasswordOtp(email, otp);
      stopOtpResendTimer();
      el.forgotOtp.classList.add("hidden");
      el.forgotOtpActions.classList.add("hidden");
      el.forgotNewPwd.classList.remove("hidden");
      el.forgotConfirmPwd.classList.remove("hidden");
      el.btnResetPwd.classList.remove("hidden");
      el.forgotInfo.classList.remove("hidden");
      el.forgotInfo.textContent = "OTP verified! Now set your new password.";
      el.forgotNewPwd.focus();
    } catch (err) {
      el.authError.textContent = err.message;
    } finally {
      el.btnVerifyOtp.disabled = false;
    }
  });

  el.forgotForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.authError.textContent = "";
    const email = el.forgotEmail.value.trim();
    const otp = el.forgotOtp.value.trim();
    const np = el.forgotNewPwd.value;
    const cp = el.forgotConfirmPwd.value;
    try {
      if (np !== cp) throw new Error("Passwords do not match.");
      await resetPasswordWithOtp(email, otp, np);
      stopOtpResendTimer();
      el.forgotForm.classList.add("hidden");
      el.authForm.classList.remove("hidden");
      el.forgotOtp.value = "";
      el.forgotNewPwd.value = "";
      el.forgotConfirmPwd.value = "";
      el.forgotOtpActions.classList.add("hidden");
      setGuestMode(false);
      updateAccountUI();
      await refreshDataFromDB();
      if (entries.length > 0) {
        loadEntryIntoEditor(entries[0], { mode: "view" });
      } else {
        loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
      }
      switchView("dashboard");
      if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
    } catch (err) {
      el.authError.textContent = err.message;
    } finally {
      if (el.btnAuthSubmit) {
        el.btnAuthSubmit.disabled = false;
        el.btnAuthSubmit.textContent = authMode === "register" ? "Create Account" : "Sign In";
      }
    }
  });

  const openLoginPage = (mode = "signin") => {
    setAuthMode(mode);
    switchView("login");
    el.authEmail.focus();
  };
  el.btnAccountTop.addEventListener("click", () => {
    if (!getSession() && !isGuestMode()) {
      openLoginPage("signin");
    }
  });
  window.addEventListener("resize", updateAccountUI);
  el.btnGuestCreateAccount.addEventListener("click", () => openLoginPage("register"));
  let welcomeTargetIsGuest = false;
  const openWelcomePage = ({ isGuest = false, user = null } = {}) => {
    welcomeTargetIsGuest = Boolean(isGuest);
    if (isGuest) {
      el.welcomeKicker.textContent = "Guest Workspace";
      el.welcomeTitle.textContent = "Welcome User";
      el.welcomeSubtitle.textContent =
        "Explore a calm, private writing space right in your browser.";
      el.welcomeTipsGrid.innerHTML = `
        <div class="welcome-tip-card">
          <h3>Calm, Focused Writing</h3>
          <p>Capture quick thoughts or long stories in a clean, distraction-free space with helpful writing tools and a personal dictionary.</p>
        </div>
        <div class="welcome-tip-card">
          <h3>Books &amp; Search</h3>
          <p>Organize your pages into structured Books and Chapters, and find any book, page, or note in seconds.</p>
        </div>
        <div class="welcome-tip-card">
          <h3>Saved in This Browser</h3>
          <p>Your Guest notes stay saved locally in this browser—even if you exit Guest mode and come back later on the same browser. You can clear them anytime in Settings.</p>
        </div>
        <div class="welcome-tip-card">
          <h3>Save &amp; Sync Anytime</h3>
          <p>Love the experience? Create a free account in Settings or before leaving to encrypt &amp; sync your notes across devices.</p>
        </div>
      `;
    } else {
      const displayName = user?.name || user?.email || "Writer";
      el.welcomeKicker.textContent = "Welcome to my-notes";
      el.welcomeTitle.textContent = `Welcome, ${displayName}`;
      el.welcomeSubtitle.textContent =
        "Your private, encrypted workspace is ready—here is what you can do.";
      el.welcomeTipsGrid.innerHTML = `
        <div class="welcome-tip-card">
          <h3>Calm, Focused Writing</h3>
          <p>Write freely in a clean, distraction-free workspace with smart editing tools, personal dictionary support, and Ask AI.</p>
        </div>
        <div class="welcome-tip-card">
          <h3>Books &amp; Chapters</h3>
          <p>Group your pages into Books by Chapter or Part, and move smoothly between pages.</p>
        </div>
        <div class="welcome-tip-card">
          <h3>Locked Book &amp; 30-Day Trash</h3>
          <p>Protect private books with a PIN, and recover deleted notes for up to 30 days in Settings.</p>
        </div>
        <div class="welcome-tip-card">
          <h3>Offline-First &amp; Encrypted</h3>
          <p>Write anytime offline—your notes are encrypted on your device and synced safely across your devices.</p>
        </div>
      `;
    }
    switchView("welcome");
  };

  el.btnWelcomeStart?.addEventListener("click", () => {
    if (welcomeTargetIsGuest) {
      loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
      switchView("write");
      el.entryTitle.focus();
    } else {
      const session = getSession();
      if (session?.user?.id) {
        localStorage.setItem(`mynotes_welcomed_${session.user.id}`, "1");
      }
      switchView("dashboard");
    }
  });

  el.btnGuestLogin.addEventListener("click", async () => {
    setGuestMode(true);
    updateAccountUI();
    await refreshDataFromDB();
    openWelcomePage({ isGuest: true });
  });

  el.authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.authError.textContent = "";
    const name = el.authName.value.trim();
    const email = el.authEmail.value.trim();
    const recoveryEmail = el.authRecoveryEmail.value.trim();
    const password = el.authPassword.value;
    const confirm = el.authConfirmPassword.value;

    if (el.btnAuthSubmit) {
      el.btnAuthSubmit.disabled = true;
      el.btnAuthSubmit.textContent = authMode === "register" ? "Creating…" : "Signing in…";
    }
    try {
      const wasGuest = isGuestMode();
      const persist = Boolean(el.authStayLogged && el.authStayLogged.checked);
      let newlyCreatedUser = null;
      if (authMode === "register") {
        if (!name) throw new Error("Please enter your name.");
        if (password !== confirm) throw new Error("Passwords do not match.");
        newlyCreatedUser = await registerUser(name, email, recoveryEmail, password, { persist });
        if (wasGuest && newlyCreatedUser?.id) {
          const moved = await migrateGuestDataToUser(newlyCreatedUser.id);
          if (moved > 0) showToast("Guest notes encrypted & queued for sync.");
        }
      } else {
        await loginUser(email, password, { persist });
      }
      el.authRecoveryEmail.value = "";
      el.authPassword.value = "";
      el.authConfirmPassword.value = "";
      setGuestMode(false);
      updateAccountUI();
      await refreshDataFromDB();
      if (entries.length > 0) {
        loadEntryIntoEditor(entries[0], { mode: "view" });
      } else {
        loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
      }
      const welcomedKey = newlyCreatedUser?.id ? `mynotes_welcomed_${newlyCreatedUser.id}` : "";
      if (authMode === "register" && newlyCreatedUser && !localStorage.getItem(welcomedKey)) {
        openWelcomePage({ isGuest: false, user: newlyCreatedUser });
      } else {
        switchView("dashboard");
      }
      if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
    } catch (err) {
      el.authError.textContent = err.message;
    } finally {
      if (el.btnAuthSubmit) {
        el.btnAuthSubmit.disabled = false;
        el.btnAuthSubmit.textContent = authMode === "register" ? "Create Account" : "Sign In";
      }
    }
  });

  const performLogout = async () => {
    logoutUser();
    setGuestMode(false);
    updateAccountUI();
    await refreshDataFromDB();
    openLoginPage("signin");
    if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
  };

  const handleLogout = async () => {
    if (isGuestMode() && !getSession()) {
      const hasData = entries.length > 0 || books.length > 0;
      el.btnGuestLogoutDownload?.classList.toggle("hidden", !hasData);
      el.guestLogoutModal?.classList.remove("hidden");
      return;
    }
    await performLogout();
  };

  el.btnGuestLogoutClose?.addEventListener("click", () => {
    el.guestLogoutModal?.classList.add("hidden");
  });
  el.btnGuestLogoutSignup?.addEventListener("click", () => {
    el.guestLogoutModal?.classList.add("hidden");
    openLoginPage("register");
  });
  el.btnGuestLogoutDownload?.addEventListener("click", async () => {
    await exportAllZip();
    showToast("Guest notes backup (.zip) downloaded!");
  });
  el.btnGuestLogoutClear?.addEventListener("click", async () => {
    el.guestLogoutModal?.classList.add("hidden");
    const uid = getActiveUserId();
    await clearUserData(uid);
    try { localStorage.removeItem(`notepad_activity_${uid}`); } catch {}
    await performLogout();
    showToast("Guest notes cleared.");
  });
  el.btnGuestLogoutLeave?.addEventListener("click", async () => {
    el.guestLogoutModal?.classList.add("hidden");
    await performLogout();
  });
  el.btnLogoutTop.addEventListener("click", handleLogout);
  el.btnSettingsLogout?.addEventListener("click", handleLogout);

  el.btnSaveProfile.addEventListener("click", async () => {
    el.accountActionMsg.textContent = "";
    try {
      await updateUserProfile(
        el.profileName.value.trim(),
        el.profileRecoveryEmail.value.trim(),
        el.profileRecoveryEmail2.value.trim()
      );
      updateAccountUI();
      el.accountActionMsg.textContent = "Name and recovery emails updated successfully.";
    } catch (err) {
      el.accountActionMsg.textContent = err.message;
    }
  });

  el.btnChangePassword.addEventListener("click", async () => {
    el.accountActionMsg.textContent = "";
    try {
      if (el.cpNew.value !== el.cpConfirm.value) {
        throw new Error("New passwords do not match.");
      }
      await changeUserPassword(el.cpCurrent.value, el.cpNew.value);
      const uid = getActiveUserId();
      await Promise.all([
        ...entries.map((entry) => saveEntry(entry, uid)),
        ...books.map((book) => saveBook(book, uid)),
      ]);
      if (syncEngine) await syncEngine.syncNow();
      el.cpCurrent.value = "";
      el.cpNew.value = "";
      el.cpConfirm.value = "";
      el.accountActionMsg.textContent = "Password updated and notes re-encrypted.";
    } catch (err) {
      el.accountActionMsg.textContent = err.message;
    }
  });

  el.btnSettingsForgot.addEventListener("click", () => {
    const session = getSession();
    switchView("login");
    el.authForm.classList.add("hidden");
    el.forgotForm.classList.remove("hidden");
    el.forgotInfo.classList.add("hidden");
    el.authError.textContent = "";
    el.forgotEmail.value = session ? session.user.email || session.user.username : "";
    el.forgotEmail.focus();
  });

  let dangerActionMode = "deactivate";
  const openDangerModal = (mode) => {
    dangerActionMode = mode;
    el.accountDangerError.textContent = "";
    el.accountDangerPassword.value = "";
    if (mode === "deactivate") {
      el.accountDangerTitle.textContent = "Disable Account (30 Days)";
      el.accountDangerMessage.textContent =
        "Your account will be disabled for 30 days and deleted automatically after 30 days (emails will be sent to all linked addresses, with a reminder on day 28). Download your .zip backup first if needed, then enter your password to confirm.";
      el.btnDangerConfirm.textContent = "Disable Account";
    } else {
      el.accountDangerTitle.textContent = "Delete Account Permanently";
      el.accountDangerMessage.textContent =
        "Your account, notes, books, and dictionary will be permanently deleted and an email will be sent to all linked addresses. Download your .zip backup first if needed, then enter your password to confirm.";
      el.btnDangerConfirm.textContent = "Delete Permanently";
    }
    el.accountDangerModal.classList.remove("hidden");
    el.accountDangerPassword.focus();
  };

  el.btnDeactivateAccount.addEventListener("click", () => openDangerModal("deactivate"));
  el.btnDeleteAccount.addEventListener("click", () => openDangerModal("delete"));
  el.btnDangerDownloadZip.addEventListener("click", exportAllZip);
  el.btnDangerCancel.addEventListener("click", () => el.accountDangerModal.classList.add("hidden"));

  el.accountDangerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.accountDangerError.textContent = "";
    const pwd = el.accountDangerPassword.value;
    const uid = getActiveUserId();
    try {
      if (dangerActionMode === "deactivate") {
        await deactivateUserAccount(pwd);
        await clearUserData(uid);
        showToast("Account disabled for 30 days. Sign in within 30 days to recover.");
      } else {
        await deleteUserAccount(pwd);
        await clearUserData(uid);
        showToast("Account and all user data permanently deleted.");
      }
      el.accountDangerModal.classList.add("hidden");
      setGuestMode(false);
      updateAccountUI();
      await refreshDataFromDB();
      openLoginPage("signin");
    } catch (err) {
      el.accountDangerError.textContent = err.message;
    }
  });

  // Secret Locker
  el.btnShowDictionary?.addEventListener("click", () => {
    renderDictionaryList();
    el.dictionaryModal?.classList.remove("hidden");
  });
  el.btnDictModalClose?.addEventListener("click", () => {
    el.dictionaryModal?.classList.add("hidden");
  });
  el.dictionaryModal?.addEventListener("click", (e) => {
    if (e.target === el.dictionaryModal) el.dictionaryModal.classList.add("hidden");
  });
  el.btnClearDictionary?.addEventListener("click", async () => {
    if (dictionaryWords.length === 0) {
      showToast("Dictionary is already empty.");
      return;
    }
    const uid = getActiveUserId();
    for (const item of [...dictionaryWords]) {
      await softDeleteDictionaryWord(item.id, uid);
    }
    await refreshDataFromDB();
    if (syncEngine) syncEngine.scheduleRealtimeSync();
    showToast("Dictionary cleared.");
  });

  el.btnExportDictionary?.addEventListener("click", () => {
    if (dictionaryWords.length === 0) {
      showToast("Dictionary is empty.");
      return;
    }
    const text = dictionaryWords.map((w) => w.word).join("\n") + "\n";
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `my-notes-dictionary-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Dictionary exported (.txt)!");
  });

  const exitLockerToMain = async () => {
    vaultUnlocked = false;
    isLockerMode = false;
    isLockerSettings = false;
    openedFromNotePage = false;
    lockerSelectedBookId = null;
    el.body.classList.remove("is-locker-mode", "is-locker-settings");
    await refreshDataFromDB();
    const curBook = currentEntry?.book_id ? books.find((b) => b.id === currentEntry.book_id) : null;
    if (currentEntry && (isEntryLocked(currentEntry) || (curBook && isBookLocked(curBook)))) {
      const visible = getVisibleEntries();
      if (visible.length > 0) loadEntryIntoEditor(visible[0], { mode: "view" });
      else loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
    }
    switchView("dashboard", { suppressBackToNote: true });
    showToast("Locker locked.");
  };

  const openCreateLockedBookModal = () => {
    if (!el.lockerNewBookModal) return;
    el.lockerNewBookName.value = "";
    el.lockerNewBookDesc.value = "";
    el.lockerNewBookModal.classList.remove("hidden");
    el.lockerNewBookName.focus();
  };

  const createNewLockedNote = async () => {
    const created = createBlankEntry();
    created.mood = setEntryLockedMood("", true);
    await saveEntry(created, getActiveUserId());
    await refreshDataFromDB();
    loadEntryIntoEditor(created, { mode: "write" });
    switchView("write");
  };

  el.btnLockerNewNote?.addEventListener("click", createNewLockedNote);
  el.btnSidebarAddNote?.addEventListener("click", () => {
    if (isLockerMode) createNewLockedNote();
    else handleNewEntry();
  });
  el.btnSidebarAddBook?.addEventListener("click", () => {
    if (isLockerMode) openCreateLockedBookModal();
    else {
      switchView("books");
      el.newBookTitle.focus();
    }
  });

  const closeLockerNewBookModal = () => el.lockerNewBookModal?.classList.add("hidden");
  el.btnLockerNewBook?.addEventListener("click", openCreateLockedBookModal);
  el.btnLockerNewBookClose?.addEventListener("click", closeLockerNewBookModal);
  el.btnLockerNewBookCancel?.addEventListener("click", closeLockerNewBookModal);
  el.lockerNewBookModal?.addEventListener("click", (e) => {
    if (e.target === el.lockerNewBookModal) closeLockerNewBookModal();
  });
  el.lockerNewBookForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = el.lockerNewBookName.value.trim();
    if (!title) return;
    const desc = el.lockerNewBookDesc.value.trim();
    const uid = getActiveUserId();
    const newBook = {
      id: crypto.randomUUID(),
      user_id: uid,
      title,
      description: setBookLockedDesc(desc, true),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    };
    await saveBook(newBook, uid);
    recordSaveActivity(uid, newBook.id);
    closeLockerNewBookModal();
    lockerSelectedBookId = newBook.id;
    await refreshDataFromDB();
    renderLockerView();
    if (syncEngine) syncEngine.syncNow();
    showToast(`Locked book "${title}" created.`);
  });

  el.btnLockerBackMain?.addEventListener("click", exitLockerToMain);
  document.getElementById("btn-settings-back-locker")?.addEventListener("click", () => switchView("locker"));
  el.btnBackToLocker?.addEventListener("click", async () => {
    await persistCurrentEntry({ force: true });
    switchView("locker");
  });
  el.btnLockerBackup?.addEventListener("click", async () => {
    await exportLockerZip();
    showToast("Locker backup (.zip) downloaded!");
  });
  el.mobileLockerNav?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-locker-action]");
    if (!btn) return;
    const action = btn.dataset.lockerAction;
    if (action === "locker") {
      switchView("locker");
    } else if (action === "new") {
      const created = createBlankEntry();
      created.mood = setEntryLockedMood("", true);
      await saveEntry(created, getActiveUserId());
      await refreshDataFromDB();
      loadEntryIntoEditor(created, { mode: "write" });
      switchView("write");
    } else if (action === "settings") {
      switchView("settings");
    } else if (action === "main") {
      await exitLockerToMain();
    }
  });

  el.btnOpenLocker?.addEventListener("click", async () => {
    if (!getPinHash()) {
      const ok = await ensureLockerPasscode();
      if (!ok) return;
      vaultUnlocked = true;
      switchView("locker");
      return;
    }
    if (vaultUnlocked) {
      switchView("locker");
      return;
    }
    const ok = await openLockerAuthModal({
      mode: "verify",
      title: "Open Private Locker",
      desc: "Enter your 4–6 digit Locker passcode to enter.",
      submitLabel: "Open Locker",
    });
    if (ok) {
      vaultUnlocked = true;
      switchView("locker");
    }
  });

  const handleSetOrChangePasscode = async () => {
    if (!getPinHash()) {
      await ensureLockerPasscode();
      return;
    }
    await openLockerAuthModal({
      mode: "change",
      title: "Change Locker Passcode",
      desc: "Enter your current passcode and choose a new 4–6 digit passcode.",
      submitLabel: "Update Passcode",
    });
  };
  el.btnLockerChangePasscode?.addEventListener("click", handleSetOrChangePasscode);
  el.btnLockerBack?.addEventListener("click", () => switchView("settings"));
  el.btnLockerPasscode?.addEventListener("click", handleSetOrChangePasscode);
  el.btnLockerUnlockAll?.addEventListener("click", unlockAllLocked);
  el.btnLockerLockExit?.addEventListener("click", exitLockerToMain);

  // Deleted Notes (30-Day Trash)
  el.trashGate?.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.trashStatusMsg.textContent = "";
    try {
      if (getSession()) {
        const pwd = el.trashGatePassword.value;
        if (!pwd) throw new Error("Please enter your account password.");
        await verifyUserPassword(pwd);
        el.trashGatePassword.value = "";
      }
      trashUnlocked = true;
      updateTrashUI();
    } catch (err) {
      el.trashStatusMsg.textContent = err.message;
    }
  });

  el.btnTrashClose?.addEventListener("click", () => {
    trashUnlocked = false;
    updateTrashUI();
  });

  el.btnRenameClose?.addEventListener("click", () => closeRenameModal(null));
  el.btnRenameCancel?.addEventListener("click", () => closeRenameModal(null));
  el.renameModal?.addEventListener("click", (e) => {
    if (e.target === el.renameModal) closeRenameModal(null);
  });
  el.renameForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    closeRenameModal(el.renameInput.value);
  });

  el.btnLockBookClose?.addEventListener("click", () => {
    pendingLockBook = null;
    el.lockBookModal.classList.add("hidden");
  });
  el.lockBookModal?.addEventListener("click", (e) => {
    if (e.target === el.lockBookModal) {
      pendingLockBook = null;
      el.lockBookModal.classList.add("hidden");
    }
  });
  el.lockBookForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!pendingLockBook) return;
    el.lockBookError.textContent = "";
    const pin = el.lockBookPin.value.trim();
    const storedHash = getPinHash();
    if (!storedHash) {
      if (!/^\d{4,6}$/.test(pin)) {
        el.lockBookError.textContent = "PIN must be 4 to 6 digits.";
        return;
      }
      localStorage.setItem("notepad_pin_hash", await hashPin(pin));
    } else {
      const waitSec = getPinCooldownRemaining();
      if (waitSec > 0) {
        el.lockBookError.textContent = `Too many wrong PINs. Wait ${waitSec}s.`;
        return;
      }
      if (!(await verifyPin(pin, storedHash))) {
        const lockSec = recordPinFailure();
        el.lockBookError.textContent = lockSec > 0 ? `Too many wrong PINs. Locked for ${lockSec}s.` : "Incorrect PIN.";
        el.lockBookPin.select();
        return;
      }
      clearPinFailures();
      if (!storedHash.startsWith("pbkdf2:v1:")) {
        localStorage.setItem("notepad_pin_hash", await hashPin(pin));
      }
    }
    const bookToLock = pendingLockBook;
    pendingLockBook = null;
    el.lockBookModal.classList.add("hidden");
    await saveBook({ ...bookToLock, description: setBookLockedDesc(bookToLock.description, true) }, getActiveUserId());
    await refreshDataFromDB();
    if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
    showToast(`"${bookToLock.title}" locked & synced.`);
  });

  // Locked Book View Controls
  el.btnLockedBack.addEventListener("click", () => {
    switchView("settings");
  });

  el.btnLockedAddPage.addEventListener("click", () => {
    const book = books.find((b) => b.id === openLockedBookId);
    if (!book) return;
    const pages = getSortedBookPages(book.id);
    handleNewEntry({
      book_id: book.id,
      chapter_title: "Chapter",
      chapter_order: pages.length + 1,
    });
  });

  el.btnLockedDownload.addEventListener("click", () => {
    const book = books.find((b) => b.id === openLockedBookId);
    if (!book) return;
    exportBookZip(book, getSortedBookPages(book.id));
  });

  el.btnLockedUnlock.addEventListener("click", async () => {
    if (!openLockedBookId) return;
    await unlockBookById(openLockedBookId);
  });

  el.btnLockedChangePin.addEventListener("click", () => openLockedAction("change_pin"));
  el.btnLockedDelete.addEventListener("click", () => openLockedAction("delete"));
  el.btnLockedActionCancel.addEventListener("click", () => {
    el.lockedActionForm.classList.add("hidden");
    el.lockedActionMsg.textContent = "";
  });

  el.lockedActionForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.lockedActionMsg.textContent = "";
    const verifyVal = el.lockedActionVerify.value;
    try {
      if (lockedActionMode === "change_pin") {
        if (getSession()) {
          await verifyUserPassword(verifyVal);
        } else {
          const waitSec = getPinCooldownRemaining();
          if (waitSec > 0) throw new Error(`Too many wrong PINs. Wait ${waitSec}s.`);
          if (!(await verifyPin(verifyVal.trim(), getPinHash()))) {
            const lockSec = recordPinFailure();
            throw new Error(lockSec > 0 ? `Too many wrong PINs. Locked for ${lockSec}s.` : "Incorrect current PIN.");
          }
          clearPinFailures();
        }
        const newPin = el.lockedActionNewPin.value.trim();
        if (!/^\d{4,6}$/.test(newPin)) throw new Error("New PIN must be 4 to 6 digits.");
        localStorage.setItem("notepad_pin_hash", await hashPin(newPin));
        el.lockedActionForm.classList.add("hidden");
        showToast("Vault PIN updated.");
      } else if (lockedActionMode === "delete") {
        const waitSec = getPinCooldownRemaining();
        if (waitSec > 0) throw new Error(`Too many wrong PINs. Wait ${waitSec}s.`);
        if (!(await verifyPin(verifyVal.trim(), getPinHash()))) {
          const lockSec = recordPinFailure();
          throw new Error(lockSec > 0 ? `Too many wrong PINs. Locked for ${lockSec}s.` : "Incorrect PIN.");
        }
        clearPinFailures();
        const book = books.find((b) => b.id === openLockedBookId);
        if (!book) return;
        await softDeleteBook(book.id, getActiveUserId());
        openLockedBookId = null;
        await refreshDataFromDB();
        if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
        showToast("Locked book deleted.");
        switchView("settings");
      }
    } catch (err) {
      el.lockedActionMsg.textContent = err.message;
    }
  });

  const enforceTempSession = async () => {
    if (!getSession() && !isGuestMode() && !el.views.login.classList.contains("active") && !el.views.shared.classList.contains("active")) {
      updateAccountUI();
      await refreshDataFromDB();
      switchView("login", { updateUrl: false });
      return false;
    }
    touchSessionActivity();
    return true;
  };

  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        persistCurrentEntry();
      }
      touchSessionActivity();
    } else {
      await enforceTempSession();
    }
  });

  window.addEventListener("focus", enforceTempSession);
  ["pointerdown", "keydown"].forEach((evt) => {
    document.addEventListener(evt, touchSessionActivity, { passive: true });
  });
  window.setInterval(() => {
    if (!document.hidden && getSession()) {
      touchSessionActivity();
    }
  }, 30000);

  window.addEventListener("pagehide", () => {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    persistCurrentEntry().then(() => {
      if (syncEngine) syncEngine.syncNow({ keepalive: true });
    });
  });

  // Backup & Restore
  el.btnExportZip.addEventListener("click", () => exportAllZip());
  el.btnGuestClearNotes?.addEventListener("click", () => {
    showDeleteConfirmModal({
      title: "Clear Guest Notes?",
      message: "This will permanently clear all local Guest notes and books from this browser. Download a backup first if you want to keep a copy.",
      downloadLabel: "Download & Clear Notes",
      deleteLabel: "Clear Notes",
      onDownload: () => exportAllZip(),
      onDelete: async () => {
        if (autosaveTimer) clearTimeout(autosaveTimer);
        const uid = getActiveUserId();
        await clearUserData(uid);
        try { localStorage.removeItem(`notepad_activity_${uid}`); } catch {}
        await refreshDataFromDB();
        loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
        renderBooksView();
        renderDashboard();
        showToast("Guest notes cleared.");
      },
    });
  });
  el.btnExportJson.addEventListener("click", exportJson);
  el.btnExportTxt?.addEventListener("click", exportTxt);
  el.btnExportMd.addEventListener("click", exportMarkdown);
  el.inputImportFile.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { imported, skipped } = await importBackupFile(file);
      el.importStatus.textContent = `Imported ${imported} notes (${skipped} duplicates skipped).`;
      await refreshDataFromDB();
      if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
    } catch (err) {
      el.importStatus.textContent = `Import failed: ${err.message}`;
    } finally {
      el.inputImportFile.value = "";
    }
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", async (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "n") {
      e.preventDefault();
      handleNewEntry();
    } else if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (window.innerWidth >= 768) {
        el.sidebar.classList.remove("collapsed");
        el.quickSearch.focus();
      } else {
        switchView("archive");
      }
    } else if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
      if (el.views.write.classList.contains("active") && currentEntry) {
        await persistCurrentEntry({ force: true });
        if (currentEntry?.id) {
          recordSaveActivity(getActiveUserId(), currentEntry.id);
          await refreshDataFromDB();
        }
      }
      if (syncEngine) {
      await syncPendingAttachments();
      syncEngine.syncNow();
    }
    } else if (e.key === "Escape" && el.body.classList.contains("fullscreen-mode")) {
      el.body.classList.remove("fullscreen-mode");
      updateFullscreenIcon();
    }
  });
}

// --- Bootstrap ---
function enhancePasswordInputs() {
  const eyeOpen = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const eyeOff = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

  for (const input of document.querySelectorAll('input[type="password"]')) {
    if (input.parentElement && input.parentElement.classList.contains("pwd-wrap")) continue;
    const wrap = document.createElement("div");
    wrap.className = "pwd-wrap";
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pwd-eye-btn";
    btn.setAttribute("aria-label", "Show password");
    btn.title = "Show / hide password";
    btn.innerHTML = eyeOpen;
    btn.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.classList.toggle("active", show);
      btn.innerHTML = show ? eyeOff : eyeOpen;
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
    wrap.appendChild(btn);
  }
}

async function init() {
  enhancePasswordInputs();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("/service-worker.js", { updateViaCache: "none" })
      .then((reg) => reg.update())
      .catch(() => {});
  }

  editorCtrl = initEditor({
    editorEl: el.entryEditor,
    toolbarEl: el.editorToolbar,
    statsEls: {
      words: el.statWords,
      chars: el.statChars,
      read: el.statRead,
    },
    onChange: scheduleAutosave,
  });

  loadPreferences();
  if (el.quickSearch) {
    const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");
    el.quickSearch.placeholder = isMac ? "Quick search… (⌘K)" : "Quick search… (Ctrl+K)";
  }
  wireEvents();

  await refreshDataFromDB();
  if (entries.length > 0) {
    loadEntryIntoEditor(entries[0], { mode: "view" });
  } else {
    loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
  }

  const params = new URLSearchParams(window.location.search);
  if (renderSharedPageFromHash()) {
    switchView("shared", { updateUrl: false });
  } else if (!getSession() && !isGuestMode()) {
    switchView("login", { updateUrl: false });
  } else if (getSession()) {
    switchView("dashboard", { updateUrl: false });
  } else {
    loadEntryIntoEditor(createBlankEntry(), { mode: "write" });
    switchView("write", { updateUrl: false });
  }

  syncEngine = createSyncEngine({
    onStatusChange: (status, label) => {
      if (status === "hidden") {
        el.syncPill.classList.add("hidden");
        return;
      }
      el.syncPill.classList.remove("hidden");
      el.syncPill.setAttribute("data-status", status);
      el.syncLabel.textContent = label;
    },
    onRemoteApplied: async () => {
      syncPendingAttachments();
      await refreshDataFromDB();
      if (currentEntry) {
        const updated = await getEntry(currentEntry.id);
        const isEditingActive =
          !el.paperSheet.classList.contains("is-view-mode") || autosaveTimer !== null;
        if (updated && !updated.deleted_at && updated.updated_at > (currentEntry.updated_at || "")) {
          if (isEditingActive) {
            if (typeof showToast === "function") {
              showToast("Remote update received; kept your active edits.", "info");
            }
          } else {
            loadEntryIntoEditor(updated);
          }
        }
      }
      if (el.views.books.classList.contains("active")) renderBooksView();
    },
  });
  window.addEventListener("online", syncPendingAttachments);
  syncPendingAttachments();
  syncEngine.start();
}

init();
