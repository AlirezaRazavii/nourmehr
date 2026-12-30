// لیست تمام دسترسی‌های قابل تعریف برای ادمین‌ها
const PERMISSIONS = {
  DASHBOARD: 'dashboard',
  NOTIFICATIONS: 'notifications',
  ORDERS: 'orders',
  USERS: 'users',
  PAYMENTS: 'payments',
  TICKETS: 'tickets',
  REVIEWS: 'reviews',
  DISCOUNTS: 'discounts',
  PRODUCTS: 'products',
  CATEGORIES: 'categories',
  COLLECTIONS: 'collections',
  BLOGS: 'blogs',
  SETTINGS: 'settings',
  HERO: 'hero',
  POPUPS: 'popups',
  MEDIA: 'media',
  ORDERING: 'ordering',
};

// لیست برای نمایش در پنل (با برچسب فارسی) — برای ساخت/ویرایش ادمین در فرانت
const PERMISSION_LIST = [
  { key: PERMISSIONS.DASHBOARD, label: 'داشبورد' },
  { key: PERMISSIONS.NOTIFICATIONS, label: 'اعلان‌ها' },
  { key: PERMISSIONS.ORDERS, label: 'سفارشات' },
  { key: PERMISSIONS.USERS, label: 'کاربران' },
  { key: PERMISSIONS.PAYMENTS, label: 'پرداخت‌ها' },
  { key: PERMISSIONS.TICKETS, label: 'تیکت‌ها' },
  { key: PERMISSIONS.REVIEWS, label: 'مدیریت نظرات' },
  { key: PERMISSIONS.DISCOUNTS, label: 'تخفیف‌ها' },
  { key: PERMISSIONS.PRODUCTS, label: 'محصولات' },
  { key: PERMISSIONS.CATEGORIES, label: 'دسته‌بندی‌ها' },
  { key: PERMISSIONS.COLLECTIONS, label: 'کالکشن‌ها' },
  { key: PERMISSIONS.BLOGS, label: 'اخبار و مقالات' },
  { key: PERMISSIONS.SETTINGS, label: 'تنظیمات' },
  { key: PERMISSIONS.HERO, label: 'مدیریت هیرو (اسلایدر اصلی)' },
  { key: PERMISSIONS.POPUPS, label: 'پاپ‌آپ‌ها و اعلان‌ها' },
  { key: PERMISSIONS.MEDIA, label: 'مدیریت رسانه (تصاویر و سطل زباله)' },
  { key: PERMISSIONS.ORDERING, label: 'چیدمان محصولات (ترتیب نمایش)' },
];

module.exports = { PERMISSIONS, PERMISSION_LIST };
