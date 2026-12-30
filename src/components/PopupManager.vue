<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { usePopupsStore } from '../stores/popups'
import { getImageUrl } from '../utils/imageUrl'
import CampaignCountdown from './CampaignCountdown.vue'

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
    if (entry === route.name) return true
    const s = String(entry)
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
          :style="{ '--nm-accent': current.themeColor || '#c5a059' }"
        >
          <button
            ref="closeBtn"
            type="button"
            class="nm-popup-close"
            :aria-label="t('popup_close')"
            @click="close()"
          >✕</button>

          <div v-if="current.image" class="nm-popup-media">
            <img :src="getImageUrl(current.image)" :alt="current.title || ''" loading="lazy" decoding="async" />
          </div>

          <div class="nm-popup-body">
            <h2 v-if="current.title" class="nm-popup-title">{{ current.title }}</h2>
            <p v-if="current.subtitle" class="nm-popup-sub">{{ current.subtitle }}</p>
            <p v-if="current.body" class="nm-popup-text">{{ current.body }}</p>

            <div v-if="current.discount" class="nm-popup-code">
              <span class="nm-code-label">{{ t('popup_discount_label') }}</span>
              <div class="nm-code-row">
                <code>{{ current.discount.code }}</code>
                <button type="button" class="nm-code-copy" @click="copyCode">
                  {{ copied ? t('popup_copied') : t('popup_copy') }}
                </button>
              </div>
            </div>

            <CampaignCountdown
              v-if="countdownActive"
              :ends-at="current.campaign.endsAt"
              :starts-at="current.campaign.startsAt"
              :server-time="store.serverTime"
              :label="current.campaign.countdownLabel || t('popup_ends_in')"
              :color="current.themeColor || '#c5a059'"
              @finished="close(false)"
            />

            <button
              v-if="current.buttonLink || current.buttonText"
              type="button"
              class="nm-popup-cta"
              @click="onCta"
            >
              {{ current.buttonText || t('popup_cta_default') }}
            </button>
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
  background: rgba(3, 5, 10, 0.66);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  overflow-y: auto;
}
.nm-popup-root.layout-modal .nm-popup-card {
  width: min(440px, 100%);
  max-height: calc(100dvh - 40px);
  overflow-y: auto;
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
  max-height: 100%;
  overflow-y: auto;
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
  width: min(1080px, 100%);
}

/* ───── کارت ───── */
.nm-popup-card {
  position: relative;
  color: #fff;
  background: linear-gradient(180deg, #121826 0%, #0a0d14 100%);
  border: 1px solid color-mix(in srgb, var(--nm-accent) 38%, rgba(255, 255, 255, 0.08));
  border-radius: 20px;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(0, 0, 0, 0.3);
  overflow: hidden;
}
.nm-popup-card::before {
  content: '';
  position: absolute;
  inset-inline: 0;
  top: 0;
  height: 3px;
  background: linear-gradient(90deg, transparent, var(--nm-accent), transparent);
  pointer-events: none;
}

.nm-popup-close {
  position: absolute;
  top: 10px;
  inset-inline-end: 10px;
  z-index: 2;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(5, 8, 15, 0.55);
  color: #fff;
  font-size: 0.85rem;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(6px);
  transition: background 0.15s ease, transform 0.15s ease;
}
.nm-popup-close:hover { background: rgba(255, 255, 255, 0.16); transform: scale(1.05); }
.nm-popup-close:focus-visible { outline: 2px solid var(--nm-accent); outline-offset: 2px; }

.nm-popup-media img {
  display: block;
  width: 100%;
  height: 190px;
  object-fit: cover;
  background: #0a0d14;
}

.nm-popup-body {
  padding: 22px 22px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  text-align: start;
}
.nm-popup-title {
  margin: 0;
  font-size: 1.16rem;
  font-weight: 700;
  line-height: 1.6;
  padding-inline-end: 26px;
  color: #fff;
}
.nm-popup-sub {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--nm-accent);
}
.nm-popup-text {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.95;
  color: rgba(255, 255, 255, 0.78);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.nm-popup-code {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-radius: 14px;
  border: 1px dashed color-mix(in srgb, var(--nm-accent) 60%, transparent);
  background: color-mix(in srgb, var(--nm-accent) 8%, transparent);
}
.nm-code-label { font-size: 0.74rem; opacity: 0.65; }
.nm-code-row { display: flex; align-items: center; gap: 8px; }
.nm-code-row code {
  flex: 1;
  min-width: 0;
  padding: 8px 12px;
  border-radius: 9px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: var(--nm-accent);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-align: center;
  direction: ltr;
  user-select: all;
}
.nm-code-copy {
  padding: 9px 14px;
  border-radius: 9px;
  border: none;
  background: var(--nm-accent);
  color: #000;
  font-family: inherit;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: filter 0.15s ease;
}
.nm-code-copy:hover { filter: brightness(1.08); }

.nm-popup-cta {
  margin-top: 4px;
  width: 100%;
  padding: 12px 18px;
  border-radius: 12px;
  border: none;
  background: linear-gradient(135deg, var(--nm-accent), color-mix(in srgb, var(--nm-accent) 70%, #000));
  color: #000;
  font-family: inherit;
  font-size: 0.92rem;
  font-weight: 700;
  cursor: pointer;
  transition: filter 0.15s ease, transform 0.15s ease;
}
.nm-popup-cta:hover { filter: brightness(1.08); transform: translateY(-1px); }
.nm-popup-cta:active { transform: translateY(0); }
.nm-popup-cta:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

/* ───── کارت گوشه ───── */
.card-corner .nm-popup-media img { height: 128px; }
.card-corner .nm-popup-body { padding: 16px 18px 18px; gap: 8px; }
.card-corner .nm-popup-title { font-size: 1.02rem; }
.card-corner .nm-popup-text { font-size: 0.84rem; line-height: 1.85; }

/* ───── بنر بالا ───── */
.card-topbar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 54px 12px 16px;
}
[dir='rtl'] .card-topbar { padding: 12px 16px 12px 54px; }
.card-topbar .nm-popup-media { flex-shrink: 0; }
.card-topbar .nm-popup-media img { width: 88px; height: 60px; border-radius: 12px; object-fit: cover; }
.card-topbar .nm-popup-body {
  flex: 1;
  min-width: 0;
  padding: 0;
  gap: 6px;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
}
.card-topbar .nm-popup-title { font-size: 0.98rem; padding-inline-end: 0; }
.card-topbar .nm-popup-sub { font-size: 0.8rem; }
.card-topbar .nm-popup-text {
  font-size: 0.82rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 46%;
}
.card-topbar .nm-popup-code { flex-direction: row; align-items: center; gap: 8px; padding: 6px 10px; }
.card-topbar .nm-code-label { display: none; }
.card-topbar .nm-code-row code { padding: 5px 10px; font-size: 0.86rem; }
.card-topbar .nm-code-copy { padding: 6px 10px; font-size: 0.74rem; }
.card-topbar .nm-popup-cta { margin: 0; width: auto; padding: 9px 16px; font-size: 0.82rem; }

/* ───── انیمیشن‌ها ───── */
.nm-popup-modal-enter-active,
.nm-popup-modal-leave-active { transition: opacity 0.22s ease; }
.nm-popup-modal-enter-active .nm-popup-card,
.nm-popup-modal-leave-active .nm-popup-card { transition: transform 0.22s ease, opacity 0.22s ease; }
.nm-popup-modal-enter-from,
.nm-popup-modal-leave-to { opacity: 0; }
.nm-popup-modal-enter-from .nm-popup-card,
.nm-popup-modal-leave-to .nm-popup-card { transform: translateY(10px) scale(0.97); opacity: 0; }

.nm-popup-corner-enter-active,
.nm-popup-corner-leave-active { transition: opacity 0.25s ease, transform 0.25s ease; }
.nm-popup-corner-enter-from,
.nm-popup-corner-leave-to { opacity: 0; transform: translateY(14px); }

.nm-popup-topbar-enter-active,
.nm-popup-topbar-leave-active { transition: opacity 0.25s ease, transform 0.25s ease; }
.nm-popup-topbar-enter-from,
.nm-popup-topbar-leave-to { opacity: 0; transform: translateY(-14px); }

@media (prefers-reduced-motion: reduce) {
  .nm-popup-root,
  .nm-popup-card,
  .nm-popup-close,
  .nm-popup-cta,
  .nm-popup-corner-enter-active,
  .nm-popup-corner-leave-active,
  .nm-popup-topbar-enter-active,
  .nm-popup-topbar-leave-active,
  .nm-popup-modal-enter-active,
  .nm-popup-modal-leave-active { transition: none !important; }
}

@media (max-width: 640px) {
  .nm-popup-root.layout-modal { padding: 14px; align-items: center; }
  .nm-popup-root.layout-corner { bottom: 12px; inset-inline-end: 12px; width: calc(100vw - 24px); }
  .nm-popup-root.layout-topbar { top: 8px; inset-inline: 8px; }
  .card-topbar { flex-wrap: wrap; padding: 12px 46px 12px 12px; }
  [dir='rtl'] .card-topbar { padding: 12px 12px 12px 46px; }
  .card-topbar .nm-popup-text { max-width: 100%; flex-basis: 100%; white-space: normal; }
  .nm-popup-media img { height: 150px; }
  .card-corner .nm-popup-media img { height: 110px; }
}
</style>
