// dotenv باید مطلقاً اولین خط اجرایی باشد؛
// وگرنه ماژول‌هایی مثل config/passport که در زمان require مقدار
// process.env را می‌خوانند، undefined دریافت می‌کنند.
require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('./middleware/rateLimiter');
const mongoose = require('mongoose');
const multer = require('multer');

const passport = require('./config/passport');
const connectDB = require('./config/db');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const adminRoutes = require('./routes/adminRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const productRoutes = require('./routes/productRoutes');
const imageRoutes = require('./routes/imageRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const contactRoutes = require('./routes/contactRoutes');
const collectionRoutes = require('./routes/collectionRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const blogRoutes = require('./routes/blogRoutes');
const articleRoutes = require('./routes/articleRoutes');
const articleSeoController = require('./controllers/articleSeoController');
const reviewRoutes = require('./routes/reviewRoutes');
const wishlistRoutes = require('./routes/wishlistRoutes');
const ticketRoutes = require('./routes/ticketRoutes');
const heroRoutes = require('./routes/heroRoutes');
const heroImageRoutes = require('./routes/heroImageRoutes');
const popupRoutes = require('./routes/popupRoutes');
const torobRoutes = require('./routes/torobRoutes');
const snappayFeedRoutes = require('./routes/snappayFeedRoutes');
const { startTorobPayRecovery } = require('./services/torobpayRecovery');
const { initSnappayRecovery } = require('./jobs/snappayRecovery');
const { startOrderExpiryCron } = require('./services/orderExpiry');
const { startCampaignScheduler } = require('./services/campaignScheduler');
const { startMediaTrashPurge } = require('./services/mediaTrashPurge');
const discountRoutes = require('./routes/discountRoutes');
const seoController = require('./controllers/seoController');

const seedAdmin = require('./utils/seedAdmin');
const seedCategories = require('./utils/seedCategories');
const seedCollections = require('./utils/seedCollections');
const Blog = require('./models/Blog');
const { invalidateCategoryCache, invalidateProductCache } = require('./utils/cache');

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3001;

// همان CSP متای index.html (vite.config.js) + frame-ancestors که فقط در هدر کار می‌کند
const SPA_CSP = [
  "default-src 'self'",
  "script-src 'self' https://analytics.nourmehr.ir https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "font-src 'self' https://cdn.jsdelivr.net data:",
  "img-src 'self' data: blob: https://analytics.nourmehr.ir https://www.googletagmanager.com https://*.google-analytics.com",
  "connect-src 'self' https://analytics.nourmehr.ir https://www.googletagmanager.com https://*.google-analytics.com https://*.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-src 'none'",
  "frame-ancestors 'self'",
  "worker-src 'self' blob:",
  "upgrade-insecure-requests",
].join('; ');

/* ------------------------- بررسی متغیرهای حیاتی محیط ------------------------- */
const REQUIRED_ENV = ['MONGO_URI', 'JWT_SECRET'];
const missingEnv = REQUIRED_ENV.filter((k) => !process.env[k] && !process.env[k.replace('MONGO_URI', 'MONGODB_URI')]);
if (missingEnv.length) {
  console.error('🔴 متغیرهای محیطی زیر تعریف نشده‌اند:', missingEnv.join(', '));
  if (IS_PROD) process.exit(1);
}
if (IS_PROD && !process.env.CLIENT_URL) {
  console.error('🔴 در حالت production مقدار CLIENT_URL الزامی است.');
  process.exit(1);
}

/* ---------------------------------- دیتابیس --------------------------------- */
connectDB();

mongoose.connection.once('open', async () => {
  console.log('🟢 MongoDB connection is open. Seeding admin, categories and collections...');
  try {
    await seedAdmin();
    await seedCategories();
    await seedCollections();
    // بعد از seed، کش عمومی باید باطل شود وگرنه تا ۱۰ دقیقه لیست خالی سرو می‌شود
    invalidateCategoryCache();
    invalidateProductCache();
    console.log('✅ Seeding finished.');
    startTorobPayRecovery();
    startOrderExpiryCron();
    startCampaignScheduler();
    initSnappayRecovery();
  } catch (err) {
    console.error('🔴 Seeding error:', err);
  }

  startMediaTrashPurge();
});

mongoose.connection.on('error', (err) => console.error('🔴 MongoDB connection error:', err));
// لاگ disconnected در config/db.js ثبت می‌شود؛ اینجا تکراری بود

// انتشار خودکار مقالات زمان‌بندی‌شده — هر یک دقیقه
setInterval(() => {
  Blog.updateMany(
    { status: 'scheduled', publishedAt: { $lte: new Date() } },
    { $set: { status: 'published' } }
  ).catch(() => {});
}, 60_000).unref();

/* ----------------------------------- اپ ------------------------------------ */
const app = express();

app.disable('x-powered-by');
// query parser ساده: ?a[$ne]=x هرگز به آبجکت تبدیل نمی‌شود (ضد NoSQL injection)
app.set('query parser', 'simple');
/* ---- trust proxy: از env خوانده می‌شود ---- */
const parseTrustProxy = (raw) => {
  if (raw === undefined || raw === '') return IS_PROD ? 'loopback' : false;
  if (raw === 'false') return false;
  if (raw === 'true') return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
};
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

app.set('etag', 'strong');

// هدرهای امنیتی قبل از هر چیز، تا فایل‌های استاتیک را هم پوشش بدهد
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
  })
);

const allowedOrigins = String(process.env.CLIENT_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    if (!IS_PROD) return callback(null, true);
    if (!origin) return callback(null, true); // curl / same-origin / server-to-server
    const normalized = origin.replace(/\/$/, '');
    if (allowedOrigins.includes(normalized)) return callback(null, true);
    return callback(Object.assign(new Error('Not allowed by CORS'), { status: 403 }));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  maxAge: 86400,
};
// مسیر بازگشت از ترب‌پی یک form POST از دامنه torobpay.com است و CORS آن را رد می‌کند.
// امنیت این مسیر با verify سمت سرور تأمین می‌شود، نه CORS.
const corsMiddleware = cors(corsOptions);
const CORS_EXEMPT_PATHS = new Set(['/api/payments/torobpay/callback', '/api/payments/snappay/callback', '/api/payments/digipay/callback']);

app.use((req, res, next) => {
  if (CORS_EXEMPT_PATHS.has(req.path)) return next();
  corsMiddleware(req, res, next);
});
app.options(/.*/, (req, res, next) => {
  if (CORS_EXEMPT_PATHS.has(req.path)) return next();
  corsMiddleware(req, res, next);
});

app.use(compression({ level: 6, threshold: 1024 }));

/* ------------------------------ فایل‌های استاتیک ----------------------------- */
const UPLOADS_DIR = path.join(__dirname, '../uploads');
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    etag: true,
    lastModified: true,
    index: false,
    dotfiles: 'deny',
    maxAge: '30d',
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      // جلوگیری از اجرای محتوای غیرتصویری که ممکن است آپلود شده باشد
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
    },
  })
);

/* -------------------------------- Rate limit -------------------------------- */
/* IPهای رسمی خزنده/فید اسنپ‌پی — نباید rate-limit شوند
   منبع: academy.snapppay.ir → افزونه سرچ اسنپ‌پی */
const SNAPPAY_CRAWLER_IPS = new Set([
  '185.206.93.115',
  '185.206.94.253',
  '37.152.176.176',
  '188.121.106.231',
]);

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator,
  skip: (req) => req.method === 'OPTIONS' || SNAPPAY_CRAWLER_IPS.has(req.ip),
  message: { success: false, message: 'درخواست‌های بیش از حد. لطفاً کمی بعد تلاش کنید.' },
});
app.use('/api', apiLimiter);

// فقط روی عملیات نوشتنی احراز هویت (login/register/otp) سخت‌گیر باشیم،
// نه روی GET هایی مثل /api/auth/me که در هر بار رفرش صفحه صدا زده می‌شوند.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator,
  skip: (req) => req.method === 'GET' || req.method === 'OPTIONS',
  message: { success: false, message: 'تلاش‌های ناموفق زیاد. لطفاً ۱۵ دقیقه صبر کنید.' },
});
app.use('/api/auth', authLimiter);

// سقف صفحات HTML و رندر ربات‌ها (خارج از /api) — قبلاً این مسیرها هیچ سقفی
// نداشتند و هر درخواست با UA ربات به کوئری دیتابیس منجر می‌شد.
// فایل‌های استاتیک و API شمرده نمی‌شوند.
const pageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.PAGE_MAX) || (IS_PROD ? 120 : 1000),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator,
  skip: (req) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return true;
    const p = req.path;
    if (p.startsWith('/api') || p.startsWith('/uploads') || p.startsWith('/assets')) return true;
    return /\.[a-z0-9]{2,8}$/i.test(p);
  },
  message: { success: false, message: 'درخواست‌های بیش از حد. لطفاً کمی بعد تلاش کنید.' },
});

/* ------------------------------- Body parsers ------------------------------- */
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false, limit: '50kb' }));
app.use(cookieParser());
app.use(passport.initialize());

/* --------------------------------- Healthcheck ------------------------------- */
app.get('/api/health', (req, res) => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const db = states[mongoose.connection.readyState] || 'unknown';
  res.set('Cache-Control', 'no-store');
  // در production فقط وضعیت کلی؛ env/uptime/IP فقط در محیط توسعه
  const body = { success: true, db };
  if (!IS_PROD) {
    body.uptime = Math.round(process.uptime());
    body.env = process.env.NODE_ENV || 'development';
    body.clientIp = req.ip;
    body.xff = req.headers['x-forwarded-for'] || null;
  }
  res.json(body);
});

/* ---------------------------------- Routes ---------------------------------- */
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/discounts', discountRoutes);
app.use('/api/images', imageRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/collections', collectionRoutes);
app.use('/api/blogs', blogRoutes);
app.use('/api/articles', articleRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/hero', heroRoutes);
app.use('/api/hero-images', heroImageRoutes);
app.use('/api/popups', popupRoutes);
app.use('/api/torob/v3', torobRoutes);
app.use('/api/snappay/feed', snappayFeedRoutes);

/* ------------------------- سئو: فیدها و رندر ربات‌ها ------------------------- */
// فیدهای سئو در سطح روت — خارج از /api
app.get('/sitemap.xml', seoController.sitemap);
app.get('/rss.xml', seoController.rss);
app.get('/robots.txt', seoController.robots);

const DIST_DIR = path.join(__dirname, '../dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(pageLimiter);
  // رندر داینامیک صفحات اخبار برای ربات‌های موتور جستجو + ریدایرکت ۳۰۱ slugهای قدیمی
  // سوییچ ماژول رسانه‌ای: با متغیر محیطی ARTICLE_MODULE_ENABLED تعیین می‌شود
  // کدام رندرر صفحات /news را برای ربات‌ها می‌سازد (پیش‌فرض = ماژول قدیمی)
  const useArticleModule = process.env.ARTICLE_MODULE_ENABLED === 'true';
  app.get('/:lang/news/:slug',
    useArticleModule ? articleSeoController.articleBotRenderer : seoController.newsBotRenderer,
    useArticleModule ? articleSeoController.articleSlugRedirect : seoController.newsSlugRedirect);
  app.get('/:lang/news', useArticleModule ? articleSeoController.articleBotRenderer : seoController.newsBotRenderer);

  // آدرس‌های قدیمی /blog → ۳۰۱ دائمی به /news (حفظ اعتبار سئوی کسب‌شده)
  // lang فقط fa/en معتبر است؛ وگرنه مقدارهایی مثل «\example.com» در Location
  // باعث Open Redirect می‌شدند.
  const safeLang = (req) => (req.params.lang === 'en' ? 'en' : 'fa');
  app.get('/:lang/blog/:slug', (req, res) => {
    res.redirect(301, `/${safeLang(req)}/news/${encodeURIComponent(req.params.slug)}`);
  });
  app.get('/:lang/blog', (req, res) => {
    res.redirect(301, `/${safeLang(req)}/news`);
  });
  app.get('/:lang/product/:slug', seoController.productBotRenderer, seoController.productSlugRedirect);
  app.get('/:lang/collection/:slug', seoController.collectionBotRenderer);

  // روت قدیمی جمع (collections) → ۳۰۱ دائمی به مفرد (collection) برای همه کاربران و ربات‌ها
  // (قبلاً هر دو روت با محتوای یکسان زنده بودند = محتوای تکراری)
  app.get('/:lang/collections/:slug', (req, res) => {
    res.redirect(301, `/${safeLang(req)}/collection/${encodeURIComponent(req.params.slug)}`);
  });

  // رندرر ربات صفحات استاتیک — این صفحات در سایت‌مپ هستند ولی قبلاً پوسته SPA با
  // متای پیش‌فرض صفحه اصلی می‌گرفتند (حفره رندر about/contact/discounts)
  app.get('/:lang/about', seoController.staticPageRenderer('about'));
  app.get('/:lang/contact', seoController.staticPageRenderer('contact'));
  app.get('/:lang/discounts', seoController.staticPageRenderer('discounts'));

  app.get('/:lang', seoController.homeBotRenderer);
  app.get('/:lang/products', seoController.productsBotRenderer);

  // فایل‌های استاتیک بیلد فرانت
  app.use(
    express.static(DIST_DIR, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    })
  );

  // SPA fallback — هر مسیر GET غیر API به اپ فرانت می‌رسد
  // spaSeoGuard (از seoController):
  //   ۱) صفحات خصوصی (landing/search/cart/checkout/login/user/payment) → X-Robots-Tag: noindex
  //   ۲) مسیر ناشناخته + ربات → 404 واقعی (قبلاً status 200 + متای صفحه اصلی = soft-404 سراسری)
  app.get('*', seoController.spaSeoGuard, (req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    if (req.path.endsWith('.xml') || req.path.endsWith('.txt')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    // CSP هلمت (default-src 'none') روی HTML اپ همه‌ی فایل‌ها را بلاک می‌کند؛
    // به‌جای حذف کامل، همان CSP متای index.html را به‌صورت هدر هم می‌فرستیم
    // (هدر frame-ancestors را هم پوشش می‌دهد که در meta پشتیبانی نمی‌شود).
    res.setHeader('Content-Security-Policy', SPA_CSP);
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

/* ----------------------------------- 404 ------------------------------------ */
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found', path: req.originalUrl });
});

/* ------------------------------ Error handler ------------------------------- */
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  let status = err.status || err.statusCode || 500;
  let message = 'خطای داخلی سرور';

  if (err instanceof multer.MulterError) {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'حجم فایل بیش از حد مجاز است' : 'خطا در آپلود فایل';
  } else if (err.message === 'Not allowed by CORS') {
    status = 403;
    message = 'دسترسی از این دامنه مجاز نیست';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'حجم داده ارسالی بیش از حد مجاز است';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'ساختار JSON ارسالی نامعتبر است';
  } else if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors || {}).map((e) => e.message).join('، ') || 'داده ورودی نامعتبر است';
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'شناسه ارسال‌شده نامعتبر است';
  } else if (err.code === 11000) {
    status = 409;
    message = 'رکورد تکراری است';
  } else if (status < 500) {
    message = err.message || message;
  }

  if (status >= 500) console.error('🔴', req.method, req.originalUrl, '\n', err.stack || err);

  res.status(status).json({
    success: false,
    message,
    ...(IS_PROD ? {} : { detail: err.message }),
  });
});

/* --------------------------------- Bootstrap -------------------------------- */
const HOST = process.env.HOST || (IS_PROD ? '127.0.0.1' : '0.0.0.0');

const server = app.listen(PORT, HOST, () => {
  console.log(`🚀 Server running on http://${HOST}:${PORT}  [${process.env.NODE_ENV || 'development'}]`);
  console.log(`   trust proxy = ${JSON.stringify(app.get('trust proxy'))}`);

  if (IS_PROD && HOST === '0.0.0.0' && app.get('trust proxy')) {
    console.warn('🟡 هشدار: سرور روی 0.0.0.0 است و trust proxy فعال — پورت باید با فایروال بسته باشد.');
  }
});


server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

const shutdown = (signal) => async () => {
  console.log(`\n🟡 ${signal} received. Shutting down gracefully...`);
  server.close(async () => {
    try {
      await mongoose.connection.close(false);
      console.log('✅ Closed cleanly.');
    } catch (e) {
      console.error('🔴 Shutdown error:', e.message);
    } finally {
      process.exit(0);
    }
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on('SIGTERM', shutdown('SIGTERM'));
process.on('SIGINT', shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  console.error('🔴 Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('🔴 Uncaught Exception:', err);
  if (IS_PROD) shutdown('uncaughtException')();
});

module.exports = app;
