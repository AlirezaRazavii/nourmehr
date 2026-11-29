// backend/middleware/snappayFeedAuth.js
/**
 * احراز هویت خوراک جست‌وجوی اسنپ‌پی.
 * مستندات: «می‌توانید اطلاعات مورد نیاز را در Headers قرار دهید».
 *
 * رفتار:
 *  - اگر SNAPPAY_FEED_TOKEN در env ست نشده باشد → فید باز است (دادهٔ عمومی محصول).
 *  - اگر ست شده باشد → یکی از این‌ها باید درست باشد:
 *      Authorization: Bearer <token>
 *      X-Feed-Token: <token>
 *      ?token=<token>   (فقط برای ابزارهایی که هدر نمی‌فرستند)
 */
const crypto = require('crypto');

const TOKEN = String(process.env.SNAPPAY_FEED_TOKEN || '').trim();

const safeEqual = (a, b) => {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

let warned = false;

module.exports = (req, res, next) => {
  if (!TOKEN) {
    if (!warned && process.env.NODE_ENV === 'production') {
      warned = true;
      console.warn('🟡 [snappayFeed] SNAPPAY_FEED_TOKEN ست نشده — فید بدون توکن باز است.');
    }
    return next();
  }

  const header = String(req.headers.authorization || '');
  const bearer = /^Bearer\s+(.+)$/i.exec(header);
  const provided = String(
    (bearer && bearer[1]) || req.headers['x-feed-token'] || req.query.token || ''
  ).trim();

  if (provided && safeEqual(provided, TOKEN)) return next();

  res.set('WWW-Authenticate', 'Bearer');
  return res.status(401).json({ success: false, message: 'توکن فید نامعتبر است' });
};