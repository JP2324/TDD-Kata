import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth.api';
import { clearStoredToken, getStoredToken, setStoredToken } from '../lib/token-storage';
import type { User } from '../types';
import { AuthProvider, useAuth } from './AuthContext';

const unauthorizedCallbacks: Array<() => void> = [];

vi.mock('../api/client', () => ({
  apiClient: {},
  onUnauthorized: (cb: () => void) => {
    unauthorizedCallbacks.push(cb);
    return () => {
      const idx = unauthorizedCallbacks.indexOf(cb);
      if (idx >= 0) unauthorizedCallbacks.splice(idx, 1);
    };
  },
}));

vi.mock('../api/auth.api', () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

const mockedAuthApi = vi.mocked(authApi);

const sampleUser: User = {
  id: 'u-1',
  name: 'Alice Example',
  email: 'alice@example.com',
  role: 'user',
};

function TestConsumer() {
  const { status, user, error, login, register, logout, retry } = useAuth();
  return (
    <div>
      <p data-testid="status">{status}</p>
      <p data-testid="user">{user ? `${user.name} (${user.role})` : 'none'}</p>
      <p data-testid="error">{error ?? 'no-error'}</p>
      <button type="button" onClick={() => void login('alice@example.com', 'Password123!')}>
        Do Login
      </button>
      <button
        type="button"
        onClick={() => void register('Alice', 'alice@example.com', 'Password123!')}
      >
        Do Register
      </button>
      <button type="button" onClick={logout}>
        Do Logout
      </button>
      <button type="button" onClick={() => void retry()}>
        Do Retry
      </button>
    </div>
  );
}

describe('AuthContext', () => {
  afterEach(() => {
    vi.clearAllMocks();
    clearStoredToken();
    unauthorizedCallbacks.length = 0;
  });

  it('transitions directly to unauthenticated without calling /auth/me when no token exists', async () => {
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    });
    expect(mockedAuthApi.me).not.toHaveBeenCalled();
  });

  it('calls GET /auth/me when a token exists and transitions from loading to authenticated', async () => {
    setStoredToken('valid-token');
    let resolveMe!: (u: User) => void;
    mockedAuthApi.me.mockImplementation(
      () =>
        new Promise<User>((resolve) => {
          resolveMe = resolve;
        }),
    );

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>,
    );

    expect(screen.getByTestId('status')).toHaveTextContent('loading');

    resolveMe(sampleUser);
    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    });
    expect(screen.getByTestId('user')).toHaveTextContent('Alice Example (user)');
  });

  it('clears token and becomes unauthenticated if /auth/me fails with 401', async () => {
    setStoredToken('expired-token');
    const headers = new AxiosHeaders();
    mockedAuthApi.me.mockRejectedValue(
      new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', { headers }, undefined, {
        status: 401,
        statusText: 'Unauthorized',
        headers,
        config: { headers },
        data: { error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
      }),
    );

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    });
    expect(getStoredToken()).toBeNull();
  });

  it('keeps the token on network error during /auth/me and recovers when retry() succeeds', async () => {
    setStoredToken('good-token');
    const headers = new AxiosHeaders();
    mockedAuthApi.me
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK', { headers }))
      .mockResolvedValueOnce(sampleUser);

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('error');
    });
    expect(getStoredToken()).toBe('good-token');
    expect(screen.getByTestId('error')).not.toHaveTextContent('no-error');

    await user.click(screen.getByRole('button', { name: 'Do Retry' }));
    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    });
    expect(screen.getByTestId('user')).toHaveTextContent('Alice Example (user)');
  });

  it('supports login, register, logout, and unauthorized listener logout', async () => {
    mockedAuthApi.login.mockResolvedValue({ user: sampleUser, accessToken: 'login-jwt' });
    mockedAuthApi.register.mockResolvedValue({
      user: { ...sampleUser, name: 'Registered Alice' },
      accessToken: 'register-jwt',
    });

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));

    await user.click(screen.getByRole('button', { name: 'Do Login' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(getStoredToken()).toBe('login-jwt');

    await user.click(screen.getByRole('button', { name: 'Do Logout' }));
    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    expect(getStoredToken()).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Do Register' }));
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('Registered Alice'));
    expect(getStoredToken()).toBe('register-jwt');

    // Trigger registered unauthorized listener
    unauthorizedCallbacks.forEach((cb) => cb());
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(getStoredToken()).toBeNull();
  });

  it('throws a clear error when useAuth is called outside AuthProvider', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<TestConsumer />)).toThrow(/useAuth must be used within an AuthProvider/i);
    consoleErrorSpy.mockRestore();
  });
});
