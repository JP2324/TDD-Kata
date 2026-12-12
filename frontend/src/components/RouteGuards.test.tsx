import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContextValue } from '../context/AuthContext';
import { useAuth } from '../context/AuthContext';
import { AdminRoute } from './AdminRoute';
import { GuestRoute } from './GuestRoute';
import { ProtectedRoute } from './ProtectedRoute';

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

const mockedUseAuth = vi.mocked(useAuth);

function makeAuthState(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: 'unauthenticated',
    user: null,
    error: null,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    retry: vi.fn(),
    ...overrides,
  };
}

function LoginLocationSpy() {
  const location = useLocation();
  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname ?? 'none';
  return (
    <div>
      <h1>Login Page</h1>
      <p data-testid="from-path">{from}</p>
    </div>
  );
}

describe('Route Guards', () => {
  describe('ProtectedRoute', () => {
    it('shows a loading indicator while auth status is loading', () => {
      mockedUseAuth.mockReturnValue(makeAuthState({ status: 'loading' }));

      render(
        <MemoryRouter initialEntries={['/my-bookings']}>
          <Routes>
            <Route
              path="/my-bookings"
              element={
                <ProtectedRoute>
                  <div>Secret Bookings</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(screen.queryByText('Secret Bookings')).not.toBeInTheDocument();
    });

    it('redirects unauthenticated users to /login and preserves intended location in state.from', () => {
      mockedUseAuth.mockReturnValue(makeAuthState({ status: 'unauthenticated' }));

      render(
        <MemoryRouter initialEntries={['/my-bookings']}>
          <Routes>
            <Route path="/login" element={<LoginLocationSpy />} />
            <Route
              path="/my-bookings"
              element={
                <ProtectedRoute>
                  <div>Secret Bookings</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByText('Login Page')).toBeInTheDocument();
      expect(screen.getByTestId('from-path')).toHaveTextContent('/my-bookings');
    });

    it('renders children when authenticated', () => {
      mockedUseAuth.mockReturnValue(
        makeAuthState({
          status: 'authenticated',
          user: { id: 'u1', name: 'Jane', email: 'jane@example.com', role: 'user' },
        }),
      );

      render(
        <MemoryRouter initialEntries={['/my-bookings']}>
          <Routes>
            <Route
              path="/my-bookings"
              element={
                <ProtectedRoute>
                  <div>Secret Bookings</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByText('Secret Bookings')).toBeInTheDocument();
    });

    it('renders connection error screen with retry and sign-out actions when status is error', async () => {
      const retrySpy = vi.fn();
      const logoutSpy = vi.fn();
      mockedUseAuth.mockReturnValue(
        makeAuthState({
          status: 'error',
          error: 'Could not reach server',
          retry: retrySpy,
          logout: logoutSpy,
        }),
      );

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={['/my-bookings']}>
          <Routes>
            <Route
              path="/my-bookings"
              element={
                <ProtectedRoute>
                  <div>Secret Bookings</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByRole('alert')).toHaveTextContent('Could not reach server');
      await user.click(screen.getByRole('button', { name: /try again/i }));
      expect(retrySpy).toHaveBeenCalledTimes(1);

      await user.click(screen.getByRole('button', { name: /sign out/i }));
      expect(logoutSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('AdminRoute', () => {
    it('shows a loading spinner while auth status is loading', () => {
      mockedUseAuth.mockReturnValue(makeAuthState({ status: 'loading' }));

      render(
        <MemoryRouter initialEntries={['/admin/events']}>
          <Routes>
            <Route
              path="/admin/events"
              element={
                <AdminRoute>
                  <div>Admin Console</div>
                </AdminRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(screen.queryByText('Admin Console')).not.toBeInTheDocument();
    });
    it('redirects unauthenticated users to /login', () => {
      mockedUseAuth.mockReturnValue(makeAuthState({ status: 'unauthenticated' }));

      render(
        <MemoryRouter initialEntries={['/admin/events']}>
          <Routes>
            <Route path="/login" element={<LoginLocationSpy />} />
            <Route
              path="/admin/events"
              element={
                <AdminRoute>
                  <div>Admin Console</div>
                </AdminRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByText('Login Page')).toBeInTheDocument();
      expect(screen.getByTestId('from-path')).toHaveTextContent('/admin/events');
    });

    it('renders a styled 403 Access denied page with a link home for non-admin users', () => {
      mockedUseAuth.mockReturnValue(
        makeAuthState({
          status: 'authenticated',
          user: { id: 'u1', name: 'Regular User', email: 'user@example.com', role: 'user' },
        }),
      );

      render(
        <MemoryRouter initialEntries={['/admin/events']}>
          <Routes>
            <Route
              path="/admin/events"
              element={
                <AdminRoute>
                  <div>Admin Console</div>
                </AdminRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByText(/403/)).toBeInTheDocument();
      expect(screen.getByText(/Access denied/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /back.*home|events/i })).toHaveAttribute('href', '/');
      expect(screen.queryByText('Admin Console')).not.toBeInTheDocument();
    });

    it('renders children for admin users', () => {
      mockedUseAuth.mockReturnValue(
        makeAuthState({
          status: 'authenticated',
          user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
        }),
      );

      render(
        <MemoryRouter initialEntries={['/admin/events']}>
          <Routes>
            <Route
              path="/admin/events"
              element={
                <AdminRoute>
                  <div>Admin Console</div>
                </AdminRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByText('Admin Console')).toBeInTheDocument();
    });
  });

  describe('GuestRoute', () => {
    it('shows a loading indicator while auth status is loading', () => {
      mockedUseAuth.mockReturnValue(makeAuthState({ status: 'loading' }));

      render(
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route
              path="/login"
              element={
                <GuestRoute>
                  <div>Login Form</div>
                </GuestRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(screen.queryByText('Login Form')).not.toBeInTheDocument();
    });
    it('redirects authenticated users away from /login to "/"', () => {
      mockedUseAuth.mockReturnValue(
        makeAuthState({
          status: 'authenticated',
          user: { id: 'u1', name: 'Jane', email: 'jane@example.com', role: 'user' },
        }),
      );

      render(
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/" element={<div>Events Home</div>} />
            <Route
              path="/login"
              element={
                <GuestRoute>
                  <div>Login Form</div>
                </GuestRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByText('Events Home')).toBeInTheDocument();
      expect(screen.queryByText('Login Form')).not.toBeInTheDocument();
    });

    it('renders guest content for unauthenticated users', () => {
      mockedUseAuth.mockReturnValue(makeAuthState({ status: 'unauthenticated' }));

      render(
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route
              path="/login"
              element={
                <GuestRoute>
                  <div>Login Form</div>
                </GuestRoute>
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.getByText('Login Form')).toBeInTheDocument();
    });
  });
});
