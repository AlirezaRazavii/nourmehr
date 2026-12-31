/**
 * useTheme — حالت روشن/تاریک سراسری سایت
 *
 * - پیش‌فرض: ترجیح سیستم‌عامل (prefers-color-scheme)
 * - انتخاب کاربر در localStorage (nm-theme) ذخیره می‌شود و بر سیستم اولویت دارد
 * - اعمال با data-theme روی <html> — توکن‌های theme.css این را می‌خوانند
 * - همگام‌سازی بین تب‌ها با رویداد storage و تغییر زنده ترجیح سیستم
 */
import { ref, readonly } from 'vue'

const STORAGE_KEY = 'nm-theme'
const LIGHT_QUERY = '(prefers-color-scheme: light)'

const getSaved = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === 'light' || saved === 'dark' ? saved : null
  } catch {
    return null
  }
}

const getSystem = () => {
  try {
    return window.matchMedia(LIGHT_QUERY).matches ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

const getInitial = () => getSaved() || getSystem()

const theme = ref(getInitial())
let initialized = false

const apply = () => {
  try {
    const root = document.documentElement
    root.setAttribute('data-theme', theme.value)
    root.style.colorScheme = theme.value
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', theme.value === 'light' ? '#faf7f0' : '#050814')
  } catch { /* SSR/تست — بی‌خطر */ }
}

const persist = (value) => {
  theme.value = value
  try { localStorage.setItem(STORAGE_KEY, value) } catch { /* بی‌خطر */ }
  apply()
}

export function initTheme() {
  if (typeof window === 'undefined') return
  apply()
  if (initialized) return
  initialized = true

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    const saved = getSaved()
    theme.value = saved || getSystem()
    apply()
  })

  try {
    const mediaQuery = window.matchMedia(LIGHT_QUERY)
    const onChange = (event) => {
      if (getSaved()) return
      theme.value = event.matches ? 'light' : 'dark'
      apply()
    }
    if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', onChange)
    else if (mediaQuery.addListener) mediaQuery.addListener(onChange)
  } catch { /* بی‌خطر */ }
}

export function useTheme() {
  const toggle = () => persist(theme.value === 'dark' ? 'light' : 'dark')

  const set = (value) => {
    if (value !== 'light' && value !== 'dark') return
    persist(value)
  }

  initTheme()

  return {
    theme: readonly(theme),
    toggle,
    set
  }
}
