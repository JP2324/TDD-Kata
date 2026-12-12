import { SlidersHorizontal } from 'lucide-react';
import { Card } from '../components/ui/Card';

// Placeholder route shell — full Admin event management workspace will be implemented in Phase 9.
export function AdminEventsPlaceholderPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Event Administration</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Create events, adjust capacities, and maintain event details.
        </p>
      </div>
      <Card className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
          <SlidersHorizontal className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-neutral-900">Admin workspace</h2>
        <p className="mt-1 max-w-md text-sm text-neutral-600">
          Event creation, editing, deletion, and seat allocation tools will appear here.
        </p>
      </Card>
    </main>
  );
}
