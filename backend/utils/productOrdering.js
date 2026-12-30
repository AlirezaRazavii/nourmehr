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

const EMPTY = { ids: [], cats: [], pins: [] };

/* یک سند حوزه → سه آرایهٔ تمیزِ رشته‌ای */
const readConfig = async (scope) => {
  const hit = cache.get(scope);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.cfg;
  if (inflight.has(scope)) return inflight.get(scope);

  const p = (async () => {
    try {
      const doc = await ProductOrder.findOne({ scope })
        .select('productIds categoryOrder pins')
        .lean();
      const arr = (v) => (Array.isArray(v) ? v.map(String) : []);
      const cfg = {
        ids: arr(doc && doc.productIds),
        cats: arr(doc && doc.categoryOrder),
        pins: arr(doc && doc.pins),
      };
      cache.set(scope, { at: Date.now(), cfg });
      return cfg;
    } catch (e) {
      // خطای دیتابیس نباید لیست محصولات را بشکند؛ ترتیب پیش‌فرض برمی‌گردد
      return EMPTY;
    } finally {
      inflight.delete(scope);
    }
  })();
  inflight.set(scope, p);
  return p;
};

const isCustom = (cfg) => Boolean(cfg && (cfg.ids.length || cfg.cats.length || cfg.pins.length));

/* سازگاری با کد قبلی */
const loadIds = async (scope) => (await readConfig(scope)).ids;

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
const resolveConfig = async (scope) => {
  const own = await readConfig(scope);
  if (isCustom(own) || scope === GLOBAL_SCOPE) return own;
  return readConfig(GLOBAL_SCOPE);
};

const resolveIds = async (scope) => (await resolveConfig(scope)).ids;

/* ---------------------- چیدمان آزاد + سنجاق + دسته‌بندی ----------------------
 * ⭐ productIds «مرجع مطلق» است: هر محصولی که در آن هست، دقیقاً همان‌جا
 *    می‌نشیند — حتی اگر وسط دستهٔ دیگری باشد. این همان چیزی است که اجازه
 *    می‌دهد «بشقاب الماس‌تراش» قبل «قندان الماس‌تراش» بیاید و یک محصول
 *    فیروزه‌کوبی را وسط الماس‌تراش‌ها بگذاری.
 *
 * ترتیب نهایی:
 *   ۱) سنجاق‌شده‌ها به ترتیب pins
 *   ۲) چیده‌شده‌ها به ترتیب productIds (آزاد، بدون قید دسته)
 *   ۳) چیده‌نشده‌ها (محصول تازه) ته صف: اگر categoryOrder هست، بلوک‌بندی
 *      دسته‌ای اعمال می‌شود؛ وگرنه فقط جدیدترین‌ها.
 *
 * categoryOrder دیگر «قید دائمی» نیست؛ فقط نقطهٔ شروع/ته‌صف را می‌سازد.
 * دکمهٔ «اعمال ترتیب دسته‌ها» در پنل، یک‌بار لیست تخت را بر اساس آن می‌چیند. */
const catIdOf = (d) => {
  const c = d && d.category;
  if (!c) return '';
  return String(c._id || c.id || c);
};

/* چیده‌نشده‌ها را بلوک‌بندی دسته‌ای می‌کند (فقط برای ته صف) */
const groupTail = (docs, cats) => {
  const list = Array.isArray(docs) ? docs.slice() : [];
  if (!list.length) return [];
  const byNewest = (a, b) => {
    const dt = timeOf(b) - timeOf(a);
    if (dt !== 0) return dt;
    return idOf(a).localeCompare(idOf(b));
  };
  if (!cats || !cats.length) return list.sort(byNewest);

  const groups = new Map();
  const appearance = [];
  for (const d of list) {
    const c = catIdOf(d);
    if (!groups.has(c)) { groups.set(c, []); appearance.push(c); }
    groups.get(c).push(d);
  }

  const rank = new Map();
  cats.forEach((c, i) => { const k = String(c); if (!rank.has(k)) rank.set(k, i); });

  const ordered = appearance.slice().sort((a, b) => {
    const ra = rank.has(a) ? rank.get(a) : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(b) ? rank.get(b) : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return appearance.indexOf(a) - appearance.indexOf(b);
  });

  const out = [];
  for (const c of ordered) out.push(...groups.get(c).slice().sort(byNewest));
  return out;
};

const applyBlocks = (docs, cfg) => {
  const list = Array.isArray(docs) ? docs.slice() : [];
  const conf = cfg || EMPTY;
  const pins = conf.pins || [];
  const cats = conf.cats || [];
  const ids = conf.ids || [];

  if (!pins.length && !cats.length && !ids.length) return list;

  const byId = new Map(list.map((d) => [idOf(d), d]));
  const taken = new Set();
  const out = [];

  // ۱) سنجاق‌شده‌ها
  for (const pid of pins) {
    const k = String(pid);
    const d = byId.get(k);
    if (d && !taken.has(k)) { out.push(d); taken.add(k); }
  }

  // ۲) چیده‌شده‌ها — مرجع مطلق، بدون قید دسته
  for (const pid of ids) {
    const k = String(pid);
    const d = byId.get(k);
    if (d && !taken.has(k)) { out.push(d); taken.add(k); }
  }

  // ۳) چیده‌نشده‌ها ته صف
  const rest = list.filter((d) => !taken.has(idOf(d)));
  return out.concat(groupTail(rest, cats));
};

/** میان‌بر: چیدمان یک حوزه را بخوان و روی آرایه اعمال کن */
const orderDocs = async (docs, scope) => {
  if (!isValidScope(scope)) return Array.isArray(docs) ? docs.slice() : [];
  const cfg = await resolveConfig(scope);
  return applyBlocks(docs, cfg);
};

/** آیا این حوزه چیدمان دستی دارد؟ (اختصاصی یا ارثی از global) */
const hasOrder = async (scope) => {
  if (!isValidScope(scope)) return false;
  return isCustom(await resolveConfig(scope));
};

module.exports = {
  SCOPE_RE, GLOBAL_SCOPE, CACHE_TTL, MAX_IDS,
  isValidScope, parseScope, categoryScope, collectionScope,
  loadIds, readConfig, resolveConfig, resolveIds, isCustom,
  invalidateOrdering, applyOrder, applyBlocks, catIdOf, orderDocs, hasOrder,
};