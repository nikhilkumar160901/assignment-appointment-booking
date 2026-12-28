/**
 * The booking page's failure handling, with the API mocked:
 * double-click protection, "slot just taken" recovery, kept form details, network errors, validation.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import type { BookingDto, SlotDto } from '../api/types';
import { BookPage } from './BookPage';

const { api } = vi.hoisted(() => ({
  api: {
    availability: vi.fn(),
    slots: vi.fn(),
    alternatives: vi.fn(),
    createBooking: vi.fn(),
  },
}));
vi.mock('../api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('../api/client')>()), api }));

const ZONE = 'America/New_York';
const slot = (startUtc: string, available = true): SlotDto => ({
  startUtc,
  endUtc: new Date(Date.parse(startUtc) + 3_600_000).toISOString(),
  available,
});
const TEN_AM = slot('2027-01-05T15:00:00.000Z'); // 10:00 AM EST
const ELEVEN_AM = slot('2027-01-05T16:00:00.000Z'); // 11:00 AM EST
const NOON_FULL = slot('2027-01-05T17:00:00.000Z', false);
const ALT = slot('2027-01-05T19:00:00.000Z'); // 2:00 PM EST

function Confirmed() {
  return <p>Confirmed {useParams().id}</p>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<BookPage />} />
        <Route path="/bookings/:id" element={<Confirmed />} />
      </Routes>
    </MemoryRouter>,
  );
}

const fill = () => {
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Priya Patel' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'priya@example.com' } });
  fireEvent.change(screen.getByLabelText("Child's first name"), { target: { value: 'Aarav' } });
};
const bookButton = () => screen.getByRole('button', { name: /book free trial class|booking your class/i });

/** Resolve-later promise, to hold a request "in flight". */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.setItem('codeyoung.timezone', ZONE);
  api.availability.mockResolvedValue({
    timezone: ZONE,
    bookingWindow: { startUtc: '2027-01-04T02:00:00Z', endUtc: '2027-01-18T00:00:00Z' },
    days: [{ date: '2027-01-05', availableSlots: 2, totalSlots: 3 }],
  });
  api.slots.mockResolvedValue({ date: '2027-01-05', timezone: ZONE, slots: [TEN_AM, ELEVEN_AM, NOON_FULL], nextAvailable: null });
  api.alternatives.mockResolvedValue([ALT]);
});

async function pickTenAm() {
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /10:00 AM EST \(UTC-5\), available/ }));
}

describe('BookPage', () => {
  it('shows local times with the zone, and explains full slots with alternatives', async () => {
    renderPage();
    expect(await screen.findByText(/times in EST \(UTC-5\)/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /12:00 PM EST \(UTC-5\), fully booked/ }));
    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toMatch(/No mentor is free at 12:00 PM/);
    expect(await within(notice).findByRole('button', { name: /2:00 PM/ })).toBeTruthy();
    expect(api.alternatives).toHaveBeenCalledWith(NOON_FULL.startUtc, expect.anything());
  });

  it('validates required fields without calling the API', async () => {
    await pickTenAm();
    fireEvent.click(bookButton());
    expect(await screen.findByText('Please enter your name.')).toBeTruthy();
    expect(screen.getByText(/enter your email/)).toBeTruthy();
    expect(api.createBooking).not.toHaveBeenCalled();
  });

  it('sends only ONE booking request even if Book is clicked repeatedly', async () => {
    const pending = deferred<BookingDto>();
    api.createBooking.mockReturnValue(pending.promise);
    await pickTenAm();
    fill();
    const button = bookButton();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.submit(button.closest('form')!);
    expect(api.createBooking).toHaveBeenCalledTimes(1);
    expect(api.createBooking).toHaveBeenCalledWith({
      startUtc: TEN_AM.startUtc,
      timezone: ZONE,
      parentName: 'Priya Patel',
      parentEmail: 'priya@example.com',
      childName: 'Aarav',
    });
    await waitFor(() => expect(bookButton().textContent).toMatch(/Booking your class/));
    expect((bookButton() as HTMLButtonElement).disabled).toBe(true);

    await act(async () => pending.resolve({ id: 'abc' } as BookingDto));
    expect(await screen.findByText('Confirmed abc')).toBeTruthy();
  });

  it('"slot just taken": explains, offers alternatives, refreshes the grid and keeps the details', async () => {
    api.createBooking.mockRejectedValueOnce(
      new ApiError(409, 'SLOT_UNAVAILABLE', 'Sorry, all our mentors are booked at this time.', {
        reason: 'FULLY_BOOKED',
        requestedStartUtc: TEN_AM.startUtc,
        alternatives: [ALT],
      }),
    );
    await pickTenAm();
    fill();
    const slotCallsBefore = api.slots.mock.calls.length;
    fireEvent.click(bookButton());

    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toMatch(/the 10:00 AM slot was just booked by another family/);
    expect(notice.textContent).toMatch(/Your details are saved/);
    await waitFor(() => expect(api.slots.mock.calls.length).toBeGreaterThan(slotCallsBefore)); // grid refreshed
    expect((screen.getByLabelText('Your name') as HTMLInputElement).value).toBe('Priya Patel');
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('priya@example.com');
    expect((screen.getByLabelText("Child's first name") as HTMLInputElement).value).toBe('Aarav');
    expect((bookButton() as HTMLButtonElement).disabled).toBe(true); // selection cleared until a new time is picked

    // One tap on the alternative, then Book, with no retyping.
    api.createBooking.mockResolvedValueOnce({ id: 'second' } as BookingDto);
    fireEvent.click(within(notice).getByRole('button', { name: /2:00 PM/ }));
    fireEvent.click(bookButton());
    expect(await screen.findByText('Confirmed second')).toBeTruthy();
    expect(api.createBooking).toHaveBeenLastCalledWith(expect.objectContaining({ startUtc: ALT.startUtc, parentName: 'Priya Patel' }));
  });

  it('on a network error, keeps the selection and details so Book simply retries', async () => {
    api.createBooking.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', "We couldn't reach our servers."));
    await pickTenAm();
    fill();
    fireEvent.click(bookButton());
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn't reach our servers/);
    expect((bookButton() as HTMLButtonElement).disabled).toBe(false);

    api.createBooking.mockResolvedValueOnce({ id: 'retry' } as BookingDto);
    fireEvent.click(bookButton());
    expect(await screen.findByText('Confirmed retry')).toBeTruthy();
    expect(api.createBooking).toHaveBeenCalledTimes(2);
  });

  it('maps server field errors onto the form', async () => {
    api.createBooking.mockRejectedValueOnce(
      new ApiError(400, 'VALIDATION_ERROR', 'Some of the information provided is invalid.', [
        { field: 'parentEmail', message: 'Please enter a valid email address' },
      ]),
    );
    await pickTenAm();
    fill();
    fireEvent.click(bookButton());
    expect(await screen.findByText('Please enter a valid email address')).toBeTruthy();
  });

  it('shows a retryable error when availability fails to load', async () => {
    api.availability.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', "We couldn't reach our servers."));
    renderPage();
    expect(await screen.findByText("We couldn't load available dates")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /10:00 AM EST/ })).toBeTruthy();
  });

  it('shows a friendly empty state when every day is full', async () => {
    api.availability.mockResolvedValue({
      timezone: ZONE,
      bookingWindow: { startUtc: '2027-01-04T02:00:00Z', endUtc: '2027-01-18T00:00:00Z' },
      days: [{ date: '2027-01-05', availableSlots: 0, totalSlots: 18 }],
    });
    renderPage();
    expect(await screen.findByText('All trial classes for the next two weeks are booked')).toBeTruthy();
  });
});
