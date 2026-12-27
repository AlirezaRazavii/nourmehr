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
const {
  GLOBAL_SCOPE, isValidScope, parseScope, categoryScope, collectionScope,
  loadIds, applyOrder, invalidateOrdering, MAX_IDS,
} = require('../../utils/productOrdering');
const { invalidateProductCache, delByPrefix } = require('../../utils/cache');

const VISIBLE = { status: { $ne: 'inactive' } };
const CARD_FIELDS = 'name slug mainImage price status stock category collections createdAt';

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
  const [products, cats, cols] = await Promise.all([
    Product.find(VISIBLE).select(CARD_FIELDS).sort({ createdAt: -1, _id: -1 }).lean(),
    Category.find({}).select('name slug status parents sortOrder').lean(),
    Collection.find({}).select('name slug status sortOrder').lean(),
  ]);
  return { products, cats, cols };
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
    const customIds = await loadIds(scope);
    const ordered = applyOrder(pool, customIds.length ? customIds : await loadIds(GLOBAL_SCOPE));
    const rank = new Map(customIds.map((id, i) => [String(id), i]));

    return ok(res, {
      scope,
      kind: parsed.kind,
      customIds,
      hasCustom: customIds.length > 0,
      inheritsGlobal: !customIds.length && parsed.kind !== 'global',
      total: ordered.length,
      data: ordered.map((p) => ({
        _id: String(p._id),
        name: p.name,
        slug: p.slug,
        mainImage: p.mainImage || '',
        price: p.price,
        status: p.status,
        stock: p.stock,
        createdAt: p.createdAt,
        placed: rank.has(String(p._id)),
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

    if (!Array.isArray(body.productIds)) return fail(res, 400, 'فهرست محصولات نامعتبر است');
    if (body.productIds.length > MAX_IDS) return fail(res, 400, `حداکثر ${MAX_IDS} محصول در هر چیدمان`);

    const ids = [];
    const seen = new Set();
    for (const raw of body.productIds) {
      const id = String(raw || '');
      if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 400, 'شناسهٔ محصول نامعتبر است');
      if (seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }

    // فقط محصولاتِ همین حوزه پذیرفته می‌شوند
    const world = await loadWorld();
    const allowed = new Set(productsOfScope(parsed, world).map((p) => String(p._id)));
    const foreign = ids.filter((id) => !allowed.has(id));
    if (foreign.length) {
      return fail(res, 400, `${foreign.length} محصول در این حوزه نیستند و ذخیره نشدند`);
    }

    await ProductOrder.updateOne(
      { scope },
      { $set: { scope, productIds: ids, updatedBy: actorOf(req) } },
      { upsert: true, setDefaultsOnInsert: true }
    );

    bustCaches(scope);
    return ok(res, { scope, count: ids.length, message: 'چیدمان ذخیره شد' });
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