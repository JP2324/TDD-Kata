import { AlertCircle, PlusCircle } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { eventsApi } from '../../api/events.api';
import { toApiError } from '../../lib/api-error';
import { validateSeatsToAdd } from '../../lib/event-form';
import type { EventItem } from '../../types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

export interface AddSeatsDialogProps {
  event: EventItem | null;
  onClose: () => void;
  onSuccess: (updated: EventItem) => void;
}

export function AddSeatsDialog({ event, onClose, onSuccess }: AddSeatsDialogProps) {
  const [seats, setSeats] = useState('10');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (event) {
      setSeats('10');
      setFieldError(null);
      setServerError(null);
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [event]);

  const parsedSeats = validateSeatsToAdd(seats) === null ? Number(seats.trim()) : null;
  const newTotal =
    event !== null && parsedSeats !== null ? event.seatsAvailable + parsedSeats : null;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!event || submittingRef.current) {
      return;
    }

    const validationError = validateSeatsToAdd(seats);
    setFieldError(validationError);
    setServerError(null);

    if (validationError) {
      inputRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const updated = await eventsApi.addSeats(event.id, Number(seats.trim()));
      onSuccess(updated);
    } catch (err) {
      setServerError(toApiError(err).message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal open={event !== null} title="Add seats" onClose={onClose} closeDisabled={submitting}>
      {event ? (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
            <p className="font-mono text-xs text-neutral-500">{event.eventCode}</p>
            <h2 className="mt-0.5 text-base font-bold text-neutral-900">{event.name}</h2>
            <p className="mt-1 text-sm text-neutral-600">
              Current available seats:{' '}
              <span className="font-semibold text-neutral-900">
                {event.seatsAvailable.toLocaleString()}
              </span>
            </p>
          </div>

          {serverError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--radius-control)] border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-sm text-danger-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          <Input
            ref={inputRef}
            label="Seats to add"
            name="seats"
            type="number"
            min="1"
            max="1000000"
            step="1"
            hint="Enter a whole number between 1 and 1,000,000"
            value={seats}
            error={fieldError}
            onChange={(e) => {
              setSeats(e.target.value);
              setServerError(null);
              if (fieldError) {
                setFieldError(validateSeatsToAdd(e.target.value));
              }
            }}
            onBlur={() => setFieldError(validateSeatsToAdd(seats))}
          />

          <div className="flex items-center justify-between rounded-xl bg-brand-50/60 px-4 py-3 text-sm">
            <span className="font-medium text-neutral-700">New total available seats</span>
            <span data-testid="new-seats-total" className="text-lg font-bold text-brand-700">
              {newTotal !== null ? newTotal.toLocaleString() : '—'}
            </span>
          </div>

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Add seats
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
