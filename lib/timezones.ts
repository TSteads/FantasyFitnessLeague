import 'server-only';

export function timezones(current?: string) {
  const list = Intl.supportedValuesOf('timeZone');
  return [...new Set([...(current ? [current] : []), 'Europe/London', 'UTC', ...list])];
}
