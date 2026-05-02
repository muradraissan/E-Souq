// IQD currency and Asia/Baghdad date formatting.

const DEFAULT_TZ = "Asia/Baghdad";

const iqdFormatter = new Intl.NumberFormat("ar-IQ", {
  style: "currency",
  currency: "IQD",
  maximumFractionDigits: 0,
});

export function formatIQD(amount: number | string): string {
  const n = typeof amount === "string" ? Number(amount) : amount;
  if (Number.isNaN(n)) return "—";
  return iqdFormatter.format(n);
}

const dateFormatter = new Intl.DateTimeFormat("ar-IQ", {
  timeZone: DEFAULT_TZ,
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatDateTime(iso: string | Date): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return dateFormatter.format(d);
}

const dateOnlyFormatter = new Intl.DateTimeFormat("ar-IQ", {
  timeZone: DEFAULT_TZ,
  dateStyle: "medium",
});

export function formatDate(iso: string | Date): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return dateOnlyFormatter.format(d);
}
