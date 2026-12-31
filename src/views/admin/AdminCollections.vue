<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { adminApi } from '../../services/adminApi'
import { getImageUrl } from '../../utils/imageUrl'
import SeoPanel from './SeoPanel.vue'

const loading = ref(true)
const collections = ref([])
const allProducts = ref([])
const showModal = ref(false)
const showProductsModal = ref(false)
const editingCollection = ref(null)
const managingCollection = ref(null)
const deletingId = ref(null)
const searchQuery = ref('')
const productSearch = ref('')
const selectedProductIds = ref([])
const savingProducts = ref(false)

// ⭐ اعضای فعلی کالکشن — مستقیم از سرور (منبع حقیقت)
const baselineIds = ref([])
const membersLoading = ref(false)

// ⭐ صفحه‌بندی و جستجوی سروریِ انتخابگر محصول
const productPage = ref(1)
const productPages = ref(1)
const productTotal = ref(0)
const productsLoading = ref(false)
let productSearchTimer = null
let productsReqSeq = 0

const form = ref({
  name: { fa: '', en: '' }, slug: '', 
  title: { fa: '', en: '' }, 
  subtitle: { fa: '', en: '' }, 
  icon: '',
  description: { fa: '', en: '' }, 
  bgColor: '#c5a059', status: 'active', showOnHome: true, sortOrder: 0,
  campaign: '', hideWhenCampaignEnds: true,
})

const statusColors = {
  active: { bg: 'var(--nm-status-success-bg)', color: 'var(--nm-status-success)', text: 'فعال' },
  inactive: { bg: 'var(--nm-status-neutral-bg)', color: 'var(--nm-status-neutral)', text: 'غیرفعال' },
}

const blankForm = () => ({
  name: { fa: '', en: '' }, slug: '', 
  title: { fa: '', en: '' }, 
  subtitle: { fa: '', en: '' }, 
  icon: '',
  description: { fa: '', en: '' }, 
  bgColor: '#c5a059', status: 'active', showOnHome: true, sortOrder: 0,
  campaign: '', hideWhenCampaignEnds: true,
  seo: {
    fa: { title: '', description: '', focusKeyword: '', canonicalUrl: '', ogImage: '', ogTitle: '', ogDescription: '', noIndex: false },
    en: { title: '', description: '', focusKeyword: '', canonicalUrl: '', ogImage: '', ogTitle: '', ogDescription: '', noIndex: false },
    sitemap: { include: true, priority: 0.8, changefreq: 'weekly' }
  }
})

const fetchCollections = async () => {
  loading.value = true
  const res = await adminApi.getCollections()
  if (res.success) collections.value = res.data
  loading.value = false
}

// ⭐ جستجو + صفحه‌بندی سمت سرور؛ پاسخ‌های کهنه دور ریخته می‌شوند
const fetchProducts = async (page = 1) => {
  const seq = ++productsReqSeq
  productsLoading.value = true
  try {
    const params = { limit: 50, page }
    if (productSearch.value.trim()) params.search = productSearch.value.trim()
    const res = await adminApi.getProducts(params)
    if (seq !== productsReqSeq) return
    if (res.success) {
      allProducts.value = res.data
      productPage.value = res.page || 1
      productPages.value = res.pages || 1
      productTotal.value = res.total || 0
    }
  } catch (err) {
    if (seq === productsReqSeq) {
      alert('خطا در دریافت محصولات: ' + (err.response?.data?.message || err.message))
    }
  } finally {
    if (seq === productsReqSeq) productsLoading.value = false
  }
}

watch(productSearch, () => {
  if (!showProductsModal.value) return
  clearTimeout(productSearchTimer)
  productSearchTimer = setTimeout(() => fetchProducts(1), 400)
})

// ⭐ لیست کمپین‌ها برای انتخابگر
const campaigns = ref([])
const fetchCampaignsForLink = async () => {
  try {
    const res = await adminApi.getCampaigns()
    if (res.success) campaigns.value = res.data || []
  } catch (e) { /* نبود لیست کمپین نباید پنل کالکشن را بشکند */ }
}

onMounted(() => {
  fetchCollections()
  fetchCampaignsForLink()
})

const filteredCollections = computed(() => {
  if (!searchQuery.value) return collections.value
  const q = searchQuery.value.toLowerCase()
  return collections.value.filter(c => 
    (c.name?.fa || '').toLowerCase().includes(q) || 
    (c.name?.en || '').toLowerCase().includes(q) || 
    (c.description?.fa || '').toLowerCase().includes(q)
  )
})

const openCreate = () => {
  editingCollection.value = null
  form.value = blankForm()
  showModal.value = true
}

const openEdit = (col) => {
  editingCollection.value = col
  form.value = {
    name: { fa: col.name?.fa || '', en: col.name?.en || '' }, 
    slug: col.slug || '', 
    title: { fa: col.title?.fa || '', en: col.title?.en || '' },
    subtitle: { fa: col.subtitle?.fa || '', en: col.subtitle?.en || '' }, 
    icon: col.icon || '', 
    description: { fa: col.description?.fa || '', en: col.description?.en || '' },
    bgColor: col.bgColor || '#c5a059', status: col.status || 'active',
    showOnHome: col.showOnHome ?? true, sortOrder: col.sortOrder ?? 0,
    campaign: col.campaign?._id || col.campaign || '',
    hideWhenCampaignEnds: col.hideWhenCampaignEnds !== false,
    seo: {
      fa: { ...blankForm().seo.fa, ...(col.seo?.fa || {}) },
      en: { ...blankForm().seo.en, ...(col.seo?.en || {}) },
      sitemap: { ...blankForm().seo.sitemap, ...(col.seo?.sitemap || {}) }
    },
  }
  showModal.value = true
}

const saveCollection = async () => {
  try {
    if (!form.value.name.fa) {
      return alert('نام فارسی کالکشن الزامی است');
    }
    const id = editingCollection.value?._id
    const payload = { ...form.value, sortOrder: Number(form.value.sortOrder) || 0 }
    if (editingCollection.value) {
      const res = await adminApi.updateCollection(id, payload)
      if (!res.success) throw new Error(res.message || 'خطا در ویرایش')
    } else {
      const res = await adminApi.createCollection(payload)
      if (!res.success) throw new Error(res.message || 'خطا در ایجاد')
    }
    showModal.value = false
    await fetchCollections()
  } catch (err) {
    alert('خطا: ' + (err.response?.data?.message || err.message || 'عملیات ناموفق بود'))
  }
}

const confirmDelete = (id) => { deletingId.value = id }

const deleteCollection = async (id) => {
  try {
    const res = await adminApi.deleteCollection(id)
    if (!res.success) throw new Error(res.message || 'خطا در حذف')
    collections.value = collections.value.filter(c => c._id !== id)
    deletingId.value = null
  } catch (err) {
    alert('خطا در حذف: ' + (err.response?.data?.message || err.message))
    deletingId.value = null
  }
}

// ───────── مدیریت محصولات کالکشن ─────────
const openProductsManager = async (col) => {
  managingCollection.value = col
  productSearch.value = ''
  selectedProductIds.value = []
  baselineIds.value = []
  allProducts.value = []
  showProductsModal.value = true
  membersLoading.value = true
  try {
    // ⭐ اعضا از endpoint اختصاصی گرفته می‌شوند، نه از لیست ناقص محصولات
    const res = await adminApi.getCollectionProducts(col._id)
    if (!res.success) throw new Error(res.message || 'خطا در دریافت اعضای کالکشن')
    baselineIds.value = (res.data || []).map(p => p._id)
    selectedProductIds.value = [...baselineIds.value]
  } catch (err) {
    // بدون دانستن اعضای فعلی، ذخیره ممنوع است (جلوگیری از حذف ناخواسته)
    showProductsModal.value = false
    alert('خطا در دریافت اعضای فعلی کالکشن: ' + (err.response?.data?.message || err.message))
    return
  } finally {
    membersLoading.value = false
  }
  fetchProducts(1)
}

const toggleProduct = (id) => {
  const idx = selectedProductIds.value.indexOf(id)
  if (idx === -1) selectedProductIds.value.push(id)
  else selectedProductIds.value.splice(idx, 1)
}

const isSelected = (id) => selectedProductIds.value.includes(id)

// ⭐ فقط تغییرات (diff) ارسال می‌شود، نه کل لیست
const saveProducts = async () => {
  if (membersLoading.value) return
  const base = new Set(baselineIds.value)
  const sel = new Set(selectedProductIds.value)
  const add = [...sel].filter(id => !base.has(id))
  const remove = [...base].filter(id => !sel.has(id))

  if (add.length === 0 && remove.length === 0) {
    showProductsModal.value = false
    return
  }

  savingProducts.value = true
  try {
    const res = await adminApi.setCollectionProducts(managingCollection.value._id, { add, remove })
    if (!res.success) throw new Error(res.message || 'خطا در ذخیره')
    showProductsModal.value = false
    await fetchCollections()
  } catch (err) {
    alert('خطا: ' + (err.response?.data?.message || err.message))
  } finally {
    savingProducts.value = false
  }
}

const generateSlug = () => {
  form.value.slug = (form.value.name.fa || '')
    .trim()
    .replace(/[^\u0600-\u06FF\sa-zA-Z0-9]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '') || 'collection-' + Date.now()
}
</script>

<template>
  <div class="admin-collections">
    <div class="page-header">
      <div>
        <h1 class="page-title">مدیریت کالکشن‌ها</h1>
        <p class="page-subtitle">ایجاد مجموعه‌های ویژه و انتخاب محصولات آن‌ها (دوزبانه)</p>
      </div>
      <button class="create-btn" @click="openCreate">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
        کالکشن جدید
      </button>
    </div>

    <div class="filters-bar">
      <div class="search-box">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        <input v-model="searchQuery" type="text" placeholder="جستجوی کالکشن..." />
      </div>
    </div>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <span>در حال بارگذاری...</span>
    </div>

    <div v-else class="collections-grid">
      <div v-for="col in filteredCollections" :key="col._id" class="collection-card">
        <div class="collection-header">
          <div class="collection-icon" :style="{ background: col.bgColor + '33', borderColor: col.bgColor + '55' }">{{ col.icon }}</div>
          <div class="collection-title-group">
            <h3 class="collection-name">{{ col.title?.fa || col.name?.fa }}</h3>
            <span class="collection-en-name" v-if="col.name?.en">{{ col.name.en }}</span>
            <span class="collection-slug">{{ col.slug }}</span>
          </div>
          <span class="status-badge" :style="{ background: statusColors[col.status]?.bg, color: statusColors[col.status]?.color }">
            {{ statusColors[col.status]?.text }}
          </span>
        </div>

        <p class="collection-desc">{{ col.description?.fa || col.subtitle?.fa || '—' }}</p>

        <div class="collection-meta">
          <div class="meta-chip">
            <span>{{ col.productCount ?? 0 }} محصول</span>
          </div>
          <div class="meta-chip" :class="{ on: col.showOnHome }">
            <span>{{ col.showOnHome ? 'در صفحه اصلی' : 'مخفی' }}</span>
          </div>
        </div>

        <div class="collection-actions">
          <button class="action-btn products" @click="openProductsManager(col)">محصولات</button>
          <button class="action-btn edit" @click="openEdit(col)">ویرایش</button>
          <button class="action-btn delete" @click="confirmDelete(col._id)">حذف</button>
        </div>
      </div>

      <div v-if="filteredCollections.length === 0" class="empty-state">
        <span class="empty-icon">✦</span>
        <span>کالکشنی یافت نشد</span>
      </div>
    </div>

    <!-- Create/Edit Modal -->
    <Transition name="modal">
      <div v-if="showModal" class="modal-overlay" @click.self="showModal = false">
        <div class="modal-content">
          <div class="modal-header">
            <h2>{{ editingCollection ? 'ویرایش کالکشن' : 'کالکشن جدید' }}</h2>
            <button class="modal-close" @click="showModal = false">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div class="modal-body">
            <div class="form-grid">
              
              <div class="form-group full">
                <label class="form-label">نام کالکشن <span style="color:var(--nm-status-danger)">*</span></label>
                <div class="lang-inputs">
                  <input v-model="form.name.fa" type="text" class="form-input" placeholder="نام فارسی" @input="generateSlug" />
                  <input v-model="form.name.en" type="text" class="form-input" placeholder="English Name" dir="ltr" />
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">آدرس URL (slug)</label>
                <input v-model="form.slug" type="text" class="form-input" placeholder="amazing-offers" dir="ltr" />
              </div>
              <div class="form-group">
                <label class="form-label">آیکون</label>
                <input v-model="form.icon" type="text" class="form-input" placeholder="✦" maxlength="4" />
              </div>

              <div class="form-group full">
                <label class="form-label">عنوان نمایشی</label>
                <div class="lang-inputs">
                  <input v-model="form.title.fa" type="text" class="form-input" placeholder="عنوان فارسی" />
                  <input v-model="form.title.en" type="text" class="form-input" placeholder="English Title" dir="ltr" />
                </div>
              </div>

              <div class="form-group full">
                <label class="form-label">زیرعنوان</label>
                <div class="lang-inputs">
                  <input v-model="form.subtitle.fa" type="text" class="form-input" placeholder="زیرعنوان فارسی" />
                  <input v-model="form.subtitle.en" type="text" class="form-input" placeholder="English Subtitle" dir="ltr" />
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">رنگ بلوک</label>
                <input v-model="form.bgColor" type="color" class="form-color" />
              </div>
              <div class="form-group">
                <label class="form-label">ترتیب نمایش</label>
                <input v-model="form.sortOrder" type="number" class="form-input" placeholder="0" />
              </div>
              <div class="form-group">
                <label class="form-label">وضعیت</label>
                <select v-model="form.status" class="form-select">
                  <option value="active">فعال</option>
                  <option value="inactive">غیرفعال</option>
                </select>
              </div>
              <div class="form-group full checkbox-group">
                <label class="checkbox-label">
                  <input v-model="form.showOnHome" type="checkbox" />
                  <span>نمایش در صفحه اصلی</span>
                </label>
              </div>

              <!-- ⭐ اتصال به کمپین زمان‌دار -->
              <div class="form-group full">
                <label class="form-label">کمپین زمان‌دار (اختیاری)</label>
                <select v-model="form.campaign" class="form-select">
                  <option value="">بدون کمپین</option>
                  <option v-for="c in campaigns" :key="c._id" :value="c._id">
                    {{ c.name?.fa }} — {{ c.effectiveStatus || c.status }}
                  </option>
                </select>
              </div>
              <div v-if="form.campaign" class="form-group full checkbox-group">
                <label class="checkbox-label">
                  <input v-model="form.hideWhenCampaignEnds" type="checkbox" />
                  <span>با پایان کمپین، این کالکشن هم از سایت مخفی شود</span>
                </label>
              </div>
              
              <div class="form-group full">
                <label class="form-label">توضیحات</label>
                <div class="lang-inputs" style="flex-direction: column;">
                  <textarea v-model="form.description.fa" class="form-input form-textarea" rows="3" placeholder="توضیحات فارسی..."></textarea>
                  <textarea v-model="form.description.en" class="form-input form-textarea" rows="3" placeholder="English Description..." dir="ltr"></textarea>
                </div>
              </div>

              <!-- پنل سئو -->
              <div class="form-group full seo-block">
                <label class="form-label">سئو (SEO)</label>
                <SeoPanel
                  v-model="form.seo"
                  :slug="form.slug"
                  :default-title="form.title.fa || form.name.fa"
                  :default-description="form.description.fa"
                  :preview-path="'collection/' + (form.slug || '...')"
                />
              </div>
            </div>
            <div class="modal-actions">
              <button class="cancel-btn" @click="showModal = false">انصراف</button>
              <button class="submit-btn" @click="saveCollection">ذخیره</button>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Products Manager Modal -->
    <Transition name="modal">
      <div v-if="showProductsModal" class="modal-overlay" @click.self="showProductsModal = false">
        <div class="modal-content">
          <div class="modal-header">
            <h2>محصولات «{{ managingCollection?.title?.fa || managingCollection?.name?.fa }}»</h2>
            <button class="modal-close" @click="showProductsModal = false">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div class="modal-body">
            <div class="search-box" style="margin-bottom:4px">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
              <input v-model="productSearch" type="text" placeholder="جستجوی محصول..." />
            </div>
            <p class="selected-count">
              {{ selectedProductIds.length }} انتخاب شده
              <span class="members-count">· {{ baselineIds.length }} عضو فعلی</span>
            </p>

            <div v-if="productsLoading" class="picker-loading">در حال بارگذاری محصولات...</div>

            <div class="product-pick-list">
              <label
                v-for="p in allProducts"
                :key="p._id"
                class="pick-item"
                :class="{ picked: isSelected(p._id) }"
              >
                <input type="checkbox" :checked="isSelected(p._id)" @change="toggleProduct(p._id)" />
                <div class="pick-img">
                  <img v-if="p.mainImage" :src="getImageUrl(p.mainImage)" :alt="p.name?.fa" />
                  <div v-else class="pick-placeholder">◆</div>
                </div>
                <div class="pick-info">
                  <span class="pick-name">{{ p.name?.fa }}</span>
                  <span class="pick-cat">{{ p.category?.name?.fa || p.category?.name || '' }}</span>
                </div>
              </label>
              <div v-if="!productsLoading && allProducts.length === 0" class="empty-state" style="grid-column:1/-1">
                <span>محصولی یافت نشد</span>
              </div>
            </div>

            <div v-if="productPages > 1" class="picker-pagination">
              <button type="button" class="page-btn" :disabled="productPage <= 1 || productsLoading" @click="fetchProducts(productPage - 1)">قبلی</button>
              <span class="page-info">صفحه {{ productPage }} از {{ productPages }} — {{ productTotal }} محصول</span>
              <button type="button" class="page-btn" :disabled="productPage >= productPages || productsLoading" @click="fetchProducts(productPage + 1)">بعدی</button>
            </div>

            <div class="modal-actions">
              <button class="cancel-btn" @click="showProductsModal = false">انصراف</button>
              <button class="submit-btn" :disabled="savingProducts || membersLoading" @click="saveProducts">
                {{ savingProducts ? 'در حال ذخیره...' : 'ذخیره محصولات' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Delete Confirm -->
    <Transition name="modal">
      <div v-if="deletingId !== null" class="modal-overlay small" @click.self="deletingId = null">
        <div class="modal-content small">
          <div class="modal-header"><h2>حذف کالکشن</h2></div>
          <div class="modal-body">
            <p class="confirm-text">آیا از حذف این کالکشن اطمینان دارید؟ محصولات حذف نمی‌شوند، فقط از این کالکشن خارج می‌شوند.</p>
            <div class="modal-actions">
              <button class="cancel-btn" @click="deletingId = null">انصراف</button>
              <button class="delete-btn" @click="deleteCollection(deletingId)">حذف</button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.admin-collections { display: flex; flex-direction: column; gap: 20px; }
.page-header { display: flex; justify-content: space-between; align-items: flex-start; }
.page-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
.page-subtitle { font-size: 0.9rem; opacity: 0.5; margin: 4px 0 0; }

.create-btn {
  display: flex; align-items: center; gap: 8px; padding: 10px 20px;
  border-radius: 10px; border: none; background: var(--nm-gold-gradient);
  color: var(--nm-text-on-gold); font-size: 0.9rem; font-weight: 600; cursor: pointer;
  transition: all 0.3s ease; font-family: inherit;
}
.create-btn:hover { transform: translateY(-2px); box-shadow: 0 4px 15px color-mix(in srgb, var(--nm-gold) 50%, transparent); }

.filters-bar { display: flex; gap: 12px; flex-wrap: wrap; }
.search-box {
  flex: 1; min-width: 250px; display: flex; align-items: center; gap: 10px;
  padding: 10px 16px; border-radius: 10px; background: var(--nm-admin-panel);
  border: 1px solid var(--nm-line); color: var(--nm-text);
}
.search-box svg { opacity: 0.4; flex-shrink: 0; }
.search-box input { flex: 1; background: none; border: none; color: var(--nm-text); font-size: 0.9rem; outline: none; font-family: inherit; }
.search-box input::placeholder { color: var(--nm-text-faint); }

.loading-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 60px 0; color: var(--nm-text-dim); }
.spinner { width: 36px; height: 36px; border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent); border-top-color: var(--nm-gold); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.collections-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 20px; }
.collection-card {
  padding: 24px; border-radius: 20px; background: var(--nm-admin-glass);
  border: 1px solid var(--nm-line-soft); display: flex; flex-direction: column;
  gap: 16px; transition: all 0.3s ease;
}
.collection-card:hover { border-color: color-mix(in srgb, var(--nm-gold) 30%, transparent); transform: translateY(-2px); }

.collection-header { display: flex; align-items: flex-start; gap: 14px; }
.collection-icon {
  width: 50px; height: 50px; border-radius: 14px; border: 1px solid;
  display: flex; align-items: center; justify-content: center; font-size: 1.5rem; flex-shrink: 0;
}
.collection-title-group { flex: 1; min-width: 0; }
.collection-name { font-size: 1.05rem; font-weight: 600; margin: 0 0 2px; }
.collection-en-name { font-size: 0.8rem; color: var(--nm-text-faint); display: block; margin-bottom: 4px; }
.collection-slug { font-size: 0.8rem; opacity: 0.4; font-family: ui-monospace, monospace; }

.status-badge { display: inline-flex; padding: 4px 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 500; flex-shrink: 0; }

.collection-desc { font-size: 0.9rem; opacity: 0.7; line-height: 1.6; margin: 0; }
.collection-meta { display: flex; gap: 12px; flex-wrap: wrap; }
.meta-chip { display: flex; align-items: center; gap: 6px; font-size: 0.85rem; opacity: 0.72; padding: 6px 10px; border-radius: 8px; background: var(--nm-admin-panel); }
.meta-chip.on { color: var(--nm-status-success); opacity: 1; background: color-mix(in srgb, var(--nm-status-success) 10%, transparent); }

.collection-actions { display: flex; gap: 8px; margin-top: 4px; }
.action-btn { flex: 1; display: flex; align-items: center; justify-content: center; padding: 10px; border-radius: 10px; border: none; font-size: 0.85rem; cursor: pointer; transition: all 0.2s ease; font-family: inherit; }
.action-btn.products { background: var(--nm-status-sky-bg); color: var(--nm-status-sky); }
.action-btn.products:hover { background: color-mix(in srgb, var(--nm-status-sky) 25%, transparent); }
.action-btn.edit { background: color-mix(in srgb, var(--nm-gold) 15%, transparent); color: var(--nm-gold-light); }
.action-btn.edit:hover { background: color-mix(in srgb, var(--nm-gold) 25%, transparent); }
.action-btn.delete { background: var(--nm-status-danger-bg); color: var(--nm-status-danger); }
.action-btn.delete:hover { background: color-mix(in srgb, var(--nm-status-danger) 25%, transparent); }

.empty-state { text-align: center; padding: 60px; color: var(--nm-text-faint); grid-column: 1 / -1; }
.empty-icon { font-size: 2.5rem; display: block; margin-bottom: 8px; }

/* Modal */
.modal-overlay { position: fixed; inset: 0; background: var(--nm-overlay); display: flex; align-items: center; justify-content: center; z-index: 2000; padding: 20px; }
.modal-content { width: 100%; max-width: 640px; max-height: 85vh; overflow-y: auto; border-radius: 20px; background: var(--nm-admin-modal); border: 1px solid var(--nm-line); padding: 0; }
.modal-content.small { max-width: 420px; }
.modal-header { display: flex; justify-content: space-between; align-items: center; padding: 20px 24px; border-bottom: 1px solid var(--nm-line-soft); position: sticky; top: 0; background: var(--nm-admin-dropdown); backdrop-filter: blur(10px); z-index: 10; }
.modal-header h2 { font-size: 1.2rem; margin: 0; }
.modal-close { width: 36px; height: 36px; border-radius: 50%; border: none; background: transparent; color: var(--nm-text); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.2s ease; }
.modal-close:hover { background: color-mix(in srgb, var(--nm-text) 10%, transparent); }
.modal-body { padding: 24px; display: flex; flex-direction: column; gap: 20px; }
.confirm-text { font-size: 0.95rem; opacity: 0.8; line-height: 1.7; margin: 0; }

.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.form-group { display: flex; flex-direction: column; gap: 6px; }
.form-group.full { grid-column: 1 / -1; }
.form-label { font-size: 0.85rem; opacity: 0.7; }
.form-input { padding: 10px 14px; border-radius: 10px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); color: var(--nm-text); font-size: 0.9rem; font-family: inherit; outline: none; transition: border-color 0.2s ease; width: 100%; box-sizing: border-box; }
.form-input:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.form-input::placeholder { color: var(--nm-text-faint); }
.form-color { height: 42px; padding: 4px; border-radius: 10px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); cursor: pointer; }
.form-select { padding: 10px 14px; border-radius: 10px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); color: var(--nm-text); font-size: 0.9rem; font-family: inherit; outline: none; cursor: pointer; }
.form-select option { background: var(--nm-admin-modal); color: var(--nm-text); }
.form-textarea { resize: vertical; min-height: 80px; margin-bottom: 8px; }
.seo-block .seo-panel { padding: 14px; border: 1px solid var(--nm-line); border-radius: 14px; background: var(--nm-bg-subtle); }

.lang-inputs { display: flex; gap: 10px; }

.checkbox-group { flex-direction: row; align-items: center; }
.checkbox-label { display: flex; align-items: center; gap: 10px; cursor: pointer; font-size: 0.9rem; }
.checkbox-label input { width: 18px; height: 18px; cursor: pointer; }

.modal-actions { display: flex; justify-content: flex-end; gap: 12px; position: sticky; bottom: 0; background: linear-gradient(to top, var(--nm-admin-dropdown), transparent); padding-top: 10px; }
.cancel-btn { padding: 10px 24px; border-radius: 10px; border: 1px solid var(--nm-line); background: transparent; color: var(--nm-text-dim); font-size: 0.9rem; cursor: pointer; transition: all 0.2s ease; font-family: inherit; }
.cancel-btn:hover { background: color-mix(in srgb, var(--nm-text) 6%, transparent); }
.submit-btn { padding: 10px 24px; border-radius: 10px; border: none; background: var(--nm-gold-gradient); color: var(--nm-text-on-gold); font-size: 0.9rem; font-weight: 600; cursor: pointer; transition: all 0.3s ease; font-family: inherit; }
.submit-btn:hover { transform: translateY(-2px); box-shadow: 0 4px 15px color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.submit-btn:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }
.delete-btn { padding: 10px 24px; border-radius: 10px; border: none; background: var(--nm-status-danger); color: var(--nm-on-accent-text); font-size: 0.9rem; font-weight: 600; cursor: pointer; transition: all 0.3s ease; font-family: inherit; }
.delete-btn:hover { background: var(--nm-status-danger); }

/* product picker */
.selected-count { font-size: 0.85rem; color: var(--nm-gold-light); margin: 0; }
.product-pick-list { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; max-height: 360px; overflow-y: auto; padding: 4px; }
.pick-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; background: var(--nm-bg-subtle); border: 1px solid var(--nm-line-soft); cursor: pointer; transition: all 0.2s ease; }
.pick-item:hover { border-color: color-mix(in srgb, var(--nm-gold) 30%, transparent); }
.pick-item.picked { background: color-mix(in srgb, var(--nm-gold) 10%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 40%, transparent); }
.pick-item input { width: 18px; height: 18px; cursor: pointer; flex-shrink: 0; }
.pick-img { width: 44px; height: 44px; border-radius: 8px; overflow: hidden; background: var(--nm-admin-panel); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.pick-img img { width: 100%; height: 100%; object-fit: cover; }
.pick-placeholder { color: var(--nm-gold-light); }
.pick-info { display: flex; flex-direction: column; min-width: 0; }
.pick-name { font-size: 0.85rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pick-cat { font-size: 0.72rem; opacity: 0.5; }
.members-count { color: var(--nm-text-dim); font-weight: 400; }
.picker-loading { font-size: 0.85rem; color: var(--nm-text-dim); }
.picker-pagination { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.page-btn { padding: 8px 16px; border-radius: 8px; border: 1px solid var(--nm-line); background: var(--nm-admin-panel); color: var(--nm-text); font-size: 0.85rem; cursor: pointer; font-family: inherit; }
.page-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.page-info { font-size: 0.8rem; opacity: 0.6; }

.modal-enter-active, .modal-leave-active { transition: all 0.3s ease; }
.modal-enter-from, .modal-leave-to { opacity: 0; transform: scale(0.95); }

@media (max-width: 768px) {
  .collections-grid { grid-template-columns: 1fr; }
  .page-header { flex-direction: column; gap: 12px; }
  .form-grid { grid-template-columns: 1fr; }
  .product-pick-list { grid-template-columns: 1fr; }
  .lang-inputs { flex-direction: column; }
}
</style>