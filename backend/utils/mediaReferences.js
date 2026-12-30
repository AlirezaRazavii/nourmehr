// backend/utils/mediaReferences.js
/**
 * موتور اسکن ارجاع رسانه — «قلب امنیت» مدیریت رسانه.
 *
 * یک فایل فقط وقتی قابل حذف است که هیچ‌جای دیتابیس به آن اشاره نکند.
 * این ماژول همهٔ اسنادِ نگه‌دارندهٔ تصویر را می‌خواند و از داخل «همهٔ رشته‌ها»
 * آدرس رسانه‌ها را بیرون می‌کشد؛ پس این‌ها هم پوشش داده می‌شوند:
 *   • فیلدهای ساده:  mainImage / image / bannerImage / slides[].bgImage
 *   • آرایه‌ها:      images[] / imageAlts[].image / imageVariants[].url
 *   • سئو:          seo.fa/en.ogImage
 *   • HTML متن:      Blog.content.fa/en و Article.content.*.html  (<img src="…">)
 *   • JSON تیپ‌تپ:   Article.content.*.tiptap  (attrs.src)
 *   • نسخه‌های قدیمی: Article.revisions[].content.*
 *
 * چرا «پیمایش عمومی» و نه فهرست‌کردن دستی فیلدها؟ چون با اضافه‌شدن هر فیلد
 * جدید، اسکن خودکار پوششش می‌دهد و اشتباهِ انسانی رخ نمی‌دهد.
 *
 * Order.items[].image عمداً «protected» است: اسنپ‌شات تاریخی سفارش است و
 * حذفش عکس سفارش مشتری را می‌شکند.
 */
const mongoose = require('mongoose');
const { STORES, isSafeName, keyOf } = require('./mediaStore');

const CACHE_TTL = 5 * 60 * 1000;

// آدرس رسانه در دیتابیس همیشه مسیر-محور است (تأییدشده از API زنده)
const DISK_RE = /\/uploads\/(products|blogs|articles)\/([A-Za-z0-9][A-Za-z0-9._-]{0,180})/g;
const HERO_RE = /\/api\/hero-images\/([A-Za-z0-9][A-Za-z0-9._-]{0,180})/g;

const pickFa = (v) => (!v ? '' : typeof v === 'string' ? v : (v.fa || v.en || ''));

/* منابعِ نگه‌دارندهٔ ارجاع — projection فقط فیلدهای لازم را می‌آورد */
const SOURCES = [
  {
    model: 'Product', label: 'محصول', link: '/admin/products',
    select: 'name slug mainImage images imageAlts description seo',
    title: (d) => pickFa(d.name) || d.slug,
  },
  {
    model: 'Category', label: 'دسته‌بندی', link: '/admin/categories',
    select: 'name slug image description seo',
    title: (d) => pickFa(d.name) || d.slug,
  },
  {
    model: 'Collection', label: 'کالکشن', link: '/admin/collections',
    select: 'name slug image description seo',
    title: (d) => pickFa(d.name) || d.slug,
  },
  {
    model: 'Blog', label: 'خبر (قدیمی)', link: '/admin/blogs',
    select: 'title slug image content seo',
    title: (d) => pickFa(d.title) || d.slug,
    linkOf: (d) => `/admin/blogs/${d._id}/edit`,
  },
  {
    model: 'Article', label: 'مقاله', link: '/admin/articles',
    select: 'title slug image imageVariants content revisions seo',
    title: (d) => pickFa(d.title) || (d.slug && pickFa(d.slug)),
    linkOf: (d) => `/admin/articles/${d._id}/edit`,
  },
  {
    model: 'Hero', label: 'اسلاید هیرو', link: '/admin/hero',
    select: 'slides',
    title: (d) => pickFa(d.slides && d.slides[0] && d.slides[0].title) || 'هیرو اصلی',
  },
  {
    model: 'Campaign', label: 'کمپین', link: '/admin/campaigns',
    select: 'name slug bannerImage description',
    title: (d) => pickFa(d.name) || d.slug,
  },
  {
    model: 'Popup', label: 'پاپ‌آپ', link: '/admin/popups',
    select: 'title subtitle body image buttonText',
    title: (d) => pickFa(d.title) || pickFa(d.body) || 'پاپ‌آپ',
  },
  {
    model: 'Order', label: 'سفارش (تاریخی)', link: '/admin/orders',
    select: 'orderRef items',
    title: (d) => d.orderRef || String(d._id),
    protected: true, // اسنپ‌شات سفارش — هرگز قابل حذف نیست
  },
  {
    model: 'BlogCategory', label: 'دستهٔ اخبار', link: '/admin/blogs',
    select: 'name description',
    title: (d) => pickFa(d.name),
  },
  {
    model: 'Discount', label: 'کد تخفیف', link: '/admin/discounts',
    select: 'code description',
    title: (d) => d.code || String(d._id),
  },
  {
    model: 'Setting', label: 'تنظیمات سایت', link: '/admin/settings',
    select: 'siteName description seo',
    title: (d) => d.siteName || 'تنظیمات',
  },
];

/* ------------------------- استخراج کلید از رشته ------------------------- */
const keysInText = (text) => {
  const out = new Set();
  const s = String(text);
  let m;
  DISK_RE.lastIndex = 0;
  while ((m = DISK_RE.exec(s)) !== null) {
    const store = m[1];
    const filename = m[2].replace(/\.+$/, '');
    if (isSafeName(filename)) out.add(keyOf(store, filename));
  }
  HERO_RE.lastIndex = 0;
  while ((m = HERO_RE.exec(s)) !== null) {
    const filename = m[1].replace(/\.+$/, '');
    if (isSafeName(filename)) out.add(keyOf('hero', filename));
  }
  return out;
};

/* ------------------------- پیمایش عمومی سند ------------------------- */
const walkStrings = (node, path, out, depth) => {
  if (node == null || depth > 12) return;
  if (typeof node === 'string') { out.push([path, node]); return; }
  if (typeof node !== 'object') return;
  if (node instanceof Date || node._bsontype) return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) walkStrings(node[i], `${path}[${i}]`, out, depth + 1);
    return;
  }
  for (const [k, v] of Object.entries(node)) {
    if (k === '_id' || k === 'id' || k === '__v') continue;
    walkStrings(v, path ? `${path}.${k}` : k, out, depth + 1);
  }
};

/* ------------------------- ساخت ایندکس ------------------------- */
let cache = { at: 0, index: null, stats: null };
let inflight = null;

const buildIndex = async () => {
  const index = new Map();
  const perModel = {};

  for (const src of SOURCES) {
    const Model = mongoose.models[src.model];
    if (!Model) { perModel[src.model] = 0; continue; }
    let docs = [];
    try { docs = await Model.find({}).select(src.select).lean(); } catch (e) { perModel[src.model] = 0; continue; }
    perModel[src.model] = docs.length;

    for (const doc of docs) {
      const strings = [];
      walkStrings(doc, '', strings, 0);
      const seen = new Map(); // key -> اولین فیلدی که در آن دیده شد
      for (const [field, text] of strings) {
        for (const key of keysInText(text)) {
          if (!seen.has(key)) seen.set(key, field || '(ریشه)');
        }
      }
      for (const [key, field] of seen) {
        if (!index.has(key)) index.set(key, []);
        index.get(key).push({
          model: src.model,
          label: src.label,
          id: String(doc._id),
          title: String(src.title(doc) || '').slice(0, 120),
          field,
          link: src.linkOf ? src.linkOf(doc) : src.link,
          protected: src.protected === true,
        });
      }
    }
  }

  const stats = {
    scannedAt: Date.now(),
    documents: perModel,
    referencedFiles: index.size,
    totalRefs: [...index.values()].reduce((n, a) => n + a.length, 0),
  };
  return { index, stats };
};


const getIndex = async ({ force = false, maxAge = CACHE_TTL } = {}) => {
  const ttl = Math.min(Math.max(0, Number(maxAge) || 0), CACHE_TTL);
  if (!force && cache.index && Date.now() - cache.at < ttl) return cache;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const built = await buildIndex();
      cache = { at: Date.now(), index: built.index, stats: built.stats };
      return cache;
    } finally { inflight = null; }
  })();
  return inflight;
};

const invalidate = () => { cache = { at: 0, index: null, stats: null }; };

const usageOf = async (key) => {
  const { index } = await getIndex();
  return index.get(String(key)) || [];
};

/**
 * آیا این فایل به‌جایی وصل است؟
 * خروجی: { referenced, protectedRef, usages }
 */
const checkKey = async (key) => {
  const usages = await usageOf(key);
  return {
    referenced: usages.length > 0,
    protectedRef: usages.some((u) => u.protected),
    usages,
  };
};

module.exports = {
  SOURCES, CACHE_TTL, STORES,
  keysInText, walkStrings, buildIndex, getIndex, invalidate, usageOf, checkKey,
};