// متادیتای نوع اعلان‌ها — مشترک بین دراپ‌داون زنگوله و صفحهٔ اعلان‌ها
export const NOTIF_TYPES = {
  order: {
    key: 'order',
    label: 'سفارش‌ها',
    singular: 'سفارش',
    color: '#f87171',
    bg: 'rgba(239, 68, 68, 0.14)',
    icon: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z M3.27 6.96L12 12.01l8.73-5.05 M12 22.08V12',
  },
  ticket: {
    key: 'ticket',
    label: 'تیکت‌ها',
    singular: 'تیکت',
    color: '#fbbf24',
    bg: 'rgba(245, 158, 11, 0.14)',
    icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z M8 9h8 M8 13h5',
  },
  review: {
    key: 'review',
    label: 'دیدگاه‌ها',
    singular: 'دیدگاه',
    color: '#4ade80',
    bg: 'rgba(34, 197, 94, 0.14)',
    icon: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
  },
  comment: {
    key: 'comment',
    label: 'نظرات مقالات',
    singular: 'نظر مقاله',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.14)',
    icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z M8 9h8 M8 13h5',
  },
  user: {
    key: 'user',
    label: 'ثبت‌نام‌ها',
    singular: 'ثبت‌نام',
    color: '#60a5fa',
    bg: 'rgba(59, 130, 246, 0.14)',
    icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M19 8v6 M16 11h6',
  },
  system: {
    key: 'system',
    label: 'سیستم',
    singular: 'سیستم',
    color: '#c4b5fd',
    bg: 'rgba(167, 139, 250, 0.14)',
    icon: 'M12 8v4l3 3 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  },
};

export const NOTIF_TYPE_KEYS = ['order', 'ticket', 'review', 'comment', 'user', 'system'];

export const NOTIF_TABS = NOTIF_TYPE_KEYS.map((key) => ({
  key,
  label: NOTIF_TYPES[key].label,
}));

export const notifMeta = (type) => NOTIF_TYPES[type] || NOTIF_TYPES.system;
