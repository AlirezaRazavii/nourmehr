<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { usePopupsStore } from '../stores/popups'
import { getImageUrl } from '../utils/imageUrl'
import CampaignCountdown from './CampaignCountdown.vue'
import logoImg from '../assests/logo/Nourmehr-gold.webp'

const route = useRoute()
const router = useRouter()
const { locale, t } = useI18n()
const store = usePopupsStore()

const current = ref(null)
const visible = ref(false)
const copied = ref(false)
const closeBtn = ref(null)

let copiedTimer = null
let delayTimer = null
let scrollHandler = null
let exitHandler = null
let idleHandle = null
let idleStarted = false
let mounted = true
let closedThisPage = false
let suppressNextRoute = false
let userHasInteracted = false
let prevOverflow = ''

/* ───────── تشخیص تعامل واقعی کاربر (لمس/چرخ ماوس/کیبورد) ───────── */
const INTERACTION_EVENTS = ['touchstart', 'wheel', 'mousedown', 'keydown']
const markUserInteraction = () => { userHasInteracted = true }

/* ───────── قفل اسکرول (فقط مودال) ───────── */
const lockScroll = (on) => {
  if (typeof document === 'undefined') return
  if (on) {
    prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = prevOverflow || ''
  }
}

/* ───────── پاک‌سازی محرک‌ها ───────── */
const cleanupTriggers = () => {
  if (delayTimer) { clearTimeout(delayTimer); delayTimer = null }
  if (scrollHandler) { window.removeEventListener('scroll', scrollHandler); scrollHandler = null }
  if (exitHandler) { document.removeEventListener('mouseout', exitHandler); exitHandler = null }
}

/* ───────── تطبیق صفحه ───────── */
const matchesPage = (p) => {
  const pages = p.pages || { mode: 'all', list: [] }
  if ((pages.mode || 'all') === 'all') return true
  const list = Array.isArray(pages.list) ? pages.list : []
  if (!list.length) return false
  return list.some((entry) => {
    const target = { News: 'NewsCenter', NewsDetails: 'ArticleView' }[entry] || entry
    if (target === route.name) return true
    const s = String(target)
    if (s.startsWith('/')) {
      const path = route.path
      return path === s || path.endsWith(s) || path.startsWith(s + '/')
    }
    return false
  })
}

/* ───────── نمایش ───────── */
const openPopup = (p) => {
  if (!mounted || visible.value || !p) return
  cleanupTriggers()
  current.value = p
  visible.value = true
  copied.value = false
  store.markSeen(p)
  store.track(p.id, 'impression')
  if (p.layout === 'modal') lockScroll(true)
  nextTick(() => {
    try { closeBtn.value?.focus?.() } catch { /* ignore */ }
  })
}

const close = (trackDismiss = true) => {
  if (!visible.value) return
  if (trackDismiss && current.value) store.track(current.value.id, 'dismiss')
  visible.value = false
  lockScroll(false)
  closedThisPage = true
  const shown = current.value
  setTimeout(() => {
    if (!visible.value && current.value === shown) current.value = null
  }, 320)
}

/* ───────── انتخاب کاندید و مسلح‌کردن محرک ───────── */
const arm = () => {
  cleanupTriggers()
  if (!mounted || visible.value || closedThisPage) return

  const list = Array.isArray(store.popups) ? store.popups : []
  const candidate = list.find((p) => store.canShow(p) && matchesPage(p))
  if (!candidate) return

  const trig = candidate.trigger || { type: 'delay', delaySeconds: 3, scrollPercent: 50 }

  if (trig.type === 'pageEnter') {
    delayTimer = setTimeout(() => openPopup(candidate), 250)
    return
  }

  if (trig.type === 'scroll') {
    const threshold = Math.min(100, Math.max(5, Number(trig.scrollPercent) || 50))
    let ticking = false
    let lastY = window.scrollY || window.pageYOffset || 0
    const check = () => {
      // تا کاربر واقعاً روی این صفحه تعامل نکرده (لمس/چرخ/کیبورد)، اسکرول محسوب نمی‌شود
      // (جلوگیری از باز شدن با اسکرول بازیابی‌شدهٔ مرورگر یا تغییر ارتفاع ویوپورت در موبایل)
      if (!userHasInteracted) return
      const doc = document.documentElement
      const y = window.scrollY || window.pageYOffset || 0
      const viewport = doc.clientHeight || window.innerHeight
      const total = doc.scrollHeight - viewport
      // صفحه‌ای که هنوز محتوایش کامل نشده یا قابل اسکرول نیست هرگز خودکار باز نمی‌شود
      if (y <= 0 || total <= 0) return
      const pct = Math.min(100, (y / total) * 100)
      if (pct >= threshold) {
        cleanupTriggers()
        openPopup(candidate)
      }
    }
    scrollHandler = () => {
      if (ticking) return
      ticking = true
      window.requestAnimationFrame(() => {
        ticking = false
        const y = window.scrollY || window.pageYOffset || 0
        if (!mounted || visible.value || y === lastY) return
        lastY = y
        check()
      })
    }
    window.addEventListener('scroll', scrollHandler, { passive: true })
    return
  }

  if (trig.type === 'exitIntent') {
    exitHandler = (e) => {
      if (!e.relatedTarget && e.clientY <= 0) {
        cleanupTriggers()
        openPopup(candidate)
      }
    }
    document.addEventListener('mouseout', exitHandler)
    return
  }

  const secs = Math.min(300, Math.max(0, Number(trig.delaySeconds) || 0))
  delayTimer = setTimeout(() => openPopup(candidate), secs * 1000)
}

/* ───────── کلیک دکمه ───────── */
const onCta = () => {
  const p = current.value
  if (!p) return
  store.track(p.id, 'click')
  const link = p.buttonLink
  if (link && !/^https?:/i.test(link)) suppressNextRoute = true
  close(false)
  if (!link) return
  if (/^https?:\/\//i.test(link)) {
    window.location.href = link
    return
  }
  let path = link.startsWith('/') ? link : `/${link}`
  if (!/^\/(fa|en)(\/|$)/.test(path)) {
    path = `/${locale.value}${path === '/' ? '' : path}`
  }
  router.push(path).catch(() => { window.location.href = path })
}

/* ───────── کپی کد تخفیف ───────── */
const fallbackCopy = (text) => {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.top = '0'
    ta.style.left = '0'
    ta.style.opacity = '0'
    ta.setAttribute('readonly', '')
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch { return false }
}

const copyCode = async () => {
  const code = current.value?.discount?.code
  if (!code) return
  let ok = false
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(code)
      ok = true
    } catch { ok = false }
  }
  if (!ok) ok = fallbackCopy(code)
  if (ok) {
    copied.value = true
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 2000)
  }
}

/* ───────── شمارش معکوس کمپین ───────── */
const countdownActive = computed(() => {
  const p = current.value
  return Boolean(p?.campaign && p.campaign.showCountdown && p.campaign.endsAt)
})

const brandName = computed(() => t('brand_name'))

/* ───────── رویدادها و چرخه عمر ───────── */
const onKeydown = (e) => {
  if (e.key === 'Escape' && visible.value) close()
}

watch(
  () => route.fullPath,
  () => {
    if (visible.value) close(false)
    cleanupTriggers()
    userHasInteracted = false
    // هنگام جابه‌جایی بین صفحات، پوزیشن ذخیره‌شدهٔ صفحهٔ قبلی در محرک اسکرول حساب نشود
    window.scrollTo(0, 0)
    if (suppressNextRoute) {
      suppressNextRoute = false
      closedThisPage = true
      return
    }
    closedThisPage = false
    arm()
  }
)

watch(locale, async (l) => {
  await store.load(l)
  if (mounted && !visible.value) arm()
})

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  INTERACTION_EVENTS.forEach((evName) => window.addEventListener(evName, markUserInteraction, { passive: true }))
  const start = async () => {
    idleStarted = true
    await store.load(locale.value)
    if (mounted) arm()
  }
  if ('requestIdleCallback' in window) {
    idleHandle = window.requestIdleCallback(() => start(), { timeout: 2500 })
  } else {
    delayTimer = setTimeout(start, 900)
  }
})

onUnmounted(() => {
  mounted = false
  document.removeEventListener('keydown', onKeydown)
  INTERACTION_EVENTS.forEach((evName) => window.removeEventListener(evName, markUserInteraction))
  cleanupTriggers()
  if (idleHandle !== null && 'cancelIdleCallback' in window) {
    try { window.cancelIdleCallback(idleHandle) } catch { /* ignore */ }
  }
  if (copiedTimer) clearTimeout(copiedTimer)
  lockScroll(false)
})
</script>

<template>
  <Teleport to="body">
    <Transition :name="`nm-popup-${current?.layout || 'modal'}`">
      <div
        v-if="visible && current"
        class="nm-popup-root"
        :class="`layout-${current.layout}`"
        @click.self="current.layout === 'modal' && close()"
      >
        <div
          class="nm-popup-card"
          :class="`card-${current.layout}`"
          role="dialog"
          :aria-modal="current.layout === 'modal' ? 'true' : undefined"
          :aria-label="current.title || 'popup'"
          :style="{ '--nm-accent': current.themeColor || 'var(--nm-gold)' }"
        >
          <button
            ref="closeBtn"
            type="button"
            class="nm-popup-close"
            :aria-label="t('popup_close')"
            @click="close()"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>

          <div v-if="current.image" class="nm-popup-media">
            <img :src="getImageUrl(current.image)" :alt="current.title || ''" loading="lazy" decoding="async" />
          </div>
          <div v-else-if="current.layout === 'topbar'" class="nm-popup-emblem" aria-hidden="true">
            <img :src="logoImg" alt="" />
          </div>

          <div class="nm-popup-body">
            <div class="nm-popup-head">
              <span v-if="current.layout !== 'topbar'" class="nm-popup-brand">
                <img :src="logoImg" alt="" aria-hidden="true" />
                <span>{{ brandName }}</span>
              </span>
              <h2 v-if="current.title" class="nm-popup-title">{{ current.title }}</h2>
              <p v-if="current.subtitle" class="nm-popup-sub">{{ current.subtitle }}</p>
            </div>

            <div
              v-if="current.layout === 'modal' && (current.title || current.subtitle)"
              class="nm-popup-orn"
              aria-hidden="true"
            >
              <span></span><i></i><span></span>
            </div>

            <div class="nm-popup-content">
              <p v-if="current.body" class="nm-popup-text">{{ current.body }}</p>

              <div v-if="current.discount" class="nm-popup-code">
                <span class="nm-code-label">{{ t('popup_discount_label') }}</span>
                <div class="nm-code-row">
                  <code>{{ current.discount.code }}</code>
                  <button type="button" class="nm-code-copy" :class="{ copied }" @click="copyCode">
                    <svg v-if="!copied" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
                    <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    <span>{{ copied ? t('popup_copied') : t('popup_copy') }}</span>
                  </button>
                </div>
              </div>

              <div v-if="countdownActive" class="nm-popup-countdown">
                <CampaignCountdown
                  :ends-at="current.campaign.endsAt"
                  :starts-at="current.campaign.startsAt"
                  :server-time="store.serverTime"
                  :label="current.campaign.countdownLabel || t('popup_ends_in')"
                  :color="current.themeColor || 'var(--nm-gold)'"
                  @finished="close(false)"
                />
              </div>

              <button
                v-if="current.buttonLink || current.buttonText"
                type="button"
                class="nm-popup-cta"
                @click="onCta"
              >
                <span>{{ current.buttonText || t('popup_cta_default') }}</span>
                <svg class="nm-cta-arrow" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </button>
            </div>

            <button
              v-if="current.layout === 'modal'"
              type="button"
              class="nm-popup-dismiss"
              @click="close()"
            >{{ t('popup_close') }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.nm-popup-root { z-index: 5000; }

/* ───── مودال وسط صفحه ───── */
.nm-popup-root.layout-modal {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: var(--nm-overlay);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  overflow-y: auto;
}
.nm-popup-root.layout-modal .nm-popup-card {
  --nm-radius: 24px;
  width: min(440px, 100%);
  max-height: calc(100dvh - 40px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* ───── کارت گوشه ───── */
.nm-popup-root.layout-corner {
  position: fixed;
  bottom: 24px;
  inset-inline-end: 24px;
  width: min(360px, calc(100vw - 32px));
  max-height: calc(100dvh - 48px);
}
.nm-popup-root.layout-corner .nm-popup-card {
  --nm-radius: 22px;
  max-height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* ───── بنر بالای صفحه ───── */
.nm-popup-root.layout-topbar {
  position: fixed;
  top: 12px;
  inset-inline: 12px;
  display: flex;
  justify-content: center;
  pointer-events: none;
}
.nm-popup-root.layout-topbar .nm-popup-card {
  pointer-events: auto;
  --nm-radius: 18px;
  width: min(1080px, 100%);
  display: flex;
  align-items: center;
  gap: 14px;
  padding-block: 12px;
  padding-inline-start: 16px;
  padding-inline-end: 58px;
}

/* ───── کارت ───── */
.nm-popup-card {
  --nm-ink: var(--nm-bg-elevated);
  --nm-pattern: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'%3E%3Cg fill='none' stroke='%23000' stroke-width='1'%3E%3Crect x='10' y='10' width='36' height='36'/%3E%3Crect x='10' y='10' width='36' height='36' transform='rotate(45 28 28)'/%3E%3Ccircle cx='28' cy='28' r='6'/%3E%3Cpath d='M0 0l8 8M56 0l-8 8M0 56l8-8M56 56l-8-8'/%3E%3C/g%3E%3C/svg%3E");
  position: relative;
  isolation: isolate;
  color: var(--nm-text);
  background: var(--nm-ink);
  background:
    radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--nm-accent) 15%, transparent), transparent 62%),
    radial-gradient(100% 60% at 50% 100%, color-mix(in srgb, var(--nm-accent) 6%, transparent), transparent 70%),
    var(--nm-ink);
  border: 1px solid var(--nm-line);
  border: 1px solid color-mix(in srgb, var(--nm-accent) 32%, var(--nm-line));
  border-radius: var(--nm-radius, 22px);
  box-shadow: var(--nm-popup-shadow);
  overflow: hidden;
  font-family: 'Vazirmatn', system-ui, -apple-system, 'Segoe UI', sans-serif;
  line-height: 1.7;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--nm-accent) 40%, transparent) transparent;
}
.nm-popup-card::-webkit-scrollbar { width: 6px; }
.nm-popup-card::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--nm-accent) 38%, transparent);
  border-radius: 999px;
}

/* نقش هندسی کُنده/ختای کم‌رنگ روی پس‌زمینه */
.nm-popup-card::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: var(--nm-accent);
  opacity: 0.055;
  -webkit-mask-image: var(--nm-pattern);
  mask-image: var(--nm-pattern);
  -webkit-mask-size: 56px 56px;
  mask-size: 56px 56px;
  -webkit-mask-repeat: repeat;
  mask-repeat: repeat;
}

/* قاب طلایی داخلی */
.nm-popup-card::after {
  content: '';
  position: absolute;
  inset: 6px;
  z-index: 4;
  border: 1px solid color-mix(in srgb, var(--nm-accent) 22%, transparent);
  border-radius: calc(var(--nm-radius, 22px) - 6px);
  pointer-events: none;
}

.nm-popup-close {
  position: absolute;
  top: 12px;
  inset-inline-end: 12px;
  z-index: 6;
  width: 34px;
  height: 34px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--nm-accent) 26%, var(--nm-line));
  background: var(--nm-bg-glass);
  color: var(--nm-text);
  font-size: 0;
  cursor: pointer;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  transition: background-color 0.18s ease, color 0.18s ease, border-color 0.18s ease, transform 0.18s cubic-bezier(0.23, 1, 0.32, 1);
}
.nm-popup-close:hover {
  background: var(--nm-accent);
  border-color: transparent;
  color: #171106;
  transform: scale(1.06);
  filter: none;
}
.nm-popup-close:active { transform: scale(0.94); }
.nm-popup-close:focus-visible { outline: 2px solid var(--nm-accent); outline-offset: 2px; }

.nm-popup-media {
  position: relative;
  z-index: 1;
  overflow: hidden;
  background: var(--nm-bg-soft);
}
.nm-popup-media img {
  display: block;
  width: 100%;
  height: 210px;
  object-fit: cover;
}
.nm-popup-media::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(to bottom, var(--nm-popup-media-top), transparent 32%),
    linear-gradient(to top, var(--nm-ink) 0%, color-mix(in srgb, var(--nm-ink) 70%, transparent) 16%, transparent 50%);
}

.nm-popup-body {
  position: relative;
  z-index: 2;
  padding: 24px 26px 26px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  text-align: center;
}
.nm-popup-media + .nm-popup-body { padding-top: 18px; }

.nm-popup-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.nm-popup-brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--nm-accent); color: color-mix(in srgb, var(--nm-accent) 72%, var(--nm-popup-mix));
}
.nm-popup-brand img { width: 18px; height: 18px; object-fit: contain; }
[dir='rtl'] .nm-popup-brand { letter-spacing: 0.02em; font-size: 0.74rem; }

.nm-popup-title {
  margin: 0;
  font-size: clamp(1.35rem, 1.05rem + 1vw, 1.62rem);
  font-weight: 800;
  line-height: 1.5;
  letter-spacing: -0.01em;
  background: linear-gradient(105deg, var(--nm-text) 28%, color-mix(in srgb, var(--nm-accent) 72%, var(--nm-popup-mix)) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: var(--nm-text);
  text-wrap: balance;
}
[dir='rtl'] .nm-popup-title { line-height: 1.6; letter-spacing: 0; }

.nm-popup-sub {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--nm-accent);
}

.nm-popup-orn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.nm-popup-orn span {
  width: 46px;
  height: 1px;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--nm-accent) 62%, transparent));
}
.nm-popup-orn span:last-child { transform: scaleX(-1); }
.nm-popup-orn i {
  width: 6px;
  height: 6px;
  transform: rotate(45deg);
  border: 1px solid color-mix(in srgb, var(--nm-accent) 82%, var(--nm-popup-mix));
  background: color-mix(in srgb, var(--nm-accent) 25%, transparent);
}

.nm-popup-content {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
}

.nm-popup-text {
  margin: 0;
  font-size: 0.9rem;
  line-height: 2;
  color: var(--nm-text-dim);
  white-space: pre-line;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}

/* ───── بلیت کد تخفیف ───── */
.nm-popup-code {
  --notch: 8px;
  --notch-y: 30px;
  position: relative;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid var(--nm-line);
  border: 1px solid color-mix(in srgb, var(--nm-accent) 36%, transparent);
  background: var(--nm-bg-subtle);
  background: linear-gradient(135deg, color-mix(in srgb, var(--nm-accent) 16%, transparent), color-mix(in srgb, var(--nm-accent) 5%, transparent));
  -webkit-mask:
    radial-gradient(circle var(--notch) at 0 var(--notch-y), transparent 96%, #000 100%) left / 51% 100% no-repeat,
    radial-gradient(circle var(--notch) at 100% var(--notch-y), transparent 96%, #000 100%) right / 51% 100% no-repeat;
  mask:
    radial-gradient(circle var(--notch) at 0 var(--notch-y), transparent 96%, #000 100%) left / 51% 100% no-repeat,
    radial-gradient(circle var(--notch) at 100% var(--notch-y), transparent 96%, #000 100%) right / 51% 100% no-repeat;
}
.nm-code-label {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 30px;
  border-bottom: 1px dashed color-mix(in srgb, var(--nm-accent) 32%, transparent);
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--nm-accent); color: color-mix(in srgb, var(--nm-accent) 78%, var(--nm-popup-mix));
}
[dir='rtl'] .nm-code-label { letter-spacing: 0.02em; font-size: 0.72rem; }

.nm-code-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
}
.nm-code-row code {
  flex: 1;
  min-width: 0;
  padding: 2px 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 1.14rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  direction: ltr;
  text-align: center;
  color: var(--nm-accent); color: color-mix(in srgb, var(--nm-accent) 52%, var(--nm-popup-mix));
  text-shadow: 0 0 18px color-mix(in srgb, var(--nm-accent) 45%, transparent);
  user-select: all;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nm-code-copy {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--nm-accent) 42%, transparent);
  background: color-mix(in srgb, var(--nm-accent) 12%, transparent);
  color: var(--nm-accent); color: color-mix(in srgb, var(--nm-accent) 70%, var(--nm-popup-mix));
  font-family: inherit;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.18s ease, color 0.18s ease, border-color 0.18s ease, transform 0.12s ease;
}
.nm-code-copy svg { flex-shrink: 0; }
.nm-code-copy:hover {
  background: color-mix(in srgb, var(--nm-accent) 24%, transparent);
  filter: none;
}
.nm-code-copy:active { transform: scale(0.96); }
.nm-code-copy.copied {
  background: var(--nm-accent);
  border-color: transparent;
  color: #171106;
}
.nm-code-copy:focus-visible { outline: 2px solid var(--nm-accent); outline-offset: 2px; }

/* ───── شمارش معکوس ───── */
.nm-popup-countdown { display: flex; justify-content: center; }
.nm-popup-countdown :deep(.cmp-countdown) {
  width: 100%;
  justify-content: center;
  padding: 10px 14px;
  border-radius: 14px;
  background: var(--nm-bg-input);
  border: 1px solid color-mix(in srgb, var(--nm-accent) 22%, transparent);
  gap: 10px;
}
.nm-popup-countdown :deep(.cmp-box) {
  background: var(--nm-chip-bg);
  border: 1px solid color-mix(in srgb, var(--nm-accent) 16%, transparent);
}

/* ───── دکمه اصلی ───── */
.nm-popup-cta {
  position: relative;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  width: 100%;
  min-height: 48px;
  margin-top: 2px;
  padding: 12px 22px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--nm-accent) 55%, var(--nm-popup-mix));
  background: linear-gradient(135deg, color-mix(in srgb, var(--nm-accent) 52%, #fff) 0%, var(--nm-accent) 44%, color-mix(in srgb, var(--nm-accent) 78%, #2a1c05) 100%);
  color: #1a1305;
  font-family: inherit;
  font-size: 0.95rem;
  font-weight: 800;
  letter-spacing: 0.01em;
  cursor: pointer;
  box-shadow:
    0 12px 30px -8px color-mix(in srgb, var(--nm-accent) 55%, transparent),
    inset 0 1px 0 rgba(255, 255, 255, 0.55);
  transition: transform 0.16s cubic-bezier(0.23, 1, 0.32, 1), box-shadow 0.22s ease, filter 0.2s ease;
}
.nm-popup-cta::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.26), transparent 48%);
  pointer-events: none;
}
.nm-popup-cta span,
.nm-popup-cta svg { position: relative; z-index: 1; }
.nm-popup-cta:hover {
  filter: brightness(1.06);
  transform: translateY(-1px);
  box-shadow:
    0 16px 36px -8px color-mix(in srgb, var(--nm-accent) 62%, transparent),
    inset 0 1px 0 rgba(255, 255, 255, 0.6);
}
.nm-popup-cta:active { transform: scale(0.97); filter: brightness(0.98); }
.nm-popup-cta:focus-visible { outline: 2px solid var(--nm-text); outline-offset: 2px; }

.nm-cta-arrow { transition: transform 0.25s cubic-bezier(0.23, 1, 0.32, 1); }
.nm-popup-cta:hover .nm-cta-arrow { transform: translateX(3px); }
[dir='rtl'] .nm-cta-arrow { transform: scaleX(-1); }
[dir='rtl'] .nm-popup-cta:hover .nm-cta-arrow { transform: scaleX(-1) translateX(3px); }

.nm-popup-dismiss {
  align-self: center;
  padding: 4px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--nm-text-faint);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  transition: color 0.18s ease;
}
.nm-popup-dismiss:hover { color: var(--nm-text); background: transparent; filter: none; }
.nm-popup-dismiss:focus-visible { outline: 2px solid var(--nm-accent); outline-offset: 2px; }

/* ───── نشان برند (بنر بالای صفحه) ───── */
.nm-popup-emblem {
  flex-shrink: 0;
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--nm-bg-soft);
  border: 1px solid color-mix(in srgb, var(--nm-accent) 38%, transparent);
  box-shadow: inset 0 0 0 3px var(--nm-bg-input);
}
.nm-popup-emblem img { width: 34px; height: 34px; object-fit: contain; }

/* ───── کارت گوشه ───── */
.card-corner .nm-popup-media img { height: 136px; }
.card-corner .nm-popup-body { padding: 18px 20px 20px; gap: 10px; text-align: start; }
.card-corner .nm-popup-head { align-items: flex-start; gap: 4px; }
.card-corner .nm-popup-title { font-size: 1.12rem; line-height: 1.55; }
.card-corner .nm-popup-sub { font-size: 0.8rem; }
.card-corner .nm-popup-text { font-size: 0.84rem; line-height: 1.9; }
.card-corner .nm-popup-code { --notch-y: 26px; }
.card-corner .nm-code-label { height: 26px; }
.card-corner .nm-code-row code { font-size: 1rem; }
.card-corner .nm-popup-cta { min-height: 44px; font-size: 0.88rem; }

/* ───── بنر بالا ───── */
.card-topbar .nm-popup-close { top: 50%; margin-top: -17px; }
.card-topbar .nm-popup-media { flex-shrink: 0; border-radius: 12px; }
.card-topbar .nm-popup-media img { width: 82px; height: 58px; border-radius: 12px; }
.card-topbar .nm-popup-media::after { display: none; }
.card-topbar .nm-popup-emblem { width: 48px; height: 48px; }
.card-topbar .nm-popup-body {
  flex: 1;
  min-width: 0;
  padding: 0;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 18px;
  text-align: start;
}
.card-topbar .nm-popup-head {
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
}
.card-topbar .nm-popup-title { font-size: 1.02rem; line-height: 1.5; }
.card-topbar .nm-popup-sub { font-size: 0.78rem; }
.card-topbar .nm-popup-content {
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  margin-inline-start: auto;
}
.card-topbar .nm-popup-text {
  font-size: 0.82rem;
  line-height: 1.7;
  max-width: 34ch;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.card-topbar .nm-popup-code {
  flex-direction: row;
  align-items: center;
  border-radius: 10px;
  -webkit-mask: none;
  mask: none;
}
.card-topbar .nm-code-label { display: none; }
.card-topbar .nm-code-row {
  padding-block: 3px;
  padding-inline-start: 8px;
  padding-inline-end: 4px;
  gap: 6px;
}
.card-topbar .nm-code-row code { font-size: 0.92rem; padding: 2px 4px; }
.card-topbar .nm-code-copy { padding: 6px 9px; font-size: 0.72rem; border-radius: 8px; }
.card-topbar .nm-popup-cta {
  width: auto;
  min-height: 38px;
  margin: 0;
  padding: 8px 18px;
  font-size: 0.82rem;
}
.card-topbar .nm-popup-countdown :deep(.cmp-countdown) {
  width: auto;
  padding: 4px 10px;
  border-radius: 10px;
}

/* ───── انیمیشن‌ها ───── */
.nm-popup-modal-enter-active { transition: opacity 0.24s ease; }
.nm-popup-modal-leave-active { transition: opacity 0.18s ease; }
.nm-popup-modal-enter-active .nm-popup-card {
  transition: transform 0.34s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.24s ease;
}
.nm-popup-modal-leave-active .nm-popup-card {
  transition: transform 0.18s cubic-bezier(0.4, 0, 1, 1), opacity 0.18s ease;
}
.nm-popup-modal-enter-from,
.nm-popup-modal-leave-to { opacity: 0; }
.nm-popup-modal-enter-from .nm-popup-card,
.nm-popup-modal-leave-to .nm-popup-card { transform: translateY(14px) scale(0.96); opacity: 0; }

.nm-popup-corner-enter-active { transition: opacity 0.26s ease, transform 0.34s cubic-bezier(0.16, 1, 0.3, 1); }
.nm-popup-corner-leave-active { transition: opacity 0.18s ease, transform 0.18s cubic-bezier(0.4, 0, 1, 1); }
.nm-popup-corner-enter-from,
.nm-popup-corner-leave-to { opacity: 0; transform: translateY(16px) scale(0.97); }

.nm-popup-topbar-enter-active { transition: opacity 0.26s ease, transform 0.34s cubic-bezier(0.16, 1, 0.3, 1); }
.nm-popup-topbar-leave-active { transition: opacity 0.18s ease, transform 0.18s cubic-bezier(0.4, 0, 1, 1); }
.nm-popup-topbar-enter-from,
.nm-popup-topbar-leave-to { opacity: 0; transform: translateY(-14px); }

@media (prefers-reduced-motion: reduce) {
  .nm-popup-root,
  .nm-popup-card,
  .nm-popup-close,
  .nm-popup-cta,
  .nm-cta-arrow,
  .nm-code-copy,
  .nm-popup-corner-enter-active,
  .nm-popup-corner-leave-active,
  .nm-popup-topbar-enter-active,
  .nm-popup-topbar-leave-active,
  .nm-popup-modal-enter-active,
  .nm-popup-modal-leave-active,
  .nm-popup-modal-enter-active .nm-popup-card,
  .nm-popup-modal-leave-active .nm-popup-card { transition: none !important; }
}

@media (max-width: 720px) {
  .nm-popup-root.layout-topbar { top: 8px; inset-inline: 8px; }
  .nm-popup-root.layout-topbar .nm-popup-card {
    align-items: flex-start;
    padding-block: 10px;
    padding-inline-start: 12px;
    padding-inline-end: 46px;
    gap: 10px;
  }
  .card-topbar .nm-popup-close { top: 10px; margin-top: 0; width: 30px; height: 30px; }
  .card-topbar .nm-popup-emblem { width: 38px; height: 38px; margin-top: 2px; }
  .card-topbar .nm-popup-emblem img { width: 27px; height: 27px; }
  .card-topbar .nm-popup-media img { width: 64px; height: 48px; }
  .card-topbar .nm-popup-body { flex-direction: column; align-items: stretch; gap: 6px; }
  .card-topbar .nm-popup-content { margin-inline-start: 0; }
  .card-topbar .nm-popup-text {
    max-width: 100%;
    flex-basis: 100%;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .card-topbar .nm-popup-cta { flex: 1 1 120px; }
}

@media (max-width: 640px) {
  .nm-popup-root.layout-modal { padding: 12px; }
  .nm-popup-root.layout-modal .nm-popup-card { --nm-radius: 20px; max-height: calc(100dvh - 24px); }
  .nm-popup-root.layout-corner { bottom: 12px; inset-inline-end: 12px; width: calc(100vw - 24px); }
  .nm-popup-root.layout-corner .nm-popup-card { --nm-radius: 20px; }
  .nm-popup-media img { height: 164px; }
  .nm-popup-body { padding: 20px 18px 22px; gap: 12px; }
  .nm-popup-title { font-size: 1.28rem; }
  .card-corner .nm-popup-media img { height: 112px; }
  .card-corner .nm-popup-body { padding: 16px 16px 18px; }
  .card-corner .nm-popup-title { font-size: 1.04rem; }
}
</style>
