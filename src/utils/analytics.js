// src/utils/analytics.js
/**
 * Google Analytics 4 برای SPA نورمهر — کنار Matomo (ماتومو دست‌نخورده می‌ماند).
 *
 * چرا دستی؟
 *  ۱) Vue Router با pushState صفحه را عوض می‌کند؛ page_view خودکار یا ثبت نمی‌شود یا دوبل می‌شود.
 *  ۲) صفحات خصوصی/ادمین باید مثل Matomo از آمار بیرون بمانند.
 *  ۳) عنوان صفحه محصول بعد از لود API آماده می‌شود، نه در لحظهٔ روتر.
 *  ۴) پارامترهای حساس URL (orderRef, refId, redirect, order, ...) نباید به گوگل بروند.
 *
 * فعال‌سازی: فقط اگر VITE_GA_MEASUREMENT_ID در زمان build مقدار داشته باشد.
 */
const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID || ''

let initialized = false
let lastTrackedUrl = ''
let previousTrackedUrl = ''

// فقط این پارامترها اجازه دارند وارد آمار شوند (بقیه حذف می‌شوند)
const ALLOWED_QUERY_PARAMS = new Set([
  'category',
  'search',
  'tag',
  'type',
  'period',
  'page',
  'sort',

  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',

  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'msclkid',
])

// پاک‌سازی URL: حذف hash و هر پارامتر ناشناخته/حساس
function cleanPageLocation(href) {
  try {
    const url = new URL(href || window.location.href)
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) {
      if (!ALLOWED_QUERY_PARAMS.has(key)) url.searchParams.delete(key)
    }
    return url.toString()
  } catch (e) {
    // اگر URL غیرعادی بود، آدرس ساده بهتر از کرش کردن آمار است
    return String(window.location.origin + window.location.pathname)
  }
}

// حالت اشکال‌زدایی برای DebugView — بدون build مجدد:
//   در کنسول مرورگر: localStorage.setItem('ga_debug','1')  سپس رفرش
//   خاموش کردن:      localStorage.removeItem('ga_debug')
function isDebugMode() {
  try {
    return window.localStorage.getItem('ga_debug') === '1'
  } catch (e) {
    return false
  }
}

export function initGoogleAnalytics() {
  if (initialized || !GA_MEASUREMENT_ID || typeof window === 'undefined') return

  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() {
    window.dataLayer.push(arguments)
  }

  window.gtag('js', new Date())

  // page_view خودکار خاموش — خودمان در router و صفحه محصول می‌فرستیم
  const config = { send_page_view: false }
  if (isDebugMode()) config.debug_mode = true
  window.gtag('config', GA_MEASUREMENT_ID, config)

  const script = document.createElement('script')
  script.async = true
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_MEASUREMENT_ID)
  document.head.appendChild(script)

  initialized = true
}

export function trackGooglePageView() {
  if (!initialized || typeof window === 'undefined' || typeof window.gtag !== 'function') return

  const page_location = cleanPageLocation()

  // یک URL یکسان دوباره ثبت نشود
  if (page_location === lastTrackedUrl) return

  window.gtag('event', 'page_view', {
    page_location,
    page_title: document.title,
    page_referrer: previousTrackedUrl || document.referrer,
  })

  lastTrackedUrl = page_location
  previousTrackedUrl = page_location
}


/* ======================= ⭐ GA4 Ecommerce (فاز ۹) =======================
 * واحد پول سایت «تومان» است، ولی IRR در فهرست ارزهای پشتیبانی‌شدهٔ GA4 نیست.
 * بنابراین ارسال پول کاملاً اختیاری و از طریق env کنترل می‌شود:
 *
 *   VITE_GA_CURRENCY  = کد ارزِ پشتیبانی‌شده (مثلاً USD یا AED). خالی = پول ارسال نشود.
 *   VITE_GA_VALUE_SCALE = ضریب تبدیل تومان به آن ارز (پیش‌فرض 1).
 *
 * اگر VITE_GA_CURRENCY خالی بماند، رویدادها فقط با «اقلام» ارسال می‌شوند:
 * قیف فروش، تعداد خرید، پرفروش‌ترین کالاها و نرخ تبدیل کار می‌کنند (بدون مبلغ).
 * --------------------------------------------------------------------- */
const GA_CURRENCY = String(import.meta.env.VITE_GA_CURRENCY || '').trim().toUpperCase()
const GA_VALUE_SCALE = (() => {
  const n = Number(import.meta.env.VITE_GA_VALUE_SCALE)
  return Number.isFinite(n) && n > 0 ? n : 1
})()

const toGaMoney = (toman) => {
  const n = Number(toman)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.round(n * GA_VALUE_SCALE * 100) / 100
}

// افزودن value/currency فقط وقتی ارز تنظیم شده باشد
const withMoney = (params, tomanValue) => {
  if (!GA_CURRENCY) return params
  return { ...params, currency: GA_CURRENCY, value: toGaMoney(tomanValue) }
}

const localName = (v) => {
  if (!v) return ''
  if (typeof v === 'string') return v
  return v.fa || v.en || ''
}

/**
 * تبدیل یک قلم به فرمت items گوگل.
 * ورودی می‌تواند آیتم سبد (productId/unitPrice) یا آیتم سفارش (productId/unitPrice) باشد.
 */
export function toGaItem(raw, index = 0) {
  if (!raw) return null
  const id = String(raw.productId || raw.item_id || raw.product || raw.sku || '')
  if (!id) return null

  const qty = Number(raw.quantity) || 1
  const priceToman = Number(raw.unitPrice != null ? raw.unitPrice : raw.price) || 0
  const variant = [raw.color, raw.size].filter(Boolean).join(' / ')

  const item = {
    item_id: id,
    item_name: localName(raw.name) || id,
    index,
    quantity: qty,
  }
  if (GA_CURRENCY) item.price = toGaMoney(priceToman)
  if (variant) item.item_variant = variant
  if (raw.category) item.item_category = localName(raw.category)
  if (raw.brand) item.item_brand = localName(raw.brand)
  return item
}

export function toGaItems(list) {
  return (Array.isArray(list) ? list : [])
    .map((it, i) => toGaItem(it, i))
    .filter(Boolean)
}

// ارسال یک رویداد تجاری — value فقط وقتی ارز تنظیم شده باشد
export function trackGoogleEcommerce(eventName, { items = [], valueToman = 0, extra = {} } = {}) {
  if (!initialized || typeof window === 'undefined' || typeof window.gtag !== 'function') return
  const gaItems = toGaItems(items)
  if (!gaItems.length) return
  const params = withMoney({ ...extra, items: gaItems }, valueToman)
  window.gtag('event', eventName, params)
}

// مشاهدهٔ کالا — بدون نیاز به مبلغ
export function trackGoogleViewItem(product, priceToman, categoryName) {
  if (!product) return
  trackGoogleEcommerce('view_item', {
    items: [{
      productId: product._id || product.id || product.sku,
      name: product.name,
      unitPrice: priceToman,
      quantity: 1,
      category: categoryName,
    }],
    valueToman: priceToman,
  })
}

/* خرید موفق — ضدتکرار مستقل دارد */
export function trackGooglePurchase({ orderRef, items = [], totals = {}, coupon = '', paymentMethod = '' } = {}) {
  if (!initialized || typeof window === 'undefined' || typeof window.gtag !== 'function') return
  const id = String(orderRef || '')
  if (!id) return
  const dedupeKey = 'ga_order_' + id
  try { if (sessionStorage.getItem(dedupeKey)) return } catch (e) { /* ignore */ }
  const gaItems = toGaItems(items)
  if (!gaItems.length) return
  const sub = Number(totals.subtotal) || 0
  const disc = Number(totals.discount) || 0
  const ship = Number(totals.shipping) || 0
  const itemRevenue = Math.max(0, sub - disc)
  const extra = { transaction_id: id }
  if (paymentMethod) extra.payment_type = String(paymentMethod)
  if (coupon) extra.coupon = String(coupon)
  if (GA_CURRENCY && ship > 0) extra.shipping = toGaMoney(ship)
  window.gtag('event', 'purchase', withMoney({ ...extra, items: gaItems }, itemRevenue))
  try { sessionStorage.setItem(dedupeKey, '1') } catch (e) { /* ignore */ }
}