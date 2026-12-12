export const TOKEN_STORAGE_KEY = 'eventhub_access_token';

/**
 * Persists the JWT in `localStorage` so sessions survive page reloads.
 *
 * Security trade-off: `localStorage` is readable by any JavaScript running on the
 * origin (XSS risk). In production hardening, moving to an `HttpOnly; Secure; SameSite`
 * cookie removes script access to the token. To mitigate XSS here, the app never uses
 * `dangerouslySetInnerHTML`, relies on React escaping, and never logs tokens.
 */
export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Storage unavailable (private mode / quota exceeded); fail silently.
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Storage unavailable; fail silently.
  }
}
