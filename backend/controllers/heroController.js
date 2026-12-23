const Hero = require('../models/Hero');
const Campaign = require('../models/Campaign');
const { getOrSet, KEYS } = require('../utils/cache');

const HERO_CACHE_TTL = 600;   // ۱۰ دقیقه — با invalidate از پنل ادمین فوراً باطل می‌شود
const HERO_EMPTY_TTL = 60;    // وقتی هیرو خالی/غیرفعال است

/** متن دوزبانه را با fallback امن برمی‌گرداند */
const pick = (field, lang) => {
  if (!field) return '';
  if (typeof field === 'string') return field;
  const primary = field[lang];
  if (primary && String(primary).trim()) return primary;
  const fallback = lang === 'fa' ? field.en : field.fa;
  return (fallback && String(fallback).trim()) ? fallback : '';
};

const clamp01 = (v, def = 0.35) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(1, Math.max(0, n));
};

/* ---------------------- اتصال اسلاید به کمپین ----------------------
 * وضعیت کمپین «موقع خواندن» سنجیده می‌شود (دقیقاً مثل کالکشن)؛ پس حتی اگر
 * cron عقب بیفتد، اسلایدِ کمپینِ منقضی فوراً از دید کاربر خارج می‌شود.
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
  serverTime: Date.now(),
});

const loadActiveCampaigns = async (slides) => {
  const ids = [...new Set(
    (slides || []).map((s) => (s && s.campaign ? String(s.campaign) : null)).filter(Boolean)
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

const isHiddenByCampaign = (s, map) =>
  Boolean(s.campaign) &&
  s.hideWhenCampaignEnds !== false &&
  !map.has(String(s.campaign));

const buildPayload = (hero, lang, campaignMap) => {
  if (!hero) {
    return { enabled: false, slides: [], settings: {}, version: null };
  }

  const settings = hero.settings || {};
  const base = hero.updatedAt ? new Date(hero.updatedAt).getTime() : null;
  const map = campaignMap || new Map();

  if (settings.isEnabled === false) {
    return { enabled: false, slides: [], settings, version: base };
  }

  const active = (hero.slides || [])
    .filter((s) => s && s.isActive !== false)
    .filter((s) => !isHiddenByCampaign(s, map))
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const slides = active
    .map((s) => ({
      id: String(s._id),
      title: pick(s.title, lang),
      subtitle: pick(s.subtitle, lang),
      description: pick(s.description, lang),
      buttonText: pick(s.buttonText, lang),
      buttonLink: s.buttonLink || '/products',
      image: s.productImage || '',
      bgImage: s.bgImage || '',
      themeColor: s.themeColor || '#c5a059',
      bgBrightness: clamp01(s.bgBrightness, 0.35),
      campaign: s.campaign ? (map.get(String(s.campaign)) || null) : null,
    }))
    // اسلایدی که نه تصویر دارد نه متن، عملاً خالی است و نباید رندر شود
    .filter((s) => s.image || s.bgImage || s.title || s.subtitle);

  /* ⭐ امضای وضعیت کمپین‌ها داخل version:
     وقتی کمپینی تمام/شروع می‌شود updatedAt هیرو تکان نمی‌خورد؛ بدون این امضا
     مرورگر (ETag) و کش sessionStorage فرانت اصلاً متوجه تغییر نمی‌شدند. */
  const sig = active
    .map((s) => (s.campaign ? (map.has(String(s.campaign)) ? '1' : '0') : '-'))
    .join('');
  const version = base === null ? null : `${base}-${sig}`;

  return {
    enabled: slides.length > 0,
    slides,
    settings,
    version,
  };
};

/**
 * GET /api/hero
 * خروجی محلی‌سازی‌شده بر اساس زبان درخواست
 */
exports.getPublicHero = async (req, res) => {
  try {
    const lang = req.language === 'en' ? 'en' : 'fa';
    /* ⭐ کش فقط «اسلایدهای خام» را نگه می‌دارد (مستقل از زبان).
       حل کمپین و محلی‌سازی بیرون از کش انجام می‌شود تا انقضای کمپین
       فوراً دیده شود، نه ۱۰ دقیقه بعد. */
    const raw = await getOrSet(`${KEYS.HERO}raw`, HERO_CACHE_TTL, async () => {
      const hero = await Hero.findOne({ key: 'main' })
        .select('slides settings updatedAt')
        .lean();
      return hero || null;
    }, { negativeTtl: HERO_EMPTY_TTL });

    const campaignMap = await loadActiveCampaigns(raw?.slides || []);
    const data = buildPayload(raw, lang, campaignMap);

    const isEmpty = !data || data.enabled === false || !data.slides?.length;

    // must-revalidate تا افزودن اسلاید بلافاصله در مرورگر دیده شود،
    // ولی stale-while-revalidate سرعت را حفظ می‌کند
    res.set(
      'Cache-Control',
      isEmpty
        ? `public, max-age=${HERO_EMPTY_TTL}, must-revalidate`
        : 'public, max-age=0, must-revalidate, stale-while-revalidate=300'
    );

    if (data?.version) res.set('ETag', `W/"hero-${lang}-${data.version}"`);

    res.vary('Accept-Language');
    res.vary('X-Lang');

    res.json(data);
  } catch (err) {
    console.error('getPublicHero error:', err);
    res.set('Cache-Control', 'no-store');
    res.status(500).json({ message: 'خطا در دریافت اطلاعات هیرو' });
  }
};
