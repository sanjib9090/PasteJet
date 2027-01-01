const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/**
 * Normalises Firestore Timestamps, Dates, millisecond numbers, plain
 * `{ seconds }` objects and ISO strings into a Date (or null).
 */
export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === 'function') {
    try {
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
    } catch {
      return null;
    }
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  return null;
}

/** Short date such as "Jan 1, 2027". Returns an empty string for invalid input. */
export function formatDate(value) {
  const date = value instanceof Date ? value : toDate(value);
  if (!date) return '';
  try {
    return DATE_FORMATTER.format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

/** Date with time, used for clipboard history and room timestamps. */
export function formatDateTime(value) {
  const date = value instanceof Date ? value : toDate(value);
  if (!date) return '';
  try {
    return DATETIME_FORMATTER.format(date);
  } catch {
    return date.toLocaleString();
  }
}
