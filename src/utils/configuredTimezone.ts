/** The instance's configured timezone (the container's `TZ`). Server only. */
export function getConfiguredTimezone(): string {
  return process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
