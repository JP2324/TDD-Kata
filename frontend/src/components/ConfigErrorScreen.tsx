import { AlertTriangle } from 'lucide-react';
import { Card } from './ui/Card';

export interface ConfigErrorScreenProps {
  variableName: string;
}

/**
 * Friendly fallback rendered when a required Vite environment variable is missing,
 * replacing an unhandled module-load crash (blank white page).
 */
export function ConfigErrorScreen({ variableName }: ConfigErrorScreenProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 py-12 text-neutral-900">
      <Card className="w-full max-w-lg p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger-50 text-danger-600">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Configuration error
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              The application could not start because a required environment variable is missing.
            </p>
          </div>
        </div>

        <div
          role="alert"
          className="mt-5 space-y-2 rounded-[var(--radius-control)] border border-danger-600/25 bg-danger-50/70 px-4 py-3 text-sm text-danger-700"
        >
          <p className="font-semibold">
            Missing variable: <code className="font-mono">{variableName}</code>
          </p>
          <p>
            Create <code className="font-mono">frontend/.env</code> from{' '}
            <code className="font-mono">frontend/.env.example</code>, set{' '}
            <code className="font-mono">{variableName}</code>, and restart the dev server.
          </p>
        </div>
      </Card>
    </main>
  );
}
