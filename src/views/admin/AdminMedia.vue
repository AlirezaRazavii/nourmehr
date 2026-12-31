<script setup>
/**
 * AdminMedia — کتابخانهٔ رسانهٔ پنل ادمین
 * انبارهای رسانه (products / articles / hero) یک‌جا دیده می‌شوند.
 * فقط فایل‌های «یتیم» قابل انتخاب و حذف‌اند؛ سرور هم خودش دوباره بررسی می‌کند.
 * حذف = انتقال به سطل زباله با ۳۰ روز مهلت بازگردانی (تب سطل در قدم بعد).
 */
import { ref, computed, onMounted } from 'vue'
import {
  getMedia, getMediaStats, getMediaUsage, deleteMedia, purgeOrphans,
} from '../../services/mediaApi'

const loading = ref(true)
const busy = ref(false)
const items = ref([])
const stats = ref(null)
const toast = ref('')

const filters = ref({ store: '', status: 'all', q: '', sort: 'newest', page: 1, size: 60 })
const meta = ref({ total: 0, totalPages: 1, scan: null, truncated: false })

const selected = ref([])
const usageModal = ref(null)
const confirmModal = ref(null)
const resultsModal = ref(null)
const orphanPreview = ref(null)

const STORE_LABEL = { products: 'محصولات', articles: 'مقالات', hero: 'هیرو (دیتابیس)' }
const STATUS_REASON = {
  protected: 'اسنپ‌شات سفارش — محافظت‌شده',
  'in-use': 'در حال استفاده',
  missing: 'فایل پیدا نشد',
  conflict: 'هم‌نام در سطل موجود است',
  invalid: 'کلید نامعتبر',
  'read-error': 'خواندن ممکن نشد',
  'trash-error': 'نوشتن در سطل ممکن نشد',
  'doc-error': 'ثبت در سطل ممکن نشد',
  'remove-error': 'حذف اصل ممکن نشد',
  trashed: 'به سطل رفت',
}

const showToast = (m) => { toast.value = m; setTimeout(() => { toast.value = '' }, 3200) }

const fmtBytes = (n) => {
  const b = Number(n) || 0
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(2)} MB`
}
const fmtNum = (n) => Number(n || 0).toLocaleString('fa-IR')
const fmtDate = (v) => { try { return new Date(v).toLocaleDateString('fa-IR') } catch (e) { return '' } }

const selectableOnPage = computed(() => items.value.filter((i) => i.orphan))
const allSelected = computed(() =>
  selectableOnPage.value.length > 0 &&
  selectableOnPage.value.every((i) => selected.value.includes(i.key))
)
const selectedBytes = computed(() =>
  items.value.filter((i) => selected.value.includes(i.key)).reduce((n, i) => n + i.size, 0)
)

const load = async (refresh = false) => {
  loading.value = true
  try {
    const params = { ...filters.value }
    if (refresh) params.refresh = 1
    const [listRes, statRes] = await Promise.all([
      getMedia(params),
      getMediaStats(refresh),
    ])
    const l = listRes.data ?? listRes
    const s = statRes.data ?? statRes
    items.value = Array.isArray(l.data) ? l.data : []
    meta.value = { total: l.total || 0, totalPages: l.totalPages || 1, scan: l.scan || null, truncated: !!l.truncated }
    stats.value = s
    selected.value = selected.value.filter((k) => items.value.some((i) => i.key === k && i.orphan))
  } catch (e) {
    showToast('خطا در خواندن کتابخانهٔ رسانه')
  } finally {
    loading.value = false
  }
}

const applyFilters = () => { filters.value.page = 1; load() }
const goPage = (p) => {
  const n = Math.min(Math.max(1, p), meta.value.totalPages)
  if (n === filters.value.page) return
  filters.value.page = n
  load()
}

const toggle = (key) => {
  const i = selected.value.indexOf(key)
  if (i >= 0) selected.value.splice(i, 1)
  else selected.value.push(key)
}
const toggleAll = () => {
  if (allSelected.value) selected.value = []
  else selected.value = selectableOnPage.value.map((i) => i.key)
}

const openUsage = async (item) => {
  usageModal.value = { key: item.key, filename: item.filename, loading: true, usages: [], url: item.url }
  try {
    const res = await getMediaUsage(item.key)
    const d = res.data ?? res
    usageModal.value = { ...usageModal.value, loading: false, usages: d.usages || [], url: d.url || item.url }
  } catch (e) {
    usageModal.value.loading = false
    showToast('خطا در بررسی ارجاع‌ها')
  }
}

const askDelete = () => {
  if (!selected.value.length) return
  confirmModal.value = { keys: [...selected.value], bytes: selectedBytes.value }
}

const doDelete = async () => {
  if (!confirmModal.value) return
  busy.value = true
  try {
    const res = await deleteMedia(confirmModal.value.keys, 'manual')
    const d = res.data ?? res
    confirmModal.value = null
    resultsModal.value = d
    selected.value = []
    await load(true)
  } catch (e) {
    showToast('خطا در حذف رسانه')
  } finally {
    busy.value = false
  }
}

const previewOrphans = async () => {
  busy.value = true
  try {
    const res = await purgeOrphans({ minAgeDays: 7, dryRun: true })
    orphanPreview.value = res.data ?? res
  } catch (e) {
    showToast('خطا در بررسی یتیم‌ها')
  } finally {
    busy.value = false
  }
}

const runOrphans = async () => {
  busy.value = true
  try {
    const res = await purgeOrphans({ minAgeDays: 7 })
    const d = res.data ?? res
    orphanPreview.value = null
    resultsModal.value = d
    await load(true)
  } catch (e) {
    const msg = e?.response?.data?.message
    showToast(msg || 'خطا در پاک‌سازی یتیم‌ها')
  } finally {
    busy.value = false
  }
}

onMounted(() => load())
</script>

<template>
  <div class="admin-media">
    <div class="page-header">
      <div>
        <h1 class="page-title">مدیریت رسانه</h1>
        <p class="page-subtitle">همهٔ تصاویر آپلودشده — محصولات، مقالات و هیرو</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" :disabled="loading || busy" @click="load(true)">↻ بازبینی</button>
        <button class="btn warn" :disabled="loading || busy" @click="previewOrphans">🧹 پاک‌سازی یتیم‌ها</button>
        <router-link to="/admin/media/trash" class="btn ghost">🗑 سطل زباله</router-link>
      </div>
    </div>

    <!-- آمار -->
    <div v-if="stats" class="stat-grid">
      <div class="stat-card">
        <span class="stat-label">کل فایل‌ها</span>
        <b class="stat-value">{{ fmtNum(stats.total.count) }}</b>
        <small>{{ fmtBytes(stats.total.bytes) }}</small>
      </div>
      <div class="stat-card ok">
        <span class="stat-label">در حال استفاده</span>
        <b class="stat-value">{{ fmtNum(stats.referenced) }}</b>
        <small>قابل حذف نیست</small>
      </div>
      <div class="stat-card warn">
        <span class="stat-label">یتیم (بی‌استفاده)</span>
        <b class="stat-value">{{ fmtNum(stats.orphans.count) }}</b>
        <small>{{ fmtBytes(stats.orphans.bytes) }}</small>
      </div>
      <div class="stat-card lock">
        <span class="stat-label">محافظت‌شده</span>
        <b class="stat-value">{{ fmtNum(stats.protectedFiles) }}</b>
        <small>عکس سفارش‌ها</small>
      </div>
      <div class="stat-card trash">
        <span class="stat-label">سطل زباله</span>
        <b class="stat-value">{{ fmtNum(stats.trash.count) }}</b>
        <small>{{ fmtBytes(stats.trash.bytes) }} · {{ fmtNum(stats.trash.retentionDays) }} روز مهلت</small>
      </div>
    </div>

    <p v-if="stats" class="notice">{{ stats.note }}</p>

    <!-- فیلترها -->
    <div class="filters">
      <label class="field">
        <span>انبار</span>
        <select v-model="filters.store" @change="applyFilters">
          <option value="">همه</option>
          <option v-for="(lbl, key) in STORE_LABEL" :key="key" :value="key">{{ lbl }}</option>
        </select>
      </label>
      <label class="field">
        <span>وضعیت</span>
        <select v-model="filters.status" @change="applyFilters">
          <option value="all">همه</option>
          <option value="orphan">یتیم</option>
          <option value="used">در استفاده</option>
          <option value="protected">محافظت‌شده</option>
        </select>
      </label>
      <label class="field">
        <span>ترتیب</span>
        <select v-model="filters.sort" @change="applyFilters">
          <option value="newest">جدیدترین</option>
          <option value="oldest">قدیمی‌ترین</option>
          <option value="largest">بزرگ‌ترین</option>
          <option value="smallest">کوچک‌ترین</option>
          <option value="name">نام فایل</option>
        </select>
      </label>
      <label class="field grow">
        <span>جست‌وجوی نام فایل</span>
        <input v-model="filters.q" type="text" dir="ltr" placeholder="مثلاً product-1785…" @keyup.enter="applyFilters" />
      </label>
      <button class="btn ghost" :disabled="loading" @click="applyFilters">اعمال</button>
    </div>

    <!-- نوار انتخاب -->
    <div class="sel-bar">
      <label class="check">
        <input type="checkbox" :checked="allSelected" :disabled="!selectableOnPage.length" @change="toggleAll" />
        <span>انتخاب یتیم‌های این صفحه</span>
      </label>
      <span class="sel-info">
        {{ fmtNum(selected.length) }} انتخاب · {{ fmtBytes(selectedBytes) }}
      </span>
      <button class="btn danger" :disabled="!selected.length || busy" @click="askDelete">🗑 انتقال به سطل</button>
    </div>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <span>در حال بارگذاری…</span>
    </div>

    <template v-else>
      <div v-if="!items.length" class="empty-state">فایلی با این فیلترها پیدا نشد.</div>

      <div v-else class="media-grid">
        <div v-for="it in items" :key="it.key" class="media-card" :class="{ picked: selected.includes(it.key) }">
          <div class="thumb">
            <img :src="it.url" :alt="it.filename" loading="lazy" decoding="async" />
            <label v-if="it.orphan" class="pick">
              <input type="checkbox" :checked="selected.includes(it.key)" @change="toggle(it.key)" />
            </label>
            <span v-else class="lock-badge" :title="it.protectedRef ? 'عکس تاریخی سفارش' : 'در حال استفاده'">🔒</span>
          </div>
          <div class="card-body">
            <span class="fname" :title="it.filename" dir="ltr">{{ it.filename }}</span>
            <div class="tags">
              <span class="tag store">{{ STORE_LABEL[it.store] || it.store }}</span>
              <span v-if="it.protectedRef" class="tag lock">محافظت‌شده</span>
              <span v-else-if="it.orphan" class="tag orphan">یتیم</span>
              <span v-else class="tag used">{{ fmtNum(it.refsCount) }} ارجاع</span>
            </div>
            <div class="meta-row">
              <span>{{ fmtBytes(it.size) }}</span>
              <span>{{ fmtDate(it.mtime) }}</span>
            </div>
            <button class="btn tiny" @click="openUsage(it)">کجا استفاده شده؟</button>
          </div>
        </div>
      </div>

      <div v-if="meta.totalPages > 1" class="pager">
        <button class="btn ghost" :disabled="filters.page <= 1" @click="goPage(filters.page - 1)">قبلی</button>
        <span>صفحهٔ {{ fmtNum(filters.page) }} از {{ fmtNum(meta.totalPages) }} · {{ fmtNum(meta.total) }} فایل</span>
        <button class="btn ghost" :disabled="filters.page >= meta.totalPages" @click="goPage(filters.page + 1)">بعدی</button>
      </div>

      <p v-if="meta.truncated" class="notice">تعداد فایل‌ها از سقف نمایش بیشتر است؛ فیلتر انبار را محدود کنید.</p>
    </template>

    <!-- مودال ارجاع‌ها -->
    <div v-if="usageModal" class="modal-backdrop" @click.self="usageModal = null">
      <div class="modal">
        <div class="modal-head">
          <b>ارجاع‌های این فایل</b>
          <button class="btn tiny" @click="usageModal = null">بستن ✕</button>
        </div>
        <p class="modal-file" dir="ltr">{{ usageModal.filename }}</p>
        <div v-if="usageModal.loading" class="loading-state"><div class="spinner"></div></div>
        <template v-else>
          <p v-if="!usageModal.usages.length" class="hint">هیچ ارجاعی پیدا نشد — این فایل یتیم است.</p>
          <ul v-else class="usage-list">
            <li v-for="(u, i) in usageModal.usages" :key="i">
              <span class="u-label">{{ u.label }}</span>
              <span class="u-title">{{ u.title }}</span>
              <code class="u-field" dir="ltr">{{ u.field }}</code>
              <span v-if="u.protected" class="tag lock">محافظت‌شده</span>
              <router-link v-if="u.link" :to="u.link" class="u-link">مشاهده</router-link>
            </li>
          </ul>
        </template>
      </div>
    </div>

    <!-- تأیید حذف -->
    <div v-if="confirmModal" class="modal-backdrop" @click.self="confirmModal = null">
      <div class="modal">
        <div class="modal-head">
          <b>انتقال به سطل زباله</b>
          <button class="btn tiny" @click="confirmModal = null">بستن ✕</button>
        </div>
        <p class="hint">
          {{ fmtNum(confirmModal.keys.length) }} فایل ({{ fmtBytes(confirmModal.bytes) }}) به سطل می‌رود.
          تا ۳۰ روز قابل بازگردانی است؛ بعد از آن قطعی حذف می‌شود.
        </p>
        <div class="modal-actions">
          <button class="btn danger" :disabled="busy" @click="doDelete">{{ busy ? 'در حال انجام…' : 'تأیید و انتقال' }}</button>
          <button class="btn ghost" :disabled="busy" @click="confirmModal = null">انصراف</button>
        </div>
      </div>
    </div>

    <!-- پیش‌نمایش یتیم‌ها -->
    <div v-if="orphanPreview" class="modal-backdrop" @click.self="orphanPreview = null">
      <div class="modal">
        <div class="modal-head">
          <b>پاک‌سازی یتیم‌ها</b>
          <button class="btn tiny" @click="orphanPreview = null">بستن ✕</button>
        </div>
        <p class="hint">
          {{ fmtNum(orphanPreview.count) }} فایل بی‌استفاده که بیش از {{ fmtNum(orphanPreview.minAgeDays) }} روز
          از ساختشان گذشته — مجموع {{ fmtBytes(orphanPreview.bytes) }}.
        </p>
        <p class="hint">فایل‌های تازه‌تر دست‌نخورده می‌مانند (شاید همین الان آپلود شده و هنوز ذخیره نشده باشند).</p>
        <div class="modal-actions">
          <button class="btn warn" :disabled="busy || !orphanPreview.count" @click="runOrphans">انتقال همه به سطل</button>
          <button class="btn ghost" :disabled="busy" @click="orphanPreview = null">انصراف</button>
        </div>
      </div>
    </div>

    <!-- نتیجهٔ عملیات -->
    <div v-if="resultsModal" class="modal-backdrop" @click.self="resultsModal = null">
      <div class="modal">
        <div class="modal-head">
          <b>نتیجهٔ عملیات</b>
          <button class="btn tiny" @click="resultsModal = null">بستن ✕</button>
        </div>
        <p class="hint">
          {{ fmtNum(resultsModal.trashedCount) }} فایل به سطل رفت · {{ fmtBytes(resultsModal.freedBytes) }}
        </p>
        <ul class="result-list">
          <li v-for="(r, i) in (resultsModal.results || [])" :key="i" :class="r.status">
            <code dir="ltr">{{ r.key }}</code>
            <span>{{ STATUS_REASON[r.status] || r.status }}</span>
          </li>
        </ul>
      </div>
    </div>

    <transition name="fade">
      <div v-if="toast" class="toast">{{ toast }}</div>
    </transition>
  </div>
</template>

<style scoped>
.admin-media { display: flex; flex-direction: column; gap: 18px; }
.page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
.page-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
.page-subtitle { font-size: .9rem; opacity: .5; margin: 4px 0 0; }
.head-actions { display: flex; gap: 10px; flex-wrap: wrap; }

.btn { padding: 9px 16px; border-radius: 10px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: .85rem; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
.btn:disabled { opacity: .45; cursor: not-allowed; }
.btn.ghost:hover:not(:disabled) { background: color-mix(in srgb, var(--nm-text) 10%, transparent); }
.btn.warn { border-color: color-mix(in srgb, var(--nm-status-warning) 45%, transparent); color: var(--nm-warning); }
.btn.danger { border-color: color-mix(in srgb, var(--nm-status-danger) 45%, transparent); color: var(--nm-danger); background: var(--nm-danger-soft); }
.btn.tiny { padding: 5px 10px; font-size: .74rem; }

.stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
.stat-card { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; border-radius: 14px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.stat-label { font-size: .76rem; opacity: .6; }
.stat-value { font-size: 1.5rem; font-weight: 800; color: var(--nm-text); }
.stat-card small { font-size: .72rem; opacity: .5; }
.stat-card.ok { border-color: color-mix(in srgb, var(--nm-status-success) 30%, transparent); }
.stat-card.ok .stat-value { color: var(--nm-status-success-bright); }
.stat-card.warn { border-color: color-mix(in srgb, var(--nm-status-warning) 35%, transparent); }
.stat-card.warn .stat-value { color: var(--nm-warning); }
.stat-card.lock { border-color: color-mix(in srgb, var(--nm-blue) 30%, transparent); }
.stat-card.lock .stat-value { color: var(--nm-blue); }
.stat-card.trash { border-color: color-mix(in srgb, var(--nm-gold) 35%, transparent); }
.stat-card.trash .stat-value { color: var(--nm-gold-light); }

.notice { margin: 0; font-size: .78rem; line-height: 1.9; opacity: .55; }
.hint { font-size: .82rem; line-height: 1.9; opacity: .7; margin: 0 0 10px; }

.filters { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; padding: 14px; border-radius: 14px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.field { display: flex; flex-direction: column; gap: 6px; font-size: .78rem; }
.field span { opacity: .6; }
.field.grow { flex: 1; min-width: 180px; }
.field input, .field select {
  height: auto; min-height: 40px; line-height: normal; padding: 9px 12px;
  border-radius: 10px; background: var(--nm-admin-field-bg); border: 1px solid var(--nm-line-strong);
  color: var(--nm-text); font-family: inherit; font-size: .85rem; outline: none;
}
.field select { padding-inline-end: 30px; cursor: pointer; appearance: none; -webkit-appearance: none;
  background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%23c5a059' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: left 10px center; background-size: 11px 8px; }
.field select option { background: var(--nm-admin-panel-solid); color: var(--nm-text); }
.field input:focus, .field select:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }

.sel-bar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--nm-gold) 6%, transparent); border: 1px solid color-mix(in srgb, var(--nm-gold) 22%, transparent); }
.check { display: inline-flex; align-items: center; gap: 8px; font-size: .84rem; cursor: pointer; }
.check input { width: 16px; height: 16px; accent-color: var(--nm-gold); cursor: pointer; }
.sel-info { font-size: .8rem; opacity: .7; margin-inline-start: auto; }

.loading-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 50px 0; color: var(--nm-text-dim); }
.spinner { width: 34px; height: 34px; border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent); border-top-color: var(--nm-gold); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.empty-state { text-align: center; padding: 50px 0; opacity: .5; }

.media-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
.media-card { display: flex; flex-direction: column; border-radius: 14px; overflow: hidden; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); transition: border-color .25s ease; }
.media-card.picked { border-color: color-mix(in srgb, var(--nm-gold) 70%, transparent); box-shadow: 0 0 0 1px color-mix(in srgb, var(--nm-gold) 35%, transparent); }
.thumb { position: relative; aspect-ratio: 1 / 1; background: var(--nm-bg-admin); }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pick { position: absolute; top: 8px; inset-inline-start: 8px; display: flex; padding: 4px; border-radius: 8px; background: rgba(5,7,13,.7); }
.pick input { width: 17px; height: 17px; accent-color: var(--nm-gold); cursor: pointer; }
.lock-badge { position: absolute; top: 8px; inset-inline-start: 8px; font-size: .8rem; padding: 3px 7px; border-radius: 8px; background: rgba(5,7,13,.75); color: var(--nm-on-image-text); }
.card-body { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px 12px; }
.fname { font-size: .72rem; opacity: .75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tags { display: flex; gap: 5px; flex-wrap: wrap; }
.tag { font-size: .66rem; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--nm-line-strong); }
.tag.store { color: var(--nm-text-dim); }
.tag.orphan { color: var(--nm-warning); border-color: color-mix(in srgb, var(--nm-status-warning) 40%, transparent); background: color-mix(in srgb, var(--nm-status-warning) 10%, transparent); }
.tag.used { color: var(--nm-status-success-bright); border-color: color-mix(in srgb, var(--nm-status-success) 35%, transparent); background: color-mix(in srgb, var(--nm-status-success) 8%, transparent); }
.tag.lock { color: var(--nm-blue); border-color: color-mix(in srgb, var(--nm-blue) 35%, transparent); background: color-mix(in srgb, var(--nm-blue) 10%, transparent); }
.meta-row { display: flex; justify-content: space-between; font-size: .7rem; opacity: .5; }

.pager { display: flex; align-items: center; justify-content: center; gap: 14px; font-size: .82rem; opacity: .8; flex-wrap: wrap; }

.modal-backdrop { position: fixed; inset: 0; z-index: 2000; background: var(--nm-overlay); display: flex; align-items: center; justify-content: center; padding: 20px; }
.modal { width: min(620px, 94vw); max-height: 86vh; overflow-y: auto; padding: 20px; border-radius: 16px; background: var(--nm-admin-panel-solid); border: 1px solid var(--nm-line-strong); }
.modal-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; }
.modal-file { font-size: .76rem; opacity: .6; margin: 0 0 12px; overflow: hidden; text-overflow: ellipsis; }
.modal-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 6px; }
.usage-list, .result-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.usage-list li { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 12px; border-radius: 10px; background: var(--nm-admin-panel); font-size: .8rem; }
.u-label { color: var(--nm-gold-light); }
.u-title { flex: 1; min-width: 100px; }
.u-field { font-size: .68rem; opacity: .55; }
.u-link { color: var(--nm-blue); text-decoration: none; font-size: .76rem; }
.result-list li { display: flex; justify-content: space-between; gap: 10px; padding: 8px 12px; border-radius: 9px; background: var(--nm-admin-panel); font-size: .76rem; }
.result-list li.trashed { border-inline-start: 3px solid var(--nm-status-success-bright); }
.result-list li:not(.trashed) { border-inline-start: 3px solid var(--nm-status-warning); }
.result-list code { opacity: .7; overflow: hidden; text-overflow: ellipsis; }

.toast { position: fixed; bottom: 24px; inset-inline-start: 24px; z-index: 3000; padding: 12px 18px; border-radius: 12px; background: var(--nm-admin-panel-solid); border: 1px solid color-mix(in srgb, var(--nm-gold) 40%, transparent); color: var(--nm-gold-light); font-size: .85rem; }
.fade-enter-active, .fade-leave-active { transition: opacity .25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

@media (max-width: 640px) {
  .media-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
  .sel-info { margin-inline-start: 0; }
}
</style>