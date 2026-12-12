import { CalendarCheck, ShieldCheck, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card } from './ui/Card';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

/**
 * Shared responsive split layout for authentication screens:
 * - Desktop: brand value-proposition panel paired with a focused form card
 * - Mobile: clean single-column form card
 */
export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <main className="min-h-[calc(100vh-4rem)] bg-neutral-50">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:px-8">
        <section
          aria-label="Platform highlights"
          className="relative hidden overflow-hidden rounded-2xl bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700 p-10 text-white shadow-[var(--shadow-card-hover)] lg:col-span-6 lg:flex lg:flex-col lg:justify-between"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-accent-500/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-brand-400/20 blur-3xl"
          />

          <div className="relative space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-accent-500 ring-1 ring-white/15">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Live concerts, conferences, sports &amp; theatre
            </span>
            <h2 className="text-3xl font-bold leading-tight tracking-tight text-white">
              Discover live experiences and reserve seats with confidence.
            </h2>
            <p className="text-sm leading-relaxed text-brand-100">
              Real-time seat availability, instant ticket confirmation, and transparent pricing
              locked the moment you book.
            </p>
          </div>

          <ul className="relative mt-10 space-y-4 text-sm text-brand-50">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-accent-500">
                <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-white">Instant seat confirmation</p>
                <p className="text-xs text-brand-100/90">
                  Atomic seat allocation prevents double-booking even on sold-out drops.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-accent-500">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-white">Flexible pre-event cancellations</p>
                <p className="text-xs text-brand-100/90">
                  Manage every booking in one place and release seats any time before start.
                </p>
              </div>
            </li>
          </ul>
        </section>

        <section className="mx-auto w-full max-w-md lg:col-span-6">
          <Card className="p-6 sm:p-8">
            <div className="mb-6 space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-neutral-900">{title}</h1>
              <p className="text-sm text-neutral-600">{subtitle}</p>
            </div>
            {children}
            <div className="mt-6 border-t border-neutral-100 pt-5 text-center text-sm text-neutral-600">
              {footer}
            </div>
          </Card>
        </section>
      </div>
    </main>
  );
}
