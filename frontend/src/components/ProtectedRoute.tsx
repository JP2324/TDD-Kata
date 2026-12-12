import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Spinner } from './ui/Spinner';

export function ProtectedRoute({ children }: { children?: ReactNode }) {
  const { status, error, retry, logout } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6">
        <Spinner size="lg" label="Restoring your session" />
        <p className="text-sm font-medium text-neutral-600">Restoring your session…</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Card className="w-full max-w-md p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-warning-50 text-warning-700">
            <WifiOff className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-neutral-900">Connection problem</h1>
            <p className="text-sm text-neutral-600" role="alert">
              {error ?? 'Could not verify your session right now.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={() => void retry()}>Try again</Button>
            <Button variant="secondary" onClick={logout}>
              Sign out
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
