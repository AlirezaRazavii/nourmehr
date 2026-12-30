const Notification = require('../models/Notification');

// ساخت اعلان ادمین — خطای اعلان هرگز نباید جریان اصلی (سفارش/تیکت/نظر/ثبت‌نام) را متوقف کند
const createNotification = async ({ type, title, message, link = '' }) => {
  try {
    return await Notification.create({ type, title, message, link });
  } catch (err) {
    console.error('[notification] create failed:', err.message);
    return null;
  }
};

// نام نمایشی کاربر برای متن اعلان‌ها (کاربران ثبت‌نام‌شده با موبایل ممکن است نام/ایمیل نداشته باشند)
const displayName = (user, fallback = 'کاربر نورمهر') => {
  const name = typeof user?.name === 'string' ? user.name.trim() : '';
  const email = typeof user?.email === 'string' ? user.email.trim() : '';
  const phone = typeof user?.phone === 'string' ? user.phone.trim() : '';
  return name || email || phone || fallback;
};

module.exports = { createNotification, displayName };
