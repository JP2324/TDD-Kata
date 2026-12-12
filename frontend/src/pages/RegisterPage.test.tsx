import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth.api';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { clearStoredToken } from '../lib/token-storage';
import { RegisterPage } from './RegisterPage';

vi.mock('../api/auth.api', () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

const mockedAuthApi = vi.mocked(authApi);

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/" element={<div>Events Home</div>} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('RegisterPage', () => {
  afterEach(() => {
    vi.clearAllMocks();
    clearStoredToken();
  });

  it('shows password mismatch error and blocks submission when confirm password differs', async () => {
    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText(/full name/i), 'Jane Doe');
    await user.type(screen.getByLabelText(/email/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPass123!');
    await user.type(screen.getByLabelText(/confirm password/i), 'DifferentPass123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(mockedAuthApi.register).not.toHaveBeenCalled();
  });

  it('registers user without sending confirmPassword or role and navigates to "/"', async () => {
    mockedAuthApi.register.mockResolvedValue({
      user: { id: 'u1', name: 'Jane Doe', email: 'jane@example.com', role: 'user' },
      accessToken: 'reg-jwt',
    });

    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText(/full name/i), 'Jane Doe');
    await user.type(screen.getByLabelText(/email/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPass123!');
    await user.type(screen.getByLabelText(/confirm password/i), 'StrongPass123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByText('Events Home')).toBeInTheDocument();
    });

    expect(mockedAuthApi.register).toHaveBeenCalledTimes(1);
    const payload = mockedAuthApi.register.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(payload).toEqual({
      name: 'Jane Doe',
      email: 'jane@example.com',
      password: 'StrongPass123!',
    });
    expect(payload).not.toHaveProperty('confirmPassword');
    expect(payload).not.toHaveProperty('role');
  });

  it('attaches 409 conflict message directly to the email field', async () => {
    const headers = new AxiosHeaders();
    mockedAuthApi.register.mockRejectedValue(
      new AxiosError('Conflict', 'ERR_BAD_REQUEST', { headers }, undefined, {
        status: 409,
        statusText: 'Conflict',
        headers,
        config: { headers },
        data: {
          error: {
            code: 'CONFLICT',
            message: 'An account with this email already exists',
          },
        },
      }),
    );

    const user = userEvent.setup();
    renderRegister();

    const emailInput = screen.getByLabelText(/email/i);
    await user.type(screen.getByLabelText(/full name/i), 'Jane Doe');
    await user.type(emailInput, 'taken@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPass123!');
    await user.type(screen.getByLabelText(/confirm password/i), 'StrongPass123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    });
    const describedBy = emailInput.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent(
      'An account with this email already exists',
    );
  });

  it('displays 400 validation details returned by the server', async () => {
    const headers = new AxiosHeaders();
    mockedAuthApi.register.mockRejectedValue(
      new AxiosError('Bad Request', 'ERR_BAD_REQUEST', { headers }, undefined, {
        status: 400,
        statusText: 'Bad Request',
        headers,
        config: { headers },
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Validation failed',
            details: ['email must be an email', 'password is too weak'],
          },
        },
      }),
    );

    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText(/full name/i), 'Jane Doe');
    await user.type(screen.getByLabelText(/email/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPass123!');
    await user.type(screen.getByLabelText(/confirm password/i), 'StrongPass123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText('email must be an email')).toBeInTheDocument();
    expect(screen.getByText('password is too weak')).toBeInTheDocument();
  });
});
