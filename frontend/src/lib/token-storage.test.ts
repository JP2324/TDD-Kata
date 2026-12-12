import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  TOKEN_STORAGE_KEY,
} from './token-storage';

describe('token-storage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('stores, retrieves, and clears the access token under a single key', () => {
    expect(getStoredToken()).toBeNull();

    setStoredToken('jwt-abc-123');
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('jwt-abc-123');
    expect(getStoredToken()).toBe('jwt-abc-123');

    clearStoredToken();
    expect(getStoredToken()).toBeNull();
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('does not throw when localStorage is unavailable or throws SecurityError', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(getStoredToken()).toBeNull();
    expect(() => setStoredToken('jwt-token')).not.toThrow();
    expect(() => clearStoredToken()).not.toThrow();
  });
});
