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