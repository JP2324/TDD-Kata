import { CalendarDays } from 'lucide-react';
import { Card } from '../components/ui/Card';

// Placeholder route shell — full events dashboard and booking modal will be implemented in Phase 8.
export function EventsPlaceholderPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Upcoming Events</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Browse and reserve tickets for upcoming concerts, conferences, sports, and theatre.
        </p>
      </div>
      <Card className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
          <CalendarDays className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-neutral-900">Events catalog ready</h2>
        <p className="mt-1 max-w-md text-sm text-neutral-600">
          Your session is active. Event discovery, filtering, and instant booking will appear here.
        </p>
      </Card>
    </main>
  );
}
