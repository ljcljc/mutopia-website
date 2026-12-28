type RequestExpiry = { expired: boolean; deadline?: number; label?: string };

const HOUR = 60 * 60 * 1000;

export function bookingRequestExpiry(request: Record<string, unknown>, now = Date.now()): RequestExpiry {
  // A proposal awaiting the client's response has its own confirmation window.
  if (request.expires_at === null || request.invitation_status === "accepted") return { expired: false };
  const deadline = typeof request.expires_at === "string"
    ? Date.parse(request.expires_at)
    : Date.parse(String(request.booking_created_at ?? request.created_at)) + 72 * HOUR;
  return requestCountdown(deadline, now);
}

export function requestCountdown(deadline: number, now = Date.now()): RequestExpiry {
  const remaining = deadline - now;
  if (!Number.isFinite(remaining)) return { expired: false };
  if (remaining > 24 * HOUR) return { expired: false, deadline };
  if (remaining <= 0) return { expired: true };
  const hours = Math.ceil(remaining / HOUR);
  return { expired: false, deadline, label: `Expire in ${hours} hour${hours === 1 ? "" : "s"}` };
}
