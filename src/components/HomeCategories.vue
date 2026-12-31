<template>
  <section v-if="cats.length" class="shw-root" ref="rootRef">
    <div class="shw-aura" aria-hidden="true"></div>

    <header class="shw-head">
      <div>
        <span class="shw-eyebrow"><i></i>{{ t('nav_categories') }}</span>
        <h2 class="shw-title">{{ t('home_categories_title') }}</h2>
      </div>
      <router-link :to="{ name: 'Products', params: { lang: locale } }" class="shw-all">
        {{ t('products_all_categories') }}
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M19 12H5M12 19l-7-7 7-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </router-link>
    </header>

    <div class="shw-grid" :class="gridClass">
      <router-link
        v-for="(cat, i) in cats"
        :key="cat._id"
        :to="link(cat)"
        class="shw-tile"
        :class="{ big: i === 0, seen: seen }"
        :style="{ '--d': i * 90 + 'ms' }"
      >
        <img
          v-if="cat.image"
          class="tile-img"
          :src="getImageUrl(cat.image)"
          :alt="name(cat)"
          loading="lazy"
          decoding="async"
        />
        <span v-else class="tile-fallback">{{ cat.icon || '◆' }}</span>

        <span class="tile-scrim" aria-hidden="true"></span>
        <span class="tile-shine" aria-hidden="true"></span>
        <span class="tile-frame" aria-hidden="true"></span>

        <span class="tile-index">{{ num(i + 1) }}</span>

        <span class="tile-body">
          <span class="tile-name">{{ name(cat) }}</span>
          <span class="tile-rule" aria-hidden="true"></span>
          <span v-if="desc(cat)" class="tile-desc">{{ desc(cat) }}</span>
          <span class="tile-cta">
            {{ t('home_view_all') }}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </span>
        </span>
      </router-link>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPublicCategories } from '../services/categoryApi'
import { getImageUrl } from '../utils/imageUrl'

const { t, locale } = useI18n()

const all = ref([])
const rootRef = ref(null)
const seen = ref(false)
let io = null

const cats = computed(() =>
  [...all.value]
    .filter((c) => c.showOnHome)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
)

// چیدمان بنتو بر اساس تعداد — برای ۱ تا ۵ دقیقاً پر می‌شود، ۶ به بالا شبکهٔ ساده
const gridClass = computed(() => (cats.value.length >= 6 ? 'many' : 'n' + cats.value.length))

const pick = (v) => (!v ? '' : typeof v === 'string' ? v : v[locale.value] || v.fa || v.en || '')
const name = (c) => pick(c?.name)
const desc = (c) => pick(c?.description)
const num = (n) =>
  String(n).padStart(2, '0').replace(/\d/g, (d) => (locale.value === 'fa' ? '۰۱۲۳۴۵۶۷۸۹'[Number(d)] : d))
const link = (c) => ({ name: 'Products', params: { lang: locale.value }, query: { category: c.slug } })

onMounted(async () => {
  try {
    all.value = await getPublicCategories()
  } catch (e) {
    console.error('[HomeCategories] خطا:', e)
  }

  // ⭐ مهم: تا اینجا all خالی بود، پس v-if باعث می‌شد rootRef هنوز وجود نداشته باشد.
  // باید صبر کنیم DOM ساخته شود، وگرنه observe روی null انجام می‌شد و کاشی‌ها
  // برای همیشه opacity:0 می‌ماندند (دقیقاً همان باگ «در موبایل دیده نمی‌شود»).
  await nextTick()

  // روی موبایل انیمیشن ورود را کلاً حذف می‌کنیم — محتوا همیشه دیده شود
  const isSmall = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(max-width: 640px)').matches
    : false
  if (isSmall || typeof IntersectionObserver === 'undefined' || !rootRef.value) {
    seen.value = true
    return
  }

  io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) { seen.value = true; io.disconnect() }
    },
    { threshold: 0.05, rootMargin: '0px 0px -40px 0px' }
  )
  io.observe(rootRef.value)

  // ⭐ تور ایمنی: اگر به هر دلیلی observer شلیک نشد، بعد از ۱.۲ ثانیه نمایش بده
  setTimeout(() => { seen.value = true }, 1200)
})

onBeforeUnmount(() => { if (io) io.disconnect() })
</script>

<style scoped>
.shw-root {
  position: relative;
  padding: 70px clamp(16px, 4vw, 60px) 76px;
  max-width: 1460px;
  margin: 0 auto;
}
.shw-aura {
  position: absolute; inset-inline: 8%; top: 40px; height: 320px;
  background: radial-gradient(60% 100% at 50% 0%, color-mix(in srgb, var(--nm-gold) 10%, transparent), transparent 70%);
  filter: blur(30px); pointer-events: none; z-index: 0;
}

/* ---------- هدر ---------- */
.shw-head {
  position: relative; z-index: 1;
  display: flex; align-items: flex-end; justify-content: space-between;
  gap: 18px; flex-wrap: wrap; margin-bottom: 28px;
}
.shw-eyebrow {
  display: inline-flex; align-items: center; gap: 9px;
  font-size: .75rem; letter-spacing: 3px; color: var(--nm-gold-ink);
}
.shw-eyebrow i { width: 26px; height: 1px; background: linear-gradient(90deg, transparent, var(--nm-gold)); }
.shw-title {
  margin: 10px 0 0; font-size: clamp(1.4rem, 2.8vw, 2.05rem);
  font-weight: 800; color: var(--nm-text); line-height: 1.35;
}
.shw-all {
  display: inline-flex; align-items: center; gap: 8px;
  padding: 10px 20px; border-radius: 999px; text-decoration: none;
  border: 1px solid var(--nm-line-gold); color: var(--nm-gold-light);
  font-size: .85rem; font-weight: 600; white-space: nowrap;
  background: color-mix(in srgb, var(--nm-gold) 6%, transparent);
  transition: background .3s ease, border-color .3s ease, transform .3s ease;
}
.shw-all:hover { background: var(--nm-gold-soft); border-color: var(--nm-gold-border-hover); transform: translateY(-2px); }

/* ---------- چیدمان بنتو ---------- */
.shw-grid {
  position: relative; z-index: 1;
  display: grid; grid-template-columns: repeat(4, 1fr);
  grid-auto-rows: 245px; grid-auto-flow: dense; gap: 16px;
}
.shw-grid.n1 .big { grid-column: span 4; grid-row: span 2; }
.shw-grid.n2 .shw-tile { grid-column: span 2; grid-row: span 2; }
.shw-grid.n3 .big,
.shw-grid.n4 .big,
.shw-grid.n5 .big { grid-column: span 2; grid-row: span 2; }
.shw-grid.n3 .shw-tile:nth-child(n+2) { grid-column: span 2; }
.shw-grid.n4 .shw-tile:nth-child(4) { grid-column: span 2; }

/* ---------- کاشی ---------- */
.shw-tile {
  position: relative; display: block; overflow: hidden;
  border-radius: 20px; text-decoration: none; color: inherit;
  background: var(--nm-bg-card); border: 1px solid var(--nm-line);
  opacity: 0; transform: translateY(22px);
  transition: opacity .7s cubic-bezier(.16,1,.3,1) var(--d),
              transform .7s cubic-bezier(.16,1,.3,1) var(--d),
              border-color .4s ease, box-shadow .4s ease;
}
.shw-tile.seen { opacity: 1; transform: translateY(0); }
.shw-tile:hover {
  border-color: var(--nm-line-gold-strong);
  box-shadow: 0 22px 50px -22px color-mix(in srgb, var(--nm-gold) 45%, transparent);
}
.tile-img {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: center 45%; transform: scale(1.02);
  transition: transform .9s cubic-bezier(.16,1,.3,1), filter .5s ease;
  filter: saturate(.92) brightness(.86);
}
.shw-tile:hover .tile-img { transform: scale(1.09); filter: saturate(1.05) brightness(1); }
.tile-fallback {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: 3.2rem; color: var(--nm-gold);
  background: radial-gradient(circle at 50% 40%, color-mix(in srgb, var(--nm-gold) 16%, transparent), transparent 65%);
}
.tile-scrim {
  position: absolute; inset: 0; pointer-events: none;
  background: var(--nm-tile-scrim);
}
.tile-shine {
  position: absolute; top: -60%; bottom: -60%; width: 45%;
  inset-inline-start: -60%; pointer-events: none;
  background: linear-gradient(100deg, transparent, rgba(255,255,255,.14), transparent);
  transform: skewX(-18deg); opacity: 0;
}
.shw-tile:hover .tile-shine { animation: shwSweep .9s ease forwards; }
html[data-theme='light'] .tile-shine { display: none; }
html[data-theme='light'] .shw-tile:hover { box-shadow: var(--nm-shadow-hover); }
@keyframes shwSweep {
  0% { opacity: 0; inset-inline-start: -60%; }
  25% { opacity: 1; }
  100% { opacity: 0; inset-inline-start: 120%; }
}
.tile-frame {
  position: absolute; inset: 10px; border-radius: 14px; pointer-events: none;
  border: 1px solid rgba(197,160,89,0); transition: border-color .45s ease;
}
.shw-tile:hover .tile-frame { border-color: var(--nm-line-gold); }
.tile-index {
  position: absolute; top: 16px; inset-inline-start: 18px;
  font-size: .74rem; letter-spacing: 2px; font-weight: 700; color: var(--nm-on-image-accent);
  padding: 3px 9px; border-radius: 999px;
  background: var(--nm-image-badge-bg); border: 1px solid var(--nm-image-badge-border);
  backdrop-filter: blur(4px);
}
.tile-body {
  position: absolute; inset-inline: 20px; bottom: 18px;
  display: flex; flex-direction: column; align-items: flex-start; gap: 7px;
}
.tile-name {
  font-size: 1.06rem; font-weight: 800; color: var(--nm-text); line-height: 1.4;
  text-shadow: var(--nm-tile-text-shadow); transition: color .35s ease;
}
.big .tile-name { font-size: clamp(1.25rem, 2.2vw, 1.7rem); }
.shw-tile:hover .tile-name { color: var(--nm-gold-light); }
.tile-rule {
  width: 26px; height: 2px; border-radius: 2px;
  background: linear-gradient(90deg, var(--nm-gold), transparent);
  transition: width .45s cubic-bezier(.16,1,.3,1);
}
.shw-tile:hover .tile-rule { width: 62px; }
.tile-desc {
  font-size: .8rem; color: var(--nm-text-dim); line-height: 1.8;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.tile-cta {
  display: inline-flex; align-items: center; gap: 7px;
  font-size: .8rem; font-weight: 600; color: var(--nm-gold-ink); opacity: .85;
}
@media (hover: hover) {
  .tile-cta {
    opacity: 0; transform: translateY(8px); max-height: 0;
    transition: opacity .4s ease, transform .4s ease, max-height .4s ease;
  }
  .shw-tile:hover .tile-cta { opacity: 1; transform: translateY(0); max-height: 30px; }
}

/* ---------- ریسپانسیو ---------- */
@media (max-width: 1024px) {
  .shw-grid { grid-template-columns: repeat(2, 1fr); grid-auto-rows: 215px; }
  .shw-grid.n1 .big { grid-column: span 2; }
  .shw-grid.n2 .shw-tile,
  .shw-grid.n3 .big, .shw-grid.n4 .big, .shw-grid.n5 .big { grid-column: span 2; grid-row: span 2; }
  .shw-grid.n3 .shw-tile:nth-child(n+2),
  .shw-grid.n4 .shw-tile:nth-child(4) { grid-column: span 2; }
}
@media (max-width: 640px) {
  .shw-root { padding: 46px 14px 54px; }
  .shw-grid { grid-template-columns: repeat(2, 1fr); grid-auto-rows: min(37vw, 210px); gap: 10px; }
  .shw-tile { border-radius: 16px; }
  .tile-frame { inset: 7px; border-radius: 11px; }
  .tile-index { top: 10px; inset-inline-start: 10px; font-size: .64rem; padding: 2px 7px; }
  .tile-body { inset-inline: 12px; bottom: 12px; gap: 5px; }
  .tile-name { font-size: .82rem; line-height: 1.35; }
  .shw-tile:not(.big) .tile-name {
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .big .tile-name { font-size: 1.15rem; }
  .tile-rule { width: 20px; }
  .shw-tile:not(.big) .tile-desc { display: none; }
  .tile-cta { font-size: .72rem; }
}
@media (prefers-reduced-motion: reduce) {
  .shw-tile { opacity: 1; transform: none; transition: none; }
  .tile-img, .tile-rule, .tile-cta, .shw-all { transition: none; }
  .shw-tile:hover .tile-shine { animation: none; }
}
</style>