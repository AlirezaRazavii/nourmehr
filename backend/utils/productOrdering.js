// backend/utils/productOrdering.js
/**
 * خواندن و اعمال «چیدمان دستی» محصولات.
 *
 * قاعده‌ها (تصمیم‌های تأییدشده):
 *  • هر حوزه (global / category / collection) ترتیب مستقل دارد.
 *  • محصولی که در لیست نیست، «ته لیست» می‌آید — مرتب بر اساس جدیدترین.
 *  • isFeatured هیچ اولویت خودکاری ندارد؛ چیدمان کاملاً دستی است.
 *  • چیدمان فقط حالت پیش‌فرض است؛ جستجو و سورت قیمت/محبوبیت آن را کنار می‌زنند.
 *
 * این ماژول فقط «می‌خواند و مرتب می‌کند»؛ نوشتن در API ادمین انجام می‌شود.
 */
const ProductOrder = require('../models/ProductOrder');

const SCOPE_RE = /^(global|(category|collection):[0-9a-fA-F]{24})$/;
const GLOBAL_SCOPE = 'global';
const CACHE_TTL = 60 * 1000;
const MAX_IDS = 2000;

const isValidScope = (s) => SCOPE_RE.test(String(s || ''));
const categoryScope = (id) => `category:${String(id)}`;
const collectionScope = (id) => `collection:${String(id)}`;

const parseScope = (scope) => {
  const s = String(scope || '');
  if (!isValidScope(s)) return null;
  if (s === GLOBAL_SCOPE) return { kind: 'global', id: null };
  const i = s.indexOf(':');
  return { kind: s.slice(0, i), id: s.slice(i + 1) };
};

/* ---------------------------- کش حوزه‌ها ---------------------------- */
const cache = new Map();   // scope -> { at, ids: [String] }
const inflight = new Map();

const loadIds = async (scope) => {
  const hit = cache.get(scope);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.ids;
  if (inflight.has(scope)) return inflight.get(scope);

  const p = (async () => {
    try {
      const doc = await ProductOrder.findOne({ scope }).select('productIds').lean();
      const ids = (doc && Array.isArray(doc.productIds) ? doc.productIds : []).map(String);
      cache.set(scope, { at: Date.now(), ids });
      return ids;
    } catch (e) {
      // خطای دیتابیس نباید لیست محصولات را بشکند؛ ترتیب پیش‌فرض برمی‌گردد
      return [];
    } finally {
      inflight.delete(scope);
    }
  })();
  inflight.set(scope, p);
  return p;
};

const invalidateOrdering = (scope) => {
  if (scope) cache.delete(String(scope));
  else cache.clear();
};

/* ---------------------------- اعمال ترتیب ---------------------------- */
const idOf = (d) => String(d && (d._id || d.id) || '');

const timeOf = (d) => {
  const t = new Date(d && d.createdAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
};

/**
 * آرایهٔ محصولات را بر اساس چیدمان حوزه مرتب می‌کند.
 * ورودی mutate نمی‌شود. محصولاتِ خارج از لیست، ته صف بر اساس جدیدترین.
 * اگر چیدمانی ثبت نشده باشد، همان ترتیب ورودی حفظ می‌شود.
 */
const applyOrder = (docs, ids) => {
  const list = Array.isArray(docs) ? docs.slice() : [];
  const order = Array.isArray(ids) ? ids : [];
  if (!order.length) return list;

  const rank = new Map();
  order.forEach((pid, i) => {
    const k = String(pid);
    if (!rank.has(k)) rank.set(k, i); // تکراری‌ها: اولین جایگاه برنده
  });

  const placed = [];
  const rest = [];
  for (const d of list) {
    const r = rank.get(idOf(d));
    if (r === undefined) rest.push(d);
    else placed.push({ d, r });
  }

  placed.sort((a, b) => a.r - b.r);
  rest.sort((a, b) => {
    const dt = timeOf(b) - timeOf(a);
    if (dt !== 0) return dt;
    return idOf(a).localeCompare(idOf(b));
  });

  return placed.map((x) => x.d).concat(rest);
};

/* اگر این حوزه چیدمان اختصاصی نداشت، چیدمان «سراسری» پایه است.
   یعنی یک‌بار global را بچین، همه‌جا همان ترتیب دیده می‌شود؛ بعد اگر
   خواستی، برای یک دسته/کالکشن ترتیب اختصاصی بگذار. */
const resolveIds = async (scope) => {
  const ids = await loadIds(scope);
  if (ids.length || scope === GLOBAL_SCOPE) return ids;
  return loadIds(GLOBAL_SCOPE);
};

/** میان‌بر: چیدمان یک حوزه را بخوان و روی آرایه اعمال کن */
const orderDocs = async (docs, scope) => {
  if (!isValidScope(scope)) return Array.isArray(docs) ? docs.slice() : [];
  const ids = await resolveIds(scope);
  return applyOrder(docs, ids);
};

/** آیا این حوزه چیدمان دستی دارد؟ (اختصاصی یا ارثی از global) */
const hasOrder = async (scope) => {
  if (!isValidScope(scope)) return false;
  return (await resolveIds(scope)).length > 0;
};

module.exports = {
  SCOPE_RE, GLOBAL_SCOPE, CACHE_TTL, MAX_IDS,
  isValidScope, parseScope, categoryScope, collectionScope,
  loadIds, resolveIds, invalidateOrdering, applyOrder, orderDocs, hasOrder,
};