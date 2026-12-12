import { LogOut, Menu, Ticket, User as UserIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Button } from './ui/Button';

function navLinkClasses(isActive: boolean): string {
  return [
    'rounded-md px-3 py-2 text-sm font-medium transition-colors',
    isActive
      ? 'bg-brand-50 text-brand-700'
      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900',
  ].join(' ');
}

export function Navbar() {
  const { status, user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen]);

  const isAuthenticated = status === 'authenticated' && user !== null;
  const isAdmin = isAuthenticated && user.role === 'admin';

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    showToast('Logged out', 'info');
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200/80 bg-white/95 backdrop-blur">
      <nav
        aria-label="Primary"
        className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8"
      >
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-neutral-900"
          onClick={() => setMobileOpen(false)}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <Ticket className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>EventHub</span>
        </Link>

        {/* Desktop navigation */}
        <div className="hidden items-center gap-1 md:flex">
          {isAuthenticated ? (
            <>
              <NavLink to="/" end className={({ isActive }) => navLinkClasses(isActive)}>
                Events
              </NavLink>
              <NavLink to="/my-bookings" className={({ isActive }) => navLinkClasses(isActive)}>
                My Bookings
              </NavLink>
              {isAdmin && (
                <NavLink to="/admin/events" className={({ isActive }) => navLinkClasses(isActive)}>
                  Admin
                </NavLink>
              )}
            </>
          ) : null}
        </div>

        <div className="hidden items-center gap-3 md:flex">
          {isAuthenticated ? (
            <>
              <div className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-sm text-neutral-700">
                <UserIcon className="h-4 w-4 text-brand-600" aria-hidden="true" />
                <span className="max-w-[160px] truncate font-medium">{user.name}</span>
              </div>
              <Button variant="ghost" size="sm" onClick={handleLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Log out
              </Button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-[var(--radius-control)] px-3.5 py-2 text-sm font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="rounded-[var(--radius-control)] bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
              >
                Register
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          aria-controls="mobile-navigation"
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg p-2 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 md:hidden"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </nav>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div
          id="mobile-navigation"
          className="border-t border-neutral-200 bg-white px-4 pb-4 pt-3 md:hidden"
        >
          {isAuthenticated ? (
            <div className="flex flex-col gap-1.5">
              <div className="mb-1 flex items-center gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-sm font-medium text-neutral-700">
                <UserIcon className="h-4 w-4 text-brand-600" aria-hidden="true" />
                <span className="truncate">{user.name}</span>
              </div>
              <NavLink
                to="/"
                end
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => navLinkClasses(isActive)}
              >
                Events
              </NavLink>
              <NavLink
                to="/my-bookings"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => navLinkClasses(isActive)}
              >
                My Bookings
              </NavLink>
              {isAdmin && (
                <NavLink
                  to="/admin/events"
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) => navLinkClasses(isActive)}
                >
                  Admin
                </NavLink>
              )}
              <div className="mt-2 border-t border-neutral-100 pt-2">
                <Button variant="secondary" size="sm" fullWidth onClick={handleLogout}>
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Log out
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="rounded-[var(--radius-control)] border border-neutral-300 px-4 py-2 text-center text-sm font-semibold text-neutral-800 hover:bg-neutral-50"
              >
                Log in
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className="rounded-[var(--radius-control)] bg-brand-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-brand-700"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
