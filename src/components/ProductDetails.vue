<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { useCart } from '../stores/cart'
import { useProductStore } from '../stores/products'
import { useAuth } from '../stores/auth'
import { useWishlist } from '../stores/wishlist'

import { getProductImages, getImageUrl } from '../utils/imageUrl'
import { getProductPriceInfo, getProductDiscountPercent } from '../utils/productPrice'
import { resolveWithSize, resolveUnitPrice } from '../utils/pricing'
import CampaignOfferNotice from './CampaignOfferNotice.vue'
import api from '../services/api'
import { setProductSeo, resetSeoMeta } from '../utils/seoMeta'
import { trackGooglePageView, trackGoogleViewItem } from '../utils/analytics'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const { addToCart } = useCart()
const productStore = useProductStore()
const authStore = useAuth()
const wishlist = useWishlist()
const { isAuthenticated } = storeToRefs(authStore)

// تغییر وضعیت علاقه‌مندی محصول جاری
const toggleWishlist = async () => {
  if (!isAuthenticated.value) {
    redirectToLogin()
    return
  }
  if (!product.value?._id) return
  await wishlist.toggle(product.value._id)
}

const activeImage = ref(0)
const selectedColor = ref(null)
const selectedSize = ref('')
const quantity = ref(1)
const isZoomed = ref(false)
const isLoading = ref(true)
const activeTab = ref('details')
const addedToCart = ref(false)
const addError = ref('')

const reviews = ref([])
const isLoadingReviews = ref(true)
const reviewForm = ref({ rating: 5, comment: '' })
const isSubmittingReview = ref(false)
const reviewSubmitMsg = ref('')

const formatPrice = (n) =>
  Number(n || 0).toLocaleString(locale.value === 'fa' ? 'fa-IR' : 'en-US')

// اطلاعات قیمت کارت‌های محصولات مرتبط (مثل کارت صفحه محصولات)
const getPriceInfo = (p) => getProductPriceInfo(p)
const badgePercent = (p) => getProductDiscountPercent(p)

const getLocalizedText = (value) => {
  if (!value) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'object') return value[locale.value] || value.fa || ''
  return ''
}

// تابع متمرکز برای هدایت به صفحه لاگین با حفظ زبان و مسیر بازگشت
const redirectToLogin = () => {
  router.push({
    name: 'Login',
    params: { lang: locale.value },
    query: { redirect: route.fullPath }
  })
}

const allProducts = computed(() => productStore.products)

const categoryPath = computed(() => {
  const p = product.value
  if (!p || !p.category) return []
  
  const allCats = productStore.categories || []
  let catId = typeof p.category === 'object' ? p.category._id || p.category.id || p.category.slug : p.category
  
  const path = []
  
  for (let i = 0; i < 4; i++) {
    const cat = allCats.find(c => c._id === catId || c.id === catId || c.slug === catId)
    if (!cat) {
      if (i === 0 && typeof p.category === 'object' && p.category.name) {
        path.unshift(p.category)
      }
      break
    }
    path.unshift(cat)
    if (cat.parents && cat.parents.length > 0) {
      catId = cat.parents[0] // نمایش اولین والد در مسیر
    } else {
      break
    }
  }
  return path
})

const product = computed(() =>
  productStore.currentProduct ||
  allProducts.value.find((p) => p._id === route.params.id || p.slug === route.params.id) ||
  null
)


/* نوت سفارشی محصول */
const productNotice = computed(() => {
  const n = product.value?.productNotice
  if (!n?.enabled) return null
  const msg = n.message?.[locale.value] || n.message?.fa || n.message?.en
  if (!msg?.trim()) return null
  return { type: n.type || 'info', message: msg }
})

const inStock = computed(() => (product.value?.stock ?? 0) > 0)
const maxQty = computed(() => product.value?.stock || 10)

// ⭐ سایزهایی که هدف کمپین فعال‌اند (برای نشان ⚡ روی چیپ)
const campaignSizeSet = computed(() => {
  const set = new Set()
  for (const s of product.value?.campaignOffers?.sizes || []) {
    if (s.name?.fa) set.add(s.name.fa)
    if (s.name?.en) set.add(s.name.en)
  }
  return set
})

const sizeList = computed(() =>
  (product.value?.sizes || []).map((s) => {
    const r = resolveWithSize(product.value, s)
    const faName = typeof s.name === 'string' ? s.name : s.name?.fa
    const enName = typeof s.name === 'string' ? s.name : s.name?.en
    return {
      name: typeof s.name === 'string' ? s.name : getLocalizedText(s.name),
      price: s.price || 0,
      discountPercent: s.discountPercent || 0,
      originalPrice: r.original,
      finalPrice: r.final,
      percent: r.percent,
      hasDiscount: r.hasDiscount,
      isCampaign:
        product.value?.campaignOffers?.allSizes === true ||
        campaignSizeSet.value.has(faName) ||
        campaignSizeSet.value.has(enName)
    }
  })
)

// ⭐ قیمت‌ها از تنها مرجع محاسبه خوانده می‌شوند (هم‌قانون با بک‌اند/سبد/سفارش)
const resolvedPrice = computed(() => resolveUnitPrice(product.value, selectedSize.value || null))

const displayUnitPrice = computed(() => resolvedPrice.value.final)
const originalUnitPrice = computed(() => resolvedPrice.value.original)
// درصد تخفیف مؤثر: اول تخفیف سایز انتخابی، وگرنه تخفیف خود محصول
const effectiveDiscount = computed(() => resolvedPrice.value.percent)

// ⭐ پایان کمپین در همین صفحه → دادهٔ محصول بی‌صدا تازه شود
// (قیمت‌ها برمی‌گردند، نوتیف و نشان ⚡ خودکار ناپدید می‌شوند)
const onCampaignOfferFinished = () => {
  if (route.params.id) productStore.fetchProduct(route.params.id)
}

// ✦ تضمین انتخاب سایز — قلبِ رفع باگ:
// هر وقت لیست سایزها آماده یا تغییر کند، اگر سایزِ انتخاب‌شده در آن نبود
// (مثلاً به‌خاطر تغییر locale یا تفاوت نرمال‌سازی نام)، اولین سایز خودکار انتخاب می‌شود.
watch(sizeList, (list) => {
  if (!list.length) return
  const ok = list.some((s) => s.name === selectedSize.value)
  if (!ok) selectedSize.value = list[0].name
}, { immediate: true })

const productImages = computed(() => getProductImages(product.value))

const relatedProducts = computed(() => {
  if (!product.value) return []
  if (product.value.relatedProducts?.length > 0) {
    return product.value.relatedProducts.slice(0, 6)
  }
  return allProducts.value
    .filter((p) => {
      const catA = p.category?._id || p.category?.slug || p.category
      const catB = product.value.category?._id || product.value.category?.slug || product.value.category
      return catA === catB && p._id !== product.value._id
    })
    .slice(0, 6)
})

const hasSpecs = computed(() => {
  const p = product.value
  if (!p) return false
  return !!(p.weight || p.dimensions || getLocalizedText(p.material) ||
    getLocalizedText(p.craftsman) || getLocalizedText(p.warranty) || p.sku)
})

const fetchReviews = async (productId) => {
  isLoadingReviews.value = true
  try {
    const res = await api.get(`/reviews/${productId}`)
    if (res.data?.success) {
      reviews.value = Array.isArray(res.data.data) ? res.data.data : []
    }
  } catch (err) {
    console.error('Error fetching reviews:', err)
  } finally {
    isLoadingReviews.value = false
  }
}

const submitReview = async () => {
  // چک لاگین قبل از هر درخواست
  if (!isAuthenticated.value) {
    redirectToLogin()
    return
  }
  if (!reviewForm.value.comment.trim()) {
    reviewSubmitMsg.value = t('review_err_comment')
    return
  }
  isSubmittingReview.value = true
  reviewSubmitMsg.value = ''
  try {
    const res = await api.post('/reviews', {
      productId: product.value._id,
      rating: reviewForm.value.rating,
      comment: reviewForm.value.comment
    })
    if (res.data?.success) {
      reviewSubmitMsg.value = t('review_success_msg')
      reviewForm.value = { rating: 5, comment: '' }
    } else {
      throw new Error(res.data?.message)
    }
  } catch (err) {
    // اگر توکن نامعتبر بود، به لاگین برو
    if (err.response?.status === 401 || err.response?.status === 403) {
      redirectToLogin()
      return
    }
    reviewSubmitMsg.value = err.response?.data?.message || t('review_err_submit')
  } finally {
    isSubmittingReview.value = false
  }
}

// ثبت مشاهده محصول در Matomo Ecommerce
const trackMatomoProductView = () => {
  const p = product.value

  if (!p || !window._paq) return

  const productSku = String(p.sku || p._id || p.id || route.params.id)
  const productName = getLocalizedText(p.name)

  if (!productName || !productSku) return

  const categories = categoryPath.value
    .map(category => getLocalizedText(category.name))
    .filter(Boolean)
    .slice(0, 5)

  const fallbackCategory =
    p.category && typeof p.category === 'object'
      ? getLocalizedText(p.category.name)
      : ''

  const productCategory = categories.length
    ? categories
    : fallbackCategory || false

  const priceInToman = Number(displayUnitPrice.value)

  // تبدیل تومان به ریال برای Matomo
  const priceInRial = Number.isFinite(priceInToman)
    ? priceInToman * 10
    : false

  window._paq.push([
    'setEcommerceView',
    productSku,
    productName,
    productCategory,
    priceInRial
  ])

  window._paq.push(['setCustomUrl', window.location.href])
  window._paq.push(['setDocumentTitle', document.title])
  window._paq.push(['trackPageView'])
}

const loadProduct = async (idOrSlug) => {
  isLoading.value = true
  activeImage.value = 0

  // دریافت هم‌زمان اطلاعات محصول و دسته‌بندی‌ها
  await Promise.all([
    productStore.fetchProduct(idOrSlug),
    productStore.fetchCategories()
  ])

  if (productStore.products.length === 0) {
    productStore.fetchProducts()
  }

  isLoading.value = false

  if (route.name !== 'ProductDetails' || route.params.id !== idOrSlug) return

  setProductSeo(product.value, locale.value)

  if (product.value?.colors?.length > 0) {
    selectedColor.value = product.value.colors[0]
  }

  if (product.value?.sizes?.length > 0) {
    selectedSize.value = sizeList.value[0]?.name || ''
  }

  if (product.value?._id || product.value?.id) {
    fetchReviews(product.value._id || product.value.id)
  } else {
    isLoadingReviews.value = false
  }

  // صبر برای به‌روزرسانی عنوان صفحه
  await nextTick()

  // ثبت مشاهده محصول
  trackMatomoProductView()
  if (product.value) trackGooglePageView()
  // ⭐ GA4: مشاهدهٔ کالا (گزارش پربازدیدترین محصولات)
  if (product.value) {
    const cat = categoryPath.value[categoryPath.value.length - 1]
    trackGoogleViewItem(product.value, Number(displayUnitPrice.value) || 0, cat && cat.name)
  }
}

const changeImage = (index) => { activeImage.value = index }

/* ───────── سوایپ گالری (لمسی + ماوس) ───────── */
let gsx = 0, gsy = 0, gSwiping = false, gSwiped = false

const onGalleryDown = (e) => {
  gsx = e.clientX
  gsy = e.clientY
  gSwiping = true
  gSwiped = false // هر لمس جدید پرچم سوایپ قبلی را پاک می‌کند
}

const onGalleryUp = (e) => {
  if (!gSwiping) return
  gSwiping = false
  const total = productImages.value.length
  if (total < 2) return
  const dx = e.clientX - gsx
  const dy = e.clientY - gsy
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return

  gSwiped = true // بعد از سوایپ، کلیکِ زوم اجرا نشود

  const rtl = document.documentElement.getAttribute('dir') === 'rtl'
  const dir = dx > 0 ? (rtl ? 1 : -1) : (rtl ? -1 : 1)
  activeImage.value = (activeImage.value + dir + total) % total
}

const onGalleryCancel = () => { gSwiping = false }

/* ───────── ناوبری عکس‌ها (فلش‌ها + کیبورد) ───────── */
const totalImages = computed(() => productImages.value.length)

const nextImage = () => {
  const total = totalImages.value
  if (total < 2) return
  activeImage.value = (activeImage.value + 1) % total
}

const prevImage = () => {
  const total = totalImages.value
  if (total < 2) return
  activeImage.value = (activeImage.value - 1 + total) % total
}
const changeQuantity = (delta) => {
  const next = quantity.value + delta
  if (next >= 1 && next <= maxQty.value) quantity.value = next
}
const selectColor = (color) => { selectedColor.value = color }

const handleAddToCart = async () => {
  // مهم‌ترین تغییر: قبل از فرستادن درخواست، لاگین را چک کن
  if (!isAuthenticated.value) {
    redirectToLogin()
    return
  }
  if (!product.value?._id) return
  addError.value = ''
  if (!inStock.value) {
    addError.value = t('product_out_of_stock')
    return
  }

    if (sizeList.value.length > 0 && !selectedSize.value) {
    addError.value = 'لطفاً ابتدا سایز مورد نظر را انتخاب کنید'
    return
  }

  const colorName = selectedColor.value ? getLocalizedText(selectedColor.value.name) : null
  const res = await addToCart(
    product.value._id,
    quantity.value,
    colorName,
    selectedSize.value || null
  )
  // لایه دوم دفاعی: اگر باز هم خطای دسترسی برگشت
  if (res && res.success === false) {
    if (res.status === 401 || res.status === 403) {
      redirectToLogin()
      return
    }
    addError.value = res.error || t('product_add_to_cart_error')
    return
  }
  addedToCart.value = true
  setTimeout(() => { addedToCart.value = false }, 2000)
}

const toggleZoom = () => {
  if (gSwiped) { gSwiped = false; return } // کلیکِ بعد از سوایپ = زوم نشود
  isZoomed.value = !isZoomed.value
}
const closeZoom = () => {
  if (gSwiped) { gSwiped = false; return } // بعد از سوایپ در زوم، بسته نشود
  isZoomed.value = false
}
const goBack = () => { router.push({ name: 'Products', params: { lang: locale.value } }) }
const goToCart = () => { router.push({ name: 'Cart', params: { lang: locale.value } }) }

const formatDate = (d) => {
  if (!d) return ''
  try {
    return new Date(d).toLocaleDateString(locale.value === 'fa' ? 'fa-IR' : 'en-US')
  } catch {
    return ''
  }
}

const handleKeydown = (e) => {
  if (e.key === 'Escape' && isZoomed.value) { closeZoom(); return }
  // فلش‌های کیبورد ← → برای جابجایی بین عکس‌ها
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (totalImages.value < 2) return
    const rtl = document.documentElement.getAttribute('dir') === 'rtl'
    if (e.key === 'ArrowRight') rtl ? prevImage() : nextImage()
    else rtl ? nextImage() : prevImage()
  }
}

onMounted(() => {
  loadProduct(route.params.id)
  window.addEventListener('keydown', handleKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  resetSeoMeta()
})
watch(() => route.params.id, (id) => { if (id) loadProduct(id) })
watch(locale, () => {
  try { setProductSeo(product.value, locale.value) } catch (e) { console.error('SEO error:', e) }
})
</script>


<template>
  <section class="product-detail-page">
    <!-- لودینگ -->
    <Transition name="fade">
      <div v-if="isLoading" class="loading-overlay">
        <div class="loader">
          <div class="loader-ring"></div>
          <span>{{ $t('loading') }}</span>
        </div>
      </div>
    </Transition>

    <!-- Not found state -->
    <div v-if="!isLoading && !product" class="not-found-state">
      <div class="not-found-icon">✧</div>
      <h2>{{ $t('product_not_found') }}</h2>
      <p>{{ $t('product_not_found_desc') }}</p>
      <router-link :to="{ name: 'Products', params: { lang: locale } }" class="back-btn" style="display:inline-flex;margin-top:1rem">{{ $t('product_back_to_products') }}</router-link>
    </div>

    <div v-if="product" class="container">
      <!-- Breadcrumb -->
      <nav class="breadcrumb">
        <router-link :to="{ name: 'Home', params: { lang: locale } }" class="bc-link">{{ $t('nav_home') }}</router-link>
        <span class="bc-sep">/</span>
        <router-link :to="{ name: 'Products', params: { lang: locale } }" class="bc-link">{{ $t('nav_products') }}</router-link>
        
        <template v-for="cat in categoryPath" :key="cat._id || cat.slug">
          <span class="bc-sep">/</span>
          <router-link :to="{ name: 'Products', params: { lang: locale }, query: { category: cat.slug } }" class="bc-link">
            {{ getLocalizedText(cat.name) }}
          </router-link>
        </template>

        <span class="bc-sep">/</span>
        <span class="bc-current">{{ getLocalizedText(product.name) }}</span>
      </nav>

      <!-- دکمه بازگشت -->
      <button class="back-btn" @click="goBack">
        <svg viewBox="0 0 24 24" width="18" height="18">
          <path d="M19 12H5M12 19l-7-7 7-7" fill="none" stroke="currentColor" stroke-width="2"/>
        </svg>
        <span>{{ $t('product_back_to_products') }}</span>
      </button>

      <!-- محتوای اصلی -->
      <div class="main-content">
        <!-- ستون چپ: گالری -->
        <div class="gallery-section">
          <div
            class="main-image-wrapper glass"
            @click="toggleZoom"
            @pointerdown="onGalleryDown"
            @pointerup="onGalleryUp"
            @pointercancel="onGalleryCancel"
          >
            <div class="image-glow"></div>
            <span v-if="effectiveDiscount > 0" class="discount-badge">
              {{ formatPrice(effectiveDiscount) }}% {{ $t('product_discount') }}
            </span>
            <Transition name="image-fade" mode="out-in">
              <img
                :key="activeImage"
                :src="productImages[activeImage] || productImages[0]"
                :alt="getLocalizedText(product.name)"
                class="main-image"
                width="1000"
                height="1000"
                fetchpriority="high"
              />
            </Transition>
            <div class="zoom-hint">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"/>
                <path d="m21 21-4.35-4.35M11 8v6M8 11h6"/>
              </svg>
            </div>

            <!-- فلش‌های قبلی/بعدی -->
            <button v-if="totalImages > 1" class="gallery-arrow prev" type="button" aria-label="عکس قبلی" @click.stop="prevImage">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
            </button>
            <button v-if="totalImages > 1" class="gallery-arrow next" type="button" aria-label="عکس بعدی" @click.stop="nextImage">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>
            </button>

            <!-- شمارنده عکس -->
            <span v-if="totalImages > 1" class="image-counter">
              <b>{{ formatPrice(activeImage + 1) }}</b> / {{ formatPrice(totalImages) }}
            </span>
          </div>

          <div class="thumbnails">
            <button
              v-for="(img, index) in productImages"
              :key="index"
              class="thumb glass"
              :class="{ active: activeImage === index }"
              @click="changeImage(index)"
            >
              <img :src="img" :alt="`${$t('product_image')} ${index + 1}`" loading="lazy" width="80" height="80" />
            </button>
          </div>
        </div>

        <!-- ستون راست: اطلاعات -->
        <div class="info-section">
          <div class="product-header">
            <span class="category-badge">{{ getLocalizedText(product.category?.name || product.category) }}</span>
            <span class="sku" v-if="product.sku">{{ $t('product_sku') }}: {{ product.sku }}</span>
          </div>

          <div class="title-row">
            <h1 class="product-title">{{ getLocalizedText(product.name) }}</h1>
            <button
              class="wishlist-heart-detail"
              :class="{ active: wishlist.isInWishlist(product._id) }"
              @click="toggleWishlist"
              :aria-label="$t('wishlist_toggle')"
            >
              <svg viewBox="0 0 24 24" width="22" height="22" :fill="wishlist.isInWishlist(product._id) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
              </svg>
            </button>
          </div>
          <p class="product-subtitle">{{ getLocalizedText(product.shortDesc) }}</p>

          <div class="rating-stock">
            <div class="stock" :class="{ 'low-stock': product.stock > 0 && product.stock <= 3, 'out-stock': product.stock <= 0 }">
              <span class="stock-dot"></span>
              <span v-if="product.stock > 3">{{ $t('product_in_stock') }}</span>
              <span v-else-if="product.stock > 0">{{ $t('product_low_stock', { count: product.stock }) }}</span>
              <span v-else>{{ $t('product_out_of_stock') }}</span>
            </div>
          </div>

          <div class="price-section glass">
            <div class="price-row">
              <div class="prices">
                <span v-if="effectiveDiscount > 0" class="old-price">{{ formatPrice(originalUnitPrice) }} {{ $t('products_currency') }}</span>
                <span class="current-price">{{ formatPrice(displayUnitPrice) }} {{ $t('products_currency') }}</span>
              </div>
              <span v-if="effectiveDiscount > 0" class="save-badge">
                {{ $t('product_save') }} {{ formatPrice(effectiveDiscount) }}٪
              </span>
            </div>
          </div>

          <div v-if="product.colors?.length > 0" class="color-selector">
            <label>{{ $t('product_select_color') }}</label>
            <div class="colors">
              <button
                v-for="color in product.colors"
                :key="color.value"
                class="color-btn"
                :class="{ active: selectedColor?.value === color.value }"
                :style="{ '--color': color.value }"
                @click="selectColor(color)"
              >
                <span class="color-check">✓</span>
              </button>
            </div>
            <span v-if="selectedColor" class="selected-color-name">{{ getLocalizedText(selectedColor.name) }}</span>
          </div>

          <!-- ⭐ نوتیف کمپین: کدام سایزها تخفیف کمپین دارند -->
          <CampaignOfferNotice
            v-if="product && product.campaignOffers"
            :offers="product.campaignOffers"
            :product-id="String(product._id || '')"
            :has-sizes="sizeList.length > 0"
            @select-size="selectedSize = $event"
            @finished="onCampaignOfferFinished"
          />

          <div v-if="sizeList.length" class="size-selector">
            <label>{{ $t('product_select_size') }}</label>
            <div class="sizes-list">
              <button
                v-for="s in sizeList"
                :key="s.name"
                type="button"
                @click="selectedSize = s.name"
                :class="{ active: selectedSize === s.name }"
              >{{ s.name }}<span v-if="s.isCampaign" class="size-campaign-mark" aria-hidden="true">⚡</span><span v-if="s.originalPrice > 0" class="size-price"> — <s v-if="s.hasDiscount" class="size-price-old">{{ formatPrice(s.originalPrice) }}</s> {{ formatPrice(s.finalPrice) }} {{ $t('products_currency') }}</span><span v-if="s.percent > 0" class="size-discount-tag">{{ $t('product_discount_off', { percent: formatPrice(s.percent) }) }}</span></button>
            </div>
          </div>

                    <!-- نوت سفارشی محصول -->
          <Transition name="notice-fade">
            <div v-if="productNotice" class="product-notice" :class="`notice-${productNotice.type}`" role="note">
              <span class="notice-badge-icon">
                <svg v-if="productNotice.type === 'info'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                <svg v-else-if="productNotice.type === 'warning'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                <svg v-else-if="productNotice.type === 'success'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              </span>
              <p class="notice-message">{{ productNotice.message }}</p>
            </div>
          </Transition>

          <div class="purchase-section">
            <div class="quantity-selector">
              <label>{{ $t('product_quantity') }}</label>
              <div class="qty-controls">
                <button @click="changeQuantity(-1)" :disabled="quantity <= 1">−</button>
                <span class="qty-value">{{ quantity }}</span>
                <button @click="changeQuantity(1)" :disabled="quantity >= maxQty">+</button>
              </div>
            </div>

            <button
              class="add-to-cart-btn"
              :class="{ added: addedToCart }"
              :disabled="!inStock"
              @click="handleAddToCart"
            >
              <Transition name="btn-fade" mode="out-in">
                <span v-if="addedToCart" key="added" class="btn-content">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M20 6L9 17l-5-5"/>
                  </svg>
                  <span>{{ $t('product_added_to_cart') }}</span>
                </span>
                <span v-else key="add" class="btn-content">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
                    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
                  </svg>
                  <span>{{ inStock ? $t('product_add_to_cart') : $t('product_out_of_stock') }}</span>
                </span>
              </Transition>
            </button>
          </div>

          <p v-if="addError" class="add-error">{{ addError }}</p>

          <Transition name="slide-up">
            <button v-if="addedToCart" class="view-cart-btn" @click="goToCart">
              {{ $t('product_view_cart') }}
              <svg viewBox="0 0 24 24" width="18" height="18">
                <path d="M5 12h14M12 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2"/>
              </svg>
            </button>
          </Transition>

          <div class="quick-features">

            <div class="feature-item" v-if="getLocalizedText(product.warranty)">
              <div class="feature-icon">🛡️</div>
              <div>
                <strong>{{ $t('product_warranty_authenticity') }}</strong>
                <span>{{ getLocalizedText(product.warranty) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- تب‌های اطلاعات -->
      <div class="tabs-section glass">
        <div class="tabs-header">
          <button class="tab-btn" :class="{ active: activeTab === 'details' }" @click="activeTab = 'details'">
            {{ $t('product_details_tab') }}
          </button>
          <button v-if="hasSpecs" class="tab-btn" :class="{ active: activeTab === 'specs' }" @click="activeTab = 'specs'">
            {{ $t('product_specs_tab') }}
          </button>
        </div>

        <div class="tabs-content">
          <Transition name="tab-fade" mode="out-in">
            <div v-if="activeTab === 'details'" key="details" class="tab-pane">
              <p>{{ getLocalizedText(product.description) || getLocalizedText(product.shortDesc) }}</p>
            </div>

            <div v-else-if="activeTab === 'specs'" key="specs" class="tab-pane">
              <div class="specs-grid">
                <div class="spec-item" v-if="product.weight">
                  <span class="spec-label">{{ $t('spec_weight') }}</span>
                  <span class="spec-value">{{ product.weight }}</span>
                </div>
                <div class="spec-item" v-if="product.dimensions">
                  <span class="spec-label">{{ $t('spec_dimensions') }}</span>
                  <span class="spec-value">{{ product.dimensions }}</span>
                </div>
                <div class="spec-item" v-if="getLocalizedText(product.material)">
                  <span class="spec-label">{{ $t('spec_material') }}</span>
                  <span class="spec-value">{{ getLocalizedText(product.material) }}</span>
                </div>
                <div class="spec-item" v-if="getLocalizedText(product.craftsman)">
                  <span class="spec-label">{{ $t('spec_craftsman') }}</span>
                  <span class="spec-value">{{ getLocalizedText(product.craftsman) }}</span>
                </div>
                <div class="spec-item" v-if="getLocalizedText(product.warranty)">
                  <span class="spec-label">{{ $t('spec_warranty') }}</span>
                  <span class="spec-value">{{ getLocalizedText(product.warranty) }}</span>
                </div>
                <div class="spec-item" v-if="product.sku">
                  <span class="spec-label">{{ $t('spec_sku') }}</span>
                  <span class="spec-value">{{ product.sku }}</span>
                </div>
              </div>
            </div>
          </Transition>
        </div>
      </div>

      <!-- بخش نظرات کاربران -->
      <div class="reviews-section">
        <h2 class="reviews-title">
          <span class="title-line"></span>
          {{ $t('reviews_title') }}
          <span class="title-line"></span>
        </h2>

        <div v-if="isLoadingReviews" class="loading-reviews">
          <div class="loading-spinner small"></div>
          <span>{{ $t('loading') }}</span>
        </div>

        <div v-else-if="reviews.length === 0" class="empty-reviews">
          <div class="empty-icon">💬</div>
          <p>{{ $t('reviews_empty') }}</p>
        </div>

        <div v-else class="reviews-list">
          <div v-for="rev in reviews" :key="rev._id" class="review-item glass">
            <div class="review-header">
              <div class="reviewer-avatar">{{ rev.name?.charAt(0).toUpperCase() }}</div>
              <div class="reviewer-info">
                <strong>{{ rev.name }}</strong>
                <span class="review-date">{{ formatDate(rev.createdAt) }}</span>
              </div>
              <div class="review-stars">
                <span v-for="n in 5" :key="n" :class="{ filled: n <= rev.rating }">★</span>
              </div>
            </div>
            <p class="review-text">{{ rev.comment }}</p>
          </div>
        </div>

        <div class="review-form-wrapper glass">
          <h3>{{ $t('reviews_write_title') }}</h3>

          <div v-if="!isAuthenticated" class="login-prompt">
            <p>{{ $t('reviews_login_first') }}</p>
            <router-link :to="{ name: 'Login', params: { lang: locale }, query: { redirect: route.fullPath } }" class="login-link-btn">{{ $t('login') }}</router-link>
          </div>

          <form v-else @submit.prevent="submitReview" class="review-form">
            <div class="form-row">
              <div class="form-group">
                <label>{{ $t('reviews_rating') }}</label>
                <div class="star-rating">
                  <button
                    type="button"
                    v-for="star in 5"
                    :key="star"
                    @click="reviewForm.rating = star"
                    :class="{ active: reviewForm.rating >= star }"
                  >★</button>
                </div>
              </div>
            </div>

            <div class="form-group">
              <label>{{ $t('reviews_comment_label') }}</label>
              <textarea v-model="reviewForm.comment" :placeholder="$t('reviews_placeholder')" rows="4" required></textarea>
            </div>

            <button type="submit" class="submit-review-btn" :disabled="isSubmittingReview">
              <span v-if="isSubmittingReview">{{ $t('loading') }}</span>
              <span v-else>{{ $t('reviews_submit') }}</span>
            </button>

            <p v-if="reviewSubmitMsg" :class="['review-msg', reviewSubmitMsg.includes(t('review_success_msg')) ? 'success' : 'error']">
              {{ reviewSubmitMsg }}
            </p>
          </form>
        </div>
      </div>

      <!-- محصولات مرتبط -->
      <div v-if="relatedProducts.length > 0" class="related-section">
        <h2 class="section-title">
          <span class="title-line"></span>
          <span>{{ $t('product_related') }}</span>
          <span class="title-line"></span>
        </h2>

        <div class="products-grid-inner">
          <article
            v-for="(item, i) in relatedProducts"
            :key="item._id"
            class="product-card"
            :style="{ '--delay': `${i * 0.05}s` }"
          >
            <div class="card-inner">
              <div class="card-image-wrapper">
                <img
                  class="card-image"
                  :src="getImageUrl(item.mainImage || (item.images && item.images[0]))"
                  :alt="getLocalizedText(item.name)"
                  loading="lazy"
                />
                <div v-if="badgePercent(item) > 0" class="discount-tag">{{ formatPrice(badgePercent(item)) }}%</div>
                <div class="card-badge">
                  <span>{{ getLocalizedText(item.category?.name || item.category) }}</span>
                </div>
              </div>

              <div class="card-content">
                <h2 class="card-title">{{ getLocalizedText(item.name) }}</h2>
                <div class="title-underline"></div>

                <div class="card-footer">
                  <div class="card-price-box">
                    <span v-if="getPriceInfo(item).oldPrice" class="price-old">
                      {{ formatPrice(getPriceInfo(item).oldPrice) }}
                    </span>
                    <div class="price-current-wrap">
                      <span v-if="getPriceInfo(item).hasMultipleSizes" class="price-prefix">
                        {{ locale === 'fa' ? 'از' : 'From' }}
                      </span>
                      <span class="price-amount">{{ formatPrice(getPriceInfo(item).minPrice) }}</span>
                      <span class="price-currency">{{ $t('products_currency') }}</span>
                    </div>
                  </div>

                  <router-link :to="{ name: 'ProductDetails', params: { lang: locale, id: item._id || item.id || item.slug } }" class="view-btn" @click.stop>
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
    </div>

    <!-- مودال زوم -->
    <Transition name="zoom">
      <div
        v-if="isZoomed && product"
        class="zoom-modal"
        @click="closeZoom"
        @pointerdown="onGalleryDown"
        @pointerup="onGalleryUp"
        @pointercancel="onGalleryCancel"
      >
        <div class="zoom-content">
          <img :src="productImages[activeImage] || productImages[0]" :alt="getLocalizedText(product?.name)" />
        </div>

        <!-- کنترل‌های داخل زوم -->
        <button v-if="totalImages > 1" class="zoom-arrow prev" type="button" aria-label="عکس قبلی" @click.stop="prevImage">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <button v-if="totalImages > 1" class="zoom-arrow next" type="button" aria-label="عکس بعدی" @click.stop="nextImage">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>
        </button>
        <span v-if="totalImages > 1" class="zoom-counter">
          <b>{{ formatPrice(activeImage + 1) }}</b> / {{ formatPrice(totalImages) }}
        </span>
        <button type="button" class="zoom-close" @click.stop="closeZoom" aria-label="بستن">✕</button>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.product-detail-page { min-height: 100vh; padding: 100px 40px 80px; background: radial-gradient(circle at top, color-mix(in srgb, var(--nm-gold) 12%, transparent), transparent 50%), radial-gradient(circle at bottom right, color-mix(in srgb, var(--nm-blue) 8%, transparent), transparent 50%), var(--nm-bg); color: var(--nm-text); position: relative; }
.container { max-width: 1200px; margin: 0 auto; }
.not-found-state { max-width: 480px; margin: 120px auto 0; text-align: center; padding: 60px 40px; background: var(--nm-bg-subtle); border: 1px solid var(--nm-line); border-radius: 20px; }
.not-found-icon { font-size: 3rem; color: var(--nm-gold-soft); color: color-mix(in srgb, var(--nm-gold) 40%, transparent); margin-bottom: 20px; animation: emptyPulse 2s ease-in-out infinite; }
.not-found-state h2 { font-size: 1.5rem; margin: 0 0 12px; color: var(--nm-text); }
.not-found-state p { color: var(--nm-text-dim); margin: 0 0 24px; line-height: 1.6; }
@keyframes emptyPulse { 0%, 100% { opacity: 0.4; transform: scale(1); } 50% { opacity: 0.7; transform: scale(1.05); } }
.loading-overlay { position: fixed; inset: 0; background: var(--nm-bg-glass); display: flex; align-items: center; justify-content: center; z-index: 100; }
.loader { display: flex; flex-direction: column; align-items: center; gap: 16px; }
.loader-ring { width: 50px; height: 50px; border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent); border-top-color: var(--nm-gold); border-radius: 50%; animation: spin 1s linear infinite; }
.loading-spinner { width: 40px; height: 40px; border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent); border-top-color: var(--nm-gold); border-radius: 50%; animation: spin 0.8s linear infinite; }
.loading-spinner.small { width: 24px; height: 24px; border-width: 2px; }
@keyframes spin { to { transform: rotate(360deg); } }
.breadcrumb { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; margin-bottom: 16px; flex-wrap: wrap; }
.bc-link { color: var(--nm-text-dim); text-decoration: none; transition: color 0.2s; }
.bc-link:hover { color: var(--nm-gold-light); }
.bc-sep { opacity: 0.4; }
.bc-current { color: var(--nm-gold-light); }
.back-btn { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px !important; border-radius: 999px !important; border: 1px solid var(--nm-line-strong); background: var(--nm-bg-input-solid) !important; color: var(--nm-text); font-size: 0.9rem; cursor: pointer; margin-bottom: 24px; transition: background 0.25s ease, color 0.25s ease, transform 0.25s ease, border-color 0.25s ease; text-decoration: none; }
.back-btn:hover { background: var(--nm-gold) !important; color: var(--nm-text-on-gold) !important; border-color: var(--nm-gold); transform: translateX(4px); }
.main-content { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 40px; margin-bottom: 50px; }
.gallery-section { display: flex; flex-direction: column; gap: 16px; }
.main-image-wrapper { position: relative; border-radius: 24px; overflow: hidden; background: var(--nm-bg-soft); border: 1px solid var(--nm-line); cursor: zoom-in; aspect-ratio: 1; touch-action: pan-y; /* سوایپ افقی مال ما، اسکرول عمودی مال مرورگر */ }
.image-glow { position: absolute; inset: -50%; background: radial-gradient(circle at center, color-mix(in srgb, var(--nm-gold) 30%, transparent), transparent 50%); animation: glowPulse 4s ease-in-out infinite; pointer-events: none; }
@keyframes glowPulse { 0%, 100% { opacity: 0.5; } 50% { opacity: 0.8; } }
.main-image { width: 100%; height: 100%; object-fit: contain; padding: 20px; position: relative; z-index: 1; user-select: none; -webkit-user-drag: none; }
.discount-badge { position: absolute; top: 16px; inset-inline-end: 16px; padding: 6px 14px; border-radius: 999px; background: var(--nm-discount-bg); color: var(--nm-badge-red-text); font-size: 0.85rem; font-weight: 600; z-index: 2; box-shadow: var(--nm-discount-shadow); }
.zoom-hint { position: absolute; bottom: 16px; inset-inline-start: 16px; width: 40px; height: 40px; border-radius: 50%; background: var(--nm-image-badge-bg); display: flex; align-items: center; justify-content: center; color: var(--nm-on-image-text); opacity: 0.7; transition: opacity 0.2s; z-index: 2; }
.main-image-wrapper:hover .zoom-hint { opacity: 1; }
.thumbnails { display: flex; gap: 12px; justify-content: center; }
.thumb { width: 80px; height: 80px; border-radius: 16px; overflow: hidden; border: 2px solid transparent; background: var(--nm-bg-soft) !important; cursor: pointer; transition: transform 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease; padding: 0 !important; }
.thumb img { width: 100%; height: 100%; object-fit: contain; padding: 8px; }
.thumb:hover { transform: translateY(-4px); border-color: var(--nm-gold-border-hover); }
.thumb.active { border-color: var(--nm-gold); box-shadow: 0 0 20px color-mix(in srgb, var(--nm-gold) 40%, transparent); }
.info-section { display: flex; flex-direction: column; gap: 20px; }
.product-header { display: flex; justify-content: space-between; align-items: center; }
.category-badge { padding: 6px 14px; border-radius: 999px; background: var(--nm-gold-soft); color: var(--nm-gold-light); font-size: 0.85rem; border: 1px solid var(--nm-line-gold); }
.sku { font-size: 0.8rem; opacity: 0.6; }
.product-title { font-size: 2rem; font-weight: 700; margin: 0; line-height: 1.3; }
.title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.wishlist-heart-detail {
  flex-shrink: 0; width: 46px !important; height: 46px !important; border-radius: 50% !important;
  padding: 0 !important;
  background: var(--nm-bg-input-solid) !important; border: 1px solid var(--nm-line-strong) !important;
  color: var(--nm-text-dim) !important; display: flex; align-items: center; justify-content: center;
  cursor: pointer; transition: all 0.25s ease;
}
.wishlist-heart-detail:hover { background: var(--nm-danger-soft) !important; color: var(--nm-danger) !important; border-color: color-mix(in srgb, var(--nm-danger) 40%, transparent) !important; transform: scale(1.08); filter: none !important; }
.wishlist-heart-detail.active { color: var(--nm-danger) !important; background: var(--nm-danger-soft) !important; border-color: color-mix(in srgb, var(--nm-danger) 50%, transparent) !important; }
.wishlist-heart-detail svg { display: block; }.product-subtitle { font-size: 1rem; opacity: 0.85; line-height: 1.7; margin: 0; }
.rating-stock { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; }
.stock { display: flex; align-items: center; gap: 6px; font-size: 0.9rem; }
.stock-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--nm-success); box-shadow: 0 0 10px color-mix(in srgb, var(--nm-success) 60%, transparent); }
.stock.low-stock .stock-dot { background: var(--nm-warning); box-shadow: 0 0 10px color-mix(in srgb, var(--nm-warning) 60%, transparent); animation: blink 1s infinite; }
@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
.price-section { padding: 20px; border-radius: 18px; background: var(--nm-bg-soft); border: 1px solid var(--nm-line-gold-soft); }
.price-row { display: flex; justify-content: space-between; align-items: center; }
.prices { display: flex; flex-direction: column; gap: 4px; }
.old-price { font-size: 0.95rem; color: var(--nm-text-dim); text-decoration: line-through; }
.current-price { font-size: 1.6rem; font-weight: 700; color: var(--nm-gold-light); }
.save-badge { padding: 6px 12px; border-radius: 999px; background: var(--nm-success-soft); color: var(--nm-success); font-size: 0.85rem; border: 1px solid color-mix(in srgb, var(--nm-success) 30%, transparent); }
.color-selector { display: flex; flex-direction: column; gap: 10px; }
.color-selector label { font-size: 0.9rem; opacity: 0.9; }
.colors { display: flex; gap: 10px; }
.color-btn { width: 40px; height: 40px; border-radius: 50%; border: 2px solid transparent; background: var(--color) !important; cursor: pointer; position: relative; transition: transform 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease; padding: 0 !important; }
.color-btn:hover { transform: scale(1.1); }
.color-btn.active { border-color: var(--nm-text); box-shadow: 0 0 15px var(--color); }
.color-check { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--nm-on-image-text); font-size: 1rem; opacity: 0; transition: opacity 0.2s; text-shadow: 0 1px 3px rgba(0,0,0,0.5); }
.color-btn.active .color-check { opacity: 1; }
.selected-color-name { font-size: 0.85rem; opacity: 0.7; }
.size-selector { display: flex; flex-direction: column; gap: 10px; }
.size-selector label { font-size: 0.9rem; opacity: 0.9; }
.sizes-list { display: flex; gap: 10px; flex-wrap: wrap; }
.sizes-list button { padding: 8px 18px !important; border-radius: 10px !important; cursor: pointer; border: 1px solid var(--nm-line-strong) !important; background: var(--nm-bg-input-solid) !important; color: var(--nm-text) !important; font-family: inherit; font-size: 0.9rem; transition: border-color 0.2s, background 0.2s, color 0.2s; }
.sizes-list button.active { border: 2px solid var(--nm-gold) !important; background: var(--nm-gold-soft) !important; color: var(--nm-gold-light) !important; }
.size-price { opacity: 0.7; font-size: 0.8rem; }
.size-price-old { opacity: 0.55; text-decoration: line-through; margin-inline-end: 4px; font-size: 0.75rem; }
.size-discount-tag { display: inline-block; margin-inline-start: 6px; padding: 2px 8px; border-radius: 999px; background: var(--nm-danger-soft); color: var(--nm-danger); font-size: 0.7rem; font-weight: 600; }
.size-campaign-mark { margin-inline-start: 4px; font-size: 0.72rem; }
/* ---- نوت سفارشی محصول ---- */
.product-notice { display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; border-radius: 14px; animation: noticeIn 0.5s cubic-bezier(0.16,1,0.3,1) both; }
@keyframes noticeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.notice-badge-icon { flex-shrink: 0; margin-top: 1px; display: flex; }
.notice-message { margin: 0; font-size: 0.88rem; font-weight: 500; line-height: 1.8; }

.product-notice.notice-info    { background: var(--nm-blue-soft);  border: 1px solid color-mix(in srgb, var(--nm-blue) 40%, transparent);  border-inline-start: 4px solid var(--nm-blue); color: var(--nm-blue); }
.product-notice.notice-warning { background: var(--nm-warning-soft); border: 1px solid color-mix(in srgb, var(--nm-warning) 40%, transparent); border-inline-start: 4px solid var(--nm-warning); color: var(--nm-warning); }
.product-notice.notice-success { background: var(--nm-success-soft);   border: 1px solid color-mix(in srgb, var(--nm-success) 40%, transparent);   border-inline-start: 4px solid var(--nm-success); color: var(--nm-success); }
.product-notice.notice-danger  { background: var(--nm-danger-soft);  border: 1px solid color-mix(in srgb, var(--nm-danger) 40%, transparent);  border-inline-start: 4px solid var(--nm-danger); color: var(--nm-danger); }

.notice-fade-enter-active { transition: opacity 0.4s ease, transform 0.4s ease; }
.notice-fade-leave-to { opacity: 0; }

@media (max-width: 768px) {
  .product-notice { padding: 12px 14px; }
  .notice-message { font-size: 0.82rem; }
}
.purchase-section { display: flex; gap: 16px; align-items: flex-end; margin-top: 10px; }
.quantity-selector { display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
.quantity-selector label { font-size: 0.9rem; opacity: 0.9; }
.qty-controls { display: flex; align-items: center; border-radius: 12px; background: var(--nm-bg-input-solid); border: 1px solid var(--nm-line); overflow: hidden; height: 48px; }
.qty-controls button { width: 40px; height: 100%; border: none; background: transparent !important; padding: 0 !important; color: var(--nm-text); font-size: 1.2rem; cursor: pointer; transition: background 0.2s; display: flex; align-items: center; justify-content: center; }
.qty-controls button:hover:not(:disabled) { background: var(--nm-bg-hover); }
.qty-controls button:disabled { opacity: 0.3; cursor: not-allowed; }
.qty-value { width: 40px; text-align: center; font-size: 1.1rem; font-weight: 600; display: flex; align-items: center; justify-content: center; }
.add-to-cart-btn { flex: 1; display: flex; align-items: center; justify-content: center; padding: 0 20px !important; height: 48px; border-radius: 12px !important; border: none; background: var(--nm-gold-gradient) !important; color: var(--nm-text-on-gold) !important; font-size: 1rem; font-weight: 600; cursor: pointer; transition: transform 0.3s ease, box-shadow 0.3s ease, background 0.3s ease; box-shadow: 0 8px 25px color-mix(in srgb, var(--nm-gold) 35%, transparent); }
.add-to-cart-btn:hover { transform: translateY(-3px); box-shadow: 0 12px 35px color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.add-to-cart-btn.added { background: var(--nm-success-gradient) !important; }
.btn-content { display: flex; align-items: center; gap: 10px; }
.btn-fade-enter-active, .btn-fade-leave-active { transition: opacity 0.25s ease, transform 0.25s ease; }
.btn-fade-enter-from, .btn-fade-leave-to { opacity: 0; transform: scale(0.9); }
.add-error { color: var(--nm-danger); font-size: 0.85rem; margin-top: 10px; }
.view-cart-btn { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 12px !important; border-radius: 999px !important; border: 1px solid var(--nm-line-strong) !important; background: var(--nm-bg-input-solid) !important; color: var(--nm-text) !important; font-size: 0.95rem; cursor: pointer; transition: background 0.25s ease, border-color 0.25s ease, color 0.25s ease; }
.view-cart-btn:hover { background: var(--nm-bg-hover) !important; border-color: var(--nm-gold-light) !important; color: var(--nm-gold-light) !important; }
.slide-up-enter-active, .slide-up-leave-active { transition: opacity 0.3s ease, transform 0.3s ease; }
.slide-up-enter-from, .slide-up-leave-to { opacity: 0; transform: translateY(10px); }
.quick-features { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 10px; }
.feature-item { display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 14px; background: var(--nm-bg-card); border: 1px solid var(--nm-line-soft); }
.feature-icon { font-size: 1.4rem; }
.feature-item strong { display: block; font-size: 0.85rem; margin-bottom: 2px; }
.feature-item span { font-size: 0.75rem; opacity: 0.7; }
.tabs-section { border-radius: 24px; background: var(--nm-bg-card); border: 1px solid var(--nm-line); overflow: hidden; margin-bottom: 50px; }
.tabs-header { display: flex; border-bottom: 1px solid var(--nm-line); }
.tab-btn { flex: 1; padding: 16px !important; border: none !important; background: transparent !important; color: var(--nm-text-dim) !important; font-size: 0.95rem; cursor: pointer; transition: color 0.25s ease, background 0.25s ease; position: relative; }
.tab-btn:hover { color: var(--nm-text) !important; background: var(--nm-bg-subtle) !important; }
.tab-btn.active { color: var(--nm-gold-light) !important; }
.tab-btn.active::after { content: ''; position: absolute; bottom: 0; left: 20%; right: 20%; height: 2px; background: linear-gradient(to right, transparent, var(--nm-gold), transparent); }
.tabs-content { padding: 24px; }
.tab-pane p { font-size: 0.95rem; line-height: 2; opacity: 0.9; }
.specs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }
.spec-item { display: flex; justify-content: space-between; padding: 12px 16px; border-radius: 12px; background: var(--nm-bg-card); border: 1px solid var(--nm-line-soft); }
.spec-label { opacity: 0.7; }
.spec-value { font-weight: 600; }
.related-section { margin-top: 20px; }
.section-title { display: flex; align-items: center; justify-content: center; gap: 20px; font-size: 1.5rem; margin-bottom: 30px; }
.title-line { flex: 1; max-width: 100px; height: 1px; background: linear-gradient(to right, transparent, color-mix(in srgb, var(--nm-gold) 50%, transparent), transparent); }
.products-grid-inner { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: clamp(14px, 1.6vw, 22px); }

.product-card { position: relative; border-radius: 16px; opacity: 0; transform: translateY(30px); animation: cardReveal 0.6s cubic-bezier(0.16,1,0.3,1) forwards; animation-delay: var(--delay); }
@keyframes cardReveal { to { opacity: 1; transform: translateY(0); } }

.card-inner { position: relative; z-index: 1; border-radius: 16px; background: var(--nm-bg-card-gradient); border: 1px solid var(--nm-line-soft); overflow: hidden; display: flex; flex-direction: column; height: 100%; transition: transform 0.3s ease, border-color 0.3s, box-shadow 0.3s; }

@media (hover: hover) {
  .product-card:hover .card-inner { transform: translateY(-6px); border-color: var(--nm-line-gold-soft); box-shadow: var(--nm-card-hover-shadow); }
  .product-card:hover .card-image { transform: scale(1.08); }
  .product-card:hover .title-underline { width: 34px; }
}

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
.card-badge { position: absolute; bottom: 10px; right: 10px; z-index: 3; display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 9px; background: var(--nm-image-badge-bg); backdrop-filter: blur(10px); border: 1px solid var(--nm-image-badge-border); font-size: 0.62rem; color: var(--nm-on-image-accent); font-weight: 500; max-width: calc(100% - 20px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.card-content { padding: clamp(10px,1.2vw,14px); display: flex; flex-direction: column; gap: 7px; flex: 1; }
.card-title {
  font-size: clamp(0.78rem, 1vw, 0.9rem);
  font-weight: 700;
  color: var(--nm-text);
  line-height: 1.55;
  margin: 0;
  overflow-wrap: break-word;
}
.title-underline { width: 28px; height: 2px; border-radius: 2px; background: linear-gradient(90deg, var(--nm-gold), transparent); transition: width 0.5s cubic-bezier(0.16,1,0.3,1); }

/* قیمت کارت محصولات مرتبط — مثل صفحه محصولات */
.card-price-box { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
.price-old { font-size: 0.72rem; color: var(--nm-text-faint); text-decoration: line-through; line-height: 1; }
.price-current-wrap { display: flex; align-items: center; gap: 4px; line-height: 1.2; flex-wrap: wrap; }
.price-prefix { font-size: 0.75rem; color: var(--nm-gold-ink); font-weight: 600; }
.price-amount { font-size: 0.95rem; font-weight: 700; color: var(--nm-gold-light); }
.price-currency { font-size: 0.7rem; color: var(--nm-text-dim); font-weight: 400; }

.card-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; padding-top: 10px; border-top: 1px solid var(--nm-line-soft); flex-wrap: wrap; }

.view-btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 11px; background: var(--nm-teal-gradient); border: none; color: #fff; text-decoration: none; font-size: 0.72rem; font-weight: 600; cursor: pointer; transition: all 0.35s cubic-bezier(0.16,1,0.3,1); flex-shrink: 0; }
.view-btn:hover { filter: brightness(1.1); transform: translateY(-1px); box-shadow: 0 4px 16px color-mix(in srgb, var(--nm-teal) 30%, transparent); }
.view-arrow { width: 18px; height: 18px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--nm-on-image-text) 18%, transparent); transition: transform 0.35s; }
.view-btn:hover .view-arrow { transform: translateX(-3px); }
.zoom-modal { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.95); display: flex; align-items: center; justify-content: center; z-index: 1000; cursor: zoom-out; }
.zoom-content { position: relative; max-width: 90vw; max-height: 90vh; }
.zoom-content img { max-width: 100%; max-height: 90vh; object-fit: contain; }
/* ✕ بستن: ثابت در گوشه بالای صفحه — همیشه داخل کادر (فیکس شناور بودن) */
.zoom-close { position: fixed; top: 20px; inset-inline-end: 20px; width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.3) !important; background: rgba(0, 0, 0, 0.6) !important; color: #fff !important; font-size: 1.2rem; cursor: pointer; transition: background 0.2s, color 0.2s; z-index: 1002; padding: 0 !important; }
.zoom-close:hover { background: #c5a059 !important; color: #000 !important; }

/* فلش‌های گالری روی عکس اصلی */
.gallery-arrow {
  position: absolute; top: 50%; transform: translateY(-50%);
  width: 44px; height: 44px; border-radius: 50%;
  background: rgba(0, 0, 0, 0.5) !important;
  border: 1px solid rgba(255, 255, 255, 0.2) !important;
  color: #fff !important;
  padding: 0 !important;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; z-index: 3;
  backdrop-filter: blur(6px);
  transition: background 0.25s ease, color 0.25s ease, border-color 0.25s ease;
}
.gallery-arrow:hover { background: #c5a059 !important; color: #000 !important; border-color: #c5a059 !important; }
.gallery-arrow.prev { inset-inline-start: 14px; }
.gallery-arrow.next { inset-inline-end: 14px; }
[dir="rtl"] .gallery-arrow svg { transform: rotate(180deg); }

/* شمارنده عکس */
.image-counter {
  position: absolute; top: 16px; inset-inline-start: 16px;
  padding: 4px 12px; border-radius: 999px;
  background: var(--nm-image-badge-bg); backdrop-filter: blur(8px);
  font-family: ui-monospace, monospace; font-size: 0.8rem;
  color: var(--nm-on-image-text); z-index: 3; direction: ltr;
}
.image-counter b { color: var(--nm-on-image-accent); }

/* کنترل‌های داخل مودال زوم */
.zoom-arrow {
  position: fixed; top: 50%; transform: translateY(-50%);
  width: 52px; height: 52px; border-radius: 50%;
  background: rgba(0, 0, 0, 0.5) !important;
  border: 1px solid rgba(255, 255, 255, 0.25) !important;
  color: #fff !important;
  padding: 0 !important;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; z-index: 1002;
  backdrop-filter: blur(6px);
  transition: background 0.25s ease, color 0.25s ease, border-color 0.25s ease;
}
.zoom-arrow:hover { background: #c5a059 !important; color: #000 !important; border-color: #c5a059 !important; }
.zoom-arrow.prev { inset-inline-start: 24px; }
.zoom-arrow.next { inset-inline-end: 24px; }
[dir="rtl"] .zoom-arrow svg { transform: rotate(180deg); }

.zoom-counter {
  position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);
  padding: 6px 18px; border-radius: 999px;
  background: rgba(0, 0, 0, 0.6); backdrop-filter: blur(8px);
  font-family: ui-monospace, monospace; font-size: 0.9rem;
  color: rgba(255, 255, 255, 0.85); z-index: 1002; direction: ltr;
}
.zoom-counter b { color: #facc6b; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.4s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.image-fade-enter-active, .image-fade-leave-active { transition: opacity 0.4s ease, transform 0.4s ease; }
.image-fade-enter-from { opacity: 0; transform: scale(0.95); }
.image-fade-leave-to { opacity: 0; transform: scale(1.05); }
.tab-fade-enter-active, .tab-fade-leave-active { transition: opacity 0.3s ease, transform 0.3s ease; }
.tab-fade-enter-from { opacity: 0; transform: translateY(10px); }
.tab-fade-leave-to { opacity: 0; transform: translateY(-10px); }
.zoom-enter-active, .zoom-leave-active { transition: opacity 0.3s ease; }
.zoom-enter-from, .zoom-leave-to { opacity: 0; }
.zoom-enter-from .zoom-content, .zoom-leave-to .zoom-content { transform: scale(0.9); }

/* افکت شیشه‌ای — مشروط برای دیوایس‌های ضعیف */
.glass { background: var(--nm-bg-input); }
@supports ((backdrop-filter: blur(12px)) or (-webkit-backdrop-filter: blur(12px))) {
  @media (min-width: 769px) {
    .glass { backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }
  }
}

/* استایل‌های پیشرفته بخش نظرات */
.reviews-section { margin-bottom: 50px; }
.reviews-title { display: flex; align-items: center; justify-content: center; gap: 20px; font-size: 1.5rem; margin-bottom: 30px; }
.loading-reviews, .empty-reviews { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 40px; color: var(--nm-text-dim); background: var(--nm-bg-subtle); border-radius: 16px; border: 1px dashed var(--nm-line); margin-bottom: 30px; }
.empty-icon { font-size: 2.5rem; }
.reviews-list { display: flex; flex-direction: column; gap: 20px; margin-bottom: 40px; }
.review-item { border: 1px solid var(--nm-line-soft); border-radius: 16px; padding: 24px; transition: transform 0.3s ease, background 0.3s ease, box-shadow 0.3s ease; background: var(--nm-bg-card); }
.review-item:hover { background: var(--nm-bg-hover); transform: translateY(-2px); box-shadow: var(--nm-shadow-soft); }
.review-header { display: flex; align-items: center; gap: 14px; margin-bottom: 16px; flex-wrap: wrap; }
.reviewer-avatar { width: 48px; height: 48px; border-radius: 50%; background: var(--nm-gold-gradient); display: flex; align-items: center; justify-content: center; font-weight: 700; color: var(--nm-text-on-gold); font-size: 1.2rem; box-shadow: 0 4px 12px color-mix(in srgb, var(--nm-gold) 30%, transparent); flex-shrink: 0; }
.reviewer-info { display: flex; flex-direction: column; flex: 1; min-width: 120px; }
.reviewer-info strong { font-size: 1rem; color: var(--nm-text); }
.review-date { font-size: 0.8rem; color: var(--nm-text-faint); }
.review-stars { display: inline-flex; gap: 2px; color: var(--nm-text-faint); font-size: 1.2rem; background: var(--nm-chip-bg); padding: 6px 12px; border-radius: 999px; }
.review-stars .filled { color: var(--nm-gold-light); filter: drop-shadow(0 0 4px color-mix(in srgb, var(--nm-gold) 40%, transparent)); }
.review-text { margin: 0; font-size: 0.95rem; line-height: 1.9; color: var(--nm-text); padding-inline-start: 62px; }
.review-form-wrapper { border: 1px solid var(--nm-line); padding: 28px; border-radius: 20px; background: var(--nm-bg-card-gradient); }
.review-form-wrapper h3 { margin: 0 0 24px; font-size: 1.2rem; display: flex; align-items: center; gap: 8px; }
.review-form-wrapper h3::before { content: '✏️'; }
.login-prompt { display: flex; flex-direction: column; align-items: center; gap: 16px; text-align: center; padding: 30px; background: color-mix(in srgb, var(--nm-gold) 5%, transparent); border-radius: 16px; border: 1px solid var(--nm-line-gold-soft); }
.login-link-btn { padding: 12px 28px !important; background: var(--nm-gold-gradient) !important; color: var(--nm-text-on-gold) !important; border-radius: 999px !important; text-decoration: none; font-weight: 600; transition: transform 0.2s, box-shadow 0.2s; border: none !important; }
.login-link-btn:hover { transform: translateY(-2px); box-shadow: 0 8px 20px color-mix(in srgb, var(--nm-gold) 30%, transparent); }
.review-form .form-row { display: flex; gap: 20px; margin-bottom: 20px; }
.review-form .form-group { flex: 1; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.review-form label { font-size: 0.9rem; font-weight: 500; color: var(--nm-text-dim); }
.star-rating { display: flex; gap: 8px; align-items: center; justify-content: center; background: var(--nm-chip-bg); padding: 10px 16px; border-radius: 12px; width: fit-content; max-width: 100%; box-sizing: border-box; flex-wrap: nowrap; }
.star-rating button { background: none !important; border: none !important; color: var(--nm-text-faint) !important; font-size: 1.4rem; cursor: pointer; transition: color 0.2s, transform 0.2s; line-height: 1; padding: 0 !important; margin: 0; display: flex; align-items: center; justify-content: center; }
.star-rating button.active, .star-rating button:hover { color: var(--nm-gold-light) !important; transform: scale(1.1); }
.review-form textarea { width: 100%; padding: 14px; border-radius: 12px; border: 1px solid var(--nm-line); background: var(--nm-bg-input-solid); color: var(--nm-text); font-family: inherit; font-size: 0.95rem; resize: vertical; outline: none; transition: border-color 0.2s, background 0.2s, box-shadow 0.2s; box-sizing: border-box; min-height: 120px; }
.review-form textarea:focus { border-color: color-mix(in srgb, var(--nm-gold) 60%, transparent); background: var(--nm-bg-input-solid); box-shadow: 0 0 0 3px var(--nm-gold-soft); }
.submit-review-btn { padding: 14px 32px !important; border-radius: 999px !important; border: none !important; background: var(--nm-gold-gradient) !important; color: var(--nm-text-on-gold) !important; font-size: 0.95rem; font-weight: 600; cursor: pointer; transition: transform 0.3s, box-shadow 0.3s; display: inline-flex; align-items: center; gap: 8px; }
.submit-review-btn:hover { transform: translateY(-2px); box-shadow: 0 8px 20px color-mix(in srgb, var(--nm-gold) 40%, transparent); }
.submit-review-btn:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }
.review-msg { margin-top: 16px; font-size: 0.9rem; padding: 12px 16px; border-radius: 8px; }
.review-msg.success { color: var(--nm-success); background: var(--nm-success-soft); border: 1px solid color-mix(in srgb, var(--nm-success) 20%, transparent); }
.review-msg.error { color: var(--nm-danger); background: var(--nm-danger-soft); border: 1px solid color-mix(in srgb, var(--nm-danger) 20%, transparent); }

/* ریسپانسیو */
@media (max-width: 900px) {
  .product-detail-page { padding: 100px 20px 60px; }
  .main-content { grid-template-columns: 1fr; gap: 30px; }
  .quick-features { grid-template-columns: 1fr; }
  .purchase-section { flex-direction: row; align-items: flex-end; gap: 12px; }
  .add-to-cart-btn { width: auto; flex: 1; }
}
@media (max-width: 768px) {
  .review-text { padding-inline-start: 0; margin-top: 8px; }
  .review-form .form-row { flex-direction: column; gap: 16px; }
  .review-header { flex-direction: column; align-items: flex-start; gap: 10px; }
  .review-stars { font-size: 1rem; }
  .reviewer-info { width: 100%; }
}
@media (max-width: 600px) {
  .product-title { font-size: 1.5rem; }
  .thumbnails { flex-wrap: wrap; }
  .thumb { width: 60px; height: 60px; }
  .tabs-header { flex-direction: column; }
  .tab-btn { border-bottom: 1px solid var(--nm-line-soft); }
  .tab-btn.active::after { display: none; }
  .specs-grid { grid-template-columns: 1fr; }
  .review-item { padding: 16px; }
  .review-form-wrapper { padding: 20px; }
  .reviews-title { font-size: 1.2rem; gap: 10px; }
  .star-rating button { font-size: 1.4rem; }
  .products-grid-inner { gap: 10px; }
  .card-content { padding: 9px 10px 11px; gap: 6px; }
  .view-btn { justify-content: center; width: 100%; }
}

/* احترام به تنظیمات کاهش انیمیشن */
@media (prefers-reduced-motion: reduce) {
  .image-glow,
  .stock.low-stock .stock-dot,
  .not-found-icon,
  .loader-ring,
  .loading-spinner { animation: none !important; }
  .product-card:hover .card-inner,
  .product-card:hover .card-image,
  .product-card:hover .title-underline,
  .add-to-cart-btn:hover,
  .back-btn:hover,
  .review-item:hover,
  .thumb:hover,
  .color-btn:hover { transform: none; }
}

/* ═══════ بهینه‌سازی موبایل: جلوگیری از سفید شدن و باگ اسکرول ═══════ */
@media (max-width: 860px) {
  /* حذف backdrop-filter سنگین که روی GPU موبایل باگ اسکرول ایجاد می‌کند */
  .search-bar,
  .card-badge,
  .related-dropdown {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  .search-bar { background: var(--nm-bg-elevated) !important; }
  .card-badge { background: var(--nm-image-badge-bg) !important; }

  /* خاموش کردن گوی‌های بلوردار متحرک که موقع اسکرول باعث پرش می‌شوند */
  .bg-orb {
    display: none !important;
  }

  /* ثابت نگه‌داشتن بلور drawer فقط وقتی باز است، ولی سبک‌تر */
  .filter-drawer.is-mobile {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
}

/* روی دستگاه‌های لمسی، انیمیشن ورود کارت‌ها را ساده کن تا موقع اسکرول پرش نکند */
@media (hover: none) and (pointer: coarse) {
  .product-card {
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
  }
  .bg-grid { display: none !important; }
}

/* ───────── موبایل: محصولات مرتبط = کارت‌های کوچک کنار هم با اسکرول افقی ───────── */
@media (max-width: 768px) {
  .products-grid-inner {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    gap: 12px;
    padding: 4px 4px 14px;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: thin;
    scrollbar-color: var(--nm-scrollbar-thumb) transparent;
  }
  .products-grid-inner::-webkit-scrollbar { height: 5px; }
  .products-grid-inner::-webkit-scrollbar-track { background: transparent; }
  .products-grid-inner::-webkit-scrollbar-thumb { background: var(--nm-scrollbar-thumb); border-radius: 999px; }

  .product-card {
    flex: 0 0 185px;
    scroll-snap-align: start;
  }

  /* فشرده‌تر شدن داخل کارت در عرض کم */
  .card-footer { gap: 6px; }
  .price-amount { font-size: 0.85rem; }
  .price-old { font-size: 0.68rem; }
  .view-btn { padding: 6px 10px; font-size: 0.68rem; }
  .view-arrow { width: 15px; height: 15px; }
}

</style>


