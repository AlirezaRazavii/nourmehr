// backend/controllers/admin/orderingController.js
/**
 * چیدمان دستی محصولات — API پنل ادمین.
 *
 * حوزه‌ها (scope):
 *   global                  → «همهٔ محصولات» (پایهٔ همه‌جا)
 *   category:<categoryId>    → یک دسته + همهٔ زیردسته‌هایش (لیست تخت)
 *   collection:<collectionId>→ یک کالکشن
 *
 * قاعده‌ها:
 *  • فقط محصولاتی که واقعاً در همان حوزه هستند پذیرفته می‌شوند (ضد شناسهٔ بیگانه).
 *  • ذخیره = upsert یک سند؛ کاتالوگ دست‌نخورده می‌ماند.
 *  • بعد از ذخیره، کش لیست محصولات/کالکشن‌ها و کش چیدمان باطل می‌شود.
 */
const mongoose = require('mongoose');
const Product = require('../../models/Product');
const Category = require('../../models/Category');
const Collection = require('../../models/Collection');
const ProductOrder = require('../../models/ProductOrder');
const Order = require('../../models/Order');
const {
  GLOBAL_SCOPE, isValidScope, parseScope, categoryScope, collectionScope,
  readConfig, resolveConfig, isCustom, applyBlocks, catIdOf,
  invalidateOrdering, MAX_IDS,
} = require('../../utils/productOrdering');
const { invalidateProductCache, delByPrefix } = require('../../utils/cache');

const VISIBLE = { status: { $ne: 'inactive' } };
const CARD_FIELDS = 'name slug mainImage price oldPrice discountPercent status stock category collections createdAt viewsCount ratingAverage ratingCount';

const MAX_PINS = 100;
const MAX_CATS = 500;

/* ⭐ Product فیلد soldCount ندارد؛ تعداد فروش را از سفارش‌های پرداخت‌شده
   می‌شماریم تا «پرفروش‌ترین» در مرتب‌سازی خودکار واقعی باشد، نه حدسی. */
const soldCounts = async () => {
  try {
    const rows = await Order.aggregate([
      { $match: { paymentStatus: 'paid' } },
      { $unwind: '$items' },
      { $group: { _id: '$items.product', qty: { $sum: '$items.quantity' } } },
    ]);
    return new Map(rows.map((r) => [String(r._id), Number(r.qty) || 0]));
  } catch (e) {
    return new Map();
  }
};

/* شناسه‌ها → آرایهٔ یکتای رشته‌ای معتبر؛ در صورت خطا null برمی‌گرداند */
const cleanIds = (raw, max) => {
  if (!Array.isArray(raw)) return null;
  if (raw.length > max) return null;
  const out = [];
  const seen = new Set();
  for (const v of raw) {
    const id = String(v || '');
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
};

const ok = (res, payload) => res.json({ success: true, ...payload });
const fail = (res, code, message) => res.status(code).json({ success: false, message });

const pickFa = (v) => (!v ? '' : typeof v === 'string' ? v : (v.fa || v.en || ''));
const actorOf = (req) =>
  String((req.user && (req.user.name || req.user.email || req.user.phone)) || '').slice(0, 120);

const bustCaches = (scope) => {
  invalidateOrdering(scope);
  invalidateOrdering(GLOBAL_SCOPE);
  invalidateProductCache();
  delByPrefix('public:collection');
  delByPrefix('public:home-collections');
};

/* ------------------------- نوادگان یک دسته -------------------------
 * Category.parents آرایه است (چند والد / چند سطح). پیمایش عرضی با
 * محافظ حلقه تا دسته‌های حلقه‌ای سرور را گیر نیندازند. */
const descendantIds = (rootId, cats) => {
  const root = String(rootId);
  const out = new Set([root]);
  let frontier = [root];
  let guard = 0;
  while (frontier.length && guard < 50) {
    guard += 1;
    const next = [];
    for (const c of cats) {
      const id = String(c._id);
      if (out.has(id)) continue;
      const parents = (c.parents || []).map(String);
      if (parents.some((p) => frontier.includes(p))) {
        out.add(id);
        next.push(id);
      }
    }
    frontier = next;
  }
  return out;
};

/* همهٔ محصولات قابل‌نمایش + دسته‌ها + کالکشن‌ها — یک‌بار برای همهٔ حوزه‌ها */
const loadWorld = async () => {
  const [products, cats, cols, sold] = await Promise.all([
    Product.find(VISIBLE).select(CARD_FIELDS).sort({ createdAt: -1, _id: -1 }).lean(),
    Category.find({}).select('name slug status parents sortOrder').lean(),
    Collection.find({}).select('name slug status sortOrder').lean(),
    soldCounts(),
  ]);
  return { products, cats, cols, sold };
};

/* دسته‌های حاضر در این حوزه، به ترتیب بلوک‌های ذخیره‌شده بعد ترتیب ظهور */
const blocksOf = (pool, catOrder, cats) => {
  const nameOf = new Map(cats.map((c) => [String(c._id), c]));
  const counts = new Map();
  const appearance = [];
  for (const p of pool) {
    const id = catIdOf(p);
    if (!id) continue;
    if (!counts.has(id)) { counts.set(id, 0); appearance.push(id); }
    counts.set(id, counts.get(id) + 1);
  }
  const rank = new Map();
  (catOrder || []).forEach((c, i) => { const k = String(c); if (!rank.has(k)) rank.set(k, i); });
  const sorted = appearance.slice().sort((a, b) => {
    const ra = rank.has(a) ? rank.get(a) : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(b) ? rank.get(b) : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return appearance.indexOf(a) - appearance.indexOf(b);
  });
  return sorted.map((id) => {
    const c = nameOf.get(id);
    return {
      id,
      label: c ? (pickFa(c.name) || c.slug) : 'بدون دسته',
      slug: c ? c.slug : '',
      count: counts.get(id) || 0,
      ranked: rank.has(id),
    };
  });
};

const productsOfScope = (parsed, world) => {
  if (!parsed) return [];
  if (parsed.kind === 'global') return world.products;
  if (parsed.kind === 'category') {
    const set = descendantIds(parsed.id, world.cats);
    return world.products.filter((p) => set.has(String(p.category)));
  }
  const id = String(parsed.id);
  return world.products.filter((p) => (p.collections || []).some((c) => String(c) === id));
};

// GET /api/admin/ordering/scopes
exports.listScopes = async (req, res) => {
  try {
    const world = await loadWorld();
    const saved = await ProductOrder.find({}).select('scope productIds').lean();
    const savedMap = new Map(saved.map((d) => [d.scope, (d.productIds || []).length]));

    const rows = [{
      scope: GLOBAL_SCOPE,
      kind: 'global',
      id: null,
      label: 'همهٔ محصولات',
      total: world.products.length,
      customCount: savedMap.get(GLOBAL_SCOPE) || 0,
    }];

    for (const c of world.cats.filter((x) => x.status === 'active').sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))) {
      const scope = categoryScope(c._id);
      rows.push({
        scope, kind: 'category', id: String(c._id),
        label: pickFa(c.name) || c.slug,
        slug: c.slug,
        total: productsOfScope(parseScope(scope), world).length,
        customCount: savedMap.get(scope) || 0,
      });
    }

    for (const c of world.cols.filter((x) => x.status === 'active').sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))) {
      const scope = collectionScope(c._id);
      rows.push({
        scope, kind: 'collection', id: String(c._id),
        label: pickFa(c.name) || c.slug,
        slug: c.slug,
        total: productsOfScope(parseScope(scope), world).length,
        customCount: savedMap.get(scope) || 0,
      });
    }

    return ok(res, { data: rows });
  } catch (e) {
    console.error('[ordering] scopes error:', e.message);
    return fail(res, 500, 'خطا در خواندن حوزه‌های چیدمان');
  }
};

// GET /api/admin/ordering?scope=global
exports.getOrder = async (req, res) => {
  try {
    const scope = String(req.query.scope || GLOBAL_SCOPE);
    const parsed = parseScope(scope);
    if (!parsed) return fail(res, 400, 'حوزهٔ چیدمان نامعتبر است');

    const world = await loadWorld();
    const pool = productsOfScope(parsed, world);
    const own = await readConfig(scope);
    const cfg = await resolveConfig(scope);
    const ordered = applyBlocks(pool, cfg);
    const rank = new Map(cfg.ids.map((id, i) => [String(id), i]));
    const pinSet = new Set(cfg.pins.map(String));
    const catName = new Map(world.cats.map((c) => [String(c._id), pickFa(c.name) || c.slug]));

    return ok(res, {
      scope,
      kind: parsed.kind,
      customIds: cfg.ids,
      categoryOrder: cfg.cats,
      pins: cfg.pins,
      hasCustom: isCustom(own),
      inheritsGlobal: !isCustom(own) && parsed.kind !== 'global',
      blocks: blocksOf(pool, cfg.cats, world.cats),
      total: ordered.length,
      data: ordered.map((p) => ({
        _id: String(p._id),
        name: p.name,
        slug: p.slug,
        mainImage: p.mainImage || '',
        price: p.price,
        oldPrice: p.oldPrice || 0,
        discountPercent: p.discountPercent || 0,
        status: p.status,
        stock: p.stock,
        createdAt: p.createdAt,
        categoryId: catIdOf(p),
        categoryName: catName.get(catIdOf(p)) || 'بدون دسته',
        viewsCount: Number(p.viewsCount) || 0,
        ratingAverage: Number(p.ratingAverage) || 0,
        ratingCount: Number(p.ratingCount) || 0,
        sold: world.sold.get(String(p._id)) || 0,
        placed: rank.has(String(p._id)),
        pinned: pinSet.has(String(p._id)),
      })),
    });
  } catch (e) {
    console.error('[ordering] get error:', e.message);
    return fail(res, 500, 'خطا در خواندن چیدمان');
  }
};

// PUT /api/admin/ordering   { scope, productIds }
exports.saveOrder = async (req, res) => {
  try {
    const body = req.body || {};
    const scope = String(body.scope || '');
    const parsed = parseScope(scope);
    if (!parsed) return fail(res, 400, 'حوزهٔ چیدمان نامعتبر است');

    const ids = cleanIds(body.productIds, MAX_IDS);
    if (!ids) return fail(res, 400, `فهرست محصولات نامعتبر است (حداکثر ${MAX_IDS}، شناسهٔ معتبر)`);

    // اگر کلید فرستاده شد اعتبارسنجی می‌شود؛ نفرستادن = دست‌نخورده می‌ماند
    const wantsPins = body.pins !== undefined;
    const wantsCats = body.categoryOrder !== undefined;
    const pins = wantsPins ? cleanIds(body.pins, MAX_PINS) : null;
    const cats = wantsCats ? cleanIds(body.categoryOrder, MAX_CATS) : null;
    if (wantsPins && !pins) return fail(res, 400, `فهرست سنجاق‌ها نامعتبر است (حداکثر ${MAX_PINS})`);
    if (wantsCats && !cats) return fail(res, 400, `ترتیب دسته‌ها نامعتبر است (حداکثر ${MAX_CATS})`);

    // فقط محصولات/دسته‌های همین حوزه پذیرفته می‌شوند
    const world = await loadWorld();
    const pool = productsOfScope(parsed, world);
    const allowed = new Set(pool.map((p) => String(p._id)));
    const allowedCats = new Set(pool.map((p) => catIdOf(p)).filter(Boolean));

    const foreign = ids.filter((id) => !allowed.has(id));
    if (foreign.length) return fail(res, 400, `${foreign.length} محصول در این حوزه نیستند و ذخیره نشدند`);
    if (pins) {
      const bad = pins.filter((id) => !allowed.has(id));
      if (bad.length) return fail(res, 400, `${bad.length} سنجاق در این حوزه نیستند`);
    }
    if (cats) {
      const bad = cats.filter((id) => !allowedCats.has(id));
      if (bad.length) return fail(res, 400, `${bad.length} دسته در این حوزه محصول ندارند`);
    }

    const set = { scope, productIds: ids, updatedBy: actorOf(req) };
    if (pins) set.pins = pins;
    if (cats) set.categoryOrder = cats;

    await ProductOrder.updateOne(
      { scope },
      { $set: set },
      { upsert: true, setDefaultsOnInsert: true }
    );

    bustCaches(scope);
    return ok(res, {
      scope,
      count: ids.length,
      pins: pins ? pins.length : undefined,
      categoryOrder: cats ? cats.length : undefined,
      message: 'چیدمان ذخیره شد',
    });
  } catch (e) {
    console.error('[ordering] save error:', e.message);
    return fail(res, 500, 'خطا در ذخیرهٔ چیدمان');
  }
};

// DELETE /api/admin/ordering?scope=category:<id>
exports.resetOrder = async (req, res) => {
  try {
    const scope = String(req.query.scope || '');
    if (!isValidScope(scope)) return fail(res, 400, 'حوزهٔ چیدمان نامعتبر است');
    const r = await ProductOrder.deleteOne({ scope });
    bustCaches(scope);
    return ok(res, {
      scope,
      removed: r.deletedCount || 0,
      message: scope === GLOBAL_SCOPE ? 'چیدمان سراسری پاک شد' : 'چیدمان اختصاصی پاک شد؛ از چیدمان سراسری ارث می‌برد',
    });
  } catch (e) {
    console.error('[ordering] reset error:', e.message);
    return fail(res, 500, 'خطا در پاک‌کردن چیدمان');
  }
};



exports.copyOrder = async (req, res) => {
  try {
    const body = req.body || {};
    const from = String(body.from || '');
    const to = String(body.to || '');
    if (!isValidScope(from) || !isValidScope(to)) return fail(res, 400, 'حوزهٔ مبدأ یا مقصد نامعتبر است');
    if (from === to) return fail(res, 400, 'مبدأ و مقصد یکی هستند');

    const src = await resolveConfig(from);
    if (!isCustom(src)) return fail(res, 400, 'حوزهٔ مبدأ چیدمانی ندارد');

    const world = await loadWorld();
    const pool = productsOfScope(parseScope(to), world);
    const allowed = new Set(pool.map((p) => String(p._id)));
    const allowedCats = new Set(pool.map((p) => catIdOf(p)).filter(Boolean));

    const ids = src.ids.filter((id) => allowed.has(id));
    const pins = src.pins.filter((id) => allowed.has(id)).slice(0, MAX_PINS);
    const cats = src.cats.filter((id) => allowedCats.has(id)).slice(0, MAX_CATS);

    await ProductOrder.updateOne(
      { scope: to },
      { $set: { scope: to, productIds: ids, pins, categoryOrder: cats, updatedBy: actorOf(req) } },
      { upsert: true, setDefaultsOnInsert: true }
    );

    bustCaches(to);
    return ok(res, {
      from, to,
      count: ids.length,
      pins: pins.length,
      categoryOrder: cats.length,
      skipped: src.ids.length - ids.length,
      message: 'چیدمان کپی شد',
    });
  } catch (e) {
    console.error('[ordering] copy error:', e.message);
    return fail(res, 500, 'خطا در کپی چیدمان');
  }
};