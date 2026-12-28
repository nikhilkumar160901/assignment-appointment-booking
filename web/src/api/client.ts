import type {
  AvailabilityResponse,
  BookingDto,
  BookingRequest,
  ErrorCode,
  MentorDto,
  ScheduleResponse,
  SlotDto,
  SlotsResponse,
} from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit & { signal?: AbortSignal }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK_ERROR', "We couldn't reach our servers. Please check your connection and try again.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'INTERNAL_ERROR',
      err?.message ?? 'Something went wrong on our side. Please try again.',
      err?.details,
    );
  }
  return body as T;
}

const qs = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const api = {
  availability: (timezone: string, signal?: AbortSignal) =>
    request<AvailabilityResponse>(`/availability?${qs({ timezone })}`, { signal }),
  slots: (date: string, timezone: string, signal?: AbortSignal) =>
    request<SlotsResponse>(`/slots?${qs({ date, timezone })}`, { signal }),
  alternatives: (startUtc: string, signal?: AbortSignal) =>
    request<{ alternatives: SlotDto[] }>(`/alternatives?${qs({ startUtc })}`, { signal }).then((r) => r.alternatives),
  createBooking: (body: BookingRequest) =>
    request<{ booking: BookingDto }>('/bookings', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.booking),
  booking: (id: string, signal?: AbortSignal) =>
    request<{ booking: BookingDto }>(`/bookings/${encodeURIComponent(id)}`, { signal }).then((r) => r.booking),
  mentors: (signal?: AbortSignal) => request<{ mentors: MentorDto[] }>('/mentors', { signal }).then((r) => r.mentors),
  schedule: (mentorId: number, signal?: AbortSignal) =>
    request<ScheduleResponse>(`/mentors/${mentorId}/schedule`, { signal }),
};
