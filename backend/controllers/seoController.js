/**
 * سئوی سمت سرور برای بخش اخبار و مقالات:
 *  - رندر داینامیک صفحات اخبار برای ربات‌ها (بدون نیاز به اجرای جاوااسکریپت)
 *  - sitemap.xml و rss.xml و robots.txt
 *  - ریدایرکت ۳۰۱ برای slugهای قدیمی
 */
const Blog = require('../models/Blog');
const Product = require('../models/Product');
const Collection = require('../models/Collection');
const Campaign = require('../models/Campaign');


const filterVisibleCollections = async (collections) => {
  const list = collections || [];
  const ids = [...new Set(list.map((c) => (c.campaign ? String(c.campaign) : null)).filter(Boolean))];
  if (!ids.length) return list;
  const docs = await Campaign.find({ _id: { $in: ids } }).select('status startsAt endsAt expiryAction').lean();
  const now = new Date();
  const active = new Set(
    docs.filter((d) => Campaign.computeStatus(d, now) === 'active').map((d) => String(d._id))
  );
  return list.filter(
    (c) => !(c.campaign && c.hideWhenCampaignEnds !== false && !active.has(String(c.campaign)))
  );
};
const Category = require('../models/Category');
const BlogCategory = require('../models/BlogCategory');
const { getOrSet } = require('../utils/cache');
const { applyPercent, getPriceInfo } = require('../utils/pricing');

const SITE_URL = (process.env.SITE_URL || 'https://nourmehr.ir').replace(/\/+$/, '');

const publishedFilter = () => ({
  $or: [
    { status: 'published' },
    { status: 'scheduled', publishedAt: { $lte: new Date() } }
  ]
});

// تشخیص ربات‌های موتورهای جستجو و شبکه‌های اجتماعی از روی User-Agent
const BOT_UA_BASE = 'Googlebot|Google-InspectionTool|Storebot-Google|Googlebot-Image|Bingbot|DuckDuckBot|YandexBot|Baiduspider|Slurp|Twitterbot|facebookexternalhit|LinkedInBot|WhatsApp|TelegramBot|Applebot|SemrushBot|AhrefsBot|SnappPayBot|SnappBot|SnappCrawler|SnappPay-Crawler';
// ⭐ اگر اسنپ‌پی User-Agent خزنده‌اش را اعلام کرد، بدون تغییر کد در env اضافه کن:
//    BOT_UA_EXTRA=TheirCrawlerName
//    عمداً «Snapp» تنها نیست تا وب‌ویوِ اپ اسنپ برای کاربر واقعی HTML ربات نگیرد.
const BOT_UA_EXTRA = String(process.env.BOT_UA_EXTRA || '').trim();
const buildBotUa = () => {
  const src = BOT_UA_EXTRA ? `${BOT_UA_BASE}|${BOT_UA_EXTRA}` : BOT_UA_BASE;
  try {
    return new RegExp(src, 'i');
  } catch (err) {
    console.error('[seo] BOT_UA_EXTRA نامعتبر بود، به پیش‌فرض برگشتم:', err.message);
    return new RegExp(BOT_UA_BASE, 'i');
  }
};
const BOT_UA = buildBotUa();
const isBot = (ua = '') => BOT_UA.test(String(ua));

/* ------------------------------ کمکی‌های HTML ------------------------------ */
const escapeHtml = (s = '') => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const escapeXml = (s = '') => escapeHtml(s);

const stripHtml = (html = '') => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const truncate = (s = '', n = 160) => {
  const t = String(s).trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + '…';
};

const PUBLIC_PRODUCT_STATUSES = ['active', 'out_of_stock'];

// توضیحات پیش‌فرض وقتی متای صفحه خالی است (جلوگیری از description خالی در متا)
const DEFAULT_DESC = {
  fa: 'صنایع دستی نورمهر، خانه هنرهای لوکس ایرانی در اصفهان. خرید آنلاین صنایع دستی اصل ایرانی با ضمانت اصالت و ارسال سراسری.',
  en: 'Nourmehr — home of luxury Persian handicrafts in Isfahan. Buy authentic Iranian handicrafts online.',
};

const isEnIndexable = (doc) => {
  const en = doc.seo?.en;
  return Boolean(en && (en.title || en.description) && en.noIndex !== true);
};

const seoGet = (seo, lang, field) => {
  if (!seo) return '';

  const vNew = seo[lang]?.[field];
  if (vNew !== undefined && vNew !== '') return vNew;

  const vOld = seo[field];
  if (vOld && typeof vOld === 'object') return vOld[lang] || vOld.fa || vOld.en || '';
  return '';
};
const seoNoIndex = (seo, lang) => {
  if (!seo) return false;
  if (seo[lang]?.noIndex !== undefined) return seo[lang].noIndex === true;
  return seo.noIndex === true;
};

// آیا سند محتوای واقعی انگلیسی دارد؟ (برای حذف صفحات en لاغر از سایت‌مپ)
const hasEnContent = (doc) => Boolean(
  doc?.name?.en || doc?.description?.en || doc?.title?.en || doc?.excerpt?.en
  || seoGet(doc?.seo, 'en', 'title')
);

const pick = (value, lang) => {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return value[lang] || value.fa || value.en || '';
  return '';
};

const absoluteUrl = (path = '') => /^https?:\/\//.test(path) ? path : `${SITE_URL}${path}`;

const faDate = (d) => {
  try { return new Date(d).toLocaleDateString('fa-IR'); } catch { return ''; }
};

/* ------------------------------ متا مشترک ------------------------------ */
/**
 * alternates:
 *   undefined → رفتار پیش‌فرض قبلی (جفت fa/en)
 *   null      → بدون hreflang (وقتی نسخه‌ی زبان دیگر noindex است)
 *   [{lang, url}] → hreflang دقیق و کنترل‌شده
 */
const metaTags = ({ title, description, canonical, lang, image, noIndex, type = 'website', publishedTime = null, alternates, ogTitle = '', ogDescription = '' }) => {
  const fullTitle = title.includes('نورمهر') || /Nourmehr/i.test(title) ? title : `${title} | نورمهر`;
  const desc = description || DEFAULT_DESC[lang] || DEFAULT_DESC.fa;
  const img = image ? absoluteUrl(image) : `${SITE_URL}/og-cover.jpg`;

  let hreflangLinks = '';
  if (alternates === null) {
    hreflangLinks = '';
  } else if (Array.isArray(alternates) && alternates.length > 0) {
    const xDefault = alternates.find((a) => a.lang === 'fa') || alternates[0];
    hreflangLinks = alternates
      .map((a) => `  <link rel="alternate" hreflang="${a.lang}" href="${escapeHtml(a.url)}" />`)
      .join('\n');
    hreflangLinks += `\n  <link rel="alternate" hreflang="x-default" href="${escapeHtml(xDefault.url)}" />`;
  } else {
    const altLang = lang === 'fa' ? 'en' : 'fa';
    const altCanonical = canonical.replace(`/${lang}/`, `/${altLang}/`);
    hreflangLinks = `  <link rel="alternate" hreflang="${lang}" href="${escapeHtml(canonical)}" />
  <link rel="alternate" hreflang="${altLang}" href="${escapeHtml(altCanonical)}" />
  <link rel="alternate" hreflang="x-default" href="${escapeHtml(canonical.replace(`/${lang}/`, '/fa/'))}" />`;
  }

  return `
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(desc)}" />
  <meta name="robots" content="${noIndex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'}" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
 ${hreflangLinks}
  <meta property="og:site_name" content="نورمهر" />
  <meta property="og:locale" content="${lang === 'fa' ? 'fa_IR' : 'en_US'}" />
  <meta property="og:type" content="${type}" />
  <meta property="og:title" content="${escapeHtml(ogTitle || fullTitle)}" />
  <meta property="og:description" content="${escapeHtml(ogDescription || desc)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:image" content="${escapeHtml(img)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(fullTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(desc)}" />
  <meta name="twitter:image" content="${escapeHtml(img)}" />
  ${publishedTime ? `<meta property="article:published_time" content="${new Date(publishedTime).toISOString()}" />` : ''}`;
};

const pageShell = (lang, head, body) => `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === 'fa' ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${head}
</head>
<body>${body}</body>
</html>`;

/* --------------------------- صفحه لیست اخبار --------------------------- */
const renderNewsList = (req, { blogs, categories, description }) => {
  const lang = req.lang || 'fa';
  const canonical = absoluteUrl(req.originalUrl.split('?')[0]);

  const head = metaTags({
    title: lang === 'fa' ? 'اخبار و مقالات' : 'News & Articles',
    description,
    canonical,
    lang,
    image: blogs[0]?.image || ''
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: lang === 'fa' ? 'اخبار و مقالات نورمهر' : 'Nourmehr News & Articles',
    url: canonical,
    blogPost: blogs.slice(0, 10).map(b => ({
      '@type': 'BlogPosting',
      headline: pick(b.title, lang),
      url: absoluteUrl(`/${lang}/news/${b.slug}`),
      datePublished: (b.publishedAt || b.createdAt),
      image: b.image ? absoluteUrl(b.image) : undefined
    }))
  };

  const items = blogs.map(b => `
    <li>
      <a href="/${lang}/news/${escapeHtml(b.slug)}">${escapeHtml(pick(b.title, lang))}</a>
      <p>${escapeHtml(truncate(pick(b.excerpt, lang), 200))}</p>
      <time datetime="${new Date(b.publishedAt || b.createdAt).toISOString()}">${escapeHtml(faDate(b.publishedAt || b.createdAt))}</time>
    </li>`).join('\n');

  const cats = categories.map(c => `<li><a href="/${lang}/news?category=${escapeHtml(c.slug)}">${escapeHtml(pick(c.name, lang))} (${c.count})</a></li>`).join('\n');

  const body = `
  <h1>${lang === 'fa' ? 'اخبار و مقالات' : 'News & Articles'}</h1>
  <p>${escapeHtml(description)}</p>
  ${cats ? `<h2>${lang === 'fa' ? 'دسته‌بندی‌ها' : 'Categories'}</h2><ul>${cats}</ul>` : ''}
  <ul>${items}</ul>
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`;

  return pageShell(lang, head, body);
};

/* -------------------------- صفحه جزئیات مقاله -------------------------- */
const renderNewsDetail = (req, blog) => {
  const lang = req.lang || 'fa';
  const title = seoGet(blog.seo, lang, 'title') || pick(blog.title, lang);
  const description = truncate(seoGet(blog.seo, lang, 'description') || pick(blog.excerpt, lang) || stripHtml(pick(blog.content, lang)), 160);
  const canonical = seoGet(blog.seo, lang, 'canonicalUrl') || absoluteUrl(req.originalUrl.split('?')[0]);
  const image = seoGet(blog.seo, lang, 'ogImage') || blog.image || '';
  const noIndex = seoNoIndex(blog.seo, lang);
  const ogTitle = seoGet(blog.seo, lang, 'ogTitle') || '';
  const ogDescription = seoGet(blog.seo, lang, 'ogDescription') || '';
  const date = blog.publishedAt || blog.createdAt;

  const head = metaTags({
    title,
    description,
    canonical,
    lang,
    image,
    noIndex,
    type: 'article',
    publishedTime: date
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: truncate(pick(blog.title, lang), 110),
    description,
    image: image ? [absoluteUrl(image)] : undefined,
    datePublished: date ? new Date(date).toISOString() : undefined,
    dateModified: new Date(blog.updatedAt || date || Date.now()).toISOString(),
    inLanguage: lang,
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
    author: { '@type': 'Person', name: blog.authorName || 'نورمهر' },
    publisher: {
      '@type': 'Organization',
      name: 'نورمهر',
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/favicon.ico` }
    }
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: lang === 'fa' ? 'خانه' : 'Home', item: `${SITE_URL}/${lang}` },
      { '@type': 'ListItem', position: 2, name: lang === 'fa' ? 'اخبار و مقالات' : 'News', item: `${SITE_URL}/${lang}/news` },
      { '@type': 'ListItem', position: 3, name: pick(blog.title, lang), item: canonical }
    ]
  };

  const tags = (blog.tags || []).map(t => `<li><a href="/${lang}/news?tag=${escapeHtml(t.slug)}">${escapeHtml(pick(t, lang))}</a></li>`).join('\n');

  const body = `
  <article>
    <nav aria-label="breadcrumb">
      <a href="/${lang}">${lang === 'fa' ? 'خانه' : 'Home'}</a> ›
      <a href="/${lang}/news">${lang === 'fa' ? 'اخبار و مقالات' : 'News'}</a> ›
      <span>${escapeHtml(pick(blog.title, lang))}</span>
    </nav>
    <h1>${escapeHtml(pick(blog.title, lang))}</h1>
    ${blog.image ? `<img src="${escapeHtml(absoluteUrl(blog.image))}" alt="${escapeHtml(pick(blog.imageAlt, lang) || pick(blog.title, lang))}" width="1200" />` : ''}
    <p><strong>${escapeHtml(truncate(pick(blog.excerpt, lang), 300))}</strong></p>
    <time datetime="${new Date(date).toISOString()}">${escapeHtml(faDate(date))}</time>
    ${blog.readingTime ? `<span> — ${blog.readingTime} ${lang === 'fa' ? 'دقیقه مطالعه' : 'min read'}</span>` : ''}
    ${blog.authorName ? `<address>${escapeHtml(blog.authorName)}</address>` : ''}
    <div>${pick(blog.content, lang)}</div>
    ${tags ? `<ul>${tags}</ul>` : ''}
  </article>
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <script type="application/ld+json">${JSON.stringify(breadcrumbLd)}</script>`;

  return pageShell(lang, head, body);
};

/* --------------------------------- 404 ربات --------------------------------- */
const renderNewsNotFound = (req) => {
  const lang = req.lang || 'fa';
  const head = metaTags({
    title: lang === 'fa' ? 'مقاله یافت نشد' : 'Article not found',
    description: lang === 'fa' ? 'این مقاله یافت نشد.' : 'This article could not be found.',
    canonical: absoluteUrl(`/${lang}/news`),
    lang,
    noIndex: true
  });
  const body = `<h1>${lang === 'fa' ? 'مقاله مورد نظر یافت نشد' : 'Article not found'}</h1>
  <p><a href="/${lang}/news">${lang === 'fa' ? 'بازگشت به اخبار' : 'Back to news'}</a></p>`;
  return pageShell(lang, head, body);
};

/* -------------------------------- sitemap -------------------------------- */
const buildSitemap = async () => {
  // ★ ماژول رسانه‌ای جدید: وقتی ARTICLE_MODULE_ENABLED فعال است منبع مقالات
  // کالکشن Article است؛ در غیر این صورت همان Blog قدیمی (بدون هیچ تغییری)
  const useArticleModule = process.env.ARTICLE_MODULE_ENABLED === 'true';
  const Article = require('../models/Article');

  const articlesPromise = useArticleModule
    ? Article.find({
        ...publishedFilter(),
        'seo.fa.noIndex': { $ne: true },
        'seo.sitemap.include': { $ne: false }
      })
        .select('slug updatedAt publishedAt createdAt seo title excerpt')
        .sort({ publishedAt: -1 })
        .limit(5000)
        .lean()
    : Blog.find({
        ...publishedFilter(),
        'seo.fa.noIndex': { $ne: true },
        'seo.noIndex': { $ne: true },
        'seo.sitemap.include': { $ne: false }
      })
        .select('slug updatedAt publishedAt createdAt seo title excerpt')
        .sort({ publishedAt: -1 })
        .limit(5000)
        .lean();

  const [blogs, categories, products, collections, blogCategories] = await Promise.all([
    articlesPromise,
    Category.find({
      status: 'active',
      'seo.fa.noIndex': { $ne: true },
      'seo.sitemap.include': { $ne: false }
    }).select('slug updatedAt seo name description').lean(),
    Product.find({
      status: { $in: PUBLIC_PRODUCT_STATUSES },
      'seo.fa.noIndex': { $ne: true },
      'seo.sitemap.include': { $ne: false },
    })
      .select('slug updatedAt createdAt seo')
      .limit(5000)
      .lean(),
    Collection.find({
      status: 'active',
      'seo.fa.noIndex': { $ne: true },
      'seo.sitemap.include': { $ne: false }
    }).select('slug updatedAt seo name description campaign hideWhenCampaignEnds').lean(),
    BlogCategory.find({ isActive: true }).select('slug name').lean(),
  ]);

  const entries = [];

  const urlEntry = (path, { changefreq = 'weekly', priority = 0.7, lastmod = null, alternates = [] } = {}) => {
    const lines = [`    <loc>${escapeXml(absoluteUrl(path))}</loc>`];
    alternates.forEach((a) => {
      lines.push(`    <xhtml:link rel="alternate" hreflang="${a.lang}" href="${escapeXml(absoluteUrl(a.path))}" />`);
    });
    if (lastmod) lines.push(`    <lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>`);
    lines.push(`    <changefreq>${changefreq}</changefreq>`);
    lines.push(`    <priority>${priority}</priority>`);
    return `  <url>\n${lines.join('\n')}\n  </url>`;
  };

  // یک جفت fa/en با hreflang متقابل — یا فقط fa وقتی نسخه en محتوای واقعی ندارد
  const pushBothLangs = (buildPath, opts = {}, enOk = true) => {
    if (!enOk) {
      // نسخه انگلیسی محتوای واقعی ندارد → فقط fa بدون hreflang (جلوگیری از thin content)
      entries.push(urlEntry(buildPath('fa'), { ...opts }));
      return;
    }
    const alternates = [
      { lang: 'fa', path: buildPath('fa') },
      { lang: 'en', path: buildPath('en') },
    ];
    entries.push(urlEntry(alternates[0].path, { ...opts, alternates }));
    entries.push(urlEntry(alternates[1].path, { ...opts, alternates }));
  };

  // صفحات استاتیک
  const staticPaths = ['', 'products', 'about', 'contact', 'news', 'discounts'];
  for (const p of staticPaths) {
    pushBothLangs((l) => `/${l}${p ? '/' + p : ''}`, {
      changefreq: p === 'news' ? 'daily' : 'weekly',
      priority: p === '' ? '1.0' : '0.7',
    });
  }

  // دسته‌بندی‌های محصولات
  for (const c of categories) {
    const sm = c.seo?.sitemap || {};
    pushBothLangs((l) => `/${l}/products?category=${c.slug}`, {
      priority: sm.priority ?? 0.7,
      changefreq: sm.changefreq || 'weekly',
      lastmod: c.updatedAt,
    }, hasEnContent(c));
  }

  // کالکشن‌ها (بدون آن‌هایی که کمپینشان تمام شده)
  for (const col of await filterVisibleCollections(collections)) {
    const sm = col.seo?.sitemap || {};
    pushBothLangs((l) => `/${l}/collection/${col.slug}`, {
      priority: sm.priority ?? 0.8,
      changefreq: sm.changefreq || 'weekly',
      lastmod: col.updatedAt,
    }, hasEnContent(col));
  }

  // محصولات — اولویت/تناوب از seo.sitemap + آدرس en فقط وقتی ایندکس‌پذیر باشد
  for (const p of products) {
    const sm = p.seo?.sitemap || {};
    const opts = {
      changefreq: sm.changefreq || 'weekly',
      priority: sm.priority ?? 0.9,
      lastmod: p.updatedAt || p.createdAt,
    };
    const faPath = `/fa/product/${p.slug || p._id}`;
    const enOk = isEnIndexable(p);
    const alternates = enOk
      ? [{ lang: 'fa', path: faPath }, { lang: 'en', path: `/en/product/${p.slug}` }]
      : [];
    entries.push(urlEntry(faPath, { ...opts, alternates }));
    if (enOk) {
      entries.push(urlEntry(`/en/product/${p.slug}`, { ...opts, alternates }));
    }
  }

  // دسته‌بندی‌های اخبار
  for (const c of blogCategories) {
    pushBothLangs((l) => `/${l}/news?category=${c.slug}`, { priority: '0.6' }, hasEnContent(c));
  }

  // مقالات — اسلاگ Article دوزبانه ({fa,en}) است، Blog تک‌رشته‌ای؛ slugOf هر دو را پوشش می‌دهد
  const slugOf = (b, l) => (typeof b.slug === 'string' ? b.slug : (b.slug?.[l] || b.slug?.fa || ''));
  for (const b of blogs) {
    const sm = b.seo?.sitemap || {};
    pushBothLangs((l) => `/${l}/news/${slugOf(b, l)}`, {
      priority: sm.priority ?? 0.8,
      changefreq: sm.changefreq || 'weekly',
      lastmod: b.updatedAt || b.publishedAt || b.createdAt,
    }, isEnIndexable(b));
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
 ${entries.join('\n')}
</urlset>`;
};
/* ---------------------------------- RSS ---------------------------------- */
const buildRss = async () => {
  // ★ ماژول رسانه‌ای جدید: منبع فید با فلگ عوض می‌شود
  const useArticleModule = process.env.ARTICLE_MODULE_ENABLED === 'true';
  const Article = require('../models/Article');
  const blogs = await (useArticleModule
    ? Article.find(publishedFilter())
        .select('title slug excerpt content image publishedAt createdAt')
        .sort({ publishedAt: -1 })
        .limit(30)
        .lean()
    : Blog.find(publishedFilter())
        .select('title slug excerpt content image publishedAt createdAt')
        .sort({ publishedAt: -1 })
        .limit(30)
        .lean());

  const items = blogs.map(b => {
    const title = pick(b.title, 'fa') || pick(b.title, 'en');
    const desc = truncate(pick(b.excerpt, 'fa') || stripHtml(pick(b.content, 'fa')), 300);
    // اسلاگ Article دوزبانه است، Blog تک‌رشته‌ای
    const slug = typeof b.slug === 'string' ? b.slug : (b.slug?.fa || b.slug?.en || '');
    return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(absoluteUrl(`/fa/news/${slug}`))}</link>
      <guid isPermaLink="true">${escapeXml(absoluteUrl(`/fa/news/${slug}`))}</guid>
      <pubDate>${new Date(b.publishedAt || b.createdAt).toUTCString()}</pubDate>
      <description>${escapeXml(desc)}</description>
    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>نورمهر | اخبار و مقالات</title>
    <link>${SITE_URL}/fa/news</link>
    <description>آخرین اخبار، رویدادها و مقالات نورمهر</description>
    <language>fa</language>
${items}
  </channel>
</rss>`;
};

/* -------------------------------- handlers -------------------------------- */
const xmlResponse = (res, xml) => {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600');
  // CSP هلمت برای پاسخ‌های XML معنا ندارد؛ حذف می‌شود تا خواننده‌های فید دچار مشکل نشوند
  res.removeHeader('Content-Security-Policy');
  res.send(xml);
};

// GET /sitemap.xml
exports.sitemap = async (req, res) => {
  try {
    const xml = await getOrSet('seo:blogs:sitemap', 600, buildSitemap);
    xmlResponse(res, xml);
  } catch (err) {
    console.error('Sitemap error:', err);
    res.status(500).end();
  }
};

// GET /rss.xml
exports.rss = async (req, res) => {
  try {
    const xml = await getOrSet('seo:blogs:rss', 600, buildRss);
    xmlResponse(res, xml);
  } catch (err) {
    console.error('RSS error:', err);
    res.status(500).end();
  }
};

// GET /robots.txt
exports.robots = (req, res) => {
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Allow: /api/snappay/feed',
      'Disallow: /admin',
      'Disallow: /fa/landing',
      'Disallow: /en/landing',
      'Disallow: /fa/search',
      'Disallow: /en/search',
      'Disallow: /fa/cart',
      'Disallow: /en/cart',
      'Disallow: /fa/checkout',
      'Disallow: /en/checkout',
      'Disallow: /fa/login',
      'Disallow: /en/login',
      'Disallow: /fa/user',
      'Disallow: /en/user',
      'Disallow: /fa/payment',
      'Disallow: /en/payment',
      'Disallow: /*?search=',
      'Disallow: /*?sort=',
      'Disallow: /*?page=',
      '',
      `Sitemap: ${SITE_URL}/sitemap.xml`,
      '',
    ].join('\n')
  );
};

/* ----------------------- رندر داینامیک صفحات اخبار ----------------------- */
// برای کاربران عادی next() می‌کند (SPA)؛ برای ربات‌ها HTML کامل سمت سرور می‌سازد
exports.newsBotRenderer = async (req, res, next) => {
  if (!isBot(req.headers['user-agent'])) return next();
  try {
    // ★ فیکس B-03: زبان از پارامتر مسیر می‌آید (همان الگوی productBotRenderer)
    // قبلاً req.lang (که هیچ‌وقت ست نمی‌شد) باعث می‌شد /en/news برای گوگل‌بات
    // با متن فارسی رندر شود = محتوای تکراری و تجربه نادرست در نتایج جستجو.
    const lang = ['fa', 'en'].includes(req.params.lang) ? req.params.lang : 'fa';

    // صفحه جزئیات
    if (req.params.slug) {
      const slug = String(req.params.slug).toLowerCase();

      let blog = await Blog.findOne({ slug, ...publishedFilter() }).lean();
      if (!blog) {
        // ریدایرکت ۳۰۱ برای slugهای قدیمی
        const redirected = await Blog.findOne({ oldSlugs: slug }).select('slug').lean();
        if (redirected) {
          return res.redirect(301, `/${lang}/news/${redirected.slug}`);
        }
        res.setHeader('X-Robots-Tag', 'noindex');
        return res.status(404).send(renderNewsNotFound(req));
      }
      if (seoNoIndex(blog.seo, lang)) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'; font-src 'self'");
      return res.send(renderNewsDetail(req, blog));
    }

    // صفحه لیست
    const [blogs, categories] = await Promise.all([
      Blog.find(publishedFilter())
        .select('title slug excerpt image imageAlt publishedAt createdAt tags')
        .sort({ featured: -1, publishedAt: -1 })
        .limit(30)
        .lean(),
      BlogCategory.find({ isActive: true }).sort({ order: 1 }).lean()
    ]);

    // شمارش مقالات هر دسته برای لیست ربات
    const counts = await Blog.aggregate([
      { $match: { ...publishedFilter(), category: { $ne: null } } },
      { $group: { _id: '$category', count: { $sum: 1 } } }
    ]);
    const countMap = new Map(counts.map(c => [String(c._id), c.count]));
    const cats = categories.map(c => ({ ...c, count: countMap.get(String(c._id)) || 0 }));

    const description = lang === 'fa'
      ? 'آخرین اخبار، رویدادها و مقالات نورمهر — خانه هنرهای لوکس ایرانی'
      : 'Latest news, events and articles from Nourmehr — luxury Persian art house';

    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'; font-src 'self'");
    return res.send(renderNewsList(req, { blogs, categories: cats, description }));
  } catch (err) {
    console.error('Bot renderer error:', err);
    next();
  }
};

// مسیرهای اخبار برای انسان‌ها هم از این میان‌افزار عبور می‌کنند تا ریدایرکت ۳۰۱ اعمال شود
exports.newsSlugRedirect = async (req, res, next) => {
  if (!req.params.slug) return next();
  try {
    const slug = String(req.params.slug).toLowerCase();
    const exists = await Blog.exists({ slug });
    if (exists) return next();
    const redirected = await Blog.findOne({ oldSlugs: slug }).select('slug').lean();
    // lang فقط fa/en معتبر است؛ وگرنه مقدارهایی مثل «\example.com» در Location
    // باعث Open Redirect می‌شدند.
    const lang = req.params.lang === 'en' ? 'en' : 'fa';
    if (redirected) return res.redirect(301, `/${lang}/news/${encodeURIComponent(redirected.slug)}`);
    next();
  } catch (err) {
    next();
  }
};

/* ----------------------- رندر داینامیک صفحات محصول ----------------------- */

const renderProductNotFound = (lang) => {
  const head = metaTags({
    title: lang === 'fa' ? 'محصول یافت نشد' : 'Product not found',
    description: lang === 'fa' ? 'این محصول یافت نشد.' : 'This product could not be found.',
    canonical: absoluteUrl(`/${lang}/products`),
    lang,
    noIndex: true,
    alternates: null,
  });
  const body = `<h1>${lang === 'fa' ? 'محصول مورد نظر یافت نشد' : 'Product not found'}</h1>
  <p><a href="/${lang}/products">${lang === 'fa' ? 'بازگشت به محصولات' : 'Back to products'}</a></p>`;
  return pageShell(lang, head, body);
};

exports.productBotRenderer = async (req, res, next) => {
  if (!isBot(req.headers['user-agent'])) return next();
  try {
    const lang = ['fa', 'en'].includes(req.params.lang) ? req.params.lang : (req.lang || 'fa');
    const slug = String(req.params.slug || '').toLowerCase();

    const product = await Product.findOne({ slug, status: { $in: PUBLIC_PRODUCT_STATUSES } })
      .populate('category', 'name slug')
      .lean();

    if (!product) {
      // لینک‌های ObjectId سایت → ۳۰۱ به آدرس استاندارد اسلاگ
      if (/^[0-9a-f]{24}$/.test(slug)) {
        const byId = await Product.findOne({ _id: slug, status: { $in: PUBLIC_PRODUCT_STATUSES } })
          .select('slug')
          .lean();
        if (byId && byId.slug) {
          return res.redirect(301, `/${lang}/product/${encodeURIComponent(byId.slug)}`);
        }
      }
      // ریدایرکت ۳۰۱ برای اسلاگ‌های قدیمی
      const redirected = await Product.findOne({ oldSlugs: slug }).select('slug').lean();
      if (redirected) return res.redirect(301, `/${lang}/product/${encodeURIComponent(redirected.slug)}`);
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).send(renderProductNotFound(lang));
    }

    const seo = product.seo || {};
    const seoLang = seo[lang] || {};
    const enIndexable = isEnIndexable(product);
    const noIndex = lang === 'en' ? !enIndexable : seoLang.noIndex === true;

    const name = pick(product.name, lang);
    const metaTitle = seoLang.title || name;
    const metaDescription = truncate(
      seoLang.description || pick(product.shortDesc, lang) || stripHtml(pick(product.description, lang)) || name,
      175
    );

    const canonicalOverride =
      typeof seoLang.canonicalUrl === 'string' && /^(https?:\/\/|\/)/i.test(seoLang.canonicalUrl)
        ? seoLang.canonicalUrl
        : '';
    const canonical = canonicalOverride || absoluteUrl(`/${lang}/product/${product.slug}`);

    // hreflang فقط وقتی معنا دارد که هر دو زبان ایندکس‌پذیر باشند و canonical دستی/خارجی تعیین نشده باشد
    const alternates = canonicalOverride || !enIndexable
      ? null
      : [
          { lang: 'fa', url: absoluteUrl(`/fa/product/${product.slug}`) },
          { lang: 'en', url: absoluteUrl(`/en/product/${product.slug}`) },
        ];

    const ogImage = seoLang.ogImage || product.mainImage || product.images?.[0] || '';

    const basePrice = Number(product.price) || 0;
    const discount = Number(product.discountPercent) || 0;
    const priceInfo = getPriceInfo(product);
    const finalPrice = priceInfo.minPrice > 0 ? priceInfo.minPrice : applyPercent(basePrice, discount);
    const inStock = product.status === 'active' && Number(product.stock || 0) > 0;

    const head = metaTags({
      title: metaTitle,
      description: metaDescription,
      canonical,
      lang,
      image: ogImage,
      noIndex,
      type: 'product',
      alternates,
    });

    const allImages = [...new Set([product.mainImage, ...(product.images || [])].filter(Boolean))];

    /* ---- JSON-LD: Product ---- */
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name,
      description: metaDescription || undefined,
      image: allImages.length ? allImages.slice(0, 6).map(absoluteUrl) : undefined,
      url: canonical,
      sku: product.sku || undefined,
      category: product.category ? pick(product.category.name, lang) || undefined : undefined,
      material: pick(product.material, lang) || undefined,
      brand: { '@type': 'Brand', name: 'نورمهر' },
      offers: basePrice > 0 ? {
        '@type': 'Offer',
        url: canonical,
        //قیمت‌های پروژه «تومان» است ولی schema.org واحد ISO می‌خواهد (IRR = ریال)
        // تومان × ۱۰ = ریال — وگرنه گوگل قیمت را ۱۰ برابر ارزان‌تر می‌خواند
        price: finalPrice * 10,
        priceCurrency: 'IRR',
        itemCondition: 'https://schema.org/NewCondition',
        availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        seller: { '@type': 'Organization', name: 'نورمهر' },
      } : undefined,
      ...(product.ratingCount > 0 && product.ratingAverage > 0
        ? {
            aggregateRating: {
              '@type': 'AggregateRating',
              ratingValue: product.ratingAverage,
              bestRating: 5,
              worstRating: 1,
              reviewCount: product.ratingCount,
            },
          }
        : {}),
    };

    /* ---- JSON-LD: BreadcrumbList ---- */
    const crumbs = [
      { name: lang === 'fa' ? 'خانه' : 'Home', item: `${SITE_URL}/${lang}` },
      { name: lang === 'fa' ? 'محصولات' : 'Products', item: `${SITE_URL}/${lang}/products` },
    ];
    if (product.category?.slug) {
      crumbs.push({
        name: pick(product.category.name, lang) || product.category.slug,
        item: `${SITE_URL}/${lang}/products?category=${product.category.slug}`,
      });
    }
    crumbs.push({ name, item: canonical });

    const breadcrumbLd = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: c.item,
      })),
    };

    /* ---- بدنه‌ی غنی برای ربات ---- */
    const altMap = new Map((product.imageAlts || []).map((a) => [a.image, pick(a.alt, lang)]));
    const altFor = (img) => altMap.get(img) || name;
    const num = (n) => Number(n).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US');

    const priceBlock = basePrice > 0
      ? `<p>${lang === 'fa' ? 'قیمت' : 'Price'}: <strong>${num(finalPrice)} ${lang === 'fa' ? 'تومان' : 'IRR'}</strong>${discount > 0 ? ` <s>${num(basePrice)}</s> (-${discount}%)` : ''}</p>`
      : '';

    const specRow = (label, value) =>
      value ? `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>` : '';

    const specsTable = [
      specRow(lang === 'fa' ? 'جنس' : 'Material', pick(product.material, lang)),
      specRow(lang === 'fa' ? 'وزن' : 'Weight', product.weight),
      specRow(lang === 'fa' ? 'ابعاد' : 'Dimensions', product.dimensions),
      specRow(lang === 'fa' ? 'استادکار' : 'Craftsman', pick(product.craftsman, lang)),
      specRow(lang === 'fa' ? 'ضمانت' : 'Warranty', pick(product.warranty, lang)),
    ].filter(Boolean).join('');

    const features = (product.features || []).map((f) => pick(f, lang)).filter(Boolean);

    const body = `
    <article>
      <nav aria-label="breadcrumb">
        <a href="/${lang}">${lang === 'fa' ? 'خانه' : 'Home'}</a> ›
        <a href="/${lang}/products">${lang === 'fa' ? 'محصولات' : 'Products'}</a>${
          product.category?.slug
            ? ` › <a href="/${lang}/products?category=${escapeHtml(product.category.slug)}">${escapeHtml(pick(product.category.name, lang) || '')}</a>`
            : ''
        } › <span>${escapeHtml(name)}</span>
      </nav>
      <h1>${escapeHtml(name)}</h1>
      ${allImages.slice(0, 8)
        .map((img) => `<img src="${escapeHtml(absoluteUrl(img))}" alt="${escapeHtml(altFor(img))}" width="800" />`)
        .join('\n      ')}
      ${pick(product.shortDesc, lang) ? `<p><strong>${escapeHtml(pick(product.shortDesc, lang))}</strong></p>` : ''}
      ${priceBlock}
      ${features.length ? `<h2>${lang === 'fa' ? 'ویژگی‌ها' : 'Features'}</h2><ul>${features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>` : ''}
      ${specsTable ? `<h2>${lang === 'fa' ? 'مشخصات' : 'Specifications'}</h2><table>${specsTable}</table>` : ''}
      <h2>${lang === 'fa' ? 'توضیحات' : 'Description'}</h2>
      <div>${pick(product.description, lang)}</div>
      <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
      <script type="application/ld+json">${JSON.stringify(breadcrumbLd)}</script>
    </article>`;

    if (noIndex) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'");
    return res.send(pageShell(lang, head, body));
  } catch (err) {
    console.error('Product bot renderer error:', err);
    next();
  }
};

// مسیر محصول برای کاربران عادی هم از این میان‌افزار عبور می‌کند تا ریدایرکت ۳۰۱ اعمال شود
exports.productSlugRedirect = async (req, res, next) => {
  if (!req.params.slug) return next();
  try {
    const slug = String(req.params.slug).toLowerCase();
    const exists = await Product.exists({ slug });
    if (exists) return next();

    // lang فقط fa/en معتبر است؛ وگرنه مقدارهایی مثل «\example.com» در Location
    // باعث Open Redirect می‌شدند.
    const lang = req.params.lang === 'en' ? 'en' : 'fa';

    // لینک‌های ObjectId → ۳۰۱ به آدرس اسلاگ
    if (/^[0-9a-f]{24}$/.test(slug)) {
      const byId = await Product.findOne({ _id: slug }).select('slug').lean();
      if (byId && byId.slug) {
        return res.redirect(301, `/${lang}/product/${encodeURIComponent(byId.slug)}`);
      }
    }

    const redirected = await Product.findOne({ oldSlugs: slug }).select('slug').lean();
    if (redirected) return res.redirect(301, `/${lang}/product/${encodeURIComponent(redirected.slug)}`);
    next();
  } catch (err) {
    next();
  }
};

/* ----------------------- رندر داینامیک صفحات کالکشن ----------------------- */
exports.collectionBotRenderer = async (req, res, next) => {
  if (!isBot(req.headers['user-agent'])) return next();
  try {
    const lang = ['fa', 'en'].includes(req.params.lang) ? req.params.lang : 'fa';
    const slug = String(req.params.slug || '').toLowerCase();

    let collection = await Collection.findOne({ slug, status: 'active' }).lean();
    // کمپین تمام‌شده → ربات هم مثل کاربر ۴۰۴ بگیرد (جلوگیری از ایندکس صفحهٔ مرده)
    if (collection && (await filterVisibleCollections([collection])).length === 0) {
      collection = null;
    }
    if (!collection) {
      // قبلاً next() می‌شد و ربات به SPA fallback با status 200 می‌رسید (soft-404)
      const nfHead = metaTags({
        title: lang === 'fa' ? 'مجموعه یافت نشد' : 'Collection not found',
        description: lang === 'fa' ? 'این مجموعه یافت نشد.' : 'This collection could not be found.',
        canonical: absoluteUrl(`/${lang}/products`),
        lang,
        noIndex: true,
        alternates: null,
      });
      const nfBody = `<h1>${lang === 'fa' ? 'مجموعه مورد نظر یافت نشد' : 'Collection not found'}</h1>
      <p><a href="/${lang}/products">${lang === 'fa' ? 'بازگشت به محصولات' : 'Back to products'}</a></p>`;
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).send(pageShell(lang, nfHead, nfBody));
    }

    const seoLang = collection.seo?.[lang] || {};
    const name = pick(collection.name, lang);
    const metaTitle = seoLang.title || name;
    const metaDescription = truncate(
      seoLang.description || pick(collection.description, lang) || name, 175
    );

    const canonicalOverride =
      typeof seoLang.canonicalUrl === 'string' && /^(https?:\/\/|\/)/i.test(seoLang.canonicalUrl)
        ? seoLang.canonicalUrl : '';
    const canonical = canonicalOverride || absoluteUrl(`/${lang}/collection/${collection.slug}`);
    const image = seoLang.ogImage || collection.image || '';
    const noIndex = seoLang.noIndex === true;

    const alternates = canonicalOverride ? null : [
      { lang: 'fa', url: absoluteUrl(`/fa/collection/${collection.slug}`) },
      { lang: 'en', url: absoluteUrl(`/en/collection/${collection.slug}`) },
    ];

    const head = metaTags({
      title: metaTitle,
      description: metaDescription,
      canonical,
      lang,
      image,
      noIndex,
      alternates,
      ogTitle: seoLang.ogTitle || '',
      ogDescription: seoLang.ogDescription || '',
    });

    // ⭐ محصولات این کالکشن — لینک داخلی + قیمت مؤثر (سایز/کمپین‌آگاه)
    const colProducts = await Product.find({
      collections: collection._id,
      status: { $in: PUBLIC_PRODUCT_STATUSES },
      'seo.fa.noIndex': { $ne: true },
    })
      .select('name slug mainImage price oldPrice discountPercent sizes')
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();

    const priceNum = (n) => Number(n || 0).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US');
    const currencyLabel = lang === 'fa' ? 'تومان' : 'Toman';

    const productItems = colProducts.map((p) => {
      const pName = pick(p.name, lang);
      const pSlug = String(p.slug || p._id);
      const pPrice = getPriceInfo(p).minPrice;
      return `      <li><a href="/${lang}/product/${escapeHtml(pSlug)}">${escapeHtml(pName)}</a>${pPrice > 0 ? ` <span>— ${priceNum(pPrice)} ${currencyLabel}</span>` : ''}</li>`;
    }).join('\n');

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name,
      description: metaDescription,
      url: canonical,
      image: image ? absoluteUrl(image) : undefined,
      // ⭐ کالکشن اعتبار داخلی را به محصولاتش منتقل می‌کند
      hasPart: colProducts.length
        ? colProducts.map((p) => ({
            '@type': 'Product',
            name: pick(p.name, lang),
            url: absoluteUrl(`/${lang}/product/${p.slug || p._id}`),
          }))
        : undefined
    };

    const itemListLd = colProducts.length
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          itemListElement: colProducts.map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: absoluteUrl(`/${lang}/product/${p.slug || p._id}`),
            name: pick(p.name, lang),
          })),
        }
      : null;

    const breadcrumbLd = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: lang === 'fa' ? 'خانه' : 'Home', item: `${SITE_URL}/${lang}` },
        { '@type': 'ListItem', position: 2, name, item: canonical }
      ]
    };

    const fullDesc = pick(collection.description, lang);

    const body = `
    <article>
      <nav>
        <a href="/${lang}">${lang === 'fa' ? 'خانه' : 'Home'}</a> ›
        <span>${escapeHtml(name)}</span>
      </nav>
      <h1>${escapeHtml(name)}</h1>
      ${image ? `<img src="${escapeHtml(absoluteUrl(image))}" alt="${escapeHtml(name)}" width="800" />` : ''}
      <p>${escapeHtml(metaDescription)}</p>
      ${fullDesc ? `<h2>${lang === 'fa' ? 'درباره این مجموعه' : 'About this collection'}</h2><div>${escapeHtml(fullDesc)}</div>` : ''}
      ${productItems ? `<h2>${lang === 'fa' ? 'محصولات این مجموعه' : 'Products in this collection'}</h2>
      <ul>
${productItems}
      </ul>` : ''}
      <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
      <script type="application/ld+json">${JSON.stringify(breadcrumbLd)}</script>
      ${itemListLd ? `<script type="application/ld+json">${JSON.stringify(itemListLd)}</script>` : ''}
    </article>`;

    if (noIndex) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'");
    return res.send(pageShell(lang, head, body));
  } catch (err) {
    console.error('Collection bot renderer error:', err);
    next();
  }
};


/* ======================= رندر داینامیک صفحه اصلی ======================= */

// پروفایل‌های رسمی نورمهر برای sameAs اسکیمای Organization.
// این سیگنال‌ها برای برند «نورمهر» اهمیت زیادی دارند؛
// هرکدام را داشتی از کامنت خارج کن (بعداً لینک‌ها را برایم بفرست).
const SOCIAL_PROFILES = [
  'https://www.instagram.com/nourmehr_handicrafts',
  'https://wa.me/989132256121',
];

/* ---------- اطلاعات ثابت کسب‌وکار (NAP) — تنها منبع حقیقت؛ فقط همین‌جا ویرایش شود ----------
   این داده‌ها در اسکیمای صفحه اصلی، صفحات استاتیک و Landing همه از همین‌جا خوانده می‌شوند
   تا NAP (Name/Address/Phone) همه‌جا یکسان بماند — سیگنال حیاتی سئوی محلی و هویت برند */
const BUSINESS = {
  name: 'صنایع دستی نورمهر',
  legalName: 'صنایع دستی علی نورمهر',
  phone: '+989132256121',
  phoneDisplay: { fa: '۰۹۱۳ ۲۲۵ ۶۱۲۱', en: '+98 913 225 6121' },
  email: 'a.noormehr@gmail.com',
  priceRange: '$$$',
  founder: { '@type': 'Person', name: 'علی نورمهر' },
  branches: [
    {
      '@id': `${SITE_URL}/#store`,
      name: 'صنایع دستی نورمهر — بازار شیخ لطف الله',
      streetAddress: 'بازار شیخ لطف الله، میدان نقش جهان',
      geo: { '@type': 'GeoCoordinates', latitude: 32.6573, longitude: 51.6776 },
    },
    {
      '@id': `${SITE_URL}/#store-branch-2`,
      name: 'صنایع دستی نورمهر — بازار چهارسوق مقصود',
      streetAddress: 'بازار چهارسوق مقصود، میدان نقش جهان',
      geo: null, // ← مختصات دقیق شعبه ۲ را وقتی داشتی این‌جا اضافه کن
    },
  ],
  // شنبه تا پنجشنبه ۹:۰۰–۲۱:۰۰ — جمعه ۱۱:۰۰–۲۲:۰۰
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
      opens: '09:00',
      closes: '21:00',
    },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Friday'],
      opens: '11:00',
      closes: '22:00',
    },
  ],
};

const OPENING_HOURS_TEXT = {
  fa: 'شنبه تا پنجشنبه ۹:۰۰ تا ۲۱:۰۰ — جمعه ۱۱:۰۰ تا ۲۲:۰۰',
  en: 'Saturday–Thursday 9:00–21:00 — Friday 11:00–22:00',
};

const HOME_TEXT = {
  fa: {
    h1: 'صنایع دستی نورمهر',
    title: 'صنایع دستی نورمهر | خرید آنلاین صنایع دستی لوکس ایرانی با ضمانت اصالت',
    description: 'صنایع دستی نورمهر، خانه هنرهای لوکس ایرانی در اصفهان. خرید آنلاین صنایع دستی اصل ایرانی مانند فیروزه‌کوبی، خاتم و الماس‌تراش (شکلات‌خوری، گلدان و…) با ضمانت اصالت و ارسال سراسری.',
    intro: 'صنایع دستی نورمهر، خانه هنرهای لوکس ایرانی است؛ مجموعه‌ای از اصیل‌ترین هنرهای دست ایران، از فیروزه‌کوبی و خاتم تا هنر الماس‌تراشی. هر اثر در نورمهر پیش از ارسال بررسی می‌شود و با ضمانت اصالت، پرداخت امن و ارسال سراسری به دست شما می‌رسد. نمایشگاه حضوری نورمهر در بازار شیخ لطف الله، میدان نقش جهان اصفهان میزبانی شما است.',
    categories: 'دسته‌بندی‌های صنایع دستی',
    products: 'محصولات نورمهر',
    collections: 'مجموعه‌های ویژه',
    news: 'آخرین مقالات و اخبار',
    viewAll: 'مشاهده همه محصولات',
    currency: 'تومان',
    priceLabel: 'قیمت',
  },
  en: {
    h1: 'Nourmehr Handicrafts',
    title: 'Nourmehr Handicrafts | Buy Authentic Luxury Persian Handicrafts Online',
    description: 'Nourmehr — home of luxury Persian art. Buy authentic Iranian handicrafts online: turquoise inlay, khatam and gem-cut crystal with authenticity guarantee.',
    intro: 'Nourmehr is the home of luxury Persian handicrafts — a curated collection of Iran’s finest traditional arts.',
    categories: 'Categories',
    products: 'Nourmehr Products',
    collections: 'Featured Collections',
    news: 'Latest Articles',
    viewAll: 'View all products',
    currency: 'IRR',
    priceLabel: 'Price',
  },
};

const buildHomeHtml = async (lang) => {
  const t = HOME_TEXT[lang];

  const [products, categories, collections, blogs] = await Promise.all([
    Product.find({
      status: { $in: PUBLIC_PRODUCT_STATUSES },
      'seo.fa.noIndex': { $ne: true },
      'seo.sitemap.include': { $ne: false },
    })
      .select('name slug mainImage price oldPrice discountPercent sizes')
      .sort({ createdAt: -1 })
      .limit(12)
      .lean(),
    Category.find({ status: 'active' }).select('name slug').lean(),
    Collection.find({ status: 'active' }).select('name slug campaign hideWhenCampaignEnds').lean(),
    Blog.find(publishedFilter()).select('title slug').sort({ publishedAt: -1 }).limit(6).lean(),
  ]);

  const canonical = absoluteUrl(`/${lang}`);
  const alternates = [
    { lang: 'fa', url: absoluteUrl('/fa') },
    { lang: 'en', url: absoluteUrl('/en') },
  ];

  const head = metaTags({
    title: t.title,
    description: t.description,
    canonical,
    lang,
    alternates,
  });

  const num = (n) => Number(n).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US');
  const finalPrice = (p) => getPriceInfo(p).minPrice;

  const catItems = categories.map((c) =>
    `<li><a href="/${lang}/products?category=${escapeHtml(c.slug)}">${escapeHtml(pick(c.name, lang))}</a></li>`
  ).join('\n      ');

  const productItems = products.map((p) => {
    const name = pick(p.name, lang);
    const slug = p.slug || p._id;
    const price = finalPrice(p);
    const img = p.mainImage
      ? `\n        <img src="${escapeHtml(absoluteUrl(p.mainImage))}" alt="${escapeHtml(name)}" width="300" />`
      : '';
    return `      <li>${img}
        <a href="/${lang}/product/${escapeHtml(String(slug))}">${escapeHtml(name)}</a>${price > 0 ? ` <span>— ${t.priceLabel}: ${num(price)} ${t.currency}</span>` : ''}
      </li>`;
  }).join('\n');

  const collectionItems = (await filterVisibleCollections(collections)).map((c) =>
    `      <li><a href="/${lang}/collection/${escapeHtml(c.slug)}">${escapeHtml(pick(c.name, lang))}</a></li>`
  ).join('\n');

  const newsItems = blogs.map((b) =>
    `      <li><a href="/${lang}/news/${escapeHtml(b.slug)}">${escapeHtml(pick(b.title, lang))}</a></li>`
  ).join('\n');

  /* ---- JSON-LD: فروشگاه (هویت برند + سئوی محلی اصفهان) ---- */
  const orgLd = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    '@id': `${SITE_URL}/#store`,
    name: BUSINESS.name,
    legalName: BUSINESS.legalName,
    alternateName: ['نورمهر', 'نور مهر', 'صنایع دستی نور مهر', 'صنایع دستی علی نورمهر', 'Nourmehr'],
    description: HOME_TEXT.fa.description,
    url: `${SITE_URL}/fa`,
    logo: `${SITE_URL}/apple-touch-icon.png`,
    image: `${SITE_URL}/og-cover.jpg`,
    telephone: BUSINESS.phone,
    email: BUSINESS.email,
    founder: BUSINESS.founder,
    priceRange: BUSINESS.priceRange,
    address: {
      '@type': 'PostalAddress',
      streetAddress: BUSINESS.branches[0].streetAddress,
      addressLocality: 'اصفهان',
      addressRegion: 'اصفهان',
      addressCountry: 'IR',
    },
    geo: BUSINESS.branches[0].geo,
    areaServed: { '@type': 'Country', name: 'IR' },
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: BUSINESS.phone,
      email: BUSINESS.email,
      contactType: 'customer service',
      availableLanguage: ['fa', 'en'],
    },
    openingHoursSpecification: BUSINESS.openingHoursSpecification,
    sameAs: SOCIAL_PROFILES,
  };

  /* ---- JSON-LD: شعبه دوم (بازار چهارسوق مقصود) ---- */
  const branch2Ld = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    '@id': BUSINESS.branches[1]['@id'],
    name: BUSINESS.branches[1].name,
    branchOf: { '@id': `${SITE_URL}/#store` },
    url: `${SITE_URL}/fa`,
    telephone: BUSINESS.phone,
    email: BUSINESS.email,
    priceRange: BUSINESS.priceRange,
    address: {
      '@type': 'PostalAddress',
      streetAddress: BUSINESS.branches[1].streetAddress,
      addressLocality: 'اصفهان',
      addressRegion: 'اصفهان',
      addressCountry: 'IR',
    },
    ...(BUSINESS.branches[1].geo ? { geo: BUSINESS.branches[1].geo } : {}),
    areaServed: { '@type': 'City', name: 'اصفهان' },
    openingHoursSpecification: BUSINESS.openingHoursSpecification,
    sameAs: SOCIAL_PROFILES,
  };

  /* ---- JSON-LD: WebSite (پارامتر جستجو طبق URL واقعی سایت: search) ---- */
  const siteLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: 'صنایع دستی نورمهر',
    alternateName: 'نورمهر',
    url: `${SITE_URL}/fa`,
    inLanguage: 'fa-IR',
    publisher: { '@id': `${SITE_URL}/#store` },
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/fa/products?search={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };

  /* ---- JSON-LD: فهرست محصولات ---- */
  const listLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: products.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: absoluteUrl(`/${lang}/product/${p.slug || p._id}`),
      name: pick(p.name, lang),
    })),
  };

  const body = `
  <header>
    <nav>
      <a href="/${lang}">${lang === 'fa' ? 'خانه' : 'Home'}</a> |
      <a href="/${lang}/products">${lang === 'fa' ? 'محصولات' : 'Products'}</a> |
      <a href="/${lang}/news">${lang === 'fa' ? 'اخبار و مقالات' : 'News'}</a> |
      <a href="/${lang}/about">${lang === 'fa' ? 'درباره نورمهر' : 'About'}</a> |
      <a href="/${lang}/contact">${lang === 'fa' ? 'تماس با ما' : 'Contact'}</a>
    </nav>
  </header>
  <main>
    <h1>${escapeHtml(t.h1)}</h1>
    <p>${escapeHtml(t.intro)}</p>
    <p>${escapeHtml(lang === 'fa'
      ? `آدرس: ${BUSINESS.branches[0].streetAddress}، اصفهان — تلفن: ${BUSINESS.phoneDisplay.fa} — ${OPENING_HOURS_TEXT.fa}`
      : `Address: ${BUSINESS.branches[0].streetAddress}, Isfahan — Phone: ${BUSINESS.phoneDisplay.en} — ${OPENING_HOURS_TEXT.en}`)}</p>
 ${catItems ? `
    <h2>${escapeHtml(t.categories)}</h2>
    <ul>
 ${catItems}
    </ul>` : ''}
 ${productItems ? `
    <h2>${escapeHtml(t.products)}</h2>
    <ul>
 ${productItems}
    </ul>
    <p><a href="/${lang}/products">${escapeHtml(t.viewAll)}</a></p>` : ''}
 ${collectionItems ? `
    <h2>${escapeHtml(t.collections)}</h2>
    <ul>
 ${collectionItems}
    </ul>` : ''}
 ${newsItems ? `
    <h2>${escapeHtml(t.news)}</h2>
    <ul>
 ${newsItems}
    </ul>` : ''}
  </main>
  <script type="application/ld+json">${JSON.stringify(orgLd)}</script>
  <script type="application/ld+json">${JSON.stringify(branch2Ld)}</script>
  <script type="application/ld+json">${JSON.stringify(siteLd)}</script>
  <script type="application/ld+json">${JSON.stringify(listLd)}</script>`;

  return pageShell(lang, head, body);
};

// GET /:lang — ربات‌ها HTML کامل می‌گیرند؛ کاربران عادی به SPA می‌روند
exports.homeBotRenderer = async (req, res, next) => {
  if (!isBot(req.headers['user-agent'])) return next();
  const lang = req.params.lang;
  if (lang !== 'fa' && lang !== 'en') return next();
  try {
    const html = await getOrSet(`seo:home:${lang}`, 300, () => buildHomeHtml(lang));
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'");
    return res.send(html);
  } catch (err) {
    console.error('Home bot renderer error:', err);
    next();
  }
};


/* ======================= رندر داینامیک لیست محصولات ======================= */

const PRODUCTS_TEXT = {
  fa: {
    h1: 'خرید صنایع دستی ایرانی',
    title: 'خرید صنایع دستی ایرانی | گلدان، شکلات‌خوری و آجیل‌خوری | نورمهر',
    description: 'خرید آنلاین صنایع دستی اصل ایرانی از نورمهر: محصولات الماس‌تراشی (گلدان، شکلات‌خوری، قندان، آجیل‌خوری)، فیروزه‌کوبی، خاتم و قلم‌زنی با ضمانت اصالت، پرداخت امن و ارسال سراسری.',
    intro: 'در فروشگاه آنلاین نورمهر، مجموعه‌ای از اصیل‌ترین صنایع دستی ایران را با ضمانت اصالت می‌بینید. هنر الماس‌تراشی، فیروزه‌کوبی، خاتم‌کاری و قلم‌زنی در قالب گلدان، شکلات‌خوری، آجیل‌خوری، قندان و تنگ — هر قطعه با بررسی کیفی و ارسال امن به سراسر ایران.',
    currency: 'تومان',
  },
  en: {
    h1: 'Buy Persian Handicrafts',
    title: 'Buy Persian Handicrafts Online | Vases & Chocolate Dishes | Nourmehr',
    description: 'Shop authentic Persian handicrafts at Nourmehr: gem-cut crystal vases, chocolate dishes, turquoise inlay and khatam with authenticity guarantee.',
    intro: 'Browse Nourmehr’s curated collection of authentic Persian handicrafts — gem-cut crystal, turquoise inlay, khatam and qalamzani.',
    currency: 'IRR',
  },
};

const buildProductsHtml = async (lang, categorySlug) => {
  const t = PRODUCTS_TEXT[lang];

  let category = null;
  let softNoIndex = false;
  if (categorySlug) {
    category = await Category.findOne({ slug: categorySlug, status: 'active' }).lean();
    if (!category) softNoIndex = true;
  }

  const filter = {
    status: { $in: PUBLIC_PRODUCT_STATUSES },
    'seo.fa.noIndex': { $ne: true },
    'seo.sitemap.include': { $ne: false },
  };
  if (category) filter.category = category._id;

  const products = await Product.find(filter)
    .select('name slug mainImage price oldPrice discountPercent sizes')
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();

  const catName = category ? pick(category.name, lang) : '';
  const title = category
    ? (seoGet(category.seo, lang, 'title') || `${catName} | خرید ${catName} | نورمهر`)
    : t.title;
  const description = truncate(
    category ? (seoGet(category.seo, lang, 'description') || pick(category.description, lang) || t.description) : t.description,
    175
  );
  const canonical = category
    ? absoluteUrl(`/${lang}/products?category=${category.slug}`)
    : absoluteUrl(`/${lang}/products`);
  const alternates = [
    { lang: 'fa', url: category ? absoluteUrl(`/fa/products?category=${category.slug}`) : absoluteUrl('/fa/products') },
    { lang: 'en', url: category ? absoluteUrl(`/en/products?category=${category.slug}`) : absoluteUrl('/en/products') },
  ];
  const noIndex = softNoIndex || (category ? seoNoIndex(category.seo, lang) : false);

  const head = metaTags({
    title,
    description,
    canonical,
    lang,
    alternates,
    noIndex,
    image: products[0]?.mainImage || '',
  });

  const num = (n) => Number(n).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US');
  const finalPrice = (p) => getPriceInfo(p).minPrice;

  const items = products.map((p) => {
    const name = pick(p.name, lang);
    const slug = p.slug || p._id;
    const price = finalPrice(p);
    const img = p.mainImage
      ? `\n        <img src="${escapeHtml(absoluteUrl(p.mainImage))}" alt="${escapeHtml(name)}" width="300" />`
      : '';
    return `      <li>${img}
        <a href="/${lang}/product/${escapeHtml(String(slug))}">${escapeHtml(name)}</a>${price > 0 ? ` <span>— ${num(price)} ${t.currency}</span>` : ''}
      </li>`;
  }).join('\n');

  const crumbs = [
    { name: lang === 'fa' ? 'خانه' : 'Home', item: `${SITE_URL}/${lang}` },
    { name: lang === 'fa' ? 'محصولات' : 'Products', item: `${SITE_URL}/${lang}/products` },
  ];
  if (category) crumbs.push({ name: catName, item: canonical });

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.item })),
  };

  const listLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: products.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: absoluteUrl(`/${lang}/product/${p.slug || p._id}`),
      name: pick(p.name, lang),
    })),
  };

  const h1 = category ? catName : t.h1;
  const intro = category ? (pick(category.description, lang) || t.intro) : t.intro;

  const body = `
  <header>
    <nav>
      <a href="/${lang}">${lang === 'fa' ? 'خانه' : 'Home'}</a> |
      <a href="/${lang}/products">${lang === 'fa' ? 'محصولات' : 'Products'}</a> |
      <a href="/${lang}/news">${lang === 'fa' ? 'اخبار و مقالات' : 'News'}</a> |
      <a href="/${lang}/about">${lang === 'fa' ? 'درباره نورمهر' : 'About'}</a> |
      <a href="/${lang}/contact">${lang === 'fa' ? 'تماس با ما' : 'Contact'}</a>
    </nav>
  </header>
  <main>
    <nav aria-label="breadcrumb">
      <a href="/${lang}">${lang === 'fa' ? 'خانه' : 'Home'}</a> ›
      <a href="/${lang}/products">${lang === 'fa' ? 'محصولات' : 'Products'}</a>${category ? ` › <span>${escapeHtml(catName)}</span>` : ''}
    </nav>
    <h1>${escapeHtml(h1)}</h1>
    <p>${escapeHtml(truncate(intro, 400))}</p>
    <ul>
 ${items}
    </ul>
  </main>
  <script type="application/ld+json">${JSON.stringify(breadcrumbLd)}</script>
  <script type="application/ld+json">${JSON.stringify(listLd)}</script>`;

  return pageShell(lang, head, body);
};

// GET /:lang/products — ربات‌ها HTML کامل؛ نتایج جستجو/صفحات page>1 → noindex
exports.productsBotRenderer = async (req, res, next) => {
  if (!isBot(req.headers['user-agent'])) return next();
  const lang = ['fa', 'en'].includes(req.params.lang) ? req.params.lang : 'fa';
  const categorySlug = String(req.query.category || '').toLowerCase().trim();
  const search = String(req.query.search || '').trim();
  const page = Number(req.query.page) || 1;

  try {
    if (search || page > 1) {
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      return next();
    }

    const html = await getOrSet(`seo:products:${lang}:${categorySlug}`, 300, () => buildProductsHtml(lang, categorySlug));
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'");
    return res.send(html);
  } catch (err) {
    console.error('Products bot renderer error:', err);
    next();
  }
};


/* ================== رندر داینامیک صفحات استاتیک (about / contact / discounts) ==================
   این صفحات در سایت‌مپ هستند ولی قبلاً رندرر ربات نداشتند؛
   نتیجه: گوگل فقط پوسته SPA با متای پیش‌فرض صفحه اصلی را می‌دید. */

const STATIC_PAGES = {
  fa: {
    about: {
      title: 'درباره صنایع دستی نورمهر | بیش از ۷۰ سال هنر دست اصفهان',
      description: 'صنایع دستی نورمهر؛ خانه هنرهای لوکس ایرانی در بازار شیخ لطف الله اصفهان. بیش از ۷۰ سال تجربه، استادکاران نامدار، ضمانت اصالت و ارسال سراسری آثار دست‌ساز.',
      h1: 'درباره صنایع دستی نورمهر',
      intro: 'صنایع دستی نورمهر خانه هنرهای لوکس ایرانی است. هنرهای اصیل اصفهان — فیروزه‌کوبی، خاتم‌کاری، قلم‌زنی و الماس‌تراش نقره‌کوب — با بیش از ۷۰ سال تجربه خانواده نورمهر در بازار شیخ لطف الله و چهارسوق مقصود میدان نقش جهان اصفهان عرضه می‌شوند.',
      sections: [
        ['داستان نورمهر', 'نورمهر میراث بیش از هفتاد سال حضور خانواده علی نورمهر در بازارهای تاریخی اصفهان است. از همان ابتدا هدف ما یک چیز بوده: رساندن اثر اصیل و دست‌ساز ایرانی به خانه‌های ایرانی، بدون واسطه و بدون ذره‌ای کوتاهی در کیفیت. امروز دو نمایشگاه در بازار شیخ لطف الله و چهارسوق مقصود میزبان شما هستند.'],
        ['استادکاران و کیفیت', 'هر اثر نورمهر به دست استادکاران نامداری مانند استاد داودی و استاد چمن‌آرا ساخته یا بازبینی می‌شود. قطعات الماس‌تراش و فیروزه‌کوب پیش از ارسال از نظر تراش، نصب و پرداخت کنترل می‌شوند تا آنچه به خانه شما می‌رسد همان چیزی باشد که در نمایشگاه می‌بینید.'],
        ['ضمانت و خرید مطمئن', 'خرید از نورمهر با ضمانت اصالت، پرداخت امن و ارسال سراسر ایران همراه است. نماد اعتماد الکترونیکی ما و پشتیبانی واتساپ و تلفنی، خرید آنلاین صنایع دستی را برای شما ساده و مطمئن می‌کند.'],
      ],
    },
    contact: {
      title: 'تماس با صنایع دستی نورمهر | بازار شیخ لطف الله اصفهان',
      description: 'تماس با صنایع دستی نورمهر: تلفن ۰۹۱۳۲۲۵۶۱۲۱ — اصفهان، میدان نقش جهان، بازار شیخ لطف الله و بازار چهارسوق مقصود. شنبه تا پنجشنبه ۹ تا ۲۱، جمعه ۱۱ تا ۲۲.',
      h1: 'تماس با صنایع دستی نورمهر',
      intro: 'برای مشاوره، سفارش اختصاصی یا بازدید حضوری از نمایشگاه‌های ما، از راه‌های زیر با نورمهر در ارتباط باشید.',
      sections: [
        ['شعبه ۱ — بازار شیخ لطف الله', 'اصفهان، میدان نقش جهان، بازار شیخ لطف الله، صنایع دستی علی نورمهر'],
        ['شعبه ۲ — بازار چهارسوق مقصود', 'اصفهان، میدان نقش جهان، بازار چهارسوق مقصود، صنایع دستی علی نورمهر — شعبه دوم'],
        ['ساعات کاری', 'شنبه تا پنجشنبه ۹:۰۰ تا ۲۱:۰۰ — جمعه ۱۱:۰۰ تا ۲۲:۰۰'],
      ],
    },
    discounts: {
      title: 'تخفیف‌ها و پیشنهادهای ویژه نورمهر',
      description: 'تخفیف‌ها و پیشنهادهای ویژه صنایع دستی نورمهر روی فیروزه‌کوبی، الماس‌تراش نقره‌کوب، خاتم‌کاری و قلم‌زنی با ضمانت اصالت.',
      h1: 'تخفیف‌ها و پیشنهادهای ویژه نورمهر',
      intro: 'پیشنهادهای ویژه و کدهای تخفیف فعال فروشگاه نورمهر را در این صفحه ببینید.',
      sections: [
        ['چطور از تخفیف استفاده کنم؟', 'کد تخفیف فعال را هنگام پرداخت در سبد خرید وارد کنید. تخفیف‌های نورمهر روی مجموعه‌های منتخب فیروزه‌کوبی، الماس‌تراش نقره‌کوب و خاتم اعمال می‌شوند.'],
      ],
    },
  },
  en: {
    about: {
      title: 'About Nourmehr Handicrafts | 70+ Years of Persian Craft in Isfahan',
      description: 'Nourmehr — home of luxury Persian handicrafts at Isfahan\'s Sheikh Lutfollah Bazaar. 70+ years of experience, master craftsmen, authenticity guarantee and nationwide delivery.',
      h1: 'About Nourmehr Handicrafts',
      intro: 'Nourmehr is the home of luxury Persian handicrafts. The authentic arts of Isfahan — turquoise inlay, khatam, qalamzani and silver-inlaid gem-cut crystal — carry more than 70 years of the Nourmehr family\'s experience in the historic bazaars of Naqsh-e Jahan Square.',
      sections: [
        ['Our Story', 'Nourmehr is the legacy of over seventy years of the Ali Nourmehr family\'s presence in Isfahan\'s historic bazaars. Our goal has always been the same: delivering authentic, handmade Persian pieces to Iranian homes with no compromise on quality. Today two showrooms — in Sheikh Lutfollah Bazaar and Chaharsuq Maqsud — host you.'],
        ['Craftsmanship & Quality', 'Every Nourmehr piece is made or inspected by renowned masters. Gem-cut and turquoise-inlaid items are checked for cut, setting and finish before shipping.'],
        ['Guarantee & Safe Shopping', 'Shopping at Nourmehr comes with an authenticity guarantee, secure payment and nationwide delivery, backed by our trust seal and phone/WhatsApp support.'],
      ],
    },
    contact: {
      title: 'Contact Nourmehr Handicrafts | Sheikh Lutfollah Bazaar, Isfahan',
      description: 'Contact Nourmehr: +98 913 225 6121 — Isfahan, Naqsh-e Jahan Square, Sheikh Lutfollah Bazaar & Chaharsuq Maqsud. Saturday–Thursday 9–21, Friday 11–22.',
      h1: 'Contact Nourmehr Handicrafts',
      intro: 'For advice, custom orders or an in-person visit, reach us through any of the channels below.',
      sections: [
        ['Branch 1 — Sheikh Lutfollah Bazaar', 'Isfahan, Naqsh-e Jahan Square, Sheikh Lutfollah Bazaar, Ali Nourmehr Handicrafts'],
        ['Branch 2 — Chaharsuq Maqsud Bazaar', 'Isfahan, Naqsh-e Jahan Square, Chaharsuq Maqsud Bazaar, Ali Nourmehr Handicrafts'],
        ['Opening Hours', 'Saturday–Thursday 9:00–21:00 — Friday 11:00–22:00'],
      ],
    },
    discounts: {
      title: 'Nourmehr Special Offers & Discounts',
      description: 'Special offers and discounts on Persian turquoise inlay, silver-inlaid gem-cut crystal, khatam and qalamzani at Nourmehr.',
      h1: 'Nourmehr Special Offers',
      intro: 'See the active discount codes and special offers of the Nourmehr store on this page.',
      sections: [
        ['How to Use a Discount', 'Enter your active discount code at checkout. Nourmehr discounts apply to selected collections.'],
      ],
    },
  },
};

// گراف کامل فروشگاه (سرشاخه + شعبه دوم) — برای صفحات about/contact
const buildStoreGraph = () => {
  const store = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    '@id': `${SITE_URL}/#store`,
    name: BUSINESS.name,
    legalName: BUSINESS.legalName,
    alternateName: ['نورمهر', 'نور مهر', 'صنایع دستی نور مهر', 'Nourmehr'],
    url: `${SITE_URL}/fa`,
    telephone: BUSINESS.phone,
    email: BUSINESS.email,
    founder: BUSINESS.founder,
    priceRange: BUSINESS.priceRange,
    address: {
      '@type': 'PostalAddress',
      streetAddress: BUSINESS.branches[0].streetAddress,
      addressLocality: 'اصفهان',
      addressRegion: 'اصفهان',
      addressCountry: 'IR',
    },
    geo: BUSINESS.branches[0].geo,
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: BUSINESS.phone,
      email: BUSINESS.email,
      contactType: 'customer service',
      availableLanguage: ['fa', 'en'],
    },
    openingHoursSpecification: BUSINESS.openingHoursSpecification,
    sameAs: SOCIAL_PROFILES,
  };
  const branch2 = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    '@id': BUSINESS.branches[1]['@id'],
    name: BUSINESS.branches[1].name,
    branchOf: { '@id': `${SITE_URL}/#store` },
    url: `${SITE_URL}/fa/contact`,
    telephone: BUSINESS.phone,
    email: BUSINESS.email,
    priceRange: BUSINESS.priceRange,
    address: {
      '@type': 'PostalAddress',
      streetAddress: BUSINESS.branches[1].streetAddress,
      addressLocality: 'اصفهان',
      addressRegion: 'اصفهان',
      addressCountry: 'IR',
    },
    ...(BUSINESS.branches[1].geo ? { geo: BUSINESS.branches[1].geo } : {}),
    openingHoursSpecification: BUSINESS.openingHoursSpecification,
    sameAs: SOCIAL_PROFILES,
  };
  return [store, branch2];
};

// GET /:lang/about | /:lang/contact | /:lang/discounts — رندرر ربات
exports.staticPageRenderer = (page) => async (req, res, next) => {
  if (!isBot(req.headers['user-agent'])) return next();
  try {
    const lang = ['fa', 'en'].includes(req.params.lang) ? req.params.lang : 'fa';
    const t = STATIC_PAGES[lang]?.[page];
    if (!t) return next();

    const canonical = absoluteUrl(`/${lang}/${page}`);
    const head = metaTags({
      title: t.title,
      description: t.description,
      canonical,
      lang,
      alternates: [
        { lang: 'fa', url: absoluteUrl(`/fa/${page}`) },
        { lang: 'en', url: absoluteUrl(`/en/${page}`) },
      ],
    });

    const pageType = page === 'contact' ? 'ContactPage' : page === 'about' ? 'AboutPage' : 'WebPage';
    const pageLd = {
      '@context': 'https://schema.org',
      '@type': pageType,
      url: canonical,
      name: t.title,
      description: t.description,
      inLanguage: lang,
      mainEntity: { '@id': `${SITE_URL}/#store` },
    };

    const sectionsHtml = (t.sections || [])
      .map(([h2, p]) => `<h2>${escapeHtml(h2)}</h2><p>${escapeHtml(p)}</p>`)
      .join('\n');

    // صفحه تماس: NAP کامل به‌صورت متن قابل‌خواندن برای ربات + اسکیمای گراف فروشگاه
    const napLine = page === 'contact'
      ? `<p>${escapeHtml(
          lang === 'fa'
            ? `تلفن: ${BUSINESS.phoneDisplay.fa} — ایمیل: ${BUSINESS.email} — ${OPENING_HOURS_TEXT.fa} — اینستاگرام: @nourmehr_handicrafts — واتساپ: ${BUSINESS.phoneDisplay.fa}`
            : `Phone: ${BUSINESS.phoneDisplay.en} — Email: ${BUSINESS.email} — ${OPENING_HOURS_TEXT.en} — Instagram: @nourmehr_handicrafts — WhatsApp: ${BUSINESS.phoneDisplay.en}`
        )}</p>`
      : '';

    const storeGraph = page === 'discounts' ? [] : buildStoreGraph();

    const body = `
  <header>
    <nav>
      <a href="/${lang}">${lang === 'fa' ? 'خانه' : 'Home'}</a> |
      <a href="/${lang}/products">${lang === 'fa' ? 'محصولات' : 'Products'}</a> |
      <a href="/${lang}/news">${lang === 'fa' ? 'اخبار و مقالات' : 'News'}</a> |
      <a href="/${lang}/about">${lang === 'fa' ? 'درباره نورمهر' : 'About'}</a> |
      <a href="/${lang}/contact">${lang === 'fa' ? 'تماس با ما' : 'Contact'}</a>
    </nav>
  </header>
  <main>
    <h1>${escapeHtml(t.h1)}</h1>
    <p>${escapeHtml(t.intro)}</p>
    ${napLine}
    ${sectionsHtml}
    <p><a href="/${lang}/products">${lang === 'fa' ? 'مشاهده محصولات نورمهر' : 'View Nourmehr products'}</a></p>
  </main>
  <script type="application/ld+json">${JSON.stringify(pageLd)}</script>
  ${storeGraph.map((ld) => `<script type="application/ld+json">${JSON.stringify(ld)}</script>`).join('\n  ')}`;

    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline'");
    return res.send(pageShell(lang, head, body));
  } catch (err) {
    console.error(`Static page (${page}) renderer error:`, err);
    next();
  }
};

/* ======================= گارد سئوی fallback SPA =======================
   - صفحات خصوصی (landing/search/cart/checkout/login/user/payment) → X-Robots-Tag: noindex, follow
   - مسیر ناشناخته + ربات → 404 واقعی (قبل از این، هر URL ناشناخته‌ای status 200 با متای
     صفحه اصلی می‌گرفت = soft-404 سراسری)
   - بقیه حالات next() تا SPA سرو شود */
const PRIVATE_SPA_RE = /^\/(fa|en)\/(landing|search|cart|checkout|login|complete-profile|payment|user)(\/|$)/i;
// [SEO-PATCH] مسیرهای مجاز بدون پیشوند زبان + فایل‌های استاتیک + الگوی URL خراب دامنه‌دار
const KNOWN_BARE_RE = /^\/(admin|landing)(\/|$)/i;
const STATIC_FILE_RE = /\.(xml|txt|json|html?|ico|png|jpe?g|webp|svg|gif|woff2?)$/i;
const JUNK_DOMAIN_RE = /^\/(www\.)?nourmehr\.ir(\/|$)/i;
const ADMIN_RE = /^\/admin(\/|$)/i;
const KNOWN_SPA_RE = [
  /^\/(fa|en)$/i,
  /^\/(fa|en)\/(products|product|collections?|about|contact|news|discounts|terms|privacy)(\/|$)/i,
  PRIVATE_SPA_RE,
  ADMIN_RE,
  /^\/landing(\/|$)/i,
];

exports.spaSeoGuard = (req, res, next) => {
  const path = req.path;

  // [SEO-PATCH 1] ۳۰۱ دائمی برای URLهای خراب با پیشوند دامنه (مثل /nourmehr.ir/)
  // این آدرس با ۱۱۵ ایمپرشن و ۷ کلیک در گوگل ایندکس شده بود؛ اعتبارش به خانه برمی‌گردد.
  // خروجی همیشه باید مسیر داخلی تک‌اسلش باشد؛ «//evil.com» یا «/\evil.com» Open Redirect می‌شد.
  if (JUNK_DOMAIN_RE.test(path)) {
    const rest = path.replace(/^\/(www\.)?nourmehr\.ir/i, '').replace(/^[/\\]+/, '');
    return res.redirect(301, '/' + rest);
  }

  if (PRIVATE_SPA_RE.test(path) || ADMIN_RE.test(path)) {
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }

  if (isBot(req.headers['user-agent']) && /^\/(fa|en)/i.test(path)) {
    const known = KNOWN_SPA_RE.some((re) => re.test(path));
    if (!known) {
      const lang = path.startsWith('/en') ? 'en' : 'fa';
      const head = metaTags({
        title: lang === 'fa' ? 'صفحه یافت نشد' : 'Page not found',
        description: lang === 'fa' ? 'این صفحه در فروشگاه نورمهر یافت نشد.' : 'This page was not found on Nourmehr.',
        canonical: absoluteUrl(`/${lang}`),
        lang,
        noIndex: true,
        alternates: null,
      });
      const body = `<h1>${lang === 'fa' ? 'صفحه مورد نظر یافت نشد' : 'Page not found'}</h1>
      <p><a href="/${lang}">${lang === 'fa' ? 'بازگشت به خانه' : 'Back to home'}</a></p>`;
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      return res.status(404).send(pageShell(lang, head, body));
    }
  }

  // [SEO-PATCH 2] ربات + مسیر تک‌بخشی ناشناخته (بدون /fa یا /en) → 404 واقعی
  // جلوی soft-404 برای هر URL عجیبی که از بیرون (مثل فید ترب) تزریق می‌شود.
  if (
    isBot(req.headers['user-agent']) &&
    path !== '/' &&
    !path.startsWith('/api') &&
    !/^\/(fa|en)(\/|$)/i.test(path) &&
    !KNOWN_BARE_RE.test(path) &&
    !STATIC_FILE_RE.test(path)
  ) {
    const head = metaTags({
      title: 'صفحه یافت نشد',
      description: 'این صفحه در فروشگاه نورمهر یافت نشد.',
      canonical: absoluteUrl('/fa'),
      lang: 'fa',
      noIndex: true,
      alternates: null,
    });
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    return res.status(404).send(pageShell('fa', head, `<h1>صفحه مورد نظر یافت نشد</h1>
      <p><a href="/fa">بازگشت به خانه</a></p>`));
  }

  next();
};

module.exports.SITE_URL = SITE_URL;
module.exports.isBot = isBot;
