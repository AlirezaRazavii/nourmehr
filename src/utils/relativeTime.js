// تبدیل زمان به عبارت نسبی فارسی (مثل «۳۲ دقیقه پیش» / «دیروز»)
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const rtf = (() => {
  try {
    return new Intl.RelativeTimeFormat('fa-IR', { numeric: 'auto' });
  } catch {
    return null;
  }
})();

const formatRelative = (value, unit) => {
  try {
    if (rtf) return rtf.format(value, unit);
    return new Date(Date.now() + value * (unit === 'minute' ? MINUTE : unit === 'hour' ? HOUR : DAY)).toLocaleDateString('fa-IR');
  } catch {
    return '';
  }
};

export const timeAgo = (date, now = Date.now()) => {
  if (!date) return '';
  const ts = new Date(date).getTime();
  if (Number.isNaN(ts)) return '';

  // «now» باید ساعت معتبر سرور باشد تا اختلاف ساعت/تایم‌زون دستگاه کاربر روی نمایش اثر نگذارد
  const diffMs = ts - now;
  const abs = Math.abs(diffMs);
  if (abs < MINUTE) return 'همین الان';

  // Math.trunc روی مقدار منفی یعنی گرد کردن به سمت صفر (زمان سپری‌شده)، نه Math.round
  if (abs < HOUR) return formatRelative(Math.trunc(diffMs / MINUTE), 'minute');
  if (abs < DAY) return formatRelative(Math.trunc(diffMs / HOUR), 'hour');
  if (abs < 30 * DAY) return formatRelative(Math.trunc(diffMs / DAY), 'day');
  if (abs < 365 * DAY) return formatRelative(Math.trunc(diffMs / (30 * DAY)), 'month');
  return formatRelative(Math.trunc(diffMs / (365 * DAY)), 'year');
};

export const formatDateTime = (date) => {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleString('fa-IR', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return d.toLocaleString();
  }
};
