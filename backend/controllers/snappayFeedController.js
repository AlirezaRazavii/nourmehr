const mongoose = require('mongoose');
const Product = require('../models/Product');
const Category = require('../models/Category');
const { getOrSet } = require('../utils/cache');
const { resolveWithSize, toNum } = require('../utils/pricing');

const IS_PROD = process.env.NODE_ENV === 'production';
const SITE_URL = (process.env.SITE_URL || 'https://nourmehr.ir').replace(/\/+$/, '');
const absoluteUrl = (p = '') => (/^https?:\/\//.test(p) ? p : `${SITE_URL}${p}`);

const PUBLIC_PRODUCT_STATUSES = ['active', 'out_of_stock'];
const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;
const CACHE_TTL = 300;
const CACHE_PREFIX = 'snappay:feed:';

const BRAND = (process.env.SNAPPAY_FEED_BRAND || 'نورمهر').trim();
const DELIVERY_DAYS = Number(process.env.SNAPPAY_FEED_DELIVERY_DAYS) || 0;
// ارسال پس‌کرایه است (cartController: shippingCost = 0)
const SHIPPING_COST = Number(process.env.SNAPPAY_FEED_SHIPPING_COST) || 0;

/* ⭐ واحد پول خوراک — «سند رسمی» می‌گوید ریال، صفحهٔ آکادمی می‌گوید تومان.
   پیش‌فرض ریال (سند رسمی مرجع است). اگر پشتیبانی گفت تومان، فقط env را عوض کن:
   SNAPPAY_FEED_CURRENCY=TOMAN                                              */
const FEED_CURRENCY = String(process.env.SNAPPAY_FEED_CURRENCY || 'IRR').trim().toUpperCase();
const MONEY_MULT = FEED_CURRENCY === 'TOMAN' ? 1 : 10;

const pick = (value, lang = 'fa') => {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return value[lang] || value.fa || value.en || '';
  return '';
};

const fail = (res, error, code = 500) => {
  console.error('[snappayFeed]', error);
  res.status(code).json({ success: false, message: IS_PROD ? 'خطای داخلی سرور' : error.message });
};

/* ------------------------- دسته‌بندی: مسیر کامل ------------------------- */
const loadParentNames = async (docs) => {
  const ids = new Set();
  for (const d of docs || []) {
    for (const p of (d.category && d.category.parents) || []) ids.add(String(p));
  }
  if (!ids.size) return new Map();
  const rows = await Category.find({ _id: { $in: [...ids] } }).select('name').lean();
  return new Map(rows.map((r) => [String(r._id), pick(r.name)]));
};

const categoryPath = (product, parentMap) => {
  const cat = product.category;
  if (!cat) return '';
  const parents = ((cat.parents || [])
    .map((id) => parentMap.get(String(id)) || '')
    .filter(Boolean));
  return [...parents, pick(cat.name)].filter(Boolean).join(' > ');
};

/* ---------------------- تبدیل محصول به فرمت اسنپ‌پی ---------------------- */
const formatProduct = (product, parentMap) => {
  /* قیمت — همان قرارداد فید ترب:
     سایزدار: ارزان‌ترین سایزِ «موجود» (اگر هیچ سایزی موجود نبود: ارزان‌ترین همه)
     بدون سایز: منطق سطح محصول. تخفیف کمپین هم داخل resolveWithSize اعمال شده. */
  const sizes = (Array.isArray(product.sizes) ? product.sizes : []).filter(
    (s) => s && toNum(s.price) > 0
  );

  let regularPrice = toNum(product.price);
  let salePrice = toNum(product.price);
  let sizeStockSum = 0;

  if (sizes.length > 0) {
    const inStockSizes = sizes.filter((s) => toNum(s.stock) > 0);
    const pool = inStockSizes.length > 0 ? inStockSizes : sizes;
    const cheapest = pool.reduce((a, b) =>
      resolveWithSize(product, a).final <= resolveWithSize(product, b).final ? a : b
    );
    const r = resolveWithSize(product, cheapest);
    regularPrice = r.original;
    salePrice = r.final;
    sizeStockSum = sizes.reduce((sum, s) => sum + toNum(s.stock), 0);
  } else {
    const r = resolveWithSize(product, null);
    salePrice = r.final;
    regularPrice = Math.max(toNum(product.price), toNum(product.oldPrice), r.final);
  }
  if (regularPrice < salePrice) regularPrice = salePrice;

  /* موجودی — بزرگ‌ترینِ موجودی سطح محصول و جمع موجودی سایزها
     (ادمین ممکن است فقط یکی را پر کرده باشد) */
  const stockQty = Math.max(toNum(product.stock), sizeStockSum);
  const inStock = product.status === 'active' && stockQty > 0;

  const imageLinks = [...new Set([product.mainImage, ...(product.images || [])].filter(Boolean))]
    .slice(0, 20)
    .map(absoluteUrl);

  const sizeNames = sizes.map((s) => pick(s.name)).filter(Boolean);
  const colorNames = (product.colors || []).map((c) => pick(c.name)).filter(Boolean);
  const catPath = categoryPath(product, parentMap);

  /* description باید آبجکتِ «ویژگی-مقدار» باشد (مستندات) */
  const description = {};
  const put = (k, v) => {
    const s = String(v == null ? '' : v).trim();
    if (s) description[k] = s;
  };
  put('برند', BRAND);
  put('دسته‌بندی', catPath);
  put('جنس', pick(product.material));
  put('وزن', product.weight);
  put('ابعاد', product.dimensions);
  put('استادکار', pick(product.craftsman));
  put('گارانتی', pick(product.warranty));
  put('شناسه کالا', product.sku);
  if (colorNames.length) put('رنگ', colorNames.join('، '));
  if (sizeNames.length) put('سایز', sizeNames.join('، '));
  const features = (product.features || []).map((f) => pick(f)).filter(Boolean);
  if (features.length) put('ویژگی‌ها', features.join('، '));
  put('توضیح کوتاه', pick(product.shortDesc));

  const out = {
    id: String(product._id),
    title: (pick(product.name) || 'محصول').slice(0, 300),
    subtitle: (pick(product.name, 'en') || pick(product.shortDesc, 'en') || pick(product.shortDesc)).slice(0, 300),
    link: `${SITE_URL}/fa/product/${product.slug || product._id}`,
    image_link: imageLinks,
    availability: inStock ? 'in stock' : 'out of stock',
    regular_price: regularPrice * MONEY_MULT,
    sale_price: salePrice * MONEY_MULT,
    category: catPath,
    brand: BRAND,
    description,
    shipping_cost: SHIPPING_COST * MONEY_MULT,
    date_added: product.createdAt,
    date_updated: product.updatedAt,
  };

  // فیلدهای اختیاری — فقط وقتی مقدار دارند ارسال شوند
  if (product.gtin) out.GTIN = String(product.gtin);
  if (colorNames.length) out.color = colorNames;
  if (sizeNames.length) out.size = sizeNames;
  if (DELIVERY_DAYS > 0) out.delivery_time = DELIVERY_DAYS;

  return out;
};

const envelope = (extra) => ({
  feed_version: 'snappay_search_v1',
  currency: FEED_CURRENCY,
  generated_at: new Date().toISOString(),
  ...extra,
});

const FEED_FIELDS = 'name slug price oldPrice discountPercent stock status mainImage images ' +
  'shortDesc material weight dimensions craftsman warranty sku features colors sizes ' +
  'category createdAt updatedAt';

/* ------------------------------ لیست فید ------------------------------ */
const getSnappayFeed = async (req, res) => {
  try {
    const page = Number(req.query.page ?? 1);
    const size = Number(req.query.size ?? DEFAULT_PAGE_SIZE);
    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ success: false, message: 'page parameter is invalid' });
    }
    if (!Number.isInteger(size) || size < 1 || size > MAX_PAGE_SIZE) {
      return res.status(400).json({ success: false, message: `size must be between 1 and ${MAX_PAGE_SIZE}` });
    }

    // ⭐ فقط دادهٔ خام کش می‌شود؛ قیمت بیرون از کش محاسبه می‌شود
    // تا شروع/پایان کمپین فوراً در فید دیده شود (نه ۵ دقیقه بعد)
    const payload = await getOrSet(`${CACHE_PREFIX}list:${page}:${size}`, CACHE_TTL, async () => {
      const filter = { status: { $in: PUBLIC_PRODUCT_STATUSES } };
      const [docs, total] = await Promise.all([
        Product.find(filter)
          .select(FEED_FIELDS)
          .populate('category', 'name slug parents')
          .sort({ updatedAt: -1, _id: -1 })
          .skip((page - 1) * size)
          .limit(size)
          .lean(),
        Product.countDocuments(filter),
      ]);
      return { docs, total };
    });

    const docs = payload.docs || [];
    const parentMap = await loadParentNames(docs);

    res.set('Cache-Control', 'public, max-age=60');
    return res.json(envelope({
      page,
      size,
      total: payload.total,
      max_pages: Math.max(1, Math.ceil(payload.total / size)),
      products: docs.map((d) => formatProduct(d, parentMap)),
    }));
  } catch (error) {
    fail(res, error);
  }
};

/* --------------------------- تک‌محصول (id/slug) --------------------------- */
const getSnappayFeedItem = async (req, res) => {
  try {
    let key = String(req.params.idOrSlug || '').trim();
    try { key = decodeURIComponent(key); } catch { /* همان خام */ }
    if (!key) return res.status(400).json({ success: false, message: 'id or slug is required' });

    const or = [{ slug: key.toLowerCase() }, { oldSlugs: key }, { sku: key.toUpperCase() }];
    if (/^[0-9a-f]{24}$/i.test(key)) or.push({ _id: new mongoose.Types.ObjectId(key) });

    const doc = await getOrSet(
      `${CACHE_PREFIX}item:${key.toLowerCase()}`,
      CACHE_TTL,
      () => Product.findOne({ $or: or, status: { $in: PUBLIC_PRODUCT_STATUSES } })
        .select(FEED_FIELDS)
        .populate('category', 'name slug parents')
        .lean(),
      { negativeTtl: 30 }
    );

    if (!doc) return res.status(404).json({ success: false, message: 'product not found' });

    const parentMap = await loadParentNames([doc]);
    res.set('Cache-Control', 'public, max-age=60');
    return res.json(envelope({ product: formatProduct(doc, parentMap) }));
  } catch (error) {
    fail(res, error);
  }
};

module.exports = { getSnappayFeed, getSnappayFeedItem };