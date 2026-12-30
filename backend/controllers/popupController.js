const mongoose = require('mongoose');

const Popup = require('../models/Popup');
const Campaign = require('../models/Campaign');
const Discount = require('../models/Discount');
const Category = require('../models/Category');
const Collection = require('../models/Collection');
const { getOrSet } = require('../utils/cache');

const RAW_CACHE_KEY = 'public:popups:raw';
const RAW_TTL = 60;

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const idList = (set) => [...set].filter(isValidId);

/** متن دوزبانه با fallback امن (همان الگوی Hero) */
const pick = (field, lang) => {
  if (!field) return '';
  if (typeof field === 'string') return field;
  const primary = field[lang];
  if (primary && String(primary).trim()) return primary;
  const fallback = lang === 'fa' ? field.en : field.fa;
  return fallback && String(fallback).trim() ? fallback : '';
};

const isDiscountUsable = (d, now) => {
  if (!d || d.status !== 'active') return false;
  if (d.startDate && new Date(d.startDate) > now) return false;
  if (d.endDate && new Date(d.endDate) < now) return false;
  const used = Number(d.usedCount) || 0;
  const limit = d.usageLimit == null ? Infinity : Number(d.usageLimit);
  return used < limit;
};

/**
 * GET /api/popups/active
 * خروجی محلی‌سازی‌شده بر اساس زبان درخواست.
 * کش فقط اسناد خام را نگه می‌دارد؛ وضعیت زمانی/کمپین/تخفیف «موقع خواندن»
 * سنجیده می‌شود تا پایان کمپین یا اتمام کد تخفیف فوراً اعمال شود.
 */
const getActivePopups = async (req, res) => {
  try {
    const lang = req.language === 'en' ? 'en' : 'fa';
    const now = new Date();

    const raw = await getOrSet(RAW_CACHE_KEY, RAW_TTL, async () =>
      Popup.find({ status: { $in: ['scheduled', 'active'] } })
        .sort({ priority: -1, createdAt: -1 })
        .lean()
    );

    const live = (raw || []).filter((p) => Popup.computeStatus(p, now) === 'active');

    res.set('Cache-Control', 'no-store');

    if (!live.length) {
      return res.json({ success: true, data: [], serverTime: now.getTime() });
    }

    const ids = { campaign: new Set(), discount: new Set(), category: new Set(), collection: new Set() };
    for (const p of live) {
      const c = p.connection || {};
      if (ids[c.type] && c[c.type]) ids[c.type].add(String(c[c.type]));
    }

    const [campaigns, discounts, categories, collections] = await Promise.all([
      ids.campaign.size
        ? Campaign.find({ _id: { $in: idList(ids.campaign) } })
            .select('name slug description startsAt endsAt status expiryAction showCountdown countdownLabel themeColor')
            .lean()
        : [],
      ids.discount.size
        ? Discount.find({ _id: { $in: idList(ids.discount) } })
            .select('code type value minPurchase maxDiscount startDate endDate status usageLimit usedCount description firstPurchaseOnly')
            .lean()
        : [],
      ids.category.size
        ? Category.find({ _id: { $in: idList(ids.category) } })
            .select('name slug image status')
            .lean()
        : [],
      ids.collection.size
        ? Collection.find({ _id: { $in: idList(ids.collection) } })
            .select('name slug image status')
            .lean()
        : [],
    ]);

    const campaignMap = new Map(campaigns.map((c) => [String(c._id), c]));
    const discountMap = new Map(discounts.map((d) => [String(d._id), d]));
    const categoryMap = new Map(categories.map((c) => [String(c._id), c]));
    const collectionMap = new Map(collections.map((c) => [String(c._id), c]));

    const data = [];

    for (const p of live) {
      const conn = p.connection || {};
      const type = conn.type || 'none';
      const refId = type !== 'none' ? String(conn[type] || '') : '';

      let campaign = null;
      let discount = null;
      let category = null;
      let collection = null;
      let connectionType = 'none';

      if (type === 'campaign' && refId && isValidId(refId)) {
        const c = campaignMap.get(refId);
        if (c) {
          // کمپین منقضی/شروع‌نشده → پاپ‌آپ هم پنهان می‌شود
          if (Campaign.computeStatus(c, now) !== 'active') continue;
          connectionType = 'campaign';
          campaign = {
            id: String(c._id),
            name: pick(c.name, lang),
            slug: c.slug,
            startsAt: c.startsAt,
            endsAt: c.endsAt,
            themeColor: c.themeColor || '#c5a059',
            showCountdown: c.showCountdown !== false && p.showCountdown !== false,
            countdownLabel: pick(c.countdownLabel, lang),
          };
        }
      } else if (type === 'discount' && refId && isValidId(refId)) {
        const d = discountMap.get(refId);
        if (d) {
          // کد تخفیف غیرفعال/منقضی/تمام‌شده → پاپ‌آپ پنهان می‌شود
          if (!isDiscountUsable(d, now)) continue;
          connectionType = 'discount';
          discount = {
            id: String(d._id),
            code: d.code,
            type: d.type,
            value: d.value,
            minPurchase: d.minPurchase || 0,
            maxDiscount: d.maxDiscount ?? null,
            endDate: d.endDate || null,
            description: pick(d.description, lang),
            firstPurchaseOnly: d.firstPurchaseOnly === true,
          };
        }
      } else if (type === 'category' && refId && isValidId(refId)) {
        const c = categoryMap.get(refId);
        if (!c || c.status !== 'active') continue;
        connectionType = 'category';
        category = {
          id: String(c._id),
          name: pick(c.name, lang),
          slug: c.slug,
          image: c.image || '',
        };
      } else if (type === 'collection' && refId && isValidId(refId)) {
        const c = collectionMap.get(refId);
        if (!c || c.status !== 'active') continue;
        connectionType = 'collection';
        collection = {
          id: String(c._id),
          name: pick(c.name, lang),
          slug: c.slug,
          image: c.image || '',
        };
      }

      const title =
        pick(p.title, lang) ||
        campaign?.name ||
        category?.name ||
        collection?.name ||
        '';
      const body = pick(p.body, lang) || discount?.description || '';

      let buttonLink = p.buttonLink || '';
      if (!buttonLink) {
        if (connectionType === 'category') {
          buttonLink = `/${lang}/products?category=${encodeURIComponent(category.slug)}`;
        } else if (connectionType === 'collection') {
          buttonLink = `/${lang}/collection/${encodeURIComponent(collection.slug)}`;
        }
      }

      data.push({
        id: String(p._id),
        title,
        subtitle: pick(p.subtitle, lang),
        body,
        image: p.image || '',
        buttonText: pick(p.buttonText, lang),
        buttonLink,
        layout: p.layout || 'modal',
        themeColor: p.themeColor || '#c5a059',
        trigger: {
          type: p.trigger?.type || 'delay',
          delaySeconds: Number.isFinite(Number(p.trigger?.delaySeconds)) ? Number(p.trigger.delaySeconds) : 3,
          scrollPercent: Number.isFinite(Number(p.trigger?.scrollPercent)) ? Number(p.trigger.scrollPercent) : 50,
        },
        pages: {
          mode: p.pages?.mode === 'selected' ? 'selected' : 'all',
          list: Array.isArray(p.pages?.list) ? p.pages.list : [],
        },
        frequency: p.frequency || 'session',
        connection: { type: connectionType },
        campaign,
        discount,
        category,
        collection,
      });
    }

    res.json({ success: true, data, serverTime: now.getTime() });
  } catch (error) {
    console.error('[Popup] getActivePopups error:', error);
    res.status(500).json({ success: false, message: 'خطا در دریافت پاپ‌آپ‌ها' });
  }
};

const EVENT_FIELDS = {
  impression: 'stats.impressions',
  click: 'stats.clicks',
  dismiss: 'stats.dismissals',
};

/**
 * POST /api/popups/:id/event  body: { type: 'impression' | 'click' | 'dismiss' }
 * شمارنده‌های آمار پاپ‌آپ را افزایش می‌دهد.
 */
const trackPopupEvent = async (req, res) => {
  try {
    const field = EVENT_FIELDS[req.body?.type];
    if (!field) {
      return res.status(400).json({ success: false, message: 'نوع رویداد نامعتبر است' });
    }
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'شناسه نامعتبر است' });
    }
    await Popup.updateOne({ _id: id }, { $inc: { [field]: 1 } });
    res.json({ success: true });
  } catch (error) {
    console.error('[Popup] track event error:', error);
    res.status(500).json({ success: false, message: 'خطا در ثبت رویداد' });
  }
};

module.exports = { getActivePopups, trackPopupEvent };
