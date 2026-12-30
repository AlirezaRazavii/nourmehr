import { createRouter, createWebHistory } from 'vue-router'
import i18n, { applyDirection, setLocale, loadLocaleMessages, SUPPORTED_LOCALES, getSavedLocale } from './i18n'
import { applyRouteSeo } from './utils/seoMeta'
import { trackGooglePageView } from './utils/analytics'

// --- لود قطعی صفحه اصلی ---
import Home from './views/Home.vue'
// --- لود تدریجی (Lazy Loading) ---
const About = () => import('./views/About.vue')
const Contact = () => import('./views/Contact.vue')
const Collection = () => import('./views/Collection.vue')
const Cart = () => import('./views/Cart.vue')
const Checkout = () => import('./views/Checkout.vue')
const Login = () => import('./views/Login.vue')
const CompleteProfile = () => import('./views/CompleteProfile.vue')
const UserLayout = () => import('./views/user/UserLayout.vue')
const UserDashboard = () => import('./views/user/UserDashboard.vue')
const News = () => import('./views/News.vue')
const Terms = () => import('./views/Terms.vue')
const Privacy = () => import('./views/Privacy.vue')

const Products = () => import('./components/Products.vue')
const ProductDetails = () => import('./components/ProductDetails.vue')

const AdminLayout = () => import('./views/admin/AdminLayout.vue')
const AdminDashboard = () => import('./views/admin/AdminDashboard.vue')
const AdminOrders = () => import('./views/admin/AdminOrders.vue')
const AdminUsers = () => import('./views/admin/AdminUsers.vue')
const AdminPayments = () => import('./views/admin/AdminPayments.vue')
const AdminTickets = () => import('./views/admin/AdminTickets.vue')
const AdminDiscounts = () => import('./views/admin/AdminDiscounts.vue')
const AdminProducts = () => import('./views/admin/AdminProducts.vue')
const AdminSettings = () => import('./views/admin/AdminSettings.vue')
const AdminHero = () => import('./views/admin/AdminHero.vue')

const routes = [
  { path: '/landing', redirect: '/fa/landing' },
  { path: '/:lang', name: 'Home', component: Home },
  { path: '/:lang/products', name: 'Products', component: Products },
  { path: '/:lang/product/:id', name: 'ProductDetails', component: ProductDetails },
  { path: '/:lang/collection/:slug', name: 'Collection', component: Collection },
  // روت جمع قدیمی (collections) → ریدایرکت داخلی به مفرد؛ سرور هم ۳۰۱ دائمی می‌دهد
  // (قبلاً دو روت با محتوای یکسان زنده بودند = محتوای تکراری برای گوگل)
  {
    path: '/:lang/collections/:slug',
    redirect: to => `/${to.params.lang}/collection/${to.params.slug}`,
  },
  { path: '/:lang/about', name: 'About', component: About },
  { path: '/:lang/contact', name: 'Contact', component: Contact },
  // صفحات حقوقی فوتر (قوانین و مقررات / حریم خصوصی) — دوزبانه
  { path: '/:lang/terms', name: 'Terms', component: Terms },
  { path: '/:lang/privacy', name: 'Privacy', component: Privacy },
  // ماژول رسانه‌ای — سوییچ بیلد-تایم: در فایل .env سطر VITE_NEW_MEDIA=true
  // اضافه کنید و npm run build بگیرید (پیش‌فرض = ماژول قدیمی، بدون هیچ تغییری)
  ...(import.meta.env.VITE_NEW_MEDIA === 'true'
    ? [
        { path: '/:lang/news', name: 'NewsCenter', component: () => import('./views/NewsCenter.vue') },
        { path: '/:lang/news/:slug', name: 'ArticleView', component: () => import('./views/ArticleView.vue') }
      ]
    : [
        { path: '/:lang/news', name: 'News', component: News },
        { path: '/:lang/news/:slug', name: 'NewsDetails', component: () => import('./views/NewsDetails.vue') }
      ]),
  // صفحات خصوصی: meta.noindex → تگ robots در کلاینت هم noindex می‌شود
  // (لایه اصلی X-Robots-Tag سمت سرور در spaSeoGuard است؛ این ایمنی اضافی است)
  { path: '/:lang/cart', name: 'Cart', component: Cart, meta: { noindex: true } },
  { path: '/:lang/checkout', name: 'Checkout', component: Checkout, meta: { requiresAuth: true, noindex: true } },
  { path: '/:lang/payment/callback', name: 'PaymentCallback', component: () => import('./views/PaymentCallback.vue'), meta: { noindex: true } },
  { path: '/:lang/login', name: 'Login', component: Login, meta: { noindex: true } },
  { path: '/:lang/complete-profile', name: 'CompleteProfile', component: CompleteProfile, meta: { requiresAuth: true, noindex: true } },
  { path: '/:lang/orders', redirect: to => `/${to.params.lang}/user/orders` },
  { path: '/:lang/profile', redirect: to => ({ name: 'UserProfile', params: { lang: to.params.lang } }), meta: { requiresAuth: true } },
  { path: '/:lang/discounts', name: 'Discounts', component: () => import('./views/Discounts.vue') },
  // لندینگ مخصوص تبلیغات/QR — ایندکس نشود (سرور هم X-Robots-Tag می‌دهد)
  { path: '/:lang/landing', name: 'Landing', component: () => import('./views/Landing.vue'), meta: { noindex: true } },

  {
    path: '/:lang/user',
    component: UserLayout,
    redirect: to => `/${to.params.lang}/user/dashboard`,
    meta: { requiresAuth: true, noindex: true },
    children: [
      { path: 'dashboard', name: 'UserDashboard', component: UserDashboard, meta: { requiresAuth: true } },
      { path: 'orders', name: 'UserOrders', component: () => import('./views/user/UserOrders.vue'), meta: { requiresAuth: true } },
      { path: 'addresses', name: 'UserAddresses', component: () => import('./views/user/UserAddresses.vue'), meta: { requiresAuth: true } },
      { path: 'profile', name: 'UserProfile', component: () => import('./views/user/UserProfile.vue'), meta: { requiresAuth: true } },
      { path: 'tickets', name: 'UserTickets', component: () => import('./views/user/UserTickets.vue'), meta: { requiresAuth: true } },
      { path: 'wishlist', name: 'UserWishlist', component: () => import('./views/user/UserWishlist.vue'), meta: { requiresAuth: true } }
    ]
  },

  { path: '/:lang/search', name: 'Search', component: () => import('./views/Search.vue'), meta: { noindex: true } },

  {
    path: '/admin',
    component: AdminLayout,
    meta: { requiresAuth: true, adminOnly: true },
    children: [
      { path: '', redirect: '/admin/dashboard' },
      { path: 'blogs', name: 'AdminBlogs', component: () => import('./views/admin/AdminBlogs.vue') },
      { path: 'blogs/new', name: 'AdminBlogNew', component: () => import('./views/admin/AdminBlogEditor.vue') },
      { path: 'blogs/:id/edit', name: 'AdminBlogEdit', component: () => import('./views/admin/AdminBlogEditor.vue') },
      { path: 'articles', name: 'AdminArticles', component: () => import('./views/admin/AdminArticles.vue') },
      { path: 'articles/new', name: 'AdminArticleNew', component: () => import('./views/admin/AdminArticleEditor.vue') },
      { path: 'articles/:id/edit', name: 'AdminArticleEdit', component: () => import('./views/admin/AdminArticleEditor.vue') },
      { path: 'dashboard', name: 'AdminDashboard', component: AdminDashboard },
      { path: 'orders', name: 'AdminOrders', component: AdminOrders },
      { path: 'users', name: 'AdminUsers', component: AdminUsers },
      { path: 'payments', name: 'AdminPayments', component: AdminPayments },
      { path: 'tickets', name: 'AdminTickets', component: AdminTickets },
      { path: 'discounts', name: 'AdminDiscounts', component: AdminDiscounts },
      { path: 'products', name: 'AdminProducts', component: AdminProducts },
      { path: 'settings', name: 'AdminSettings', component: AdminSettings },
      { path: 'categories', name: 'AdminCategories', component: () => import('./views/admin/AdminCategories.vue') },
      { path: 'collections', name: 'AdminCollections', component: () => import('./views/admin/AdminCollections.vue') },
      { path: 'campaigns', name: 'AdminCampaigns', component: () => import('./views/admin/AdminCampaigns.vue') },
      { path: 'reviews', name: 'AdminReviews', component: () => import('./views/admin/AdminReviews.vue') },
      { path: 'admins', name: 'AdminAdmins', component: () => import('./views/admin/AdminAdmins.vue') },
      { path: 'hero', name: 'AdminHero', component: AdminHero, meta: { title: 'مدیریت هیرو' } },
      { path: 'popups', name: 'AdminPopups', component: () => import('./views/admin/AdminPopups.vue'), meta: { title: 'پاپ‌آپ‌ها و اعلان‌ها' } },
      { path: 'media', name: 'AdminMedia', component: () => import('./views/admin/AdminMedia.vue'), meta: { title: 'مدیریت رسانه' } },
      { path: 'media/trash', name: 'AdminMediaTrash', component: () => import('./views/admin/AdminMediaTrash.vue'), meta: { title: 'سطل زبالهٔ رسانه' } },
      { path: 'ordering', name: 'AdminOrdering', component: () => import('./views/admin/AdminOrdering.vue'), meta: { title: 'چیدمان محصولات' } },
    ]
  },

  { path: '/:lang/:pathMatch(.*)*', name: 'NotFound', component: () => import('./views/NotFound.vue') }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, top: 80 }
    return { top: 0 }
  }
})

// سئوی کلاینت: اعمال robots متا از route.meta (noindex صفحات خصوصی)
// نکته: لایه اصلی X-Robots-Tag سمت سرور است؛ این تگ برای حالت رندر JS گوگل ایمنی اضافی است
router.afterEach((to, from, failure) => {
  if (failure) return

  // اجرای تنظیمات سئو
  applyRouteSeo(to)

  // صفحات مدیریت و خصوصی در آمار ثبت نشوند
  const isAdminPage = to.path.startsWith('/admin')
  const isNoIndexPage = to.matched.some(record => record.meta.noindex)
  const isProductDetailsPage = to.name === 'ProductDetails'

  if (isAdminPage || isNoIndexPage || isProductDetailsPage) return

  // ثبت بازدید صفحه در Matomo
  if (window._paq) {
    window._paq.push(['setCustomUrl', window.location.href])
    window._paq.push(['setDocumentTitle', document.title])
    window._paq.push(['trackPageView'])
  }

  // ثبت بازدید صفحه در Google Analytics 4
  // فقط مسیرهای نام‌دار عمومی؛ ریدایرکت‌ها و صفحات خصوصی مثل Matomo رد می‌شوند.
  if (to.name) trackGooglePageView()
})

let cachedUserRaw = null
let cachedUser = null

const getStoredUser = () => {
  let raw = null
  try {
    raw = localStorage.getItem('auth_user')
  } catch (e) {
    return null
  }
  if (raw === cachedUserRaw) return cachedUser
  cachedUserRaw = raw
  try {
    cachedUser = JSON.parse(raw || 'null')
  } catch (e) {
    cachedUser = null
  }
  return cachedUser
}

const getStoredToken = () => {
  const fromCookie = document.cookie
    .split('; ')
    .find(row => row.startsWith('auth_token='))
    ?.split('=')[1]
  if (fromCookie) return fromCookie
  try {
    return localStorage.getItem('auth_token')
  } catch (e) {
    return null
  }
}

const isAuthenticated = () => {
  const user = getStoredUser()
  const token = getStoredToken()
  return !!user && !!token
}

const isAdmin = () => {
  const user = getStoredUser()
  const token = getStoredToken()
  return !!user && !!token && user.role === 'admin'
}

// آیا کاربر لاگین کرده ولی پروفایلش ناقص است؟
const needsProfile = () => {
  const user = getStoredUser()
  return !!user && user.isProfileComplete === false
}

const routePathMap = {
  Home: '',
  Products: 'products',
  ProductDetails: 'product/:id',
  Collection: 'collection/:slug',
  About: 'about',
  Contact: 'contact',
  Terms: 'terms',
  Privacy: 'privacy',
  Cart: 'cart',
  Checkout: 'checkout',
  PaymentCallback: 'payment/callback',
  Login: 'login',
  CompleteProfile: 'complete-profile',
  Search: 'search',
  UserDashboard: 'user/dashboard',
  UserOrders: 'user/orders',
  UserAddresses: 'user/addresses',
  UserProfile: 'user/profile',
  UserTickets: 'user/tickets',
  UserWishlist: 'user/wishlist',
  Discounts: 'discounts',
  Landing: 'landing',
}

router.beforeEach(async (to, from, next) => {
  if (/\.(txt|xml|json|ico|png|jpe?g|webp|svg|woff2?|pdf)$/i.test(to.path)) return next()

  const defaultLang = getSavedLocale()

  if (to.path.startsWith('/admin')) {
    if (!isAdmin()) {
      return next({ name: 'Login', params: { lang: defaultLang }, query: { redirect: to.fullPath } })
    }
    return next()
  }

  const langParam = to.params.lang

  // 2. اصلاح زبان در URL
  if (!langParam || !SUPPORTED_LOCALES.includes(langParam)) {
    let path = to.path
    if (path.startsWith('/undefined')) path = path.replace('/undefined', '')
    if (path.startsWith('/null')) path = path.replace('/null', '')

    if (to.name && routePathMap[to.name]) {
      const mappedPath = routePathMap[to.name]
      let finalPath = mappedPath
      Object.keys(to.params).forEach(param => {
        if (param !== 'lang') {
          finalPath = finalPath.replace(`:${param}`, to.params[param])
        }
      })
      return next({ path: `/${defaultLang}/${finalPath}`, query: to.query })
    }

    const cleanPath = path === '/' ? '' : path
    return next({ path: `/${defaultLang}${cleanPath}`, query: to.query })
  }

  // 3. همگام‌سازی زبان i18n (فایل ترجمه فقط در صورت نیاز دانلود می‌شود)
  if (i18n.global.locale.value !== langParam) {
    try {
      await setLocale(langParam)
    } catch (e) {
      applyDirection(langParam)
    }
  } else {
    try {
      await loadLocaleMessages(langParam)
    } catch (e) {}
    applyDirection(langParam)
  }

  // 4. بررسی احراز هویت
  const requiresAuth = to.matched.some(record => record.meta.requiresAuth)
  if (requiresAuth && !isAuthenticated()) {
    return next({ name: 'Login', params: { lang: langParam }, query: { redirect: to.fullPath } })
  }

  // 5. اجبار به تکمیل پروفایل
  if (isAuthenticated() && needsProfile() && to.name !== 'CompleteProfile') {
    return next({ name: 'CompleteProfile', params: { lang: langParam } })
  }

  // 6. اگر پروفایل کامل است ولی می‌خواهد به صفحه تکمیل پروفایل برود
  if (isAuthenticated() && !needsProfile() && to.name === 'CompleteProfile') {
    return next({ name: 'UserDashboard', params: { lang: langParam } })
  }

  next()
})

// prefetch سبک و کنترل‌شده: فقط بعد از کامل شدن لود صفحه و روی اینترنت مناسب
if (typeof window !== 'undefined') {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  const saveData = conn?.saveData === true
  const slowNet = conn?.effectiveType ? /(^|-)2g$/.test(conn.effectiveType) : false

  if (!saveData && !slowNet) {
    const prefetch = () => {
      import('./components/Products.vue')
    }
    const start = () => {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(prefetch, { timeout: 8000 })
      } else {
        setTimeout(prefetch, 6000)
      }
    }
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })
  }
}

export default router
