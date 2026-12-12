import { AlertCircle } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { eventsApi } from '../../api/events.api';
import { toApiError } from '../../lib/api-error';
import {
  buildUpdatePayload,
  normalizeEventCode,
  toIsoFromLocalInput,
  toLocalInputFromIso,
  validateDateTime,
  validateEventCode,
  validateEventName,
  validateSeats,
  validateTicketPrice,
  validateVenue,
  type EventFormValues,
} from '../../lib/event-form';
import { CATEGORY_LABELS, EVENT_CATEGORIES } from '../../lib/formatters';
import type { EventCategory, EventItem } from '../../types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

export interface AdminEventModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  event?: EventItem | null;
  onClose: () => void;
  onSuccess: (event: EventItem) => void;
}

type FieldKey = keyof EventFormValues;
type FieldErrors = Partial<Record<FieldKey, string | null>>;
type FieldTouched = Partial<Record<FieldKey, boolean>>;

const EMPTY_FORM: EventFormValues = {
  eventCode: '',
  name: '',
  venue: '',
  category: 'concert',
  dateTime: '',
  ticketPrice: '',
  seatsAvailable: '',
};

const FIELD_KEYWORDS: Array<{ field: FieldKey; pattern: RegExp }> = [
  { field: 'eventCode', pattern: /\beventcode\b|\bevent code\b/i },
  { field: 'name', pattern: /\bname\b/i },
  { field: 'venue', pattern: /\bvenue\b/i },
  { field: 'category', pattern: /\bcategory\b/i },
  { field: 'dateTime', pattern: /\bdatetime\b|\bdate\b/i },
  { field: 'ticketPrice', pattern: /\bticketprice\b|\bprice\b/i },
  { field: 'seatsAvailable', pattern: /\bseatsavailable\b|\bseats\b/i },
];

function initialFormFromEvent(event?: EventItem | null): EventFormValues {
  if (!event) {
    return { ...EMPTY_FORM };
  }
  return {
    eventCode: event.eventCode,
    name: event.name,
    venue: event.venue,
    category: event.category,
    dateTime: toLocalInputFromIso(event.dateTime),
    ticketPrice: String(event.ticketPrice),
    seatsAvailable: String(event.seatsAvailable),
  };
}

function mapValidationDetails(
  details: string[],
  mode: 'create' | 'edit',
): { fieldErrors: FieldErrors; unmapped: string[] } {
  const fieldErrors: FieldErrors = {};
  const unmapped: string[] = [];

  for (const detail of details) {
    const matched = FIELD_KEYWORDS.find(
      ({ field, pattern }) =>
        !(mode === 'edit' && field === 'seatsAvailable') && pattern.test(detail),
    );
    if (matched && !fieldErrors[matched.field]) {
      fieldErrors[matched.field] = detail;
    } else {
      unmapped.push(detail);
    }
  }

  return { fieldErrors, unmapped };
}

export function AdminEventModal({
  open,
  mode,
  event = null,
  onClose,
  onSuccess,
}: AdminEventModalProps) {
  const [values, setValues] = useState<EventFormValues>(() =>
    mode === 'edit' ? initialFormFromEvent(event) : { ...EMPTY_FORM },
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<FieldTouched>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [formDetails, setFormDetails] = useState<string[]>([]);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const venueRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const seatsRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setValues(mode === 'edit' ? initialFormFromEvent(event) : { ...EMPTY_FORM });
      setErrors({});
      setTouched({});
      setFormError(null);
      setFormDetails([]);
      setInfoMessage(null);
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [open, mode, event]);

  const validateSingleField = (field: FieldKey, value: string): string | null => {
    switch (field) {
      case 'eventCode':
        return validateEventCode(value);
      case 'name':
        return validateEventName(value);
      case 'venue':
        return validateVenue(value);
      case 'dateTime':
        return validateDateTime(value);
      case 'ticketPrice':
        return validateTicketPrice(value);
      case 'seatsAvailable':
        return mode === 'create' ? validateSeats(value) : null;
      case 'category':
        return EVENT_CATEGORIES.includes(value as EventCategory)
          ? null
          : 'Please choose a valid category';
    }
  };

  const handleFieldChange = <K extends FieldKey>(field: K, value: EventFormValues[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setInfoMessage(null);
    if (touched[field] || errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: validateSingleField(field, value) }));
    }
  };

  const handleFieldBlur = (field: FieldKey) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: validateSingleField(field, values[field]) }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submittingRef.current) {
      return;
    }

    const nextErrors: FieldErrors = {
      eventCode: validateEventCode(values.eventCode),
      name: validateEventName(values.name),
      venue: validateVenue(values.venue),
      category: validateSingleField('category', values.category),
      dateTime: validateDateTime(values.dateTime),
      ticketPrice: validateTicketPrice(values.ticketPrice),
      seatsAvailable: mode === 'create' ? validateSeats(values.seatsAvailable) : null,
    };

    setTouched({
      eventCode: true,
      name: true,
      venue: true,
      category: true,
      dateTime: true,
      ticketPrice: true,
      seatsAvailable: mode === 'create',
    });
    setErrors(nextErrors);
    setFormError(null);
    setFormDetails([]);
    setInfoMessage(null);

    if (nextErrors.eventCode) {
      codeRef.current?.focus();
      return;
    }
    if (nextErrors.name) {
      nameRef.current?.focus();
      return;
    }
    if (nextErrors.venue) {
      venueRef.current?.focus();
      return;
    }
    if (nextErrors.dateTime) {
      dateRef.current?.focus();
      return;
    }
    if (nextErrors.ticketPrice) {
      priceRef.current?.focus();
      return;
    }
    if (mode === 'create' && nextErrors.seatsAvailable) {
      seatsRef.current?.focus();
      return;
    }

    if (mode === 'edit' && event) {
      const patch = buildUpdatePayload(event, values);
      if (!patch) {
        setInfoMessage('No changes to save.');
        return;
      }

      submittingRef.current = true;
      setSubmitting(true);
      try {
        const updated = await eventsApi.update(event.id, patch);
        onSuccess(updated);
      } catch (err) {
        handleApiError(err);
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const created = await eventsApi.create({
        eventCode: normalizeEventCode(values.eventCode),
        name: values.name.trim(),
        venue: values.venue.trim(),
        category: values.category,
        dateTime: toIsoFromLocalInput(values.dateTime),
        ticketPrice: Number(values.ticketPrice.trim()),
        seatsAvailable: Number(values.seatsAvailable.trim()),
      });
      onSuccess(created);
    } catch (err) {
      handleApiError(err);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleApiError = (err: unknown) => {
    const apiErr = toApiError(err);
    if (apiErr.status === 409) {
      setErrors((prev) => ({
        ...prev,
        eventCode: 'That event code is already in use',
      }));
      codeRef.current?.focus();
      return;
    }
    if (apiErr.status === 400 && apiErr.details.length > 0) {
      const { fieldErrors, unmapped } = mapValidationDetails(apiErr.details, mode);
      setErrors((prev) => ({ ...prev, ...fieldErrors }));
      if (unmapped.length > 0) {
        setFormError(apiErr.message);
        setFormDetails(unmapped);
      } else if (Object.keys(fieldErrors).length === 0) {
        setFormError(apiErr.message);
      }
      return;
    }
    setFormError(apiErr.message);
  };

  return (
    <Modal
      open={open}
      title={mode === 'create' ? 'Create new event' : 'Edit event'}
      onClose={onClose}
      closeDisabled={submitting}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="space-y-1.5 rounded-[var(--radius-control)] border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-sm text-danger-700"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-medium">{formError}</span>
            </div>
            {formDetails.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-6 text-xs">
                {formDetails.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {infoMessage && (
          <p
            role="status"
            className="rounded-[var(--radius-control)] border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-sm font-medium text-brand-800"
          >
            {infoMessage}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            ref={codeRef}
            label="Event code"
            name="eventCode"
            placeholder="TECH-101"
            hint="2-30 letters, numbers, hyphens or underscores"
            value={values.eventCode}
            error={errors.eventCode}
            onChange={(e) => handleFieldChange('eventCode', e.target.value)}
            onBlur={() => handleFieldBlur('eventCode')}
          />

          <Select
            label="Category"
            name="category"
            hint="Select the event category"
            value={values.category}
            error={errors.category}
            onChange={(e) => handleFieldChange('category', e.target.value as EventCategory)}
            onBlur={() => handleFieldBlur('category')}
          >
            {EVENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </Select>
        </div>

        <Input
          ref={nameRef}
          label="Event name"
          name="name"
          placeholder="Global Tech Summit"
          hint="1 to 150 characters"
          value={values.name}
          error={errors.name}
          onChange={(e) => handleFieldChange('name', e.target.value)}
          onBlur={() => handleFieldBlur('name')}
        />

        <Input
          ref={venueRef}
          label="Venue"
          name="venue"
          placeholder="Grand Convention Center"
          hint="1 to 150 characters"
          value={values.venue}
          error={errors.venue}
          onChange={(e) => handleFieldChange('venue', e.target.value)}
          onBlur={() => handleFieldBlur('venue')}
        />

        <Input
          ref={dateRef}
          label="Date and time"
          name="dateTime"
          type="datetime-local"
          hint="Must be scheduled in the future"
          value={values.dateTime}
          error={errors.dateTime}
          onChange={(e) => handleFieldChange('dateTime', e.target.value)}
          onBlur={() => handleFieldBlur('dateTime')}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            ref={priceRef}
            label="Ticket price ($)"
            name="ticketPrice"
            type="number"
            min="0"
            max="1000000"
            step="0.01"
            placeholder="49.99"
            hint="0 for free; max 2 decimals"
            value={values.ticketPrice}
            error={errors.ticketPrice}
            onChange={(e) => handleFieldChange('ticketPrice', e.target.value)}
            onBlur={() => handleFieldBlur('ticketPrice')}
          />

          {mode === 'create' ? (
            <Input
              ref={seatsRef}
              label="Initial capacity"
              name="seatsAvailable"
              type="number"
              min="0"
              max="1000000"
              step="1"
              placeholder="200"
              hint="Whole number from 0 to 1,000,000"
              value={values.seatsAvailable}
              error={errors.seatsAvailable}
              onChange={(e) => handleFieldChange('seatsAvailable', e.target.value)}
              onBlur={() => handleFieldBlur('seatsAvailable')}
            />
          ) : (
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-neutral-800">Current seats</p>
              <div className="rounded-[var(--radius-control)] border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm font-semibold text-neutral-800">
                {event?.seatsAvailable.toLocaleString() ?? 0} available
              </div>
              <p className="text-xs text-neutral-500">Use Add seats to change capacity</p>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-neutral-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {mode === 'create' ? 'Create event' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
