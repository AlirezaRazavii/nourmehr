<template>
  <div class="articles-admin">
    <!-- هدر و آمار -->
    <div class="page-head">
      <div>
        <h1>مدیریت مقالات</h1>
        <p>ایجاد، ویرایش، زمان‌بندی و سئوی مقالات</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" @click="showCategoriesModal = true">دسته‌بندی‌ها</button>
        <button class="btn primary" @click="$router.push('/admin/articles/new')">+ مقاله جدید</button>
      </div>
    </div>

    <!-- کارت‌های آمار -->
    <div class="stats-row">
      <div class="stat-card"><span class="stat-num">{{ stats.published }}</span><span class="stat-label">منتشرشده</span></div>
      <div class="stat-card"><span class="stat-num">{{ stats.drafts }}</span><span class="stat-label">پیش‌نویس</span></div>
      <div class="stat-card"><span class="stat-num">{{ stats.review }}</span><span class="stat-label">در انتظار بازبینی</span></div>
      <div class="stat-card"><span class="stat-num">{{ stats.scheduled }}</span><span class="stat-label">زمان‌بندی‌شده</span></div>
      <div class="stat-card"><span class="stat-num">{{ fmtNum(stats.totalViews) }}</span><span class="stat-label">مجموع بازدید</span></div>
    </div>

    <!-- فیلترها -->
    <div class="filter-row">
      <div class="search">
        <input v-model.trim="search" type="text" placeholder="جستجوی عنوان…" @keyup.enter="applyFilter" />
      </div>
      <div class="tabs">
        <button v-for="st in statusTabs" :key="st.value" class="tab" :class="{ active: status === st.value }" @click="setStatus(st.value)">{{ st.label }}</button>
      </div>
    </div>

    <!-- عملیات گروهی -->
    <div v-if="selected.length" class="bulk-bar">
      <span>{{ selected.length }} مورد انتخاب شد</span>
      <button class="btn small" @click="bulk('publish')">انتشار</button>
      <button class="btn small" @click="bulk('review')">ارسال به بازبینی</button>
      <button class="btn small" @click="bulk('draft')">پیش‌نویس</button>
      <button class="btn small" @click="bulk('archive')">آرشیو</button>
      <button class="btn small danger" @click="bulk('delete')">حذف</button>
    </div>

    <!-- جدول -->
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th style="width:36px"><input type="checkbox" :checked="allSelected" @change="toggleAll" /></th>
            <th>عنوان</th>
            <th>وضعیت</th>
            <th>اسلاگ fa / en</th>
            <th>بازدید</th>
            <th>به‌روزرسانی</th>
            <th style="width:130px"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="7" style="text-align:center;padding:40px">در حال بارگذاری…</td>
          </tr>
          <tr v-else-if="!articles.length">
            <td colspan="7" style="text-align:center;padding:40px;color:var(--nm-text-dim)">
              مقاله‌ای نیست. <router-link to="/admin/articles/new" style="color:var(--nm-gold-light)">اولین مقاله را بنویسید ←</router-link>
            </td>
          </tr>
          <tr v-for="a in articles" :key="a._id">
            <td><input type="checkbox" :value="a._id" v-model="selected" /></td>
            <td>
              <div class="title-cell">
                <span class="t">{{ a.title?.fa || a.title?.en }}</span>
                <span class="sub">{{ a.title?.en || '—' }}</span>
              </div>
            </td>
            <td><span class="status" :class="a.status">{{ statusLabel(a.status) }}</span></td>
            <td class="slug-cell">
              <code dir="ltr">{{ a.slug?.fa }}</code>
              <code dir="ltr" class="sub">{{ a.slug?.en }}</code>
            </td>
            <td>{{ fmtNum(a.viewsCount) }}</td>
            <td>{{ fmtDate(a.updatedAt) }}</td>
            <td class="row-actions">
              <button title="مشاهده" @click="view(a)">👁</button>
              <button title="ویرایش" @click="$router.push(`/admin/articles/${a._id}/edit`)">✏️</button>
              <button title="حذف" class="danger" @click="remove(a)">🗑</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- صفحه‌بندی -->
    <div v-if="meta.pages > 1" class="pagination">
      <button class="btn small" :disabled="meta.page <= 1" @click="goPage(meta.page - 1)">‹ قبلی</button>
      <span>صفحه {{ meta.page }} از {{ meta.pages }}</span>
      <button class="btn small" :disabled="meta.page >= meta.pages" @click="goPage(meta.page + 1)">بعدی ›</button>
    </div>

    <!-- مودال دسته‌بندی‌ها -->
    <div v-if="showCategoriesModal" class="modal-overlay" @click.self="showCategoriesModal = false">
      <div class="modal-content">
        <div class="modal-header">
          <h2>مدیریت دسته‌بندی‌ها</h2>
          <button class="modal-close" @click="showCategoriesModal = false">✕</button>
        </div>
        <div class="modal-body">
          <div class="cat-form">
            <input v-model="catForm.fa" type="text" class="form-input" dir="rtl" placeholder="نام فارسی" />
            <input v-model="catForm.en" type="text" class="form-input" dir="ltr" placeholder="English name" />
            <button class="btn primary small" @click="saveCategory">{{ catEditingId ? 'ذخیره' : 'افزودن' }}</button>
            <button v-if="catEditingId" class="btn small" @click="resetCatForm">انصراف</button>
          </div>
          <div class="cats-list">
            <div v-for="cat in categories" :key="cat._id" class="cat-row">
              <div>
                <strong>{{ cat.name?.fa }}</strong>
                <span v-if="cat.name?.en" class="en-title">{{ cat.name.en }}</span>
                <span class="cat-slug">/{{ cat.slug }}</span>
              </div>
              <div class="cat-actions">
                <button class="btn small" @click="startEditCat(cat)">ویرایش</button>
                <button class="btn small danger" @click="deleteCat(cat._id)">حذف</button>
              </div>
            </div>
            <div v-if="categories.length === 0" class="empty-cats">دسته‌بندی‌ای وجود ندارد.</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * AdminArticles — مدیریت مقالات
 */
import { ref, reactive, computed, onMounted, watch } from 'vue'
import {
  adminGetArticles, adminBulkArticles, adminDeleteArticle, adminArticleStats,
  adminGetCategories, adminCreateCategory, adminUpdateCategory, adminDeleteCategory
} from '../../services/articleApi'

const articles = ref([])
const loading = ref(true)
const selected = ref([])
const search = ref('')
const status = ref('')
const stats = reactive({ published: 0, drafts: 0, review: 0, scheduled: 0, totalViews: 0 })
const meta = reactive({ page: 1, limit: 50, total: 0, pages: 1 })
const categories = ref([])
const showCategoriesModal = ref(false)
const catEditingId = ref(null)
const catForm = reactive({ fa: '', en: '' })

const statusTabs = [
  { value: '', label: 'همه' },
  { value: 'published', label: 'منتشرشده' },
  { value: 'draft', label: 'پیش‌نویس' },
  { value: 'review', label: 'بازبینی' },
  { value: 'scheduled', label: 'زمان‌بندی' },
  { value: 'archived', label: 'آرشیو' }
]

const statusLabel = (s) => ({ draft: 'پیش‌نویس', review: 'بازبینی', scheduled: 'زمان‌بندی', published: 'منتشرشده', archived: 'آرشیو' }[s] || s)
const fmtNum = (n) => { const x = Number(n) || 0; return x >= 1000 ? (x / 1000).toFixed(1) + 'k' : String(x) }
const fmtDate = (d) => { try { return new Date(d).toLocaleDateString('fa-IR') } catch { return '' } }

const allSelected = computed(() => articles.value.length > 0 && selected.value.length === articles.value.length)

const load = async () => {
  loading.value = true
  try {
    const params = { page: meta.page, limit: meta.limit }
    if (status.value) params.status = status.value
    if (search.value) params.search = search.value
    const res = await adminGetArticles(params)
    if (res.success) {
      articles.value = res.data
      Object.assign(meta, res.meta)
    }
  } finally { loading.value = false }
}

const loadStats = async () => {
  try {
    const res = await adminArticleStats()
    if (res.success) Object.assign(stats, res.data)
  } catch { /* بی‌خطر */ }
}

const setStatus = (v) => { status.value = v; meta.page = 1; load() }
const applyFilter = () => { meta.page = 1; load() }
const goPage = (p) => { meta.page = p; load() }
const toggleAll = () => {
  selected.value = allSelected.value ? [] : articles.value.map(a => a._id)
}

const bulk = async (action) => {
  if (action === 'delete' && !confirm(`حذف ${selected.value.length} مقاله؟ این عمل بازگشت‌پذیر نیست.`)) return
  const res = await adminBulkArticles(action, selected.value)
  if (res.success) {
    selected.value = []
    load(); loadStats()
  }
}

const remove = async (a) => {
  if (!confirm(`حذف «${a.title?.fa}»؟`)) return
  const res = await adminDeleteArticle(a._id)
  if (res.success) { load(); loadStats() }
}

const view = (a) => {
  window.open(`/fa/news/${a.slug?.fa || a.slug?.en}`, '_blank')
}

/* ---------------------------- دسته‌بندی‌ها ---------------------------- */
const fetchCategories = async () => {
  try {
    const res = await adminGetCategories()
    if (res?.success) categories.value = res.data
  } catch (e) { console.error(e) }
}
const saveCategory = async () => {
  if (!catForm.fa) return alert('نام فارسی الزامی است')
  try {
    const payload = { name: { fa: catForm.fa, en: catForm.en } }
    if (catEditingId.value) {
      await adminUpdateCategory(catEditingId.value, payload)
    } else {
      await adminCreateCategory(payload)
    }
    resetCatForm()
    await fetchCategories()
  } catch (err) {
    alert(err.response?.data?.message || err.message)
  }
}
const startEditCat = (cat) => {
  catEditingId.value = cat._id
  catForm.fa = cat.name?.fa || ''
  catForm.en = cat.name?.en || ''
}
const resetCatForm = () => {
  catEditingId.value = null
  catForm.fa = ''
  catForm.en = ''
}
const deleteCat = async (id) => {
  if (!confirm('حذف این دسته‌بندی؟ مقالات آن به «بدون دسته» منتقل می‌شوند.')) return
  try {
    await adminDeleteCategory(id)
    await fetchCategories()
  } catch (err) {
    alert(err.response?.data?.message || err.message)
  }
}
watch(showCategoriesModal, (open) => { if (open) fetchCategories() })

onMounted(() => { load(); loadStats() })
</script>

<style scoped>
.articles-admin { padding: 24px; max-width: 1200px; margin: 0 auto; color: var(--nm-text); }
.page-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; margin-bottom: 22px; }
.page-head h1 { margin: 0 0 6px; font-size: 1.5rem; }
.page-head p { margin: 0; opacity: .6; font-size: .85rem; }
.head-actions { display: flex; gap: 10px; }

.btn { padding: 9px 20px; border-radius: 10px; border: 1px solid var(--nm-line-strong); background: transparent; color: var(--nm-text); font: inherit; font-size: .85rem; cursor: pointer; transition: all .2s; }
.btn:hover { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.btn.primary { background: var(--nm-gold-gradient); border: none; color: var(--nm-text-on-gold); font-weight: 700; }
.btn.small { padding: 6px 14px; font-size: .78rem; }
.btn.danger { border-color: color-mix(in srgb, var(--nm-status-danger) 40%, transparent); color: var(--nm-danger); }
.btn:disabled { opacity: .4; cursor: not-allowed; }

.stats-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 22px; }
.stat-card { background: var(--nm-admin-panel); border: 1px solid var(--nm-line); border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 4px; }
.stat-num { font-size: 1.5rem; font-weight: 800; color: var(--nm-gold-light); }
.stat-label { font-size: .78rem; opacity: .6; }

.filter-row { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 16px; }
.search input { padding: 10px 16px; border-radius: 10px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); color: var(--nm-text); font: inherit; min-width: 240px; outline: none; }
.tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.tab { padding: 7px 16px; border-radius: 999px; border: 1px solid var(--nm-line); background: transparent; color: var(--nm-text-dim); font: inherit; font-size: .8rem; cursor: pointer; }
.tab.active { background: color-mix(in srgb, var(--nm-gold) 18%, transparent); border-color: var(--nm-gold); color: var(--nm-gold-light); }

.bulk-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 12px 16px; margin-bottom: 14px; border-radius: 12px; background: color-mix(in srgb, var(--nm-gold) 8%, transparent); border: 1px solid color-mix(in srgb, var(--nm-gold) 30%, transparent); font-size: .85rem; }

.table-wrap { overflow-x: auto; border-radius: 14px; border: 1px solid var(--nm-line); }
table { width: 100%; border-collapse: collapse; font-size: .85rem; min-width: 760px; }
th { text-align: start; padding: 12px 14px; background: var(--nm-admin-panel); font-size: .75rem; opacity: .7; }
td { padding: 12px 14px; border-top: 1px solid var(--nm-line-soft); vertical-align: middle; }
.title-cell .t { display: block; font-weight: 600; line-height: 1.5; }
.title-cell .sub, .slug-cell .sub { display: block; font-size: .75rem; opacity: .5; }
.slug-cell code { font-size: .72rem; color: var(--nm-blue); background: color-mix(in srgb, var(--nm-blue) 8%, transparent); padding: 2px 8px; border-radius: 6px; }
.status { padding: 4px 12px; border-radius: 999px; font-size: .72rem; }
.status.published { background: color-mix(in srgb, var(--nm-status-success) 12%, transparent); color: var(--nm-status-success-bright); }
.status.draft { background: color-mix(in srgb, var(--nm-text) 8%, transparent); color: var(--nm-text-dim); }
.status.review { background: color-mix(in srgb, var(--nm-blue) 12%, transparent); color: var(--nm-blue); }
.status.scheduled { background: color-mix(in srgb, var(--nm-gold) 15%, transparent); color: var(--nm-gold-light); }
.status.archived { background: var(--nm-danger-soft); color: var(--nm-danger); }
.row-actions { white-space: nowrap; }
.row-actions button { background: none; border: none; cursor: pointer; font-size: 1rem; padding: 4px; opacity: .7; }
.row-actions button:hover { opacity: 1; }
.row-actions .danger:hover { color: var(--nm-danger); }

.pagination { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 18px; font-size: .85rem; }

/* مودال دسته‌بندی‌ها */
.modal-overlay { position: fixed; inset: 0; background: var(--nm-overlay); display: flex; align-items: center; justify-content: center; z-index: 2000; padding: 20px; }
.modal-content { width: 100%; max-width: 560px; max-height: 80vh; overflow-y: auto; border-radius: 20px; background: var(--nm-admin-dropdown); border: 1px solid var(--nm-line); }
.modal-header { display: flex; justify-content: space-between; align-items: center; padding: 18px 22px; border-bottom: 1px solid var(--nm-line-soft); }
.modal-header h2 { font-size: 1.1rem; margin: 0; }
.modal-close { width: 34px; height: 34px; border-radius: 50%; border: none; background: transparent; color: var(--nm-text); cursor: pointer; }
.modal-body { padding: 22px; }
.cat-form { display: flex; gap: 8px; margin-bottom: 18px; flex-wrap: wrap; }
.form-input { flex: 1; min-width: 140px; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; outline: none; }
.cats-list { display: flex; flex-direction: column; gap: 8px; }
.cat-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 12px 16px; border-radius: 12px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line-soft); }
.cat-slug { font-size: .75rem; opacity: .4; margin-inline-start: 8px; direction: ltr; display: inline-block; }
.en-title { display: block; font-size: .8rem; color: var(--nm-text-faint); }
.cat-actions { display: flex; gap: 6px; flex-shrink: 0; }
.empty-cats { text-align: center; padding: 24px; opacity: .5; font-size: .85rem; }
</style>
