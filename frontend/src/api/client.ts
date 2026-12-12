import axios, { type AxiosInstance, isAxiosError } from 'axios';
import { clearStoredToken, getStoredToken } from '../lib/token-storage';

type UnauthorizedListener = () => void;

const unauthorizedListeners = new Set<UnauthorizedListener>();

/**
 * Registers a listener notified when a non-auth API call receives HTTP 401
 * while a session token is stored. Returns an unsubscribe cleanup callback.
 */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function isPublicAuthPath(url?: string): boolean {
  if (!url) {
    return false;
  }
  const normalized = url.split('?')[0].replace(/^\/+/, '');
  return normalized === 'auth/login' || normalized === 'auth/register';
}

/**
 * Returns the trimmed API base URL from Vite env (empty string if unset).
 */
export function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL ?? '').trim();
}

/**
 * Creates a configured Axios instance with Bearer token injection and
 * single-shot 401 session invalidation. Fails fast when `VITE_API_BASE_URL` is absent.
 */
export function createApiClient(rawBaseUrl?: string): AxiosInstance {
  const baseURL = (rawBaseUrl ?? getApiBaseUrl()).trim();
  if (!baseURL) {
    throw new Error(
      'Missing required environment variable: VITE_API_BASE_URL. Create frontend/.env from frontend/.env.example.',
    );
  }

  const client = axios.create({
    baseURL,
    timeout: 15_000,
    headers: {
      'Content-Type': 'application/json',
    },
  });

  client.interceptors.request.use((config) => {
    if (!isPublicAuthPath(config.url)) {
      const token = getStoredToken();
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`);
      }
    }
    return config;
  });

  client.interceptors.response.use(
    (response) => response,
    (error: unknown) => {
      if (
        isAxiosError(error) &&
        error.response?.status === 401 &&
        !isPublicAuthPath(error.config?.url)
      ) {
        // Only clear & notify when a token was present to avoid infinite 401 loops.
        const hadToken = Boolean(getStoredToken());
        if (hadToken) {
          clearStoredToken();
          unauthorizedListeners.forEach((listener) => listener());
        }
      }
      return Promise.reject(error);
    },
  );

  return client;
}

let cachedClient: AxiosInstance | null = null;

function getDefaultClient(): AxiosInstance {
  if (!cachedClient) {
    cachedClient = createApiClient();
  }
  return cachedClient;
}

/**
 * Lazily initialized singleton client so importing API modules never crashes
 * before React can mount the missing-configuration fallback screen.
 */
export const apiClient: AxiosInstance = new Proxy({} as AxiosInstance, {
  get(_target, prop, receiver) {
    const instance = getDefaultClient();
    const value: unknown = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});
