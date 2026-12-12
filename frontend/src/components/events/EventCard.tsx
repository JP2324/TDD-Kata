import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Ticket,
  Users,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  formatEventDate,
  formatPrice,
  isEventStarted,
} from '../../lib/formatters';
import type { EventCategory, EventItem } from '../../types';
import { Badge, type BadgeVariant } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export interface EventCardProps {
  event: EventItem;
  onBook: (event: EventItem) => void;
}

const CATEGORY_BADGE_VARIANT: Record<EventCategory, BadgeVariant> = {
  concert: 'brand',
  conference: 'neutral',
  sports: 'success',
  theatre: 'accent',
};

const CATEGORY_ACCENT_BAR: Record<EventCategory, string> = {
  concert: 'from-brand-600 to-brand-400',
  conference: 'from-neutral-700 to-neutral-500',
  sports: 'from-success-600 to-emerald-400',
  theatre: 'from-accent-600 to-accent-400',
};

export function EventCard({ event, onBook }: EventCardProps) {
  const started = isEventStarted(event.dateTime);
  const soldOut = !started && event.seatsAvailable === 0;
  const lowSeats = !started && event.seatsAvailable > 0 && event.seatsAvailable <= 5;
  const disabled = started || soldOut;

  return (
    <Card className="group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-lg">
      <div
        aria-hidden="true"
        className={`h-1.5 w-full bg-gradient-to-r ${CATEGORY_ACCENT_BAR[event.category]}`}
      />

      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge variant={CATEGORY_BADGE_VARIANT[event.category]}>
              {CATEGORY_LABELS[event.category]}
            </Badge>
            <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[11px] font-medium text-neutral-600">
              {event.eventCode}
            </span>
          </div>

          {started ? (
            <Badge variant="neutral">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Started
            </Badge>
          ) : soldOut ? (
            <Badge variant="danger">
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Sold out
            </Badge>
          ) : lowSeats ? (
            <Badge variant="warning">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Only {event.seatsAvailable} left
            </Badge>
          ) : (
            <Badge variant="success">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {event.seatsAvailable} seats left
            </Badge>
          )}
        </div>

        <h2 className="mt-3 line-clamp-2 text-lg font-bold tracking-tight text-neutral-900">
          {event.name}
        </h2>

        <dl className="mt-3 space-y-2 text-sm text-neutral-600">
          <div className="flex items-start gap-2">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
            <dd>{formatEventDate(event.dateTime)}</dd>
          </div>
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
            <dd className="line-clamp-1">{event.venue}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-neutral-400" aria-hidden="true" />
            <dd className="text-xs text-neutral-500">
              {event.seatsAvailable === 1
                ? '1 seat remaining'
                : `${event.seatsAvailable} seats remaining`}
            </dd>
          </div>
        </dl>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-neutral-100 pt-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
              Per ticket
            </p>
            <p className="text-xl font-bold text-neutral-900">{formatPrice(event.ticketPrice)}</p>
          </div>

          <Button
            variant={disabled ? 'secondary' : 'primary'}
            size="md"
            disabled={disabled}
            onClick={() => onBook(event)}
          >
            <Ticket className="h-4 w-4" aria-hidden="true" />
            {started ? 'Event started' : soldOut ? 'Tickets sold out' : 'Book tickets'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
