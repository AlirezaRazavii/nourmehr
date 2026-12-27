const Collection = require('../models/Collection');
const Campaign = require('../models/Campaign');
const Product = require('../models/Product');
const { getOrSet } = require('../utils/cache');
const { getPriceInfo, withCampaignView } = require('../utils/pricing');
const { orderDocs, collectionScope } = require('../utils/productOrdering');

// ⭐ هم‌فیلتر با صفحهٔ محصولات: ناموجود هم دیده شود، فقط غیرفعال پنهان بماند
const PUBLIC_PRODUCT_STATUSES = ['active', 'out_of_stock'];

/* سقف ایمنی برای مرتب‌سازی قیمت در حافظه (کاتالوگ فعلی بسیار کوچک‌تر است).
   فقط دو حالت price_asc/price_desc از این مسیر می‌روند؛ بقیه در دیتابیس سورت می‌شوند. */
const PRICE_SORT_MAX = 2000;

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// قیمت سایز-آگاه: ارزان‌ترین سایزِ تخفیف‌خورده (مطابق کارت محصولات و سبد)
const formatProduct = (raw) => {
  const p = withCampaignView(raw);
  const info = getPriceInfo(p);
  return {
    ...p,
    finalPrice: info.minPrice,
    priceFormatted: Number(p.price || 0).toLocaleString('fa-IR'),
    finalPriceFormatted: Number(info.minPrice || 0).toLocaleString('fa-IR'),
    priceInfo: info
  };
};

/* ---------------------- اتصال کالکشن به کمپین ----------------------
 * وضعیت کمپین «موقع خواندن» سنجیده می‌شود؛ پس حتی اگر cron عقب بیفتد،
 * کمپینِ منقضی فوراً از دید کاربر خارج می‌شود.
 */
const publicCampaign = (d) => ({
  _id: d._id,
  name: d.name,
  slug: d.slug,
  startsAt: d.startsAt,
  endsAt: d.endsAt,
  showCountdown: d.showCountdown !== false,
  countdownLabel: d.countdownLabel,
  themeColor: d.themeColor,
  bannerImage: d.bannerImage,
  serverTime: Date.now(),
});

const loadActiveCampaigns = async (collections) => {
  const ids = [...new Set(
    (collections || []).map((c) => (c.campaign ? String(c.campaign) : null)).filter(Boolean)
  )];
  if (!ids.length) return new Map();
  const docs = await Campaign.find({ _id: { $in: ids } }).lean();
  const now = new Date();
  const map = new Map();
  for (const d of docs) {
    if (Campaign.computeStatus(d, now) === 'active') map.set(String(d._id), publicCampaign(d));
  }
  return map;
};

const withCampaignInfo = (col, map) => ({
  ...col,
  campaign: col.campaign ? (map.get(String(col.campaign)) || null) : null,
});

const isHiddenByCampaign = (col, map) =>
  Boolean(col.campaign) &&
  col.hideWhenCampaignEnds !== false &&
  !map.has(String(col.campaign));

// لیست همه کالکشن‌های فعال (برای منو یا صفحه فهرست کالکشن‌ها)
const getCollections = async (req, res) => {
  try {
    const collections = await Collection.find({ status: 'active' }).sort({ sortOrder: 1 }).lean();
    const map = await loadActiveCampaigns(collections);
    const data = collections
      .filter((c) => !isHiddenByCampaign(c, map))
      .map((c) => withCampaignInfo(c, map));
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// کالکشن‌هایی که باید در صفحه هوم نمایش داده شوند، همراه با چند محصول هر کدام
const getHomeCollections = async (req, res) => {
  try {
    const previewLimit = parseInt(req.query.previewLimit) || 10;
    const cacheKey = `public:home-collections:${previewLimit}`;

    const data = await getOrSet(cacheKey, 300, async () => {
      const collections = await Collection.find({ status: 'active', showOnHome: true })
        .sort({ sortOrder: 1 })
        .lean();

      return Promise.all(collections.map(async (col) => {
        /* ⭐ چیدمان دستی باید مثل صفحهٔ خودِ کالکشن اعمال شود.
           نکتهٔ حیاتی: اول «کل» مجموعه گرفته و مرتب می‌شود، بعد بریده می‌شود؛
           اگر مثل قبل اول limit می‌خورد، فقط ۱۰ محصولِ جدیدتر مرتب می‌شدند،
           نه ۱۰ محصولی که ادمین چیده است.
           PRICE_SORT_MAX همان سقفِ مرتب‌سازی در حافظه است (کاتالوگ کوچک است). */
        const all = await Product.find({ collections: col._id, status: { $in: PUBLIC_PRODUCT_STATUSES } })
          .populate('category')
          .sort({ createdAt: -1, _id: -1 })
          .limit(PRICE_SORT_MAX)
          .lean();

        const ordered = await orderDocs(all, collectionScope(col._id));
        return {
          ...col,
          products: ordered.slice(0, previewLimit)
        };
      }));
    });

    // ⭐ قیمت‌ها بیرون از کش محاسبه می‌شوند
    const campaignMap = await loadActiveCampaigns(data || []);
    const out = (data || [])
      .filter((col) => !isHiddenByCampaign(col, campaignMap))
      .map((col) => ({
        ...withCampaignInfo(col, campaignMap),
        products: (col.products || []).map(formatProduct)
      }));

    res.json({ success: true, data: out });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// صفحه اختصاصی یک کالکشن (با slug یا id) + محصولات با صفحه‌بندی
const getCollectionBySlugOrId = async (req, res) => {
  try {
    const mongoose = require('mongoose');
    const { id } = req.params;
    const { page = 1, limit = 24, sort = 'manual', search = '' } = req.query;

    const or = [{ slug: id }];
    if (mongoose.Types.ObjectId.isValid(id)) or.push({ _id: id });

    // ⭐ کالکشن غیرفعال نباید از URL عمومی باز شود (هم‌قانون با لیست‌ها و sitemap)
    const collection = await Collection.findOne({ $or: or, status: 'active' }).lean();
    if (!collection) return res.status(404).json({ success: false, message: 'Collection not found' });

    // ⭐ کمپینِ تمام‌شده → کالکشن هم از دسترس خارج می‌شود
    const campaignMap = await loadActiveCampaigns([collection]);
    if (isHiddenByCampaign(collection, campaignMap)) {
      return res.status(404).json({ success: false, message: 'Collection not found' });
    }

    let sortOption = {};
    if (sort === 'price_asc') sortOption = { price: 1, _id: 1 };
    else if (sort === 'price_desc') sortOption = { price: -1, _id: 1 };
    else if (sort === 'popular') sortOption = { ratingAverage: -1, ratingCount: -1, _id: -1 };
    else sortOption = { createdAt: -1, _id: -1 };

    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit) || 24));
    const skip = (pageNum - 1) * limitNum;

    const filter = { collections: collection._id, status: { $in: PUBLIC_PRODUCT_STATUSES } };

    // ⭐ جست‌وجوی سروری — روی کل کالکشن، نه فقط صفحهٔ فعلی
    const q = String(search || '').trim().slice(0, 80);
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { 'name.fa': rx }, { 'name.en': rx },
        { 'shortDesc.fa': rx }, { 'shortDesc.en': rx },
      ];
    }

    /* ⭐ مرتب‌سازی قیمت باید روی «قیمت نهایی» باشد، نه قیمت خام کاتالوگ.
       تخفیف سایز/کمپین «موقع خواندن» اعمال می‌شود، پس دیتابیس نمی‌تواند درست
       سورت کند؛ در این دو حالت همهٔ اقلام گرفته، قیمت‌گذاری و در حافظه
       مرتب و صفحه‌بندی می‌شوند. بقیهٔ حالت‌ها مثل قبل در دیتابیس سورت می‌شوند. */
    const byPrice = sort === 'price_asc' || sort === 'price_desc';
    // ⭐ manual = چیدمان دستی ادمین؛ حالت پیش‌فرض. مثل سورت قیمت باید
    //    در حافظه انجام شود چون ترتیب در یک لیست بیرونی است، نه در کاتالوگ.
    const byManual = !byPrice && sort !== 'popular' && sort !== 'newest';

    let items;
    let total;

    if (byManual) {
      const all = await Product.find(filter)
        .populate('category')
        .sort({ createdAt: -1, _id: -1 })
        .limit(PRICE_SORT_MAX)
        .lean();

      const ordered = await orderDocs(all, collectionScope(collection._id));
      const priced = ordered.map(formatProduct);
      total = await Product.countDocuments(filter);
      items = priced.slice(skip, skip + limitNum);
    } else if (byPrice) {
      const all = await Product.find(filter)
        .populate('category')
        .sort({ price: sort === 'price_asc' ? 1 : -1, _id: 1 })
        .limit(PRICE_SORT_MAX)
        .lean();

      const priced = all.map(formatProduct);
      const dir = sort === 'price_asc' ? 1 : -1;
      priced.sort((a, b) => {
        const av = Number(a.finalPrice) || 0;
        const bv = Number(b.finalPrice) || 0;
        if (av !== bv) return (av - bv) * dir;
        return String(a._id).localeCompare(String(b._id));
      });

      total = priced.length;
      items = priced.slice(skip, skip + limitNum);
    } else {
      const docs = await Product.find(filter)
        .populate('category')
        .sort(sortOption)
        .skip(skip)
        .limit(limitNum)
        .lean(); // ← بدون این، ...p فیلدهای محصول را کپی نمی‌کرد و محصولات خالی برمی‌گشتند

      items = docs.map(formatProduct);
      total = await Product.countDocuments(filter);
    }

    res.json({
      success: true,
      data: {
        collection: withCampaignInfo(collection, campaignMap),
        products: items,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum))
      }
    });
  } catch (error) {
    console.error('[getCollectionBySlugOrId] error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getCollections, getHomeCollections, getCollectionBySlugOrId };
