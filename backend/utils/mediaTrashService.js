// backend/utils/mediaTrashService.js
/**
 * انتقال یک رسانه به سطل زباله — تک‌منبع حقیقت برای همهٔ حذف‌ها.
 *
 * هم پنل رسانه از این استفاده می‌کند، هم حذف‌های خودکار سیستم
 * (عوض‌شدن عکس اسلاید هیرو، حذف عکس محصول/دسته). پس هر حذفی
 * تا ۳۰ روز قابل بازگردانی است.
 *
 * ترتیب ضد از‌دست‌رفتن داده:
 *   خواندن → نوشتن در سطل → ثبت سند → حذف اصل
 * اگر ثبت سند خطا دهد، فایل سطل پاک می‌شود و اصل دست‌نخورده می‌ماند.
 *
 * maxAge: حذف‌های خودکار بلافاصله بعد از تغییر دیتابیس رخ می‌دهند، ولی
 * ایندکس ارجاع ۵ دقیقه کش دارد. با maxAge کوچک، یک بار بازسازی می‌شود و
 * بقیهٔ فایل‌های همان دسته از همان نسخه استفاده می‌کنند (نه ۲۰ اسکن).
 */
const MediaTrash = require('../models/MediaTrash');
const store = require('./mediaStore');
const refs = require('./mediaReferences');

const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

// از آدرس عمومی به کلید رسانه — همان استخراج‌گرِ تست‌شدهٔ اسکن ارجاع
const keyFromUrl = (url) => {
  const set = refs.keysInText(String(url || ''));
  return set.size ? [...set][0] : null;
};

const trashKey = async (rawKey, { reason = 'manual', by = '', maxAge } = {}) => {
  const key = String(rawKey || '');
  const parsed = store.parseKey(key);
  if (!parsed) return { key, status: 'invalid', message: 'کلید نامعتبر' };

  const { index } = await refs.getIndex(maxAge === undefined ? {} : { maxAge });
  const usages = index.get(key) || [];
  if (usages.some((u) => u.protected)) {
    return { key, status: 'protected', message: 'اسنپ‌شات تاریخی سفارش است و حذف نمی‌شود', usages };
  }
  if (usages.length) {
    return { key, status: 'in-use', message: 'این فایل در حال استفاده است', usages };
  }
  if (!(await store.exists(key))) return { key, status: 'missing', message: 'فایل پیدا نشد' };

  const already = await MediaTrash.findOne({ key }).select('_id').lean();
  if (already) return { key, status: 'conflict', message: 'هم‌نام آن در سطل هست؛ اول سطل را خالی کنید' };

  let buffer;
  try { buffer = await store.readBuffer(key); } catch (e) {
    return { key, status: 'read-error', message: 'خواندن فایل ممکن نشد' };
  }

  let rel;
  try { rel = await store.writeTrash(parsed.store, parsed.filename, buffer); } catch (e) {
    return { key, status: 'trash-error', message: 'نوشتن در سطل ممکن نشد' };
  }

  try {
    await MediaTrash.create({
      key,
      store: parsed.store,
      filename: parsed.filename,
      originalUrl: store.publicUrl(parsed.store, parsed.filename),
      trashPath: rel,
      size: buffer.length,
      contentType: store.contentTypeOf(parsed.filename),
      deletedBy: by,
      reason,
      deletedAt: new Date(),
      expiresAt: new Date(Date.now() + TRASH_DAYS * DAY),
    });
  } catch (e) {
    await store.removeTrash(parsed.store, parsed.filename);
    return { key, status: 'doc-error', message: 'ثبت در سطل ممکن نشد' };
  }

  const removed = await store.removeOriginal(key);
  if (!removed) return { key, status: 'remove-error', message: 'حذف اصل ممکن نشد (در سطل موجود است)' };

  return { key, status: 'trashed', bytes: buffer.length };
};

module.exports = { trashKey, keyFromUrl, TRASH_DAYS };