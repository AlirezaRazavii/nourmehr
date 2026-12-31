<script setup>
/**
 * AdminMediaTrash — سطل زبالهٔ رسانه
 * فایل‌های حذف‌شده تا ۳۰ روز اینجا می‌مانند؛ بازگردانی یا حذف قطعی.
 * تامبنیل‌ها با blob گرفته می‌شوند چون فایل سطل سرو عمومی ندارد و
 * توکن ادمین در هدر Authorization است (نه کوکی).
 */
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { getTrash, restoreTrash, purgeTrash, getTrashThumb } from '../../services/mediaApi'

const loading = ref(true)
const busy = ref(false)
const items = ref([])
const meta = ref({ total: 0, totalPages: 1, retentionDays: 30 })
const filters = ref({ store: '', q: '', page: 1, size: 60 })
const selected = ref([])
const thumbs = ref({})
const toast = ref('')
const confirmRestore = ref(null)
const confirmPurge = ref(null)
const results = ref(null)

let thumbUrls = []
let gen = 0

const STORE_LABEL = { products: 'محصولات', articles: 'مقالات', hero: 'هیرو (دیتابیس)' }
const REASON_LABEL = { manual: 'حذف دستی', orphan: 'پاک‌سازی یتیم', auto: 'حذف خودکار' }
const STATUS_LABEL = {
  restored: 'بازگردانی شد', purged: 'قطعی حذف شد', missing: 'در سطل نیست',
  conflict: 'هم‌نام در کتابخانه موجود است', 'read-error': 'فایل سطل پیدا نشد',
  'restore-error': 'بازگردانی ممکن نشد',
}

const showToast = (m) => { toast.value = m; setTimeout(() => { toast.value = '' }, 3200) }
const fmtNum = (n) => Number(n || 0).toLocaleString('fa-IR')
const fmtBytes = (n) => {
  const b = Number(n) || 0
  if (b < 1024) return `${b} B`
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1048576).toFixed(2)} MB`
}
const fmtDate = (v) => { try { return new Date(v).toLocaleDateString('fa-IR') } catch (e) { return '' } }

const allSelected = computed(() =>
  items.value.length > 0 && items.value.every((i) => selected.value.includes(i.key))
)
const selectedBytes = computed(() =>
  items.value.filter((i) => selected.value.includes(i.key)).reduce((n, i) => n + i.size, 0)
)
const totalBytes = computed(() => items.value.reduce((n, i) => n + i.size, 0))

const clearThumbs = () => {
  thumbUrls.forEach((u) => { try { URL.revokeObjectURL(u) } catch (e) { /* ignore */ } })
  thumbUrls = []
  thumbs.value = {}
}

const loadThumbs = async (list, myGen) => {
  for (const it of list) {
    if (myGen !== gen) return
    if (!it.filePresent) continue
    try {
      const res = await getTrashThumb(it.key)
      if (myGen !== gen) return
      const url = URL.createObjectURL(res.data)
      thumbUrls.push(url)
      thumbs.value = { ...thumbs.value, [it.key]: url }
    } catch (e) { /* پیش‌نمایش ناموفق مهم نیست */ }
  }
}

const load = async () => {
  loading.value = true
  gen += 1
  const myGen = gen
  clearThumbs()
  try {
    const res = await getTrash({ ...filters.value })
    const d = res.data ?? res
    items.value = Array.isArray(d.data) ? d.data : []
    meta.value = { total: d.total || 0, totalPages: d.totalPages || 1, retentionDays: d.retentionDays || 30 }
    selected.value = []
    loadThumbs(items.value, myGen)
  } catch (e) {
    showToast('خطا در خواندن سطل زباله')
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
  else selected.value = items.value.map((i) => i.key)
}

const askRestore = () => {
  const keys = selected.value.filter((k) => {
    const it = items.value.find((x) => x.key === k)
    return it && it.filePresent
  })
  if (!keys.length) { showToast('فایل قابل بازگردانی انتخاب نشده است'); return }
  confirmRestore.value = { keys }
}
const askPurge = (all = false) => {
  if (!all && !selected.value.length) return
  confirmPurge.value = all ? { all: true } : { keys: [...selected.value] }
}

const doRestore = async () => {
  busy.value = true
  try {
    const res = await restoreTrash(confirmRestore.value.keys)
    results.value = { kind: 'restore', ...(res.data ?? res) }
    confirmRestore.value = null
    await load()
  } catch (e) {
    showToast('خطا در بازگردانی')
  } finally { busy.value = false }
}

const doPurge = async () => {
  busy.value = true
  try {
    const res = await purgeTrash(confirmPurge.value)
    results.value = { kind: 'purge', ...(res.data ?? res) }
    confirmPurge.value = null
    await load()
  } catch (e) {
    showToast(e?.response?.data?.message || 'خطا در حذف قطعی')
  } finally { busy.value = false }
}

onMounted(load)
onBeforeUnmount(() => { gen += 1; clearThumbs() })
</script>

<template>
  <div class="admin-trash">
    <div class="page-header">
      <div>
        <h1 class="page-title">سطل زبالهٔ رسانه</h1>
        <p class="page-subtitle">
          فایل‌های حذف‌شده تا {{ fmtNum(meta.retentionDays) }} روز قابل بازگردانی‌اند؛ بعد از آن خودکار پاک می‌شوند.
        </p>
      </div>
      <div class="head-actions">
        <router-link to="/admin/media" class="btn ghost">← کتابخانهٔ رسانه</router-link>
        <button class="btn ghost" :disabled="loading || busy" @click="load">↻ بازبینی</button>
        <button class="btn danger" :disabled="loading || busy || !meta.total" @click="askPurge(true)">🔥 خالی‌کردن سطل</button>
      </div>
    </div>

    <div class="sum-bar">
      <span><b>{{ fmtNum(meta.total) }}</b> فایل در سطل</span>
      <span>{{ fmtBytes(totalBytes) }} در این صفحه</span>
      <span class="warn-text">حذف قطعی برگشت‌پذیر نیست</span>
    </div>

    <div class="filters">
      <label class="field">
        <span>انبار</span>
        <select v-model="filters.store" @change="applyFilters">
          <option value="">همه</option>
          <option v-for="(lbl, key) in STORE_LABEL" :key="key" :value="key">{{ lbl }}</option>
        </select>
      </label>
      <label class="field grow">
        <span>جست‌وجوی نام فایل</span>
        <input v-model="filters.q" type="text" dir="ltr" placeholder="مثلاً product-1785…" @keyup.enter="applyFilters" />
      </label>
      <button class="btn ghost" :disabled="loading" @click="applyFilters">اعمال</button>
    </div>

    <div class="sel-bar">
      <label class="check">
        <input type="checkbox" :checked="allSelected" :disabled="!items.length" @change="toggleAll" />
        <span>انتخاب همهٔ این صفحه</span>
      </label>
      <span class="sel-info">{{ fmtNum(selected.length) }} انتخاب · {{ fmtBytes(selectedBytes) }}</span>
      <button class="btn ok" :disabled="!selected.length || busy" @click="askRestore">↩ بازگردانی</button>
      <button class="btn danger" :disabled="!selected.length || busy" @click="askPurge(false)">🗑 حذف قطعی</button>
    </div>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <span>در حال بارگذاری…</span>
    </div>

    <template v-else>
      <div v-if="!items.length" class="empty-state">سطل زباله خالی است.</div>

      <div v-else class="trash-grid">
        <div v-for="it in items" :key="it.key" class="trash-card" :class="{ picked: selected.includes(it.key) }">
          <div class="thumb">
            <img v-if="thumbs[it.key]" :src="thumbs[it.key]" :alt="it.filename" decoding="async" />
            <span v-else class="ph">{{ it.filePresent ? '…' : '✕' }}</span>
            <label class="pick">
              <input type="checkbox" :checked="selected.includes(it.key)" @change="toggle(it.key)" />
            </label>
            <span class="days" :class="{ urgent: it.daysLeft <= 3 }">{{ fmtNum(it.daysLeft) }} روز</span>
          </div>
          <div class="card-body">
            <span class="fname" :title="it.filename" dir="ltr">{{ it.filename }}</span>
            <div class="tags">
              <span class="tag">{{ STORE_LABEL[it.store] || it.store }}</span>
              <span class="tag reason">{{ REASON_LABEL[it.reason] || it.reason }}</span>
              <span v-if="!it.filePresent" class="tag bad">فایل نیست</span>
            </div>
            <div class="meta-row">
              <span>{{ fmtBytes(it.size) }}</span>
              <span>{{ fmtDate(it.deletedAt) }}</span>
            </div>
            <small v-if="it.deletedBy" class="by">توسط {{ it.deletedBy }}</small>
          </div>
        </div>
      </div>

      <div v-if="meta.totalPages > 1" class="pager">
        <button class="btn ghost" :disabled="filters.page <= 1" @click="goPage(filters.page - 1)">قبلی</button>
        <span>صفحهٔ {{ fmtNum(filters.page) }} از {{ fmtNum(meta.totalPages) }}</span>
        <button class="btn ghost" :disabled="filters.page >= meta.totalPages" @click="goPage(filters.page + 1)">بعدی</button>
      </div>
    </template>

    <div v-if="confirmRestore" class="modal-backdrop" @click.self="confirmRestore = null">
      <div class="modal">
        <div class="modal-head">
          <b>بازگردانی فایل‌ها</b>
          <button class="btn tiny" @click="confirmRestore = null">بستن ✕</button>
        </div>
        <p class="hint">{{ fmtNum(confirmRestore.keys.length) }} فایل به کتابخانه برمی‌گردد و لینک قبلی‌اش دوباره کار می‌کند.</p>
        <div class="modal-actions">
          <button class="btn ok" :disabled="busy" @click="doRestore">{{ busy ? 'در حال انجام…' : 'تأیید بازگردانی' }}</button>
          <button class="btn ghost" :disabled="busy" @click="confirmRestore = null">انصراف</button>
        </div>
      </div>
    </div>

    <div v-if="confirmPurge" class="modal-backdrop" @click.self="confirmPurge = null">
      <div class="modal">
        <div class="modal-head">
          <b>حذف قطعی</b>
          <button class="btn tiny" @click="confirmPurge = null">بستن ✕</button>
        </div>
        <p class="hint danger-text">
          {{ confirmPurge.all ? 'همهٔ فایل‌های سطل' : fmtNum(confirmPurge.keys.length) + ' فایل' }}
          برای همیشه پاک می‌شوند. این کار برگشت‌پذیر نیست.
        </p>
        <div class="modal-actions">
          <button class="btn danger" :disabled="busy" @click="doPurge">{{ busy ? 'در حال حذف…' : 'تأیید حذف قطعی' }}</button>
          <button class="btn ghost" :disabled="busy" @click="confirmPurge = null">انصراف</button>
        </div>
      </div>
    </div>

    <div v-if="results" class="modal-backdrop" @click.self="results = null">
      <div class="modal">
        <div class="modal-head">
          <b>نتیجهٔ عملیات</b>
          <button class="btn tiny" @click="results = null">بستن ✕</button>
        </div>
        <p class="hint">
          <template v-if="results.kind === 'restore'">
            {{ fmtNum(results.restoredCount) }} فایل بازگردانی شد · {{ fmtBytes(results.restoredBytes) }}
          </template>
          <template v-else>
            {{ fmtNum(results.purgedCount) }} فایل قطعی حذف شد · {{ fmtBytes(results.freedBytes) }} آزاد شد
          </template>
        </p>
        <ul class="result-list">
          <li v-for="(r, i) in (results.results || [])" :key="i" :class="r.status">
            <code dir="ltr">{{ r.key }}</code>
            <span>{{ STATUS_LABEL[r.status] || r.status }}</span>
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
.admin-trash { display: flex; flex-direction: column; gap: 18px; }
.page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
.page-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
.page-subtitle { font-size: .9rem; opacity: .5; margin: 4px 0 0; }
.head-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }

.btn { padding: 9px 16px; border-radius: 10px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: .85rem; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
.btn:disabled { opacity: .45; cursor: not-allowed; }
.btn.ghost:hover:not(:disabled) { background: color-mix(in srgb, var(--nm-text) 10%, transparent); }
.btn.ok { border-color: color-mix(in srgb, var(--nm-status-success) 45%, transparent); color: var(--nm-status-success-bright); background: color-mix(in srgb, var(--nm-status-success) 8%, transparent); }
.btn.danger { border-color: color-mix(in srgb, var(--nm-status-danger) 45%, transparent); color: var(--nm-danger); background: var(--nm-danger-soft); }
.btn.tiny { padding: 5px 10px; font-size: .74rem; }

.sum-bar { display: flex; gap: 18px; flex-wrap: wrap; padding: 12px 16px; border-radius: 12px; background: color-mix(in srgb, var(--nm-gold) 6%, transparent); border: 1px solid color-mix(in srgb, var(--nm-gold) 22%, transparent); font-size: .84rem; }
.sum-bar b { color: var(--nm-gold-light); font-size: 1.05rem; }
.warn-text { color: var(--nm-danger); margin-inline-start: auto; }
.danger-text { color: var(--nm-danger); }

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

.sel-bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 14px; border-radius: 12px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.check { display: inline-flex; align-items: center; gap: 8px; font-size: .84rem; cursor: pointer; }
.check input { width: 16px; height: 16px; accent-color: var(--nm-gold); cursor: pointer; }
.sel-info { font-size: .8rem; opacity: .7; margin-inline-start: auto; }

.loading-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 50px 0; color: var(--nm-text-dim); }
.spinner { width: 34px; height: 34px; border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent); border-top-color: var(--nm-gold); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.empty-state { text-align: center; padding: 50px 0; opacity: .5; }

.trash-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
.trash-card { display: flex; flex-direction: column; border-radius: 14px; overflow: hidden; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.trash-card.picked { border-color: color-mix(in srgb, var(--nm-gold) 70%, transparent); box-shadow: 0 0 0 1px color-mix(in srgb, var(--nm-gold) 35%, transparent); }
.thumb { position: relative; aspect-ratio: 1 / 1; background: var(--nm-bg-admin); display: flex; align-items: center; justify-content: center; }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; filter: grayscale(.35) brightness(.8); }
.ph { font-size: 1.6rem; opacity: .35; }
.pick { position: absolute; top: 8px; inset-inline-start: 8px; display: flex; padding: 4px; border-radius: 8px; background: rgba(5,7,13,.7); }
.pick input { width: 17px; height: 17px; accent-color: var(--nm-gold); cursor: pointer; }
.days { position: absolute; top: 8px; inset-inline-end: 8px; font-size: .66rem; padding: 3px 8px; border-radius: 999px; background: rgba(5,7,13,.75); border: 1px solid color-mix(in srgb, var(--nm-gold) 30%, transparent); color: var(--nm-on-image-accent); }
.days.urgent { border-color: color-mix(in srgb, var(--nm-status-danger) 50%, transparent); color: var(--nm-on-image-danger); }
.card-body { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px 12px; }
.fname { font-size: .72rem; opacity: .75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tags { display: flex; gap: 5px; flex-wrap: wrap; }
.tag { font-size: .66rem; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--nm-line-strong); color: var(--nm-text-dim); }
.tag.reason { color: var(--nm-gold-light); border-color: color-mix(in srgb, var(--nm-gold) 30%, transparent); }
.tag.bad { color: var(--nm-danger); border-color: color-mix(in srgb, var(--nm-status-danger) 40%, transparent); }
.meta-row { display: flex; justify-content: space-between; font-size: .7rem; opacity: .5; }
.by { font-size: .68rem; opacity: .45; }

.pager { display: flex; align-items: center; justify-content: center; gap: 14px; font-size: .82rem; opacity: .8; flex-wrap: wrap; }
.hint { font-size: .84rem; line-height: 1.9; opacity: .75; margin: 0 0 12px; }

.modal-backdrop { position: fixed; inset: 0; z-index: 2000; background: var(--nm-overlay); display: flex; align-items: center; justify-content: center; padding: 20px; }
.modal { width: min(600px, 94vw); max-height: 86vh; overflow-y: auto; padding: 20px; border-radius: 16px; background: var(--nm-admin-panel-solid); border: 1px solid var(--nm-line-strong); }
.modal-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; }
.modal-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.result-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.result-list li { display: flex; justify-content: space-between; gap: 10px; padding: 8px 12px; border-radius: 9px; background: var(--nm-admin-panel); font-size: .76rem; }
.result-list li.restored, .result-list li.purged { border-inline-start: 3px solid var(--nm-status-success-bright); }
.result-list li:not(.restored):not(.purged) { border-inline-start: 3px solid var(--nm-status-warning); }
.result-list code { opacity: .7; overflow: hidden; text-overflow: ellipsis; }

.toast { position: fixed; bottom: 24px; inset-inline-start: 24px; z-index: 3000; padding: 12px 18px; border-radius: 12px; background: var(--nm-admin-panel-solid); border: 1px solid color-mix(in srgb, var(--nm-gold) 40%, transparent); color: var(--nm-gold-light); font-size: .85rem; }
.fade-enter-active, .fade-leave-active { transition: opacity .25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

@media (max-width: 640px) {
  .trash-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
  .sel-info, .warn-text { margin-inline-start: 0; }
}
</style>