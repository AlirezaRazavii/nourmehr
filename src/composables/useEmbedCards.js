// src/composables/useEmbedCards.js
/**
 * کارت‌های محصول/دسته‌بندی داخل مقاله را «زنده» می‌کند.
 * HTML ذخیره‌شده ساده است (<div class="nm-embed"><a>) تا پاکسازی و سئو دست‌نخورده بماند؛
 * اینجا همان div با کارت عکس‌دار جایگزین می‌شود.
 * اگر داده نرسید، لینک ساده باقی می‌ماند (fallback).
 */
import { watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { getImageUrl } from '../utils/imageUrl'
import { getPublicCategories } from '../services/categoryApi'
import { getProductPriceInfo } from '../utils/productPrice'

const productCache = new Map()
let categoriesPromise = null

const pick = (v, lang) => {
  if (!v) return ''
  if (typeof v === 'string') return v
  return v[lang] || v.fa || v.en || ''
}

const fmt = (n, lang) => Number(n || 0).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US')

// قیمت کارت — با چند fallback تا اگر شکل خروجی متفاوت بود صفحه نشکند
const cardPrice = (p) => {
  let info = {}
  try { info = getProductPriceInfo(p) || {} } catch (e) { info = {} }
  const price = Number(info.minPrice ?? info.finalPrice ?? p.finalPrice ?? p.price) || 0
  const old = Number(info.oldPrice ?? p.oldPrice) || 0
  return { price, old: old > price ? old : 0 }
}

const productSlugFrom = (href) => {
  try {
    const parts = new URL(href, window.location.origin).pathname.split('/').filter(Boolean)
    const i = parts.indexOf('product')
    return i >= 0 && parts[i + 1] ? decodeURIComponent(parts[i + 1]) : ''
  } catch (e) { return '' }
}

const categorySlugFrom = (href) => {
  try { return new URL(href, window.location.origin).searchParams.get('category') || '' } catch (e) { return '' }
}

const loadProduct = async (slug) => {
  if (productCache.has(slug)) return productCache.get(slug)
  const { default: api } = await import('../services/api')
  const res = await api.get('/products/' + encodeURIComponent(slug))
  const p = (res && res.data && res.data.data) || null
  productCache.set(slug, p)
  return p
}

const loadCategories = () => {
  if (!categoriesPromise) categoriesPromise = getPublicCategories().catch(() => [])
  return categoriesPromise
}

// ساخت کارت با createElement/textContent — هیچ innerHTML، پس XSS ممکن نیست
const buildCard = (o) => {
  const fa = o.lang === 'fa'
  const a = document.createElement('a')
  a.className = 'nm-embed-card nm-embed-card-' + o.kind
  a.setAttribute('href', o.href)

  if (o.image) {
    const img = document.createElement('img')
    img.className = 'nm-embed-img'
    img.src = o.image
    img.alt = o.title
    img.loading = 'lazy'
    img.decoding = 'async'
    a.appendChild(img)
  } else {
    const ph = document.createElement('span')
    ph.className = 'nm-embed-img nm-embed-ph'
    ph.textContent = o.kind === 'category' ? '🗂' : '🛍'
    a.appendChild(ph)
  }

  const body = document.createElement('span')
  body.className = 'nm-embed-body'

  const kind = document.createElement('span')
  kind.className = 'nm-embed-kind'
  kind.textContent = o.kind === 'category' ? (fa ? 'دسته‌بندی' : 'Category') : (fa ? 'محصول' : 'Product')

  const title = document.createElement('b')
  title.className = 'nm-embed-title'
  title.textContent = o.title

  body.append(kind, title)

  if (o.sub) {
    const sub = document.createElement('small')
    sub.className = 'nm-embed-sub'
    sub.textContent = o.sub
    body.appendChild(sub)
  }

  if (o.kind === 'product' && o.price > 0) {
    const price = document.createElement('span')
    price.className = 'nm-embed-price'
    if (o.old > 0) {
      const old = document.createElement('s')
      old.textContent = fmt(o.old, o.lang)
      price.appendChild(old)
    }
    const cur = document.createElement('strong')
    cur.textContent = fmt(o.price, o.lang) + ' ' + (fa ? 'تومان' : 'Toman')
    price.appendChild(cur)
    body.appendChild(price)
  }

  const cta = document.createElement('span')
  cta.className = 'nm-embed-cta'
  cta.textContent = o.kind === 'category'
    ? (fa ? 'مشاهده دسته‌بندی ←' : 'View category →')
    : (fa ? 'مشاهده و خرید ←' : 'View & buy →')
  body.appendChild(cta)

  a.appendChild(body)
  return a
}

/**
 * @param {Ref<HTMLElement|null>} contentEl  همان ref بدنهٔ مقاله
 * @param {Function} getArticle              getter (نه خودِ ref) تا مشکل TDZ پیش نیاید
 */
export function useEmbedCards(contentEl, getArticle) {
  const { locale } = useI18n()
  let alive = true

  const hydrate = async () => {
    await nextTick()
    const root = contentEl.value
    if (!root || !alive) return
    const lang = locale.value === 'en' ? 'en' : 'fa'
    const nodes = [...root.querySelectorAll('div.nm-embed')]

    for (const node of nodes) {
      if (node.dataset.hydrated === '1') continue
      const link = node.querySelector('a')
      const href = (link && link.getAttribute('href')) || ''
      if (!href) continue
      node.dataset.hydrated = '1'

      const kind = node.classList.contains('nm-embed-category') ? 'category' : 'product'
      const fallbackTitle = ((link && link.textContent) || '').trim()

      try {
        if (kind === 'product') {
          const slug = productSlugFrom(href)
          if (!slug) continue
          const p = await loadProduct(slug)
          if (!alive || !node.isConnected || !p) continue
          const { price, old } = cardPrice(p)
          node.replaceWith(buildCard({
            kind, href, lang, price, old,
            title: pick(p.name, lang) || fallbackTitle,
            image: p.mainImage ? getImageUrl(p.mainImage) : '',
            sub: pick(p.shortDesc, lang)
          }))
        } else {
          const slug = categorySlugFrom(href)
          if (!slug) continue
          const cats = await loadCategories()
          if (!alive || !node.isConnected) continue
          const c = (cats || []).find((x) => x.slug === slug)
          if (!c) continue
          node.replaceWith(buildCard({
            kind, href, lang, price: 0, old: 0,
            title: pick(c.name, lang) || fallbackTitle,
            image: c.image ? getImageUrl(c.image) : '',
            sub: pick(c.description, lang)
          }))
        }
      } catch (e) { /* لینک ساده باقی می‌ماند */ }
    }
  }

  onMounted(hydrate)
  watch(() => (getArticle() || {}).content, hydrate)
  onBeforeUnmount(() => { alive = false })
}