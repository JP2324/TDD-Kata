import { afterEach, describe, expect, it, vi } from 'vitest';
import { authApi } from './auth.api';
import { apiClient } from './client';

vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const mockedGet = vi.mocked(apiClient.get);
const mockedPost = vi.mocked(apiClient.post);

describe('authApi', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('calls POST /auth/register with name, email, and password (never role)', async () => {
    const authRes = {
      user: { id: 'u1', name: 'Jane', email: 'jane@example.com', role: 'user' as const },
      accessToken: 'jwt-reg',
    };
    mockedPost.mockResolvedValue({ data: authRes });

    const payload = { name: 'Jane', email: 'jane@example.com', password: 'Password123!' };
    const result = await authApi.register(payload);

    expect(mockedPost).toHaveBeenCalledWith('/auth/register', payload);
    expect(mockedPost.mock.calls[0][1]).not.toHaveProperty('role');
    expect(result).toEqual(authRes);
  });

  it('calls POST /auth/login with email and password', async () => {
    const authRes = {
      user: { id: 'u1', name: 'Jane', email: 'jane@example.com', role: 'user' as const },
      accessToken: 'jwt-login',
    };
    mockedPost.mockResolvedValue({ data: authRes });

    const payload = { email: 'jane@example.com', password: 'Password123!' };
    const result = await authApi.login(payload);

    expect(mockedPost).toHaveBeenCalledWith('/auth/login', payload);
    expect(result).toEqual(authRes);
  });

  it('calls GET /auth/me and returns the user profile', async () => {
    const user = { id: 'u1', name: 'Jane', email: 'jane@example.com', role: 'admin' as const };
    mockedGet.mockResolvedValue({ data: user });

    const result = await authApi.me();

    expect(mockedGet).toHaveBeenCalledWith('/auth/me');
    expect(result).toEqual(user);
  });
});
