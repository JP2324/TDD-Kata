import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContextValue } from '../context/AuthContext';
import { useAuth } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { Navbar } from './Navbar';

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

function renderNavbar(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <ToastProvider>
        <Navbar />
        <Routes>
          <Route path="/" element={<div>Home</div>} />
          <Route path="/login" element={<div>Login Destination</div>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Navbar', () => {
  it('shows Login and Register links when logged out', () => {
    mockedUseAuth.mockReturnValue(makeAuthState({ status: 'unauthenticated' }));
    renderNavbar();

    expect(screen.getByRole('link', { name: /log in/i })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: /register/i })).toHaveAttribute('href', '/register');
    expect(screen.queryByRole('link', { name: /my bookings/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /admin/i })).not.toBeInTheDocument();
  });

  it('shows user name, Events, My Bookings, and Logout (but NOT Admin) for regular users and logs out to /login', async () => {
    const logoutSpy = vi.fn();
    mockedUseAuth.mockReturnValue(
      makeAuthState({
        status: 'authenticated',
        user: { id: 'u1', name: 'Alice Smith', email: 'alice@example.com', role: 'user' },
        logout: logoutSpy,
      }),
    );

    const user = userEvent.setup();
    renderNavbar('/');

    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^events$/i })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: /my bookings/i })).toHaveAttribute(
      'href',
      '/my-bookings',
    );
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /log out/i }));
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Login Destination')).toBeInTheDocument();
  });

  it('shows the Admin link for admin users and toggles mobile menu with aria-expanded', async () => {
    mockedUseAuth.mockReturnValue(
      makeAuthState({
        status: 'authenticated',
        user: { id: 'a1', name: 'Site Admin', email: 'admin@example.com', role: 'admin' },
      }),
    );

    const user = userEvent.setup();
    renderNavbar('/');

    expect(screen.getByRole('link', { name: /^admin$/i })).toHaveAttribute('href', '/admin/events');

    const menuBtn = screen.getByRole('button', { name: /toggle navigation menu/i });
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');

    await user.click(menuBtn);
    expect(menuBtn).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{Escape}');
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    expect(menuBtn).toHaveFocus();
  });
});
