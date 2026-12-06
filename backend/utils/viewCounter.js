const crypto = require('crypto');
const ViewLog = require('../models/ViewLog');

// پنجرهٔ یکتاسازی بازدید — با env قابل تغییر (پیش‌فرض ۳۰ دقیقه)
const envNum = Number(process.env.VIEW_WINDOW_MINUTES);
const WINDOW_MINUTES = Number.isFinite(envNum) && envNum > 0 ? envNum : 30;
const WINDOW_MS = WINDOW_MINUTES * 60 * 1000;

const SALT = process.env.VIEW_SALT || process.env.JWT_SECRET || 'nourmehr-view-salt';

const BOT_UA = /bot|crawler|crawling|spider|slurp|curl|wget|python-requests|headless|lighthouse|facebookexternalhit|preview/i;

const isBotRequest = (req) => BOT_UA.test(String((req && req.headers && req.headers['user-agent']) || ''));

// کاربر لاگین‌کرده → آیدی کاربر؛ مهمان → هشِ IP + User-Agent (IP خام ذخیره نمی‌شود)
const buildViewerKey = (req) => {
  const uid = req && req.user && req.user._id ? String(req.user._id) : '';
  if (uid) return 'u:' + uid;
  const ip = String((req && req.ip) || '');
  const ua = String((req && req.headers && req.headers['user-agent']) || '');
  const hash = crypto.createHash('sha256').update(SALT + '|' + ip + '|' + ua).digest('hex');
  return 'g:' + hash.slice(0, 32);
};

const isDuplicateKey = (e) => !!e && (e.code === 11000 || /E11000/i.test(String(e.message || '')));

/**
 * شمارش یک بازدید یکتا.
 * @param {Model} Model      مدل مانگوس (Article / Blog / Product)
 * @param {string} entityType مثلاً 'article'
 * @param {string} entityId  آیدی سند
 * @param {Request} req      درخواست اکسپرس (برای شناسایی بیننده)
 * @returns {Promise<{counted:boolean, viewsCount?:number, bot?:boolean}>}
 */
async function countView(Model, entityType, entityId, req) {
  if (!Model || !entityId) return { counted: false };
  if (isBotRequest(req)) return { counted: false, bot: true };

  const bucket = Math.floor(Date.now() / WINDOW_MS);
  const viewerKey = buildViewerKey(req);

  try {
    await ViewLog.create({ entityType: entityType, entityId: entityId, viewerKey: viewerKey, bucket: bucket });
  } catch (e) {
    // کلید تکراری = همین حالا شمرده شده؛ کاملاً طبیعی است
    if (!isDuplicateKey(e)) console.error('[viewCounter] log error:', e.message);
    return { counted: false };
  }

  try {
    const doc = await Model.findByIdAndUpdate(entityId, { $inc: { viewsCount: 1 } }, { new: true }).select('viewsCount').lean();
    return { counted: true, viewsCount: doc ? doc.viewsCount : null };
  } catch (e) {
    console.error('[viewCounter] increment error:', e.message);
    return { counted: false };
  }
}

module.exports = { countView, isBotRequest, buildViewerKey, WINDOW_MINUTES };