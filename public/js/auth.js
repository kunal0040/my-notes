import { deriveAndStoreE2EEKey, storeRawE2EEKey, clearE2EEKey } from "./crypto.js";

const USER_STORAGE_KEY = "notepad_user_session";
const LAST_ACTIVE_KEY = "notepad_session_last_active";
const TEMP_SESSION_TIMEOUT_MS = 15 * 60 * 1000;

export function touchSessionActivity() {
  if (!localStorage.getItem(USER_STORAGE_KEY) && sessionStorage.getItem(USER_STORAGE_KEY)) {
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
  }
}

export function getSession() {
  try {
    const localRaw = localStorage.getItem(USER_STORAGE_KEY);
    if (localRaw) {
      const parsed = JSON.parse(localRaw);
      return parsed && parsed.token && parsed.user ? parsed : null;
    }
    const sessRaw = sessionStorage.getItem(USER_STORAGE_KEY);
    if (!sessRaw) return null;
    const lastActive = Number(localStorage.getItem(LAST_ACTIVE_KEY) || "0");
    if (lastActive && Date.now() - lastActive > TEMP_SESSION_TIMEOUT_MS) {
      sessionStorage.removeItem(USER_STORAGE_KEY);
      localStorage.removeItem(LAST_ACTIVE_KEY);
      clearE2EEKey();
      return null;
    }
    const parsed = JSON.parse(sessRaw);
    return parsed && parsed.token && parsed.user ? parsed : null;
  } catch {
    return null;
  }
}

export function isPersistentSession() {
  return Boolean(localStorage.getItem(USER_STORAGE_KEY));
}

export function setSession(session, { persist } = {}) {
  const shouldPersist = typeof persist === "boolean" ? persist : isPersistentSession();
  localStorage.removeItem(USER_STORAGE_KEY);
  sessionStorage.removeItem(USER_STORAGE_KEY);
  localStorage.removeItem(LAST_ACTIVE_KEY);
  if (session && session.token && session.user) {
    (shouldPersist ? localStorage : sessionStorage).setItem(USER_STORAGE_KEY, JSON.stringify(session));
    if (!shouldPersist) {
      localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
    }
  }
}

export function getActiveUserId() {
  const session = getSession();
  return session ? session.user.id : "default";
}

export async function registerUser(name, email, recoveryEmail, password, { persist = false } = {}) {
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "register",
      name,
      email,
      recovery_email: recoveryEmail || "",
      password,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Registration failed.");
  setSession({ user: data.user, token: data.token }, { persist });
  if (data.data_key) {
    await storeRawE2EEKey(data.data_key, persist);
  } else {
    await deriveAndStoreE2EEKey(password, data.user.email || data.user.username, persist);
  }
  return data.user;
}

export async function loginUser(email, password, { persist = false } = {}) {
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "login", email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Login failed.");
  setSession({ user: data.user, token: data.token }, { persist });
  if (data.data_key) {
    await storeRawE2EEKey(data.data_key, persist);
  } else {
    await deriveAndStoreE2EEKey(password, data.user.email || data.user.username, persist);
  }
  return data.user;
}

export async function verifyUserPassword(password) {
  const session = getSession();
  if (!session || !session.user) throw new Error("Not signed in.");
  const email = session.user.email || session.user.username;
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "login", email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Incorrect password.");
  return true;
}

export async function getRecoveryOptions(email) {
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "get_recovery_options", email }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not look up recovery emails.");
  return data.options || [];
}

export async function requestPasswordOtp(email, target = "primary") {
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "forgot_password", email, target }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not send OTP.");
  return true;
}

export async function verifyPasswordOtp(email, otp) {
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "verify_otp", email, otp }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Invalid or expired OTP.");
  return true;
}

export async function resetPasswordWithOtp(email, otp, newPassword) {
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "reset_password", email, otp, new_password: newPassword }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Password reset failed.");
  setSession({ user: data.user, token: data.token }, { persist: false });
  if (data.data_key) {
    await storeRawE2EEKey(data.data_key, false);
  } else {
    await deriveAndStoreE2EEKey(newPassword, data.user.email || data.user.username, false);
  }
  return data.user;
}

export async function updateUserProfile(name, recoveryEmail, recoveryEmail2) {
  const session = getSession();
  if (!session) throw new Error("Not logged in.");
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({
      action: "update_profile",
      name,
      recovery_email: recoveryEmail || "",
      recovery_email_2: recoveryEmail2 || "",
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to update profile.");
  setSession({ user: data.user, token: data.token });
  return data.user;
}

export async function changeUserPassword(currentPassword, newPassword) {
  const session = getSession();
  if (!session) throw new Error("Not logged in.");
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({
      action: "change_password",
      password: currentPassword,
      new_password: newPassword,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to update password.");
  return true;
}

export async function deactivateUserAccount(password) {
  const session = getSession();
  if (!session) throw new Error("Not logged in.");
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({ action: "deactivate_account", password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to disable account.");
  setSession(null);
  clearE2EEKey();
  return data;
}

export async function deleteUserAccount(password) {
  const session = getSession();
  if (!session) throw new Error("Not logged in.");
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({ action: "delete_account", password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to delete account.");
  setSession(null);
  clearE2EEKey();
  return true;
}

export function logoutUser() {
  setSession(null);
  clearE2EEKey();
}
