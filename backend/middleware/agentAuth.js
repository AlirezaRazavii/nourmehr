// backend/middleware/agentAuth.js
/**
 * احراز هویت دستیار هوشمند (Agent) با کلید API.
 *
 * رفتار:
 *  - اگر AGENT_API_KEY در env ست نشده باشد → قابلیت کاملاً خاموش است
 *    و دقیقاً همان authMiddleware.protect اجرا می‌شود (پنل دست‌نخورده).
 *  - اگر هدر X-API-Key ارسال نشده باشد → همان مسیر عادی JWT پنل.
 *  - کلید نامعتبر → 401 | مسیر خارج از لیست سفید → 403.
 *  - کلید معتبر + مسیر مجاز → req.user = کاربر ایجنت؛ بقیهٔ زنجیره
 *    (admin و hasPermission) دقیقاً مثل پنل اجرا می‌شود.
 */
const crypto = require('crypto');
const User = require('../models/User');
const { protect } = require('./authMiddleware');

const AGENT_KEY = String(process.env.AGENT_API_KEY || '').trim();
const AGENT_USER_ID = String(process.env.AGENT_USER_ID || '').trim();

// لیست سفید: فقط مدیریت محتوا (مسیر نسبت به /api/admin)
// توجه: DELETE عمداً مجاز نیست؛ ایجنت به‌جای حذف، غیرفعال/آرشیو می‌کند.
const ALLOWED = [
  ['GET', /^\/products(\/|$)/],
  ['POST', /^\/products(\/|$)/],
  ['PUT', /^\/products(\/|$)/],
  ['GET', /^\/articles(\/|$)/],
  ['POST', /^\/articles(\/|$)/],
  ['PUT', /^\/articles(\/|$)/],
  ['GET', /^\/blogs(\/|$)/],
  ['POST', /^\/blogs(\/|$)/],
  ['PUT', /^\/blogs(\/|$)/],
];

const safeEqual = (a, b) => {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

module.exports = async function agentOrProtect(req, res, next) {
  const key = String(req.headers['x-api-key'] || '').trim();

  // بدون کلید (یا قابلیت خاموش) → مسیر عادی پنل
  if (!AGENT_KEY || !key) return protect(req, res, next);

  if (!safeEqual(key, AGENT_KEY)) {
    return res.status(401).json({ success: false, message: 'کلید ایجنتی نامعتبر است' });
  }

  // مسیر نسبی به mount — داخل adminRouter همان /products، /articles/... است
  const relPath = req.baseUrl ? req.path : req.path.replace(/^\/api\/admin/, '');

  // bulk می‌تواند حذف گروهی بکند → برای ایجنت ممنوع
  if (/^\/(articles|blogs)\/bulk$/.test(relPath)) {
    return res.status(403).json({ success: false, message: 'این مسیر برای دسترسی ایجنتی مجاز نیست' });
  }

  const allowed = ALLOWED.some(([m, rx]) => m === req.method && rx.test(relPath));
  if (!allowed) {
    return res.status(403).json({ success: false, message: 'این مسیر برای دسترسی ایجنتی مجاز نیست' });
  }

  if (!AGENT_USER_ID) {
    return res.status(500).json({ success: false, message: 'AGENT_USER_ID تنظیم نشده است' });
  }

  try {
    const user = await User.findById(AGENT_USER_ID).select('-password');
    if (!user || user.status !== 'active' || user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'کاربر ایجنتی معتبر نیست' });
    }
    req.user = user;
    req.agentAuth = true;
    next();
  } catch (err) {
    next(err);
  }
};