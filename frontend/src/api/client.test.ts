import { AxiosError, AxiosHeaders, InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearStoredToken, getStoredToken, setStoredToken } from '../lib/token-storage';
import { apiClient, createApiClient, onUnauthorized } from './client';

describe('API client interceptors', () => {
  afterEach(() => {
    clearStoredToken();
    vi.restoreAllMocks();
  });

  it('throws a clear startup error when VITE_API_BASE_URL is missing or blank', () => {
    expect(() => createApiClient('')).toThrow(/VITE_API_BASE_URL/);
    expect(() => createApiClient('   ')).toThrow(/VITE_API_BASE_URL/);
  });

  it('attaches Authorization Bearer token to protected endpoints but never to login or register', async () => {
    setStoredToken('secret-jwt-token');
    const capturedHeaders: Record<string, string | undefined> = {};

    const client = createApiClient('http://localhost:3000/api');
    client.defaults.adapter = (config: InternalAxiosRequestConfig) => {
      const url = config.url ?? '';
      capturedHeaders[url] = config.headers.get('Authorization')?.toString();
      return Promise.resolve({
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      });
    };

    await client.get('/events');
    await client.post('/auth/login', { email: 'a@b.com', password: 'Password123!' });
    await client.post('/auth/register', { name: 'A', email: 'a@b.com', password: 'Password123!' });

    expect(capturedHeaders['/events']).toBe('Bearer secret-jwt-token');
    expect(capturedHeaders['/auth/login']).toBeUndefined();
    expect(capturedHeaders['/auth/register']).toBeUndefined();
  });

  it('clears token and notifies unauthorized listener once on 401 for non-auth routes without looping', async () => {
    setStoredToken('expired-jwt-token');
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);

    const client = createApiClient('http://localhost:3000/api');
    client.defaults.adapter = (config: InternalAxiosRequestConfig) => {
      const headers = new AxiosHeaders();
      return Promise.reject(
        new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          headers,
          config,
          data: { error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
        }),
      );
    };

    await expect(client.get('/auth/me')).rejects.toBeInstanceOf(AxiosError);
    expect(getStoredToken()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);

    // Second 401 while already logged out should not re-trigger the listener in a loop
    await expect(client.get('/events')).rejects.toBeInstanceOf(AxiosError);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it('does NOT trigger unauthorized logout handler on 401 from login or register', async () => {
    setStoredToken('existing-token');
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);

    const client = createApiClient('http://localhost:3000/api');
    client.defaults.adapter = (config: InternalAxiosRequestConfig) => {
      const headers = new AxiosHeaders();
      return Promise.reject(
        new AxiosError('Invalid credentials', 'ERR_BAD_REQUEST', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          headers,
          config,
          data: { error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } },
        }),
      );
    };

    await expect(client.post('/auth/login', {})).rejects.toBeInstanceOf(AxiosError);
    expect(listener).not.toHaveBeenCalled();
    expect(getStoredToken()).toBe('existing-token');

    unsubscribe();
  });

  it('exposes a lazily initialized singleton apiClient configured from VITE_API_BASE_URL', () => {
    expect(apiClient.defaults.baseURL).toBe('http://localhost:3000/api');
  });
});
