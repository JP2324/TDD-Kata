import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth.api';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { clearStoredToken } from '../lib/token-storage';
import type { AuthResponse } from '../types';
import { LoginPage } from './LoginPage';

vi.mock('../api/auth.api', () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

const mockedAuthApi = vi.mocked(authApi);

function renderLogin(initialEntry: string | { pathname: string; state?: unknown } = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div>Events Dashboard</div>} />
            <Route path="/my-bookings" element={<div>My Bookings Target</div>} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('LoginPage', () => {
  afterEach(() => {
    vi.clearAllMocks();
    clearStoredToken();
  });

  it('shows accessible client-side validation linked with aria-describedby on blur and submit', async () => {
    const user = userEvent.setup();
    renderLogin();

    const emailInput = screen.getByLabelText(/email/i);
    await user.type(emailInput, 'not-an-email');
    await user.tab();

    const describedBy = emailInput.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const errorNode = document.getElementById(describedBy!);
    expect(errorNode).toHaveTextContent(/valid email/i);
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
  });

  it('toggles password visibility with an accessible button and aria-pressed', async () => {
    const user = userEvent.setup();
    renderLogin();

    const passwordInput = screen.getByLabelText(/^password$/i);
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleBtn = screen.getByRole('button', { name: /show password/i });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /hide password/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('submits email + password (no role), disables submit to prevent double-submit, and navigates to state.from', async () => {
    let resolveLogin!: (val: AuthResponse) => void;
    mockedAuthApi.login.mockImplementation(
      () =>
        new Promise<AuthResponse>((resolve) => {
          resolveLogin = resolve;
        }),
    );

    const user = userEvent.setup();
    renderLogin({ pathname: '/login', state: { from: { pathname: '/my-bookings' } } });

    await user.type(screen.getByLabelText(/email/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123!');

    const submitBtn = screen.getByRole('button', { name: /sign in/i });
    await user.click(submitBtn);
    expect(submitBtn).toBeDisabled();

    // Clicking again while in flight must not trigger a second call
    await user.click(submitBtn);
    expect(mockedAuthApi.login).toHaveBeenCalledTimes(1);
    const sentPayload = mockedAuthApi.login.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(sentPayload).toEqual({ email: 'jane@example.com', password: 'Password123!' });
    expect(sentPayload).not.toHaveProperty('role');

    resolveLogin({
      user: { id: 'u1', name: 'Jane', email: 'jane@example.com', role: 'user' },
      accessToken: 'jwt-123',
    });

    await waitFor(() => {
      expect(screen.getByText('My Bookings Target')).toBeInTheDocument();
    });
  });

  it('shows 401 generic error in a role="alert" region without clearing the email field', async () => {
    const headers = new AxiosHeaders();
    mockedAuthApi.login.mockRejectedValue(
      new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', { headers }, undefined, {
        status: 401,
        statusText: 'Unauthorized',
        headers,
        config: { headers },
        data: { error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } },
      }),
    );

    const user = userEvent.setup();
    renderLogin();

    const emailInput = screen.getByLabelText(/email/i);
    await user.type(emailInput, 'jane@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'WrongPass123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid email or password');
    expect(emailInput).toHaveValue('jane@example.com');
  });

  it('shows a friendly message on network error', async () => {
    const headers = new AxiosHeaders();
    mockedAuthApi.login.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK', { headers }));

    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText(/email/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/unable to reach|connection/i);
  });
});
