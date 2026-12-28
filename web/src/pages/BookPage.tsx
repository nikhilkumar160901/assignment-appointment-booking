import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError } from '../api/client';
import type { FieldError, SlotDto, SlotUnavailableDetails } from '../api/types';
import { Alternatives } from '../components/Alternatives';
import { BookingForm, validateForm, type BookingFormValues, type FieldErrors } from '../components/BookingForm';
import { DateStrip } from '../components/DateStrip';
import { SlotGrid } from '../components/SlotGrid';
import { EmptyState, ErrorState, SkeletonGrid, Spinner } from '../components/StateViews';
import { TimezonePicker } from '../components/TimezonePicker';
import { useApi } from '../hooks/useApi';
import { useTimezone } from '../hooks/useTimezone';
import { dateParts, formatSlotLabel, formatTime, localDateOf, SLOT_MS, zoneLabel } from '../lib/time';

/** A slot the parent can't have: tapped while full, or lost to someone else while booking. */
interface Unavailable {
  slot: SlotDto;
  kind: 'full' | 'taken';
  message: string;
  alternatives?: SlotDto[]; // already known (from the 409); otherwise fetched
}

const EMPTY_FORM: BookingFormValues = { parentName: '', parentEmail: '', childName: '' };

export function BookPage() {
  const navigate = useNavigate();
  const { timezone, setTimezone, detected } = useTimezone();
  const [refresh, setRefresh] = useState(0);
  const [date, setDate] = useState<string | null>(null);
  const [selected, setSelected] = useState<SlotDto | null>(null);
  const [unavailable, setUnavailable] = useState<Unavailable | null>(null);
  const [form, setForm] = useState<BookingFormValues>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false); // guards double clicks before React re-renders the disabled button
  const formRef = useRef<HTMLDivElement>(null);
  const unavailableRef = useRef<HTMLDivElement>(null);

  const availability = useApi(`${timezone}|${refresh}`, (signal) => api.availability(timezone, signal));
  const slots = useApi(date ? `${date}|${timezone}|${refresh}` : null, (signal) => api.slots(date!, timezone, signal));
  const fetchedAlternatives = useApi(
    unavailable && !unavailable.alternatives ? `alt|${unavailable.slot.startUtc}|${refresh}` : null,
    (signal) => api.alternatives(unavailable!.slot.startUtc, signal),
  );

  // Pick a date once availability arrives: keep the current one if still bookable, otherwise the first open day.
  useEffect(() => {
    const days = availability.data?.days;
    if (!days?.length) return;
    setDate((current) => {
      if (current && days.some((d) => d.date === current)) return current;
      return (days.find((d) => d.availableSlots > 0) ?? days[0]!).date;
    });
  }, [availability.data]);

  // Changing zone doesn't change the class: the selection is a UTC instant, so just move to its local date.
  const changeTimezone = (zone: string) => {
    setTimezone(zone);
    if (selected) setDate(localDateOf(selected.startUtc, zone));
  };

  const selectDate = (d: string) => {
    setDate(d);
    setUnavailable(null);
  };

  const selectSlot = (slot: SlotDto) => {
    setSelected(slot);
    setUnavailable(null);
    setSubmitError(null);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const pickAlternative = (slot: SlotDto) => {
    setDate(localDateOf(slot.startUtc, timezone));
    selectSlot(slot);
  };

  const showUnavailable = (u: Unavailable) => {
    setUnavailable(u);
    requestAnimationFrame(() => unavailableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  const submit = async () => {
    if (inFlight.current || !selected) return;
    const errors = validateForm(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    inFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const booking = await api.createBooking({
        startUtc: selected.startUtc,
        timezone,
        parentName: form.parentName.trim(),
        parentEmail: form.parentEmail.trim(),
        childName: form.childName.trim(),
      });
      navigate(`/bookings/${booking.id}`, { state: { booking } });
    } catch (e) {
      handleBookingError(e);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  // The form values are never cleared on error: the parent only has to pick another time.
  const handleBookingError = (e: unknown) => {
    if (!(e instanceof ApiError)) {
      setSubmitError('Something went wrong. Please try again.');
      return;
    }
    switch (e.code) {
      case 'SLOT_UNAVAILABLE': {
        const d = e.details as SlotUnavailableDetails | undefined;
        const lost = selected!;
        setSelected(null);
        setRefresh((n) => n + 1); // the grid is stale; refresh it
        showUnavailable({
          slot: lost,
          kind: 'taken',
          message: `Sorry, the ${formatTime(lost.startUtc, timezone)} slot was just booked by another family, and no other mentor is free then. Your details are saved, so just pick another time:`,
          alternatives: d?.alternatives ?? [],
        });
        return;
      }
      case 'VALIDATION_ERROR': {
        const details = (e.details as FieldError[] | undefined) ?? [];
        const mapped: FieldErrors = {};
        for (const d of details) if (d.field in EMPTY_FORM) mapped[d.field as keyof BookingFormValues] = d.message;
        setFieldErrors(mapped);
        if (Object.keys(mapped).length === 0) setSubmitError(e.message);
        return;
      }
      case 'OUTSIDE_BOOKING_WINDOW':
      case 'SLOT_NOT_ON_GRID':
        setSelected(null);
        setRefresh((n) => n + 1);
        setSubmitError(`${e.message} We've refreshed the available times.`);
        return;
      case 'DUPLICATE_BOOKING':
        setSubmitError(`${e.message} Please check your email for the confirmation, or choose a different time.`);
        return;
      default:
        setSubmitError(e.message); // network / server error: keep the selection so "Book" retries it
    }
  };

  const days = availability.data?.days ?? [];
  const allFull = availability.data && days.every((d) => d.availableSlots === 0);
  const slotData = slots.data;
  const alternatives = unavailable?.alternatives ?? fetchedAlternatives.data;

  return (
    <div className="book-page">
      <section className="hero">
        <h1>Book a free trial class</h1>
        <p>Pick a time that suits you. We'll match your child with an expert mentor and send you a class link.</p>
      </section>

      <section className="card">
        <TimezonePicker timezone={timezone} detected={detected} onChange={changeTimezone} />
      </section>

      <section className="card" aria-labelledby="step-date">
        <h2 id="step-date" className="step">
          <span className="step__num">1</span> Choose a date
        </h2>
        {availability.loading && !availability.data ? (
          <Spinner label="Checking mentor availability…" />
        ) : availability.error && !availability.data ? (
          <ErrorState title="We couldn't load available dates" message={availability.error.message} onRetry={availability.reload} />
        ) : allFull ? (
          <EmptyState icon="😔" title="All trial classes for the next two weeks are booked">
            <p className="muted">New slots open every day. Please check back tomorrow.</p>
          </EmptyState>
        ) : (
          <DateStrip days={days} selected={date} onSelect={selectDate} />
        )}
      </section>

      {date && !allFull && (
        <section className="card" aria-labelledby="step-time">
          <h2 id="step-time" className="step">
            <span className="step__num">2</span> Choose a time
          </h2>
          <p className="muted step__sub">
            {dateParts(date).long} · times in {zoneLabel(`${date}T12:00:00`, timezone)}
          </p>

          {unavailable && (
            <div ref={unavailableRef} className={`notice ${unavailable.kind === 'taken' ? 'notice--warning' : 'notice--info'}`} role="alert">
              <p>{unavailable.message}</p>
              {alternatives ? (
                <Alternatives slots={alternatives} timezone={timezone} onPick={pickAlternative} />
              ) : fetchedAlternatives.error ? (
                <p className="muted">We couldn't load nearby times. Please pick another time below.</p>
              ) : (
                <Spinner label="Finding nearby times…" />
              )}
            </div>
          )}

          {slots.loading && !slotData ? (
            <SkeletonGrid />
          ) : slots.error && !slotData ? (
            <ErrorState title="We couldn't load times for this day" message={slots.error.message} onRetry={slots.reload} />
          ) : slotData && slotData.slots.length === 0 ? (
            <EmptyState title="No trial classes on this day in your time zone">
              <NextAvailable next={slotData.nextAvailable} timezone={timezone} onPick={pickAlternative} />
            </EmptyState>
          ) : slotData ? (
            <>
              {!slotData.slots.some((s) => s.available) && (
                <EmptyState icon="😔" title="Every mentor is booked on this day">
                  <NextAvailable next={slotData.nextAvailable} timezone={timezone} onPick={pickAlternative} />
                </EmptyState>
              )}
              <SlotGrid
                slots={slotData.slots}
                timezone={timezone}
                selected={selected?.startUtc ?? null}
                onSelect={selectSlot}
                onSelectFull={(slot) =>
                  showUnavailable({
                    slot,
                    kind: 'full',
                    message: `No mentor is free at ${formatTime(slot.startUtc, timezone)}: every mentor is booked or has reached their 2 classes for that day. Nearest open times:`,
                  })
                }
              />
            </>
          ) : null}
        </section>
      )}

      <section className="card" aria-labelledby="step-details" ref={formRef}>
        <h2 id="step-details" className="step">
          <span className="step__num">3</span> Your details
        </h2>
        {submitError && (
          <div className="notice notice--error" role="alert">
            {submitError}
          </div>
        )}
        <BookingForm
          values={form}
          errors={fieldErrors}
          onChange={(v) => {
            setForm(v);
            if (Object.keys(fieldErrors).length) setFieldErrors(validateForm(v));
          }}
          onSubmit={submit}
          submitting={submitting}
          selectedLabel={selected ? formatSlotLabel(selected.startUtc, selected.endUtc, timezone) : null}
        />
      </section>
    </div>
  );
}

function NextAvailable({
  next,
  timezone,
  onPick,
}: {
  next: { date: string; startUtc: string } | null;
  timezone: string;
  onPick: (slot: SlotDto) => void;
}) {
  if (!next) return <p className="muted">There are no open times in the next two weeks. Please check back soon.</p>;
  const slot: SlotDto = { startUtc: next.startUtc, endUtc: new Date(Date.parse(next.startUtc) + SLOT_MS).toISOString(), available: true };
  return (
    <button type="button" className="btn btn--secondary" onClick={() => onPick(slot)}>
      Next available: {dateParts(next.date).weekday} {dateParts(next.date).dayMonth}, {formatTime(next.startUtc, timezone)}{' '}
      {zoneLabel(next.startUtc, timezone)} →
    </button>
  );
}
