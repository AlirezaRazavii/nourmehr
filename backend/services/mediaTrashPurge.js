// backend/services/mediaTrashPurge.js
/**
 * پاک‌سازی خودکار سطل زبالهٔ رسانه.
 *
 * دو کار می‌کند:
 *  ۱) هر سندی که expiresAt آن گذشته → فایل + سند با هم حذف می‌شوند.
 *     (ایندکس TTL مونگو کافی نیست؛ فقط سند را می‌برد و فایل یتیم می‌ماند.)
 *  ۲) جاروی فایل‌های بی‌سند: اگر پروسه بین «نوشتن در سطل» و «ثبت سند»
 *     قطع شده باشد، فایل بی‌صاحب می‌ماند؛ بعد از گذشت مهلت، پاک می‌شود.
 */
const MediaTrash = require('../models/MediaTrash');
const store = require('../utils/mediaStore');

const RETENTION_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const EVERY = 6 * 60 * 60 * 1000; // هر ۶ ساعت

const runMediaTrashPurge = async () => {
  let purged = 0;
  let freed = 0;
  let swept = 0;
  try {
    const now = new Date();
    const expired = await MediaTrash.find({ expiresAt: { $lte: now } }).limit(500).lean();
    for (const doc of expired) {
      await store.removeTrash(doc.store, doc.filename);
      await MediaTrash.deleteOne({ _id: doc._id });
      purged += 1;
      freed += Number(doc.size) || 0;
    }

    // جاروی فایل‌های بی‌سندِ قدیمی
    const files = await store.listTrashFiles();
    if (files.length) {
      const keys = files.map((f) => `${f.store}:${f.filename}`);
      const docs = await MediaTrash.find({ key: { $in: keys } }).select('key').lean();
      const known = new Set(docs.map((d) => d.key));
      const cutoff = Date.now() - RETENTION_DAYS * DAY;
      for (const f of files) {
        const key = `${f.store}:${f.filename}`;
        if (known.has(key)) continue;
        if (new Date(f.mtime).getTime() > cutoff) continue;
        await store.removeTrash(f.store, f.filename);
        swept += 1;
        freed += Number(f.size) || 0;
      }
    }

    if (purged || swept) {
      console.log(`[mediaTrashPurge] ${purged} منقضی + ${swept} بی‌سند پاک شد (${(freed / 1048576).toFixed(2)} MB)`);
    }
    return { purged, swept, freed };
  } catch (err) {
    console.error('[mediaTrashPurge] error:', err.message);
    return { purged, swept, freed };
  }
};

const startMediaTrashPurge = () => {
  const t = setTimeout(() => runMediaTrashPurge(), 20_000);
  if (typeof t.unref === 'function') t.unref();
  const timer = setInterval(() => runMediaTrashPurge(), EVERY);
  if (typeof timer.unref === 'function') timer.unref();
  console.log('🟢 Media trash purge فعال شد (هر ۶ ساعت، مهلت ۳۰ روز)');
};

module.exports = { runMediaTrashPurge, startMediaTrashPurge, RETENTION_DAYS };