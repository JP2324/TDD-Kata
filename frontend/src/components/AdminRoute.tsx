import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Card } from './ui/Card';
import { Spinner } from './ui/Spinner';

export function AdminRoute({ children }: { children?: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6">
        <Spinner size="lg" label="Checking permissions" />
        <p className="text-sm font-medium text-neutral-600">Checking permissions…</p>
      </div>
    );
  }

  if (status !== 'authenticated' || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user.role !== 'admin') {
    return (
      <main className="flex min-h-[65vh] items-center justify-center p-6">
        <Card className="w-full max-w-md p-8 text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-danger-50 text-danger-600">
            <ShieldAlert className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-danger-600">Error 403</p>
            <h1 className="text-2xl font-bold text-neutral-900">Access denied</h1>
            <p className="text-sm text-neutral-600">
              This area is reserved for event administrators. If you believe this is a mistake,
              contact your team admin.
            </p>
          </div>
          <div>
            <Link
              to="/"
              className="inline-flex items-center justify-center rounded-[var(--radius-control)] bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 transition-colors"
            >
              Back to home
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
