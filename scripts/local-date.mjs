// The calendar day on the machine that fetched, as YYYY-MM-DD. toISOString() is
// UTC, which stamps an evening fetch in California with tomorrow's date.
export function localDate(now = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
