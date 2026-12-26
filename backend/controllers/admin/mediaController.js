// backend/controllers/admin/mediaController.js
/**
 * مدیریت رسانهٔ پنل ادمین — کتابخانه، آمار، «کجا استفاده شده؟» و حذف به سطل.
 *
 * قانون طلایی: هیچ فایلی که به‌جایی وصل است حذف نمی‌شود. حتی اگر ادمین
 * انتخابش کند، با دلیل رد می‌شود. اسنپ‌شات سفارش‌ها هم کلاً محافظت‌شده‌اند.
 *
 * ترتیب حذف (ضد از‌دست‌رفتن داده):
 *   خواندن فایل → نوشتن در سطل → ثبت سند سطل → حذف اصل
 * اگر هر مرحله خطا دهد، فایل اصلی سر جایش می‌ماند.
 */
const MediaTrash = require('../../models/MediaTrash');
const store = require('../../utils/mediaStore');
const refs = require('../../utils/mediaReferences');

const TRASH_DAYS = 30;
const ORPHAN_MIN_AGE_DAYS = 7;
const MAX_LIST = 5000;
const MAX_BULK = 100;
const DAY = 24 * 60 * 60 * 1000;

const ok = (res, payload) => res.json({ success: true, ...payload });
const fail = (res, code, message) => res.status(code).json({ success: false, message });

const actorOf = (req) =>
  String((req.user && (req.user.name || req.user.email || req.user.phone)) || '').slice(0, 120);

const clampInt = (v, def, min, max) => {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
};

/* ------------------------- فهرست + برچسب ارجاع ------------------------- */
const annotate = async ({ force = false } = {}) => {
  const [items, { index, stats }] = await Promise.all([
    store.listAll(),
    refs.getIndex({ force }),
  ]);
  const capped = items.slice(0, MAX_LIST);
  return {
    items: capped.map((it) => {
      const usages = index.get(it.key) || [];
      return {
        ...it,
        refsCount: usages.length,
        protectedRef: usages.some((u) => u.protected),
        orphan: usages.length === 0,
        ageDays: Math.floor((Date.now() - new Date(it.mtime).getTime()) / DAY),
      };
    }),
    scan: stats,
    truncated: items.length > MAX_LIST,
  };
};

// GET /api/admin/media
exports.listMedia = async (req, res) => {
  try {
    const { items, scan, truncated } = await annotate({ force: req.query.refresh === '1' });

    const storeFilter = String(req.query.store || '').trim();
    const status = String(req.query.status || 'all').trim();
    const q = String(req.query.q || '').trim().toLowerCase();
    const sort = String(req.query.sort || 'newest').trim();
    const page = clampInt(req.query.page, 1, 1, 100000);
    const size = clampInt(req.query.size, 60, 1, 200);

    let list = items;
    if (store.STORES.includes(storeFilter)) list = list.filter((i) => i.store === storeFilter);
    if (status === 'orphan') list = list.filter((i) => i.orphan);
    else if (status === 'used') list = list.filter((i) => !i.orphan && !i.protectedRef);
    else if (status === 'protected') list = list.filter((i) => i.protectedRef);
    if (q) list = list.filter((i) => i.filename.toLowerCase().includes(q));

    const cmp = {
      newest: (a, b) => new Date(b.mtime) - new Date(a.mtime),
      oldest: (a, b) => new Date(a.mtime) - new Date(b.mtime),
      largest: (a, b) => b.size - a.size,
      smallest: (a, b) => a.size - b.size,
      name: (a, b) => a.filename.localeCompare(b.filename),
    }[sort] || ((a, b) => new Date(b.mtime) - new Date(a.mtime));
    list = [...list].sort(cmp);

    const total = list.length;
    const skip = (page - 1) * size;
    return ok(res, {
      data: list.slice(skip, skip + size),
      total,
      page,
      size,
      totalPages: Math.max(1, Math.ceil(total / size)),
      scan,
      truncated,
      stores: store.STORES,
    });
  } catch (e) {
    console.error('[media] list error:', e.message);
    return fail(res, 500, 'خطا در خواندن کتابخانهٔ رسانه');
  }
};

// GET /api/admin/media/stats
exports.mediaStats = async (req, res) => {
  try {
    const { items, scan } = await annotate({ force: req.query.refresh === '1' });
    const byStore = {};
    for (const s of store.STORES) byStore[s] = { count: 0, bytes: 0, orphanCount: 0, orphanBytes: 0 };
    let orphanCount = 0, orphanBytes = 0, usedCount = 0, protectedCount = 0;
    for (const it of items) {
      const b = byStore[it.store];
      b.count += 1; b.bytes += it.size;
      if (it.orphan) { b.orphanCount += 1; b.orphanBytes += it.size; orphanCount += 1; orphanBytes += it.size; }
      else if (it.protectedRef) protectedCount += 1;
      else usedCount += 1;
    }
    const [trashAgg] = await MediaTrash.aggregate([
      { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: '$size' } } },
    ]);
    const trashDisk = await store.trashStat();

    return ok(res, {
      byStore,
      total: { count: items.length, bytes: items.reduce((n, i) => n + i.size, 0) },
      referenced: usedCount,
      protectedFiles: protectedCount,
      orphans: { count: orphanCount, bytes: orphanBytes },
      trash: {
        count: (trashAgg && trashAgg.count) || 0,
        bytes: (trashAgg && trashAgg.bytes) || 0,
        filesOnDisk: trashDisk.count,
        diskBytes: trashDisk.bytes,
        retentionDays: TRASH_DAYS,
      },
      scan,
      note: 'سطل زباله فضا آزاد نمی‌کند؛ فقط جابه‌جا می‌کند. برای آزادسازی واقعی باید سطل را خالی کنید.',
    });
  } catch (e) {
    console.error('[media] stats error:', e.message);
    return fail(res, 500, 'خطا در محاسبهٔ آمار رسانه');
  }
};

// GET /api/admin/media/usage?key=products:xxx.webp
exports.mediaUsage = async (req, res) => {
  try {
    const key = String(req.query.key || '');
    const parsed = store.parseKey(key);
    if (!parsed) return fail(res, 400, 'کلید رسانه نامعتبر است');
    const check = await refs.checkKey(key);
    return ok(res, {
      key,
      store: parsed.store,
      filename: parsed.filename,
      url: store.publicUrl(parsed.store, parsed.filename),
      exists: await store.exists(key),
      ...check,
    });
  } catch (e) {
    console.error('[media] usage error:', e.message);
    return fail(res, 500, 'خطا در بررسی ارجاع‌ها');
  }
};

/* ------------------------- حذف یک فایل به سطل ------------------------- */
const trashOne = async (key, { reason, by }) => {
  const parsed = store.parseKey(key);
  if (!parsed) return { key, status: 'invalid', message: 'کلید نامعتبر' };

  const check = await refs.checkKey(key);
  if (check.protectedRef) {
    return { key, status: 'protected', message: 'اسنپ‌شات تاریخی سفارش است و حذف نمی‌شود', usages: check.usages };
  }
  if (check.referenced) {
    return { key, status: 'in-use', message: 'این فایل در حال استفاده است', usages: check.usages };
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
    // سند ثبت نشد → فایل سطل را بردار تا یتیم نشود؛ اصل دست‌نخورده می‌ماند
    await store.removeTrash(parsed.store, parsed.filename);
    return { key, status: 'doc-error', message: 'ثبت در سطل ممکن نشد' };
  }

  const removed = await store.removeOriginal(key);
  if (!removed) return { key, status: 'remove-error', message: 'حذف اصل ممکن نشد (در سطل موجود است)' };

  return { key, status: 'trashed', bytes: buffer.length };
};

// POST /api/admin/media/delete   { keys: [...], reason?: 'manual'|'orphan' }
exports.deleteMedia = async (req, res) => {
  try {
    const keys = Array.isArray(req.body && req.body.keys) ? req.body.keys : [];
    if (!keys.length) return fail(res, 400, 'هیچ فایلی انتخاب نشده است');
    if (keys.length > MAX_BULK) return fail(res, 400, `حداکثر ${MAX_BULK} فایل در هر درخواست`);
    const reason = req.body.reason === 'orphan' ? 'orphan' : 'manual';
    const by = actorOf(req);

    const results = [];
    for (const key of keys.slice(0, MAX_BULK)) {
      results.push(await trashOne(String(key), { reason, by }));
    }
    refs.invalidate();
    const trashed = results.filter((r) => r.status === 'trashed');
    return ok(res, {
      results,
      trashedCount: trashed.length,
      freedBytes: trashed.reduce((n, r) => n + (r.bytes || 0), 0),
      retentionDays: TRASH_DAYS,
    });
  } catch (e) {
    console.error('[media] delete error:', e.message);
    return fail(res, 500, 'خطا در حذف رسانه');
  }
};

// POST /api/admin/media/purge-orphans  { minAgeDays?, dryRun? }
exports.purgeOrphans = async (req, res) => {
  try {
    const minAgeDays = clampInt(req.body && req.body.minAgeDays, ORPHAN_MIN_AGE_DAYS, 1, 3650);
    const dryRun = req.body && req.body.dryRun === true;
    const { items } = await annotate({ force: true });
    const targets = items.filter((i) => i.orphan && i.ageDays >= minAgeDays);

    if (dryRun) {
      return ok(res, {
        dryRun: true,
        minAgeDays,
        count: targets.length,
        bytes: targets.reduce((n, i) => n + i.size, 0),
        keys: targets.map((i) => i.key).slice(0, MAX_BULK),
      });
    }
    if (!targets.length) return ok(res, { results: [], trashedCount: 0, freedBytes: 0, minAgeDays });
    if (targets.length > MAX_BULK) {
      return fail(res, 400, `${targets.length} فایل یتیم پیدا شد؛ حداکثر ${MAX_BULK} تا در هر بار. دوباره اجرا کنید.`);
    }
    const by = actorOf(req);
    const results = [];
    for (const it of targets) results.push(await trashOne(it.key, { reason: 'orphan', by }));
    refs.invalidate();
    const trashed = results.filter((r) => r.status === 'trashed');
    return ok(res, {
      results,
      minAgeDays,
      trashedCount: trashed.length,
      freedBytes: trashed.reduce((n, r) => n + (r.bytes || 0), 0),
      retentionDays: TRASH_DAYS,
    });
  } catch (e) {
    console.error('[media] purge error:', e.message);
    return fail(res, 500, 'خطا در پاک‌سازی یتیم‌ها');
  }
};