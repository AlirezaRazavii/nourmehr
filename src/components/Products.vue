<template>
  <section class="products-page" id="products" ref="sectionRef">
    <div class="bg-effects">
      <div class="bg-orb bg-orb-1"></div>
      <div class="bg-orb bg-orb-2"></div>
      <div class="bg-orb bg-orb-3"></div>
      <div class="bg-grid"></div>
      <div class="bg-vignette"></div>
    </div>

    <div class="products-header" :class="{ visible: headerVisible }">
      <div class="header-badge">
        <span class="badge-dot"></span>
        <span>{{ $t('products_badge') }}</span>
        <span class="badge-dot"></span>
      </div>
      <h1>{{ $t('products_title') }}</h1>
      <p class="subtitle">
        <span class="subtitle-inner">{{ $t('products_subtitle') }}</span>
      </p>
    </div>

    <div class="search-bar" :class="{ visible: filterVisible }">
      <div class="search-input-wrap">
        <svg class="search-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
        </svg>
        <input v-model="searchQuery" type="text" :placeholder="$t('products_search_placeholder')" />
      </div>

      <div class="sort-select">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 6h18M6 12h12M10 18h4"/>
        </svg>
        <select v-model="sortBy">
          <option value="default">{{ $t('products_sort_default') }}</option>
          <option value="cheap">{{ $t('products_sort_cheap') }}</option>
          <option value="expensive">{{ $t('products_sort_expensive') }}</option>
          <option value="newest">{{ $t('products_sort_newest') }}</option>
        </select>
      </div>
    </div>

    <div class="products-layout">

      <Teleport to="body" :disabled="!isMobile">
        <transition name="fade">
          <div v-if="isMobile && mobileFilterOpen" class="filter-overlay-global" @click="mobileFilterOpen = false"></div>
        </transition>

        <aside class="filter-drawer" :class="{ open: mobileFilterOpen, 'is-mobile': isMobile }">
          <div class="sidebar-head">
            <span class="sidebar-title">{{ $t('products_advanced_search') }}</span>
            <span class="sidebar-diamond">◆</span>
            <button class="sidebar-close" @click="mobileFilterOpen = false" :aria-label="$t('products_close')">✕</button>
          </div>

          <div class="filter-group">
            <div class="filter-group-head"><span>{{ $t('products_categories') }}</span></div>
            <!-- همه محصولات -->
            <button
              :class="['cat-pill', { active: selectedCategory === 'all' }]"
              @click="selectCategory('all')"
            >
              <span class="cat-icon">◦</span>
              <span class="cat-label">{{ $t('products_all_categories') }}</span>
              <span class="cat-count">{{ getCount('all') }}</span>
            </button>
            <!-- درخت دسته‌بندی: والد + زیرمجموعه‌ها، همیشه باز -->
            <button
              v-for="cat in displayCategories"
              :key="cat.path"
              :class="['cat-pill', { active: selectedCategory === cat.value, 'is-child': cat.depth > 0 }]"
              :style="{ '--depth': cat.depth }"
              @click="selectCategory(cat.value)"
            >
              <span class="cat-icon">{{ cat.depth > 0 ? '◦' : cat.icon }}</span>
              <span class="cat-label">{{ cat.label }}</span>
              <span class="cat-count">{{ getCount(cat.value) }}</span>
            </button>
          </div>

          <div class="filter-divider"><span>◆</span></div>

          <div class="filter-group">
            <label class="stock-toggle">
              <span class="stock-label">{{ $t('products_only_in_stock') }}</span>
              <span class="switch">
                <input type="checkbox" v-model="onlyInStock" />
                <span class="slider"></span>
              </span>
            </label>
          </div>

          <button class="reset-btn" @click="resetFilters">{{ $t('products_clear_filters') }}</button>
        </aside>
      </Teleport>

      <div class="products-area">
        <div class="results-bar">
          <span class="results-count">{{ formatNumber(filteredProducts.length) }} {{ $t('products_found') }}</span>
          <button class="mobile-filter-toggle" @click="mobileFilterOpen = true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
            {{ $t('products_filters') }}
          </button>
        </div>

        <div v-if="isLoading" class="products-grid-inner">
          <div v-for="n in 8" :key="n" class="product-card skeleton-card">
            <div class="card-inner">
              <div class="card-image-wrapper"><div class="skeleton-image skeleton-pulse"></div></div>
              <div class="card-content">
                <div class="skeleton-line skeleton-pulse" style="width:70%;height:16px;margin-bottom:8px"></div>
                <div class="skeleton-line skeleton-pulse" style="width:90%;height:11px"></div>
              </div>
            </div>
          </div>
        </div>

        <div v-else class="products-grid-inner">
          <article
            v-for="(product, i) in paginatedProducts"
            :key="product._id || product.id"
            class="product-card"
            :style="{ '--delay': `${i * 0.05}s` }"
          >
            <div class="card-inner">
              <div class="card-image-wrapper">
                <img
                  class="card-image"
                  :src="getProductImage(product)"
                  :alt="getLocalizedText(product.name)"
                  loading="lazy"
                />
                <button
                  class="wishlist-heart"
                  :class="{ active: wishlist.isInWishlist(product._id || product.id) }"
                  @click.stop.prevent="toggleWishlist(product._id || product.id)"
                  :aria-label="$t('wishlist_toggle')"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" :fill="wishlist.isInWishlist(product._id || product.id) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                  </svg>
                </button>
                <div v-if="product.discountPercent" class="discount-tag">{{ formatNumber(product.discountPercent) }}%</div>
                <div class="card-badge">
                  <span class="badge-icon">{{ getCategoryIcon(product.category?.slug || product.category) }}</span>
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

        <div v-if="totalPages > 1" class="products-pagination">
          <button @click="changePage(currentPage - 1)" :disabled="currentPage === 1">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <span v-for="p in totalPages" :key="p" @click="changePage(p)" :class="{ active: p === currentPage }">{{ p }}</span>
          <button @click="changePage(currentPage + 1)" :disabled="currentPage === totalPages">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 6l6 6-6 6"/></svg>
          </button>
        </div>

        <transition name="fade">
          <div v-if="!isLoading && filteredProducts.length === 0" class="empty-state">
            <div class="empty-icon">✧</div>
            <p>{{ $t('products_no_products_found') }}</p>
            <button class="reset-btn inline" @click="resetFilters">{{ $t('products_clear_filters') }}</button>
          </div>
        </transition>
      </div>
    </div>

    <div class="section-bottom-fade"></div>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useProductStore } from '../stores/products'
import { useWishlist } from '../stores/wishlist'
import { useAuth } from '../stores/auth'
import { getImageUrl } from '../utils/imageUrl'
import { getProductPriceInfo } from '../utils/productPrice'

const { t, locale } = useI18n()
const productStore = useProductStore()
const wishlist = useWishlist()
const auth = useAuth()
const router = useRouter()
const route = useRoute()

const getPriceInfo = (p) => getProductPriceInfo(p)

/* ───────── i18n helpers ───────── */
const getLocalizedText = (value) => {
  if (!value) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'object') return value[locale.value] || value.fa || ''
  return ''
}

const formatNumber = (n) =>
  Number(n || 0).toLocaleString(locale.value === 'fa' ? 'fa-IR' : 'en-US')

/* ───────── wishlist ───────── */
const toggleWishlist = async (productId) => {
  if (!auth.isAuthenticated) {
    router.push({ name: 'Login', params: { lang: locale.value }, query: { redirect: route.fullPath } })
    return
  }
  await wishlist.toggle(productId)
}

/* ───────── categories ───────── */
const categories = computed(() => [
  { value: 'all', label: t('products_all_categories'), icon: '◦' },
  ...productStore.categories.map(c => ({
    value: c.slug,
    label: getLocalizedText(c.name),
    icon: c.icon || '◆',
  })),
])

/* ───────── درخت دسته‌بندی: والد → زیرمجموعه ───────── */
const parentIdOf = (p) =>
  String(typeof p === 'string' ? p : p?._id || p?.id || '')

const categoryTree = computed(() => {
  const cats = productStore.categories
  if (!cats.length) return []

  const idOf = (c) => String(c._id || c.id || '')
  const knownIds = new Set(cats.map(idOf))

  // ریشه‌ها: دسته‌های بدون والد + دسته‌های یتیم (والدشان حذف یا غیرفعال شده)
  const roots = cats
    .filter(c => !(c.parents || []).some(p => knownIds.has(parentIdOf(p))))
    .map(c => ({ cat: c, children: [] }))

  // اتصال بازگشتی فرزندها (چند والد و چند سطح پشتیبانی می‌شود)
  const attach = (node) => {
    node.children = cats
      .filter(c => (c.parents || []).some(p => parentIdOf(p) === idOf(node.cat)))
      .map(c => ({ cat: c, children: [] }))
    node.children.forEach(attach)
  }
  roots.forEach(attach)

  return roots
})

/* لیست تختِ نمایش با عمق — رندر همیشه‌بازِ درخت با یک v-for */
const displayCategories = computed(() => {
  const out = []
  const walk = (nodes, depth, parentPath) => {
    for (const n of nodes) {
      const path = `${parentPath}/${n.cat.slug}`
      out.push({
        path,
        value: n.cat.slug,
        label: getLocalizedText(n.cat.name),
        icon: n.cat.icon || '◆',
        depth,
      })
      if (n.children.length) walk(n.children, depth + 1, path)
    }
  }
  walk(categoryTree.value, 0, '')
  return out
})

const products = computed(() => productStore.products)
const isLoading = computed(() => productStore.isLoading)

/* ───────── filters state ───────── */
const selectedCategory = ref('all')
const searchQuery = ref('')
const onlyInStock = ref(false)
const sortBy = ref('default')
const mobileFilterOpen = ref(false)
const isMobile = ref(false)

const currentPage = ref(1)
const perPage = 20

/* هم‌گام‌سازی با کوئری آدرس (category و search از نوبار می‌آیند) */
watch(
  () => route.query.category,
  (v) => { selectedCategory.value = v || 'all' },
  { immediate: true }
)

watch(
  () => route.query.search,
  (v) => {
    const q = typeof v === 'string' ? v : ''
    if (q !== searchQuery.value) searchQuery.value = q
  },
  { immediate: true }
)

/* اگر دسته‌ی URL نامعتبر بود، بعد از رسیدن دسته‌ها به «همه محصولات» برگرد */
watch(
  () => productStore.categories,
  (cats) => {
    if (!cats || !cats.length) return
    const slug = typeof route.query.category === 'string' ? route.query.category : ''
    if (slug && !cats.some(c => c.slug === slug)) {
      selectedCategory.value = 'all'
      const query = { ...route.query }
      delete query.category
      router.replace({ name: 'Products', params: { lang: locale.value }, query }).catch(() => {})
    }
  },
  { immediate: true }
)

/** بروزرسانی آدرس هنگام تایپ در سرچ داخلی صفحه (بدون افزودن به history) */
let urlSyncTimer = null
watch(searchQuery, (q) => {
  clearTimeout(urlSyncTimer)
  urlSyncTimer = setTimeout(() => {
    const term = q.trim()
    const current = typeof route.query.search === 'string' ? route.query.search : ''
    if (term === current) return

    const query = { ...route.query }
    if (term) query.search = term
    else delete query.search

    router.replace({ name: 'Products', params: { lang: locale.value }, query }).catch(() => {})
  }, 400)
})

/* ───────── responsive ───────── */
const updateIsMobile = () => {
  isMobile.value = window.innerWidth <= 860
  if (!isMobile.value) mobileFilterOpen.value = false
}

/* ───────── reveal animation ───────── */
const headerVisible = ref(false)
const filterVisible = ref(false)
const sectionRef = ref(null)

/* ───────── product helpers ───────── */
const catSlugOf = (p) =>
  p.category?.slug ||
  (typeof p.category === 'string' ? p.category.toLowerCase().replace(/\s+/g, '-') : null)

/* کمترین قیمت نهایی برای مرتب‌سازی — سایزها هم لحاظ می‌شوند؛ بدون قیمت = ته لیست */
const minPriceOf = (p) => {
  const v = Number(getPriceInfo(p)?.minPrice)
  return Number.isFinite(v) && v > 0 ? v : Number.POSITIVE_INFINITY
}

const isInStock = (p) => {
  if (typeof p.inStock === 'boolean') return p.inStock
  if (typeof p.stock === 'number') return p.stock > 0
  if (typeof p.countInStock === 'number') return p.countInStock > 0
  return true
}

const getAllSubCategorySlugs = (categorySlug, categoriesList) => {
  if (categorySlug === 'all') return []

  const targetCat = categoriesList.find(c => c.slug === categorySlug || c.value === categorySlug)
  if (!targetCat) return [categorySlug]

  const targetId = targetCat._id || targetCat.id
  let slugs = [targetCat.slug || targetCat.value]

  const children = categoriesList.filter(c =>
    Array.isArray(c.parents) &&
    c.parents.some(p => (typeof p === 'string' ? p : p?._id || p?.id) === targetId)
  )

  for (const child of children) {
    const childSlug = child.slug || child.value
    if (!slugs.includes(childSlug)) {
      slugs = [...slugs, ...getAllSubCategorySlugs(childSlug, categoriesList)]
    }
  }

  return [...new Set(slugs)]
}

/* ───────── filtering ───────── */
const filteredProducts = computed(() => {
  let list = [...products.value]

  if (selectedCategory.value !== 'all') {
    const validSlugs = getAllSubCategorySlugs(selectedCategory.value, productStore.categories)
    list = list.filter(p => validSlugs.includes(catSlugOf(p)))
  }

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.trim().toLowerCase()
    list = list.filter(p =>
      (getLocalizedText(p.name) || '').toLowerCase().includes(q) ||
      (getLocalizedText(p.shortDesc) || '').toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q)
    )
  }

  if (onlyInStock.value) list = list.filter(isInStock)

  if (sortBy.value === 'cheap') list.sort((a, b) => minPriceOf(a) - minPriceOf(b))
  else if (sortBy.value === 'expensive') list.sort((a, b) => minPriceOf(b) - minPriceOf(a))
  else if (sortBy.value === 'newest') list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))

  return list
})

const paginatedProducts = computed(() => {
  const start = (currentPage.value - 1) * perPage
  return filteredProducts.value.slice(start, start + perPage)
})

const totalPages = computed(() => Math.ceil(filteredProducts.value.length / perPage))

const changePage = (page) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  const grid = document.querySelector('.products-grid-inner')
  if (grid) window.scrollTo({ top: grid.offsetTop - 100, behavior: 'smooth' })
}

watch([searchQuery, selectedCategory, onlyInStock, sortBy], () => {
  currentPage.value = 1
})

/* ───────── UI helpers ───────── */
/* شمارنده‌ی هر دسته = خودش + همه‌ی زیرمجموعه‌هایش — هماهنگ با منطق فیلتر */
const categoryCounts = computed(() => {
  const counts = {}
  for (const c of productStore.categories) {
    if (!c.slug) continue
    const slugs = getAllSubCategorySlugs(c.slug, productStore.categories)
    counts[c.slug] = products.value.filter(p => slugs.includes(catSlugOf(p))).length
  }
  return counts
})

const getCount = (catValue) => {
  if (catValue === 'all') return products.value.length
  return categoryCounts.value[catValue] ?? 0
}

/* انتخاب دسته + هم‌گام‌سازی URL (مثل سرچ) */
const selectCategory = (value) => {
  if (selectedCategory.value === value) return
  selectedCategory.value = value
  const query = { ...route.query }
  if (value === 'all') delete query.category
  else query.category = value
  router.replace({ name: 'Products', params: { lang: locale.value }, query }).catch(() => {})
}

const getCategoryIcon = (catSlugOrString) => {
  let slug = catSlugOrString
  if (typeof catSlugOrString === 'object' && catSlugOrString?.slug) slug = catSlugOrString.slug
  else if (typeof catSlugOrString === 'string') slug = catSlugOrString.toLowerCase().replace(/\s+/g, '-')
  const found = categories.value.find(c => c.value === slug)
  return found ? found.icon : '◦'
}

const resetFilters = () => {
  selectedCategory.value = 'all'
  searchQuery.value = ''
  onlyInStock.value = false
  sortBy.value = 'default'
  currentPage.value = 1

  const query = { ...route.query }
  delete query.search
  delete query.category
  router.replace({ name: 'Products', params: { lang: locale.value }, query }).catch(() => {})
}

const getProductImage = (product) => getImageUrl(product.mainImage || product.image)

watch(mobileFilterOpen, (open) => {
  document.body.style.overflow = (open && isMobile.value) ? 'hidden' : ''
})

/* ───────── lifecycle ───────── */
onMounted(async () => {
  updateIsMobile()
  window.addEventListener('resize', updateIsMobile)

  await Promise.all([
    productStore.fetchProducts({ limit: 200 }),
    productStore.categories.length ? Promise.resolve() : productStore.fetchCategories(),
  ])

  setTimeout(() => { headerVisible.value = true }, 200)
  setTimeout(() => { filterVisible.value = true }, 450)
})

onUnmounted(() => {
  clearTimeout(urlSyncTimer)
  document.body.style.overflow = ''
  window.removeEventListener('resize', updateIsMobile)
})
</script>


<style scoped>
.products-page *, .products-page *::before, .products-page *::after { box-sizing: border-box; }

.products-page {
  min-height: 100vh;
  padding: clamp(40px, 6vw, 80px) clamp(12px, 4vw, 48px) clamp(60px, 8vw, 100px);
  background: var(--nm-bg-section);
  color: var(--nm-text);
  position: relative;
  overflow-x: hidden;
  font-family: 'Vazirmatn', 'Inter', system-ui, sans-serif;
}

.bg-effects { position: absolute; inset: 0; pointer-events: none; z-index: 0; }
.bg-orb { position: absolute; border-radius: 50%; opacity: 0.15; }
.bg-orb-1 { width: 600px; height: 600px; background: radial-gradient(circle, color-mix(in srgb, var(--nm-gold) 40%, transparent), transparent 70%); top: -10%; right: -5%; }
.bg-orb-2 { width: 500px; height: 500px; background: radial-gradient(circle, color-mix(in srgb, var(--nm-blue) 20%, transparent), transparent 70%); bottom: 10%; left: -8%; }
.bg-orb-3 { width: 400px; height: 400px; background: radial-gradient(circle, rgba(168,85,247,0.15), transparent 70%); top: 50%; left: 40%; }
.bg-grid { position: absolute; inset: 0; background-image: linear-gradient(var(--nm-grid-line) 1px, transparent 1px), linear-gradient(90deg, var(--nm-grid-line) 1px, transparent 1px); background-size: 80px 80px; mask-image: radial-gradient(ellipse at center, black 30%, transparent 70%); }
.bg-vignette { position: absolute; inset: 0; background: radial-gradient(ellipse at center, transparent 40%, var(--nm-bg-section) 100%); }

.products-header { text-align: center; margin-bottom: clamp(20px, 3vw, 32px); position: relative; z-index: 2; }
.products-header.visible .header-badge, .products-header.visible .subtitle-inner { opacity: 1; transform: translateY(0); }
.header-badge { display: inline-flex; align-items: center; gap: 10px; padding: 8px 22px; border-radius: 999px; background: var(--nm-gold-soft); border: 1px solid var(--nm-line-gold-soft); font-size: clamp(0.6rem,1.5vw,0.7rem); letter-spacing: 4px; color: var(--nm-gold-ink); text-transform: uppercase; margin-bottom: clamp(16px,2.5vw,24px); opacity: 0; transform: translateY(-20px); transition: all 0.8s cubic-bezier(0.16,1,0.3,1); transition-delay: 0.1s; }
.badge-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--nm-gold); animation: dotPulse 2s ease-in-out infinite; }
@keyframes dotPulse { 0%,100% { opacity: 0.4; transform: scale(1); } 50% { opacity: 1; transform: scale(1.5); } }
.products-header h1 { font-size: clamp(1.7rem, 4vw, 3rem); font-weight: 800; line-height: 1.15; margin: 0; background: linear-gradient(135deg, var(--nm-text) 30%, var(--nm-gold) 70%, var(--nm-text) 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; color: var(--nm-gold); }
.subtitle { margin-top: 14px; overflow: hidden; }
.subtitle-inner { display: inline-block; max-width: 600px; font-size: clamp(0.82rem,2vw,0.95rem); color: var(--nm-text-dim); line-height: 1.8; opacity: 0; transform: translateY(20px); transition: all 0.8s cubic-bezier(0.16,1,0.3,1); transition-delay: 0.5s; }

.search-bar { position: relative; z-index: 2; max-width: 1400px; margin: 0 auto clamp(20px,3vw,28px); display: flex; gap: 12px; align-items: center; background: var(--nm-bg-subtle); border: 1px solid var(--nm-line); border-radius: 16px; padding: 8px; backdrop-filter: blur(20px); opacity: 0; transform: translateY(20px); transition: all 0.8s cubic-bezier(0.16,1,0.3,1); }
.search-bar.visible { opacity: 1; transform: translateY(0); }
.search-input-wrap { flex: 1; display: flex; align-items: center; gap: 10px; padding: 0 14px; min-width: 0; }
.search-ico { color: var(--nm-text-faint); flex-shrink: 0; }
.search-input-wrap input { flex: 1; min-width: 0; background: transparent; border: none; outline: none; color: var(--nm-text); font-size: 0.9rem; font-family: inherit; padding: 10px 0; }
.search-input-wrap input::placeholder { color: var(--nm-text-faint); }
.sort-select { display: flex; align-items: center; gap: 8px; padding: 0 14px; flex-shrink: 0; border-inline-end: 1px solid var(--nm-line); color: var(--nm-text-dim); }
.sort-select select { background: transparent; border: none; outline: none; color: var(--nm-text); font-family: inherit; font-size: 0.85rem; padding: 10px 4px; cursor: pointer; }
.sort-select select option { background: var(--nm-popover-bg); color: var(--nm-text); }

.products-layout { position: relative; z-index: 1; max-width: 1400px; margin: 0 auto; display: grid; grid-template-columns: 260px minmax(0, 1fr); gap: clamp(16px, 2vw, 28px); align-items: start; }
.products-area { min-width: 0; grid-column: 2; }

.filter-drawer {
  grid-column: 1; position: sticky; top: 100px; align-self: start;
  background: var(--nm-bg-card-gradient);
  border: 1px solid var(--nm-line-soft); border-radius: 18px; padding: 18px;
  backdrop-filter: blur(20px); display: flex; flex-direction: column; gap: 16px;
  max-height: calc(100vh - 120px); overflow-y: auto;
}
.filter-drawer .sidebar-close { display: none; }
.sidebar-head { display: flex; align-items: center; gap: 8px; justify-content: center; padding-bottom: 6px; }
.sidebar-title { font-weight: 700; font-size: 0.95rem; }
.sidebar-diamond { color: var(--nm-gold); font-size: 0.6rem; animation: spin 7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.filter-group { display: flex; flex-direction: column; gap: 8px; }
.filter-group-head { font-size: 0.85rem; font-weight: 600; color: var(--nm-text); margin-bottom: 2px; }
.cat-pill { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 10px 14px; border-radius: 10px; background: var(--nm-bg-input); border: 1px solid var(--nm-line-soft); color: var(--nm-text-dim); font-family: inherit; font-size: 0.82rem; cursor: pointer; transition: all 0.3s ease; text-align: start; }
.cat-pill:hover { background: var(--nm-bg-hover); color: var(--nm-text); }
.cat-pill.active { background: var(--nm-bg-active); border-color: var(--nm-line-gold); color: var(--nm-gold-light); }
.cat-count { font-size: 0.68rem; padding: 1px 7px; border-radius: 999px; background: var(--nm-bg-hover); flex-shrink: 0; }
.cat-pill.active .cat-count { background: color-mix(in srgb, var(--nm-gold) 30%, transparent); }
/* درخت دسته‌بندی: آیکون + لیبل + تورفتگی فرزندها (سازگار با RTL/LTR) */
.cat-pill .cat-icon { flex-shrink: 0; width: 16px; text-align: center; font-size: 0.75rem; color: var(--nm-gold); }
.cat-pill .cat-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cat-pill.is-child { margin-inline-start: calc(var(--depth, 1) * 16px); width: calc(100% - var(--depth, 1) * 16px); background: var(--nm-bg-subtle); border-style: dashed; }
.cat-pill.is-child .cat-icon { color: var(--nm-gold); color: color-mix(in srgb, var(--nm-gold) 55%, transparent); }
.cat-pill.is-child .cat-label { font-size: 0.78rem; }
.cat-pill.is-child.active { border-style: solid; }
.cat-pill.is-child.active .cat-label { color: var(--nm-gold-light); }
.filter-divider { display: flex; align-items: center; justify-content: center; }
.filter-divider span { color: var(--nm-gold); color: color-mix(in srgb, var(--nm-gold) 50%, transparent); font-size: 0.55rem; padding: 0 10px; }
.filter-divider::before, .filter-divider::after { content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, transparent, var(--nm-line), transparent); }
.stock-toggle { display: flex; align-items: center; justify-content: space-between; cursor: pointer; }
.stock-label { font-size: 0.82rem; color: var(--nm-text); }
.switch { position: relative; width: 42px; height: 22px; flex-shrink: 0; }
.switch input { opacity: 0; width: 0; height: 0; }
.slider { position: absolute; inset: 0; background: var(--nm-switch-bg); border-radius: 999px; transition: 0.3s; }
.slider::before { content: ''; position: absolute; width: 16px; height: 16px; right: 3px; top: 3px; background: #fff; border-radius: 50%; transition: 0.3s; }
.switch input:checked + .slider { background: var(--nm-teal); }
.switch input:checked + .slider::before { transform: translateX(-20px); }

.results-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; gap: 12px; }
.results-count { font-size: 0.85rem; color: var(--nm-text-dim); }
.mobile-filter-toggle { display: none; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 10px; background: var(--nm-gold-soft); border: 1px solid var(--nm-line-gold); color: var(--nm-gold-light); font-family: inherit; font-size: 0.8rem; cursor: pointer; flex-shrink: 0; }

.products-grid-inner { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: clamp(14px, 1.6vw, 22px); }

.product-card { position: relative; border-radius: 16px; opacity: 0; transform: translateY(30px); animation: cardReveal 0.6s cubic-bezier(0.16,1,0.3,1) forwards; animation-delay: var(--delay); }
@keyframes cardReveal { to { opacity: 1; transform: translateY(0); } }

.card-inner { position: relative; z-index: 1; border-radius: 16px; background: var(--nm-bg-card-gradient); border: 1px solid var(--nm-line-soft); overflow: hidden; display: flex; flex-direction: column; height: 100%; transition: transform 0.3s ease, border-color 0.3s, box-shadow 0.3s; }

@media (hover: hover) {
  .product-card:hover .card-inner { transform: translateY(-4px); border-color: var(--nm-line-gold-soft); box-shadow: var(--nm-card-hover-shadow); }
  .product-card:hover .card-image { transform: scale(1.05); }
  .product-card:hover .title-underline { width: 34px; }
}

/* رسانه‌ی تصویر: نسبت ۱:۱ حفظ می‌شود ولی عکس کامل و بدون بریدگی نمایش داده می‌شود (contain) */
.card-image-wrapper {
  position: relative;
  overflow: hidden;
  aspect-ratio: 1/1;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 14px;
  background: radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--nm-gold) 6%, transparent), transparent 65%);
}
.card-image {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 12px 26px var(--nm-image-shadow-color));
  transition: transform 0.5s ease;
}

.discount-tag { position: absolute; top: 10px; left: 10px; z-index: 3; padding: 4px 9px; border-radius: 9px; background: var(--nm-discount-bg); color: var(--nm-badge-red-text); font-size: 0.7rem; font-weight: 800; box-shadow: var(--nm-discount-shadow); }
.wishlist-heart {
  position: absolute; top: 10px; right: 10px; z-index: 4;
  width: 36px !important; height: 36px !important; border-radius: 50% !important;
  padding: 0 !important;
  background: var(--nm-image-badge-bg) !important; border: 1px solid var(--nm-image-badge-border) !important;
  color: var(--nm-on-image-text) !important; display: flex; align-items: center; justify-content: center;
  cursor: pointer; transition: all 0.25s ease;
}
.wishlist-heart:hover { background: var(--nm-danger-soft) !important; color: var(--nm-danger) !important; border-color: color-mix(in srgb, var(--nm-danger) 40%, transparent) !important; transform: scale(1.1); filter: none !important; }
.wishlist-heart.active { color: var(--nm-danger) !important; background: var(--nm-danger-soft) !important; border-color: color-mix(in srgb, var(--nm-danger) 50%, transparent) !important; }
.wishlist-heart svg { display: block; }.card-badge { position: absolute; bottom: 10px; right: 10px; z-index: 3; display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 9px; background: var(--nm-image-badge-bg); border: 1px solid var(--nm-image-badge-border); font-size: 0.62rem; color: var(--nm-on-image-accent); font-weight: 500; max-width: calc(100% - 20px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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
.view-arrow { width: 18px; height: 18px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--nm-on-image-text) 18%, transparent); transition: transform 0.35s; }
.view-btn:hover .view-arrow { transform: translateX(-3px); }

.products-pagination { display: flex; justify-content: center; align-items: center; gap: 8px; margin-top: 50px; flex-wrap: wrap; }
.products-pagination button, .products-pagination span { min-width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; border-radius: 10px; border: 1px solid var(--nm-line); background: var(--nm-bg-input-solid); color: var(--nm-text); cursor: pointer; font-size: 0.9rem; font-weight: 600; transition: all 0.2s; padding: 0 10px; }
.products-pagination span.active { background: var(--nm-gold-gradient); color: var(--nm-text-on-gold); border-color: transparent; }
.products-pagination button:disabled { opacity: 0.4; cursor: not-allowed; }

.empty-state { text-align: center; padding: 60px 20px; }
.empty-icon { font-size: 3rem; color: var(--nm-gold-soft); color: color-mix(in srgb, var(--nm-gold) 30%, transparent); margin-bottom: 12px; animation: emptyPulse 2s ease-in-out infinite; }
@keyframes emptyPulse { 0%,100% { transform: scale(1); opacity: 0.3; } 50% { transform: scale(1.1); opacity: 0.6; } }
.empty-state p { color: var(--nm-text-faint); }
.reset-btn { background: var(--nm-bg-input); border: 1px solid var(--nm-line); color: var(--nm-text-dim); padding: 10px; border-radius: 10px; font-family: inherit; font-size: 0.8rem; cursor: pointer; transition: all 0.25s; width: 100%; }
.reset-btn:hover { background: var(--nm-bg-hover); color: var(--nm-text); }
.reset-btn.inline { margin-top: 16px; display: inline-block; width: auto; padding: 10px 20px; }

.section-bottom-fade { position: absolute; bottom: 0; left: 0; right: 0; height: 120px; background: linear-gradient(to bottom, transparent, var(--nm-bg-section)); pointer-events: none; z-index: 1; }

.fade-enter-active, .fade-leave-active { transition: all 0.3s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

@media (max-width: 1100px) {
  .products-layout { grid-template-columns: 230px minmax(0, 1fr); }
  .products-grid-inner { grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }
}

@media (max-width: 860px) {
  .products-layout { display: block; }
  .products-area { width: 100%; grid-column: auto; }
  .mobile-filter-toggle { display: inline-flex; }

  .filter-drawer.is-mobile {
    grid-column: auto !important;
    position: fixed !important;
    top: 0 !important;
    right: 0 !important;
    bottom: 0 !important;
    left: auto !important;
    width: 300px !important;
    max-width: 85vw !important;
    height: 100vh !important;
    max-height: 100vh !important;
    border-radius: 0 !important;
    z-index: 100000 !important;
    transform: translateX(100%) !important;
    transition: transform 0.4s cubic-bezier(0.4,0,0.2,1) !important;
    background: var(--nm-drawer-bg) !important;
  }
  .filter-drawer.is-mobile.open { transform: translateX(0) !important; }
  .filter-drawer.is-mobile .sidebar-close {
    display: block !important;
    margin-right: auto !important;
    background: transparent !important;
    color: var(--nm-text-dim) !important;
    border: none !important;
    padding: 4px !important;
    cursor: pointer !important;
    font-size: 1.2rem !important;
  }
  .filter-drawer.is-mobile .cat-pill { width: calc(100% - var(--depth, 0) * 16px) !important; }
  .filter-drawer.is-mobile .apply-btn,
  .filter-drawer.is-mobile .reset-btn { width: 100% !important; }
}


@media (max-width: 768px) {
  .search-bar { flex-direction: column; align-items: stretch; gap: 8px; }
  .sort-select { border-right: none; border-top: 1px solid var(--nm-line); padding: 6px 14px 0; justify-content: space-between; }
  .products-grid-inner { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .products-pagination button, .products-pagination span { min-width: 32px; height: 32px; font-size: 0.8rem; }
  
  .card-footer {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
  
  /* ۲: باکس قیمت تمام عرض */
  .card-price-box {
    width: 100%;
  }
  
  /* ۳: دکمه مشاهده تمام عرض */
  .view-btn {
    justify-content: center;
    width: 100%;
  }
  
  /* ۴: کاهش فونت عنوان */
  .product-title {
    font-size: 0.82rem;
  }
  
  /* ۵: کاهش فونت توضیحات */
  .short-desc {
    font-size: 0.7rem;
  }
  
  /* ۶: کاهش فونت قیمت */
  .price-amount {
    font-size: 0.85rem;
  }
}

@media (max-width: 480px) {
  .products-header h1 { font-size: 1.5rem; }
  .products-grid-inner { gap: 10px; }
  .card-content { padding: 9px 10px 11px; gap: 6px; }
  .view-btn { justify-content: center; width: 100%; }
}

@media (max-width: 860px) {
  .bg-orb { display: none !important; }
  .bg-grid { display: none !important; }

  .search-bar {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: var(--nm-bg-elevated) !important;
  }
  .card-badge {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: var(--nm-image-badge-bg) !important;
  }
  .filter-drawer.is-mobile {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
}

@media (hover: none) and (pointer: coarse) {
  .product-card {
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
  }
  .badge-dot,
  .sidebar-diamond,
  .empty-icon {
    animation: none !important;
  }
}
</style>