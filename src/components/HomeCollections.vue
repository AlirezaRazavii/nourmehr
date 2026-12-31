<template>
  <section v-if="collections.length" class="lx-root" ref="rootRef">
    <div class="lx-ambient">
      <div class="lx-orb orb-a"></div>
      <div class="lx-orb orb-b"></div>
      <div class="lx-grid"></div>
    </div>

    <div
      v-for="(col, ci) in collections"
      :key="col._id"
      class="lx-block"
      :class="{ revealed: revealed[ci] }"
      :ref="el => setBlockRef(el, ci)"
      :data-idx="ci"
      :style="{ '--accent': col.bgColor || 'var(--nm-gold)', '--ci': ci }"
    >
      <!-- HEADER -->
      <header class="lx-head">
        <div class="head-main">
          <div class="head-icon">
            <span class="icon-glyph">{{ col.icon || '✦' }}</span>
            <span class="icon-ring"></span>
            <span class="icon-ring ring-2"></span>
          </div>
          <div class="head-text">
            <span v-if="col.subtitle" class="head-eyebrow">
              <span class="eyebrow-dot"></span>{{ getLocalizedText(col.subtitle) }}
            </span>
            <h2 class="head-title">{{ getLocalizedText(col.title || col.name) }}</h2>
          </div>
        </div>

        <div class="head-side">
          <div class="head-nav">
            <button class="nav-btn" @click="scrollRow(ci, -1)" :aria-label="$t('home_prev_aria')">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M15 18l-6-6 6-6"/>
              </svg>
            </button>
            <button class="nav-btn" @click="scrollRow(ci, 1)" :aria-label="$t('home_next_aria')">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 6l6 6-6 6"/>
              </svg>
            </button>
          </div>
          <router-link :to="{ name: 'Collection', params: { lang: locale, slug: col.slug } }" class="head-link">
            <span class="link-label">{{ $t('home_view_all') }}</span>
            <span class="link-arrow">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" style="stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round;"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
            </span>
          </router-link>
        </div>
      </header>

      <!-- ⭐ شمارش معکوس کمپین (فقط اگر کالکشن به کمپین وصل باشد) -->
      <div v-if="col.campaign && col.campaign.showCountdown" class="lx-timer-row">
        <CampaignCountdown
          :ends-at="col.campaign.endsAt"
          :starts-at="col.campaign.startsAt"
          :server-time="col.campaign.serverTime"
          :label="getLocalizedText(col.campaign.countdownLabel)"
          :color="col.campaign.themeColor || col.bgColor || 'var(--nm-gold)'"
          @finished="onCampaignFinished(col._id)"
        />
      </div>

      <div class="lx-divider"><span></span><i>◆</i><span></span></div>

      <!-- ROW -->
      <div class="lx-row" :ref="el => setRowRef(el, ci)">
        <!-- کارت محصول: دقیقاً مثل صفحه‌ی محصولات -->
        <article
          v-for="(product, pi) in col.products"
          :key="product._id"
          class="product-card"
          :style="{ '--pi': pi }"
          @click="goToProduct(product)"
        >
          <div class="card-inner">
            <div class="card-image-wrapper">
              <img
                class="card-image"
                :src="getImageUrl(product.mainImage || product.image)"
                :alt="getLocalizedText(product.name)"
                loading="lazy"
              />
              <div v-if="product.discountPercent" class="discount-tag">{{ formatNumber(product.discountPercent) }}%</div>
              <div v-if="product.category" class="card-badge">
                <span class="badge-icon">{{ getCategoryIcon(product.category) }}</span>
                <span>{{ getLocalizedText(product.category?.name || product.category) }}</span>
              </div>
            </div>

            <div class="card-content">
              <h2 class="product-title">{{ getLocalizedText(product.name) }}</h2>
              <div class="title-underline"></div>

              <div class="desc-box">
                <span class="desc-label">{{ $t('products_description') }}</span>
                <p class="short-desc">{{ getLocalizedText(product.shortDesc) || $t('products_no_description') }}</p>
              </div>

              <div class="card-footer">
                <div class="card-price-box">
                  <span v-if="getPriceInfo(product).oldPrice" class="price-old">
                    {{ formatNumber(getPriceInfo(product).oldPrice) }}
                  </span>
                  <div class="price-current-wrap">
                    <span v-if="getPriceInfo(product).hasMultipleSizes" class="price-prefix">
                      {{ locale === 'fa' ? 'از' : 'From' }}
                    </span>
                    <span class="price-amount">{{ formatNumber(getPriceInfo(product).minPrice) }}</span>
                    <span class="price-currency">{{ $t('products_currency') }}</span>
                  </div>
                </div>

                <router-link :to="{ name: 'ProductDetails', params: { lang: locale, id: product.slug || product._id || product.id } }" class="view-btn" @click.stop>
                  <span class="view-text">{{ $t('products_view') }}</span>
                  <span class="view-arrow">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                  </span>
                </router-link>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getHomeCollections } from '../services/collectionApi'
import { getImageUrl } from '../utils/imageUrl'
import { getProductPriceInfo } from '../utils/productPrice'
import CampaignCountdown from './CampaignCountdown.vue'

const { t, locale } = useI18n()
const router = useRouter()

const getPriceInfo = (p) => getProductPriceInfo(p)

const collections = ref([])
const revealed = ref({})
const rootRef = ref(null)
const blockRefs = ref([])
const rowRefs = ref([])
let observer = null

const setBlockRef = (el, ci) => {
  if (el) blockRefs.value[ci] = el
}
const setRowRef = (el, ci) => {
  if (el) rowRefs.value[ci] = el
}

const getLocalizedText = (value) => {
  if (!value) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'object') {
    return value[locale.value] || value.fa || ''
  }
  return ''
}

const formatNumber = (n) => Number(n || 0).toLocaleString(locale.value === 'fa' ? 'fa-IR' : 'en-US')

// آیکون دسته (سازگار با آبجکت یا رشته)
const getCategoryIcon = (category) => {
  if (category && typeof category === 'object' && category.icon) return category.icon
  return '◆'
}

const goToProduct = (p) => {
  if (p?._id || p?.id) {
    router.push({ name: 'ProductDetails', params: { lang: locale.value, id: p.slug || p._id || p.id } })
  }
}

const scrollRow = (ci, dir) => {
  const row = rowRefs.value[ci]
  if (!row) return
  const isRTL = getComputedStyle(row).direction === 'rtl'
  const amount = Math.min(row.clientWidth * 0.8, 600) * dir * (isRTL ? -1 : 1)
  row.scrollBy({ left: amount, behavior: 'smooth' })
}

onMounted(async () => {
  try {
    collections.value = await getHomeCollections(10)
  } catch (e) {
    console.error('[HomeCollections] خطا:', e)
    collections.value = []
  }

  await nextTick()

  if (typeof IntersectionObserver === 'undefined') {
    collections.value.forEach((_, i) => { revealed.value[i] = true })
    return
  }

  observer = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) {
        const idx = Number(en.target.dataset.idx)
        revealed.value[idx] = true
        observer.unobserve(en.target)
      }
    })
  }, { threshold: 0.15 })

  blockRefs.value.forEach((el) => { if (el) observer.observe(el) })
})

// ⭐ پایان کمپین → بلوک بدون رفرش از هوم حذف می‌شود
const onCampaignFinished = (id) => {
  collections.value = collections.value.filter((c) => c._id !== id)
}

onUnmounted(() => { if (observer) observer.disconnect() })
</script>

<style scoped>
.lx-root {
  position: relative;
  background: var(--nm-bg-section);
  padding: 80px clamp(16px, 4vw, 60px) 90px;
  font-family: 'Vazirmatn', 'Inter', system-ui, sans-serif;
  overflow: hidden;
}

.lx-ambient { position: absolute; inset: 0; pointer-events: none; z-index: 0; }

.lx-orb { position: absolute; border-radius: 50%; filter: blur(70px); opacity: 0.28; }
.orb-a { width: 500px; height: 500px; top: -150px; right: -100px; background: radial-gradient(circle, color-mix(in srgb, var(--nm-gold) 40%, transparent), transparent 70%); }
.orb-b { width: 420px; height: 420px; bottom: -150px; left: -120px; background: radial-gradient(circle, color-mix(in srgb, var(--nm-blue) 18%, transparent), transparent 70%); }

.lx-grid {
  position: absolute; inset: 0;
  background-image:
    linear-gradient(var(--nm-grid-line) 1px, transparent 1px),
    linear-gradient(90deg, var(--nm-grid-line) 1px, transparent 1px);
  background-size: 70px 70px;
  -webkit-mask-image: radial-gradient(ellipse at center, black 25%, transparent 75%);
  mask-image: radial-gradient(ellipse at center, black 25%, transparent 75%);
}

.lx-block {
  position: relative; z-index: 1;
  max-width: 1460px;
  margin: 0 auto 80px;
  opacity: 0;
  transform: translateY(50px);
  transition: opacity 0.8s cubic-bezier(0.16,1,0.3,1), transform 0.8s cubic-bezier(0.16,1,0.3,1);
  will-change: transform, opacity;
}
.lx-block { --accent-ink: var(--accent); }
html[data-theme='light'] .lx-block { --accent-ink: color-mix(in srgb, var(--accent) 35%, #23201a); }
.lx-block.revealed { opacity: 1; transform: translateY(0); }
.lx-block:last-child { margin-bottom: 0; }

.lx-head { display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
.head-main { display: flex; align-items: center; gap: 20px; }

.head-icon { position: relative; width: 70px; height: 70px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.icon-glyph {
  font-size: 1.9rem; color: var(--nm-text); z-index: 2;
  text-shadow: 0 0 28px color-mix(in srgb, var(--accent) 70%, transparent);
}
.icon-ring {
  position: absolute; inset: 6px; border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
}
.icon-ring.ring-2 {
  inset: -2px; border-style: dashed;
  border-color: color-mix(in srgb, var(--accent) 22%, transparent);
}

.head-text { display: flex; flex-direction: column; gap: 6px; }
.head-eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: 0.78rem; letter-spacing: 2.5px; color: var(--accent-ink); text-transform: uppercase; font-weight: 600; }
.eyebrow-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }

.head-title {
  position: relative; margin: 0;
  font-size: clamp(1.5rem, 2.8vw, 2.2rem); font-weight: 800; letter-spacing: -0.01em;
  background: linear-gradient(120deg, var(--nm-text) 30%, var(--accent-ink) 60%, var(--nm-text) 90%);
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
  color: var(--accent);
}

.head-side { display: flex; align-items: center; gap: 14px; }
.head-nav { display: flex; gap: 8px; }
.nav-btn {
  width: 42px; height: 42px; border-radius: 50%;
  background: var(--nm-bg-input); border: 1px solid var(--nm-line);
  color: var(--nm-text-dim); cursor: pointer; display: flex; align-items: center; justify-content: center;
  transition: background 0.3s, transform 0.3s, box-shadow 0.3s;
  padding: 0 !important;
}
.nav-btn:hover { background: var(--accent); border-color: var(--accent); color: var(--nm-text-on-gold); transform: scale(1.08); }
.nav-btn:active { transform: scale(0.94); }

.head-link {
  position: relative; display: inline-flex; align-items: center; gap: 10px;
  padding: 12px 14px 12px 24px; border-radius: 999px;
  background: var(--nm-bg-subtle); border: 1px solid var(--nm-line);
  color: var(--nm-text); text-decoration: none; font-size: 0.85rem; font-weight: 600;
  overflow: hidden; transition: color 0.4s, border-color 0.4s, box-shadow 0.4s;
}
.head-link::before {
  content: ''; position: absolute; inset: 0;
  background: var(--accent);
  opacity: 0; transition: opacity 0.4s ease; z-index: 0;
}
.head-link:hover::before { opacity: 1; }
.head-link:hover { color: var(--nm-text-on-gold); border-color: transparent; }
.link-label, .link-arrow { position: relative; z-index: 1; }
.link-arrow {
  width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  background: var(--nm-bg-hover); transition: background 0.4s, transform 0.4s;
}
.head-link:hover .link-arrow { background: color-mix(in srgb, var(--nm-text-on-gold) 18%, transparent); transform: translateX(-4px); }

.lx-timer-row { display: flex; justify-content: flex-start; margin-top: 14px; }
.lx-divider { display: flex; align-items: center; gap: 16px; margin: 26px 0 30px; }
.lx-divider span { flex: 1; height: 1px; background: linear-gradient(90deg, transparent, var(--nm-line-strong), transparent); }
.lx-divider i { font-size: 0.6rem; color: var(--accent-ink); }

.lx-row {
  display: flex; gap: 20px;
  overflow-x: auto; padding: 10px 6px 22px;
  scroll-snap-type: x mandatory;
  scrollbar-width: thin;
  scrollbar-color: var(--nm-scrollbar-thumb) transparent;
  -webkit-overflow-scrolling: touch;
  align-items: stretch;
}
.lx-row::-webkit-scrollbar { height: 6px; }
.lx-row::-webkit-scrollbar-track { background: transparent; }
.lx-row::-webkit-scrollbar-thumb { background: var(--nm-scrollbar-thumb); border-radius: 999px; }

/* ===== کارت محصول: کپی دقیق از صفحه‌ی محصولات، فقط برای اسکرول افقی flex شده ===== */
.product-card {
  flex: 0 0 230px;
  scroll-snap-align: start;
  position: relative;
  border-radius: 16px;
  cursor: pointer;
  opacity: 0;
  transform: translateY(30px);
  animation: cardReveal 0.6s cubic-bezier(0.16,1,0.3,1) forwards;
  animation-delay: calc(var(--pi) * 0.06s + 0.2s);
}
@keyframes cardReveal { to { opacity: 1; transform: translateY(0); } }

.card-inner {
  position: relative; z-index: 1; border-radius: 16px;
  background: var(--nm-bg-card-gradient);
  border: 1px solid var(--nm-line-soft); overflow: hidden;
  display: flex; flex-direction: column; height: 100%;
  transition: transform 0.3s ease, border-color 0.3s, box-shadow 0.3s;
}

@media (hover: hover) and (pointer: fine) {
  .product-card:hover .card-inner { transform: translateY(-6px); border-color: var(--nm-line-gold-soft); box-shadow: var(--nm-card-hover-shadow); }
  .product-card:hover .card-image { transform: scale(1.08); }
  .product-card:hover .title-underline { width: 34px; }
}

.card-image-wrapper {
  position: relative; overflow: hidden; aspect-ratio: 1/1; width: 100%;
  display: flex; align-items: center; justify-content: center; padding: 14px;
  background: radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--nm-gold) 6%, transparent), transparent 65%);
}
.card-image {
  width: 100%; height: 100%; object-fit: contain;
  filter: drop-shadow(0 12px 26px var(--nm-image-shadow-color));
  transition: transform 0.5s ease;
}

.discount-tag { position: absolute; top: 10px; left: 10px; z-index: 3; padding: 4px 9px; border-radius: 9px; background: var(--nm-discount-bg); color: var(--nm-badge-red-text); font-size: 0.7rem; font-weight: 800; box-shadow: var(--nm-discount-shadow); }
.card-badge { position: absolute; bottom: 10px; right: 10px; z-index: 3; display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 9px; background: var(--nm-image-badge-bg); backdrop-filter: blur(10px); border: 1px solid var(--nm-image-badge-border); font-size: 0.62rem; color: var(--nm-on-image-accent); font-weight: 500; max-width: calc(100% - 20px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.badge-icon { font-size: 0.7rem; flex-shrink: 0; }

.card-content { padding: clamp(10px,1.2vw,14px); display: flex; flex-direction: column; gap: 7px; flex: 1; }
.product-title { font-size: clamp(0.82rem,1vw,0.95rem); font-weight: 700; color: var(--nm-text); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
.title-underline { width: 28px; height: 2px; border-radius: 2px; background: linear-gradient(90deg, var(--nm-gold), transparent); transition: width 0.5s cubic-bezier(0.16,1,0.3,1); }

.desc-box { border: 1px solid var(--nm-line); border-radius: 10px; padding: 8px 10px 9px; background: var(--nm-bg-subtle); }
.desc-label { display: inline-block; font-size: 0.6rem; color: var(--nm-gold-ink); letter-spacing: 1px; margin-bottom: 4px; }
.short-desc { font-size: clamp(0.7rem,0.85vw,0.78rem); color: var(--nm-text-dim); line-height: 1.6; margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

.card-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; padding-top: 10px; border-top: 1px solid var(--nm-line-soft); }

.card-price-box { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
.price-old { font-size: 0.72rem; color: var(--nm-text-faint); text-decoration: line-through; line-height: 1; }
.price-current-wrap { display: flex; align-items: center; gap: 4px; line-height: 1.2; }
.price-prefix { font-size: 0.75rem; color: var(--nm-gold-ink); font-weight: 600; }
.price-amount { font-size: 0.95rem; font-weight: 700; color: var(--nm-gold-light); }
.price-currency { font-size: 0.7rem; color: var(--nm-text-dim); font-weight: 400; }

.view-btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 11px; background: var(--nm-teal-gradient); border: none; color: #fff; text-decoration: none; font-size: 0.72rem; font-weight: 600; cursor: pointer; transition: all 0.35s cubic-bezier(0.16,1,0.3,1); flex-shrink: 0; }
.view-btn:hover { filter: brightness(1.1); transform: translateY(-1px); box-shadow: 0 4px 16px color-mix(in srgb, var(--nm-teal) 30%, transparent); }
.view-arrow { width: 18px; height: 18px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.18); transition: transform 0.35s; }
.view-btn:hover .view-arrow { transform: translateX(-3px); }

@media (max-width: 1024px) { .lx-block { margin-bottom: 60px; } }
@media (max-width: 768px) {
  .lx-root { padding: 56px 16px 64px; }
  .head-icon { width: 56px; height: 56px; }
  .icon-glyph { font-size: 1.5rem; }
  .head-nav { display: none; }
  .product-card { flex: 0 0 200px; }
  .lx-divider { margin: 18px 0 22px; }
  .lx-orb { display: none; }
}
@media (max-width: 480px) {
  .lx-root { padding: 44px 12px 50px; }
  .head-main { gap: 14px; }
  .head-icon { width: 48px; height: 48px; }
  .icon-glyph { font-size: 1.25rem; }
  .head-title { font-size: 1.35rem; }
  .head-link { padding: 10px 12px 10px 18px; font-size: 0.8rem; }
  .product-card { flex: 0 0 180px; }
}

@media (hover: none) {
  .product-card:hover .card-inner { transform: none !important; box-shadow: none; }
  .product-card:hover .card-image { transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .lx-block,
  .product-card {
    animation: none !important;
    transition: none !important;
    opacity: 1 !important;
    transform: none !important;
  }
  .lx-orb { display: none; }
}
</style>
