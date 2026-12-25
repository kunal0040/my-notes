const encoder = new TextEncoder();
const decoder = new TextDecoder();
const E2EE_STORAGE_KEY = "notepad_e2ee_jwk";

/**
 * Computes lowercase SHA-256 hex digest of a string using Web Crypto API.
 */
export async function sha256Hex(text) {
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(hashBuffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Hash a PIN with PBKDF2-SHA256 (100,000 iterations) for strong local verification.
 */
export async function hashPin(pin) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode("my-notes-pin-pbkdf2-v1"),
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  const hex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
  return `pbkdf2:v1:${hex}`;
}

export async function verifyPin(pin, storedHash) {
  if (!storedHash) return false;
  if (storedHash.startsWith("pbkdf2:v1:")) {
    return (await hashPin(pin)) === storedHash;
  }
  return (await sha256Hex(`notepad-pin-v1:${pin}`)) === storedHash;
}

function getKeyStorage(persist) {
  return persist ? localStorage : sessionStorage;
}

/**
 * Derive an AES-256-GCM key from passphrase/password + saltLabel and persist JWK for the active session.
 */
export async function deriveAndStoreE2EEKey(secret, saltLabel, persist = true) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: encoder.encode(`notepad-e2ee-v1:${saltLabel}`),
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
  const jwk = await crypto.subtle.exportKey("jwk", aesKey);
  clearE2EEKey();
  getKeyStorage(persist).setItem(E2EE_STORAGE_KEY, JSON.stringify(jwk));
  return aesKey;
}

export function clearE2EEKey() {
  localStorage.removeItem(E2EE_STORAGE_KEY);
  sessionStorage.removeItem(E2EE_STORAGE_KEY);
}

/**
 * Import a 256-bit base64 raw AES-GCM key returned by /api/auth and store JWK for the active session.
 */
export async function storeRawE2EEKey(base64Key, persist = true) {
  const bytes = base64ToBytes(base64Key);
  const aesKey = await crypto.subtle.importKey(
    "raw",
    bytes,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
  const jwk = await crypto.subtle.exportKey("jwk", aesKey);
  clearE2EEKey();
  getKeyStorage(persist).setItem(E2EE_STORAGE_KEY, JSON.stringify(jwk));
  return aesKey;
}

export async function getE2EEKey() {
  const raw = sessionStorage.getItem(E2EE_STORAGE_KEY) || localStorage.getItem(E2EE_STORAGE_KEY);
  if (!raw) return null;
  try {
    const jwk = JSON.parse(raw);
    return await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  } catch {
    return null;
  }
}

function bytesToBase64(bytes) {
  const chunks = [];
  const CHUNK_SIZE = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK_SIZE)));
  }
  return btoa(chunks.join(""));
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function encryptString(plaintext, aesKey) {
  if (!aesKey || typeof plaintext !== "string" || plaintext === "") return plaintext;
  if (plaintext.startsWith("enc:v1:")) return plaintext;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aesKey,
    encoder.encode(plaintext)
  );
  return `enc:v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptString(value, aesKey) {
  if (!aesKey || typeof value !== "string" || !value.startsWith("enc:v1:")) return value;
  const parts = value.split(":");
  if (parts.length !== 4) return value;
  try {
    const iv = base64ToBytes(parts[2]);
    const cipherBytes = base64ToBytes(parts[3]);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      aesKey,
      cipherBytes
    );
    return decoder.decode(plainBuf);
  } catch {
    return "[Encrypted — sign in with the original password/key to decrypt]";
  }
}

export async function encryptBytes(bytes, aesKey) {
  if (!aesKey || !(bytes instanceof Uint8Array)) throw new Error("Missing key or bytes.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, bytes);
  return `enc:b1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptBytes(value, aesKey) {
  if (!aesKey || typeof value !== "string" || !value.startsWith("enc:b1:")) return null;
  const parts = value.split(":");
  if (parts.length !== 4) return null;
  try {
    const iv = base64ToBytes(parts[2]);
    const cipherBytes = base64ToBytes(parts[3]);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, cipherBytes);
    return new Uint8Array(plainBuf);
  } catch {
    return null;
  }
}
