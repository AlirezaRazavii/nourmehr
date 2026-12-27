<script setup>
/**
 * AdminOrdering — چیدمان دستی محصولات
 * حوزه: همهٔ محصولات / یک دسته (با زیردسته‌ها) / یک کالکشن
 * درگ بومی HTML5 برای دسکتاپ + دکمهٔ ↑↓ برای موبایل و دسترس‌پذیری.
 * ذخیره فقط لیست شناسه‌ها را می‌فرستد؛ کاتالوگ دست‌نخورده می‌ماند.
 */
import { ref, computed, onMounted } from 'vue'
import { getOrderingScopes, getOrdering, saveOrdering, resetOrdering } from '../../services/orderingApi'
import { getImageUrl } from '../../utils/imageUrl'

const loading = ref(true)
const saving = ref(false)
const scopes = ref([])
const scope = ref('global')
const rows = ref([])
const meta = ref({ hasCustom: false, inheritsGlobal: false, total: 0 })
const dirty = ref(false)
const toast = ref('')
const dragIndex = ref(-1)
const overIndex = ref(-1)
const q = ref('')

const KIND_LABEL = { global: 'سراسری', category: 'دسته', collection: 'کالکشن' }

const showToast = (m) => { toast.value = m; setTimeout(() => { toast.value = '' }, 3000) }
const num = (n) => Number(n || 0).toLocaleString('fa-IR')
const pick = (v) => (!v ? '' : typeof v === 'string' ? v : (v.fa || v.en || ''))
const price = (n) => Number(n || 0).toLocaleString('fa-IR')

const currentScope = computed(() => scopes.value.find((s) => s.scope === scope.value) || null)
const filtered = computed(() => {
  const s = q.value.trim().toLowerCase()
  if (!s) return rows.value
  return rows.value.filter((r) => pick(r.name).toLowerCase().includes(s) || String(r.slug || '').includes(s))
})
/* درگ وقتی جستجو فعال است غیرفعال می‌شود؛ وگرنه ایندکس نمایشی با ایندکس واقعی نمی‌خواند */
const canDrag = computed(() => !q.value.trim())

const loadScopes = async () => {
  const res = await getOrderingScopes()
  const d = res.data ?? res
  scopes.value = Array.isArray(d.data) ? d.data : []
}

const loadOrder = async () => {
  loading.value = true
  try {
    const res = await getOrdering(scope.value)
    const d = res.data ?? res
    rows.value = Array.isArray(d.data) ? d.data : []
    meta.value = { hasCustom: !!d.hasCustom, inheritsGlobal: !!d.inheritsGlobal, total: d.total || 0 }
    dirty.value = false
  } catch (e) {
    showToast('خطا در خواندن چیدمان')
  } finally {
    loading.value = false
  }
}

const switchScope = async (s) => {
  if (s === scope.value) return
  if (dirty.value && !confirm('تغییرات ذخیره‌نشده داری. حوزه عوض شود؟')) return
  scope.value = s
  q.value = ''
  await loadOrder()
}

/* ---------- جابه‌جایی ---------- */
const moveTo = (from, to) => {
  if (from === to || from < 0 || to < 0 || from >= rows.value.length || to >= rows.value.length) return
  const arr = rows.value.slice()
  const [item] = arr.splice(from, 1)
  arr.splice(to, 0, item)
  rows.value = arr
  dirty.value = true
}
const up = (i) => moveTo(i, i - 1)
const down = (i) => moveTo(i, i + 1)
const toTop = (i) => moveTo(i, 0)
const toBottom = (i) => moveTo(i, rows.value.length - 1)

const onDragStart = (i, e) => {
  if (!canDrag.value) return
  dragIndex.value = i
  try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)) } catch (err) { /* ignore */ }
}
const onDragOver = (i, e) => {
  if (!canDrag.value || dragIndex.value < 0) return
  e.preventDefault()
  overIndex.value = i
}
const onDrop = (i, e) => {
  if (!canDrag.value) return
  e.preventDefault()
  moveTo(dragIndex.value, i)
  dragIndex.value = -1
  overIndex.value = -1
}
const onDragEnd = () => { dragIndex.value = -1; overIndex.value = -1 }

/* ---------- ذخیره / بازنشانی ---------- */
const save = async () => {
  saving.value = true
  try {
    await saveOrdering(scope.value, rows.value.map((r) => r._id))
    showToast('چیدمان ذخیره شد ✓')
    await loadScopes()
    await loadOrder()
  } catch (e) {
    showToast(e?.response?.data?.message || 'خطا در ذخیرهٔ چیدمان')
  } finally {
    saving.value = false
  }
}

const reset = async () => {
  if (!confirm('چیدمان اختصاصی این حوزه پاک شود؟')) return
  saving.value = true
  try {
    await resetOrdering(scope.value)
    showToast('بازنشانی شد ✓')
    await loadScopes()
    await loadOrder()
  } catch (e) {
    showToast('خطا در بازنشانی')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  try {
    await loadScopes()
  } catch (e) {
    showToast('خطا در خواندن حوزه‌ها')
  }
  await loadOrder()
})
</script>

<template>
  <div class="admin-ordering">
    <div class="page-header">
      <div>
        <h1 class="page-title">چیدمان محصولات</h1>
        <p class="page-subtitle">ترتیب پیش‌فرض نمایش در سایت — با درگ یا دکمه‌های ↑↓</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" :disabled="loading || saving" @click="loadOrder">↻ بازخوانی</button>
        <button class="btn warn" :disabled="loading || saving || !meta.hasCustom" @click="reset">بازنشانی</button>
        <button class="btn primary" :disabled="loading || saving || !dirty" @click="save">
          {{ saving ? 'در حال ذخیره…' : 'ذخیرهٔ چیدمان' }}
        </button>
      </div>
    </div>

    <!-- انتخاب حوزه -->
    <div class="scope-bar">
      <button
        v-for="s in scopes"
        :key="s.scope"
        class="scope-chip"
        :class="{ active: s.scope === scope, custom: s.customCount > 0 }"
        :disabled="loading || saving"
        @click="switchScope(s.scope)"
      >
        <span class="kind">{{ KIND_LABEL[s.kind] || s.kind }}</span>
        <span class="label">{{ s.label }}</span>
        <span class="count">{{ num(s.total) }}</span>
        <span v-if="s.customCount > 0" class="dot" title="چیدمان اختصاصی دارد"></span>
      </button>
    </div>

    <div class="info-bar">
      <span v-if="currentScope">
        <b>{{ currentScope.label }}</b> · {{ num(rows.length) }} محصول
      </span>
      <span v-if="meta.inheritsGlobal" class="inherit">از چیدمان سراسری ارث می‌برد</span>
      <span v-else-if="meta.hasCustom" class="custom-note">چیدمان اختصاصی فعال است</span>
      <span v-if="dirty" class="dirty-note">تغییرات ذخیره نشده</span>
    </div>

    <div class="tools">
      <input v-model="q" type="text" class="search" placeholder="جستجوی نام محصول…" />
      <span v-if="q.trim()" class="hint">درگ در حالت جستجو غیرفعال است — از ↑↓ استفاده کنید.</span>
    </div>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <span>در حال بارگذاری…</span>
    </div>

    <template v-else>
      <div v-if="!rows.length" class="empty-state">محصولی در این حوزه نیست.</div>

      <ul v-else class="order-list">
        <li
          v-for="(r, i) in filtered"
          :key="r._id"
          class="order-row"
          :class="{ dragging: dragIndex === rows.indexOf(r), over: overIndex === rows.indexOf(r) }"
          :draggable="canDrag"
          @dragstart="onDragStart(rows.indexOf(r), $event)"
          @dragover="onDragOver(rows.indexOf(r), $event)"
          @drop="onDrop(rows.indexOf(r), $event)"
          @dragend="onDragEnd"
        >
          <span class="pos">{{ num(rows.indexOf(r) + 1) }}</span>
          <span class="grip" :class="{ off: !canDrag }" aria-hidden="true">⠿</span>
          <img v-if="r.mainImage" class="thumb" :src="getImageUrl(r.mainImage)" :alt="pick(r.name)" loading="lazy" />
          <span v-else class="thumb ph">◆</span>
          <span class="body">
            <span class="name">{{ pick(r.name) }}</span>
            <span class="sub">
              {{ price(r.price) }} تومان
              <span v-if="r.status === 'out_of_stock'" class="tag oos">ناموجود</span>
              <span v-if="!r.placed && meta.hasCustom" class="tag unplaced">چیده‌نشده</span>
            </span>
          </span>
          <span class="moves">
            <button class="mv" :disabled="rows.indexOf(r) === 0" @click="toTop(rows.indexOf(r))" title="اول">⤒</button>
            <button class="mv" :disabled="rows.indexOf(r) === 0" @click="up(rows.indexOf(r))" title="بالا">↑</button>
            <button class="mv" :disabled="rows.indexOf(r) === rows.length - 1" @click="down(rows.indexOf(r))" title="پایین">↓</button>
            <button class="mv" :disabled="rows.indexOf(r) === rows.length - 1" @click="toBottom(rows.indexOf(r))" title="آخر">⤓</button>
          </span>
        </li>
      </ul>
    </template>

    <transition name="fade">
      <div v-if="toast" class="toast">{{ toast }}</div>
    </transition>
  </div>
</template>

<style scoped>
.admin-ordering { display: flex; flex-direction: column; gap: 16px; }
.page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
.page-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
.page-subtitle { font-size: .9rem; opacity: .5; margin: 4px 0 0; }
.head-actions { display: flex; gap: 10px; flex-wrap: wrap; }

.btn { padding: 9px 16px; border-radius: 10px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.05); color: #fff; font: inherit; font-size: .85rem; cursor: pointer; }
.btn:disabled { opacity: .45; cursor: not-allowed; }
.btn.ghost:hover:not(:disabled) { background: rgba(255,255,255,.1); }
.btn.warn { border-color: rgba(245,158,11,.45); color: #fbbf24; }
.btn.primary { border-color: rgba(197,160,89,.6); background: rgba(197,160,89,.18); color: #facc6b; font-weight: 700; }

.scope-bar { display: flex; gap: 8px; flex-wrap: wrap; padding: 12px; border-radius: 14px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.08); }
.scope-chip { position: relative; display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.04); color: #fff; font: inherit; font-size: .8rem; cursor: pointer; }
.scope-chip.active { border-color: rgba(197,160,89,.7); background: rgba(197,160,89,.16); color: #facc6b; }
.scope-chip .kind { font-size: .66rem; opacity: .55; }
.scope-chip .count { font-size: .68rem; opacity: .6; }
.scope-chip .dot { width: 6px; height: 6px; border-radius: 50%; background: #4ade80; }
.scope-chip:disabled { opacity: .5; cursor: not-allowed; }

.info-bar { display: flex; gap: 16px; flex-wrap: wrap; font-size: .82rem; opacity: .8; }
.info-bar b { color: #facc6b; }
.inherit { color: #93c5fd; }
.custom-note { color: #4ade80; }
.dirty-note { color: #fbbf24; }

.tools { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.search { flex: 1; min-width: 200px; min-height: 40px; line-height: normal; padding: 9px 12px; border-radius: 10px; background: rgba(0,0,0,.3); border: 1px solid rgba(255,255,255,.12); color: #fff; font-family: inherit; font-size: .85rem; outline: none; }
.search:focus { border-color: rgba(197,160,89,.5); }
.hint { font-size: .76rem; opacity: .55; }

.loading-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 50px 0; color: rgba(255,255,255,.5); }
.spinner { width: 34px; height: 34px; border: 3px solid rgba(197,160,89,.2); border-top-color: #c5a059; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.empty-state { text-align: center; padding: 50px 0; opacity: .5; }

.order-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.order-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.08); }
.order-row.dragging { opacity: .45; }
.order-row.over { border-color: rgba(197,160,89,.75); background: rgba(197,160,89,.08); }
.pos { min-width: 30px; text-align: center; font-size: .8rem; font-weight: 700; color: #facc6b; }
.grip { cursor: grab; opacity: .4; font-size: 1rem; }
.grip.off { cursor: not-allowed; opacity: .15; }
.thumb { width: 46px; height: 46px; border-radius: 9px; object-fit: cover; background: #05070d; flex-shrink: 0; }
.thumb.ph { display: flex; align-items: center; justify-content: center; color: #c5a059; }
.body { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
.name { font-size: .88rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub { font-size: .72rem; opacity: .55; display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.tag { font-size: .64rem; padding: 1px 6px; border-radius: 999px; border: 1px solid rgba(255,255,255,.16); }
.tag.oos { color: #f87171; border-color: rgba(239,68,68,.4); }
.tag.unplaced { color: #fbbf24; border-color: rgba(245,158,11,.4); }
.moves { display: flex; gap: 4px; flex-shrink: 0; }
.mv { width: 30px; height: 30px; border-radius: 8px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.04); color: #fff; font: inherit; font-size: .8rem; cursor: pointer; }
.mv:hover:not(:disabled) { background: rgba(197,160,89,.2); border-color: rgba(197,160,89,.45); }
.mv:disabled { opacity: .3; cursor: not-allowed; }

.toast { position: fixed; bottom: 24px; inset-inline-start: 24px; z-index: 3000; padding: 12px 18px; border-radius: 12px; background: #0a0f24; border: 1px solid rgba(197,160,89,.4); color: #facc6b; font-size: .85rem; }
.fade-enter-active, .fade-leave-active { transition: opacity .25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

@media (max-width: 640px) {
  .order-row { gap: 8px; padding: 8px 10px; }
  .grip { display: none; }
  .thumb { width: 38px; height: 38px; }
  .name { font-size: .8rem; }
  .mv { width: 28px; height: 28px; }
}
</style>