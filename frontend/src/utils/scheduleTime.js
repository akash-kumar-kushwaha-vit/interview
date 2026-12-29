/**
 * Convert an HTML <input type="datetime-local"> string ("YYYY-MM-DDTHH:mm")
 * interpreted in the browser's local timezone into a UTC ISO-8601 string ("...Z").
 */
export function localInputToUtcIso(localValue) {
  const raw = String(localValue || "").trim();
  if (!raw) return "";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toISOString();
}

/**
 * Convert a UTC ISO string or Unix timestamp (seconds) into a local
 * "YYYY-MM-DDTHH:mm" value suitable for <input type="datetime-local">.
 */
export function utcIsoToLocalInput(value) {
  if (!value) return "";
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Format a UTC ISO string or Unix epoch seconds in the user's local timezone
 * alongside the timezone short name.
 */
export function formatLocalDateTime(value) {
  if (!value) return "Not scheduled";
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZoneName: "short",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

/**
 * Format a non-negative integer number of seconds as a human countdown.
 */
export function formatCountdown(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const days = Math.floor(secs / 86400);
  const hours = Math.floor((secs % 86400) / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = secs % 60;
  const pad = (n) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(mins)}m`;
  if (hours > 0) return `${hours}h ${pad(mins)}m ${pad(remSecs)}s`;
  return `${pad(mins)}:${pad(remSecs)}`;
}

/**
 * Compute authoritative schedule state in the browser using server-synced epoch seconds.
 */
export function computeClientScheduleState(item, serverNowMs) {
  if (!item) return { status: "always_open", canStart: true, startsInSec: 0, endsInSec: null };
  const startMs = item.schedule_start_at ? Date.parse(item.schedule_start_at) : null;
  const endMs = item.schedule_expires_at ? Date.parse(item.schedule_expires_at) : null;
  if (Number.isFinite(startMs) && serverNowMs < startMs) {
    return {
      status: "upcoming",
      canStart: false,
      startsInSec: Math.max(0, Math.ceil((startMs - serverNowMs) / 1000)),
      endsInSec: Number.isFinite(endMs) ? Math.max(0, Math.ceil((endMs - serverNowMs) / 1000)) : null,
    };
  }
  if (Number.isFinite(endMs) && serverNowMs >= endMs) {
    return {
      status: "expired",
      canStart: false,
      startsInSec: 0,
      endsInSec: 0,
    };
  }
  return {
    status: startMs || endMs ? "open" : "always_open",
    canStart: true,
    startsInSec: 0,
    endsInSec: Number.isFinite(endMs) ? Math.max(0, Math.ceil((endMs - serverNowMs) / 1000)) : null,
  };
}
