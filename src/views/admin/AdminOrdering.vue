<script setup>
/**
 * AdminOrdering — چیدمان دستی محصولات
 * حوزه: همهٔ محصولات / یک دسته (با زیردسته‌ها) / یک کالکشن
 * درگ بومی HTML5 برای دسکتاپ + دکمهٔ ↑↓ برای موبایل و دسترس‌پذیری.
 * ذخیره فقط لیست شناسه‌ها را می‌فرستد؛ کاتالوگ دست‌نخورده می‌ماند.
 */
import { ref, computed, onMounted } from 'vue'
import { getOrderingScopes, getOrdering, saveOrdering, resetOrdering, copyOrdering } from '../../services/orderingApi'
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

const selected = ref([])          // انتخاب چندتایی برای جابه‌جایی گروهی
const pins = ref([])              // سنجاق‌شده‌ها (همیشه اول)
const categoryOrder = ref([])     // ترتیب بلوک دسته‌ها
const blocks = ref([])            // دسته‌های حاضر در این حوزه
const showCopy = ref(false)
const copyFrom = ref('')
const MAX_PINS = 100

/* یک لیست واحد: دسته‌بندی «دکمهٔ چیدن» است نه قید. */
const touchDrag = ref(false)

const AUTO_SORTS = [
  { key: 'price_asc', label: 'ارزان‌ترین' },
  { key: 'price_desc', label: 'گران‌ترین' },
  { key: 'newest', label: 'جدیدترین' },
  { key: 'sold', label: 'پرفروش‌ترین' },
  { key: 'views', label: 'پربازدیدترین' },
  { key: 'rating', label: 'بهترین امتیاز' },
  { key: 'stock', label: 'موجودها اول' },
]

const KIND_LABEL = { global: 'سراسری', category: 'دسته', collection: 'کالکشن' }

/* ---------- ب) بلوک دسته‌بندی ---------- */
const blockRows = computed(() => {
  const rank = new Map()
  categoryOrder.value.forEach((id, i) => { const k = String(id); if (!rank.has(k)) rank.set(k, i) })
  const list = blocks.value.slice()
  return list.sort((a, b) => {
    const ra = rank.has(String(a.id)) ? rank.get(String(a.id)) : Number.MAX_SAFE_INTEGER
    const rb = rank.has(String(b.id)) ? rank.get(String(b.id)) : Number.MAX_SAFE_INTEGER
    if (ra !== rb) return ra - rb
    return blocks.value.indexOf(a) - blocks.value.indexOf(b)
  })
})
const writeBlockOrder = (arr) => {
  categoryOrder.value = arr.map((b) => String(b.id))
  dirty.value = true
}
const moveBlock = (from, to) => {
  const arr = blockRows.value.slice()
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return
  const [item] = arr.splice(from, 1)
  arr.splice(to, 0, item)
  writeBlockOrder(arr)
}
const blockUp = (i) => moveBlock(i, i - 1)
const blockDown = (i) => moveBlock(i, i + 1)
const blockTop = (i) => moveBlock(i, 0)
const blockBottom = (i) => moveBlock(i, blockRows.value.length - 1)
const clearBlocks = () => {
  if (!categoryOrder.value.length) return
  categoryOrder.value = []
  dirty.value = true
  showToast('ترتیب دسته‌ها پاک شد')
}

/* «اعمال ترتیب دسته‌ها»: یک‌بار لیست تخت را بر اساس ترتیب دسته‌ها
   می‌چیند و در rows می‌نویسد. بعد از آن همه‌چیز آزاد است. */
const applyBlockOrder = () => {
  if (!blockRows.value.length || !rows.value.length) return
  if (!confirm('لیست بر اساس ترتیب دسته‌ها چیده شود؟ چیدمان دستی فعلی بازنویسی می‌شود.')) return
  const rank = new Map()
  blockRows.value.forEach((b, i) => rank.set(String(b.id), i))
  const pinSet = new Set(pins.value.map(String))
  const pinned = rows.value.filter((r) => pinSet.has(String(r._id)))
  const rest = rows.value.filter((r) => !pinSet.has(String(r._id)))
  const groups = new Map()
  const appearance = []
  for (const r of rest) {
    const c = String(r.categoryId || '')
    if (!groups.has(c)) { groups.set(c, []); appearance.push(c) }
    groups.get(c).push(r)
  }
  const BIG = Number.MAX_SAFE_INTEGER
  const orderedCats = appearance.slice().sort((a, b) => {
    const ra = rank.has(a) ? rank.get(a) : BIG
    const rb = rank.has(b) ? rank.get(b) : BIG
    if (ra !== rb) return ra - rb
    return appearance.indexOf(a) - appearance.indexOf(b)
  })
  const out = pinned.slice()
  for (const c of orderedCats) out.push(...groups.get(c))
  rows.value = out
  dirty.value = true
  showToast('بر اساس دسته‌ها چیده شد — حالا آزادانه ریزتنظیم کن')
}
const blockDragIndex = ref(-1)
const blockOverIndex = ref(-1)
const onBlockDragStart = (i, e) => {
  blockDragIndex.value = i
  try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)) } catch (err) { /* ignore */ }
}
const onBlockDragOver = (i, e) => {
  if (blockDragIndex.value < 0) return
  e.preventDefault()
  blockOverIndex.value = i
}
const onBlockDrop = (i, e) => {
  e.preventDefault()
  moveBlock(blockDragIndex.value, i)
  blockDragIndex.value = -1
  blockOverIndex.value = -1
}
const onBlockDragEnd = () => { blockDragIndex.value = -1; blockOverIndex.value = -1 }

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
    pins.value = Array.isArray(d.pins) ? d.pins.map(String) : []
    categoryOrder.value = Array.isArray(d.categoryOrder) ? d.categoryOrder.map(String) : []
    blocks.value = Array.isArray(d.blocks) ? d.blocks : []
    selected.value = []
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

/* ---------- و) درگ لمسی واقعی ----------
 * درگ بومی HTML5 روی لمس کار نمی‌کند. اینجا با Pointer Events و
 * elementFromPoint ردیف زیر انگشت را پیدا می‌کنیم. فقط روی دستهٔ ⠿
 * فعال می‌شود تا اسکرول صفحه خراب نشود (touch-action: none روی همان).
 * ماوس دست‌نخورده می‌ماند و همان درگ بومی خودش را دارد. */
const rowIndexOfPoint = (x, y) => {
  const el = document.elementFromPoint(x, y)
  const row = el && el.closest ? el.closest('[data-order-idx]') : null
  if (!row) return -1
  const n = Number(row.getAttribute('data-order-idx'))
  return Number.isFinite(n) ? n : -1
}
const onGripDown = (i, e) => {
  if (e.pointerType === 'mouse') return
  if (!canDrag.value) return
  touchDrag.value = true
  dragIndex.value = i
  overIndex.value = i
  try { e.currentTarget.setPointerCapture(e.pointerId) } catch (err) { /* ignore */ }
  e.preventDefault()
}
const onGripMove = (e) => {
  if (!touchDrag.value) return
  const i = rowIndexOfPoint(e.clientX, e.clientY)
  if (i >= 0) overIndex.value = i
  e.preventDefault()
}
const onGripUp = (e) => {
  if (!touchDrag.value) return
  const to = rowIndexOfPoint(e.clientX, e.clientY)
  if (to >= 0) moveTo(dragIndex.value, to)
  touchDrag.value = false
  dragIndex.value = -1
  overIndex.value = -1
  try { e.currentTarget.releasePointerCapture(e.pointerId) } catch (err) { /* ignore */ }
}

/* ---------- الف) مرتب‌سازی خودکار ---------- */
const metric = (r, key) => {
  if (key === 'price_asc' || key === 'price_desc') return Number(r.price) || 0
  if (key === 'newest') return new Date(r.createdAt || 0).getTime() || 0
  if (key === 'sold') return Number(r.sold) || 0
  if (key === 'views') return Number(r.viewsCount) || 0
  if (key === 'rating') return (Number(r.ratingAverage) || 0) * 1000 + (Number(r.ratingCount) || 0)
  if (key === 'stock') return (r.status === 'out_of_stock' ? 0 : 1) * 1e12 + (Number(r.stock) || 0)
  return 0
}
const autoSort = (key) => {
  const asc = key === 'price_asc'
  rows.value = rows.value.slice().sort((a, b) => {
    const d = metric(a, key) - metric(b, key)
    return asc ? d : -d
  })
  dirty.value = true
  showToast('مرتب شد — حالا دستی ریزتنظیم کن و ذخیره کن')
}

/* ---------- ج) انتخاب چندتایی + جابه‌جایی گروهی ---------- */
const isSelected = (id) => selected.value.includes(String(id))
const toggleSelect = (id) => {
  const k = String(id)
  const i = selected.value.indexOf(k)
  if (i >= 0) selected.value.splice(i, 1)
  else selected.value.push(k)
}
const selectableIds = computed(() => filtered.value.map((r) => String(r._id)))
const allSelected = computed(() =>
  selectableIds.value.length > 0 && selectableIds.value.every((id) => selected.value.includes(id))
)
const toggleSelectAll = () => {
  if (allSelected.value) selected.value = []
  else selected.value = selectableIds.value.slice()
}
const bulkMove = (where) => {
  if (!selected.value.length) return
  const set = new Set(selected.value)
  const picked = rows.value.filter((r) => set.has(String(r._id)))
  const rest = rows.value.filter((r) => !set.has(String(r._id)))
  rows.value = where === 'top' ? picked.concat(rest) : rest.concat(picked)
  dirty.value = true
}

/* ---------- د) سنجاق ---------- */
const isPinned = (id) => pins.value.includes(String(id))
const togglePin = (id) => {
  const k = String(id)
  const i = pins.value.indexOf(k)
  if (i >= 0) pins.value.splice(i, 1)
  else {
    if (pins.value.length >= MAX_PINS) { showToast('حداکثر ' + MAX_PINS + ' سنجاق'); return }
    pins.value.push(k)
  }
  dirty.value = true
}

/* ---------- ز) پیش‌نمایش در سایت ---------- */
const previewUrl = computed(() => {
  const s = currentScope.value
  if (!s) return '/fa/products'
  if (s.kind === 'collection') return '/fa/collection/' + s.slug
  if (s.kind === 'category') return '/fa/products?category=' + s.slug
  return '/fa/products'
})
const openPreview = () => {
  if (dirty.value) { showToast('اول ذخیره کن، بعد پیش‌نمایش را ببین'); return }
  window.open(previewUrl.value, '_blank', 'noopener')
}

/* ---------- هـ) کپی چیدمان از حوزهٔ دیگر ---------- */
const copySources = computed(() =>
  scopes.value.filter((s) => s.scope !== scope.value && s.customCount > 0)
)
const doCopy = async () => {
  if (!copyFrom.value) return
  saving.value = true
  try {
    const res = await copyOrdering(copyFrom.value, scope.value)
    const d = res.data ?? res
    showCopy.value = false
    copyFrom.value = ''
    showToast('کپی شد ✓ (' + num(d.count) + ' محصول)')
    await loadScopes()
    await loadOrder()
  } catch (e) {
    showToast((e && e.response && e.response.data && e.response.data.message) || 'خطا در کپی چیدمان')
  } finally {
    saving.value = false
  }
}

/* ---------- ذخیره / بازنشانی ---------- */
const save = async () => {
  saving.value = true
  try {
    await saveOrdering(scope.value, rows.value.map((r) => r._id), {
      pins: pins.value,
      categoryOrder: categoryOrder.value,
    })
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

    <!-- الف) مرتب‌سازی خودکار + ز) پیش‌نمایش + هـ) کپی -->
    <div class="auto-bar">
      <span class="auto-label">مرتب‌سازی سریع:</span>
      <button
        v-for="a in AUTO_SORTS"
        :key="a.key"
        class="chip-btn"
        :disabled="loading || saving || !rows.length"
        @click="autoSort(a.key)"
      >{{ a.label }}</button>
      <span class="spacer"></span>
      <button class="btn ghost" :disabled="loading || saving" @click="openPreview">👁 پیش‌نمایش</button>
      <button class="btn ghost" :disabled="loading || saving || !copySources.length" @click="showCopy = true">⧉ کپی چیدمان</button>
    </div>

    <!-- ج) انتخاب گروهی -->
    <div class="sel-bar">
      <label class="check">
        <input type="checkbox" :checked="allSelected" :disabled="!selectableIds.length" @change="toggleSelectAll" />
        <span>انتخاب همهٔ این نما</span>
      </label>
      <span class="sel-info">{{ num(selected.length) }} انتخاب</span>
      <button class="btn ghost" :disabled="!selected.length || saving" @click="bulkMove('top')">⤒ ببر اول</button>
      <button class="btn ghost" :disabled="!selected.length || saving" @click="bulkMove('bottom')">⤓ ببر آخر</button>
      <span class="pin-info">📌 {{ num(pins.length) }} سنجاق</span>
    </div>

    <!-- ب) نوار ترتیب دسته‌ها — فقط نقطهٔ شروع، نه قید -->
    <div class="cat-bar">
      <span class="cat-label">ترتیب دسته‌ها:</span>
      <span
        v-for="(b, bi) in blockRows"
        :key="b.id"
        class="cat-chip"
        :class="{ dragging: blockDragIndex === bi, over: blockOverIndex === bi }"
        draggable="true"
        @dragstart="onBlockDragStart(bi, $event)"
        @dragover="onBlockDragOver(bi, $event)"
        @drop="onBlockDrop(bi, $event)"
        @dragend="onBlockDragEnd"
      >
        <span class="cat-grip" aria-hidden="true">⠿</span>
        <span class="cat-name">{{ b.label }}</span>
        <span class="cat-count">{{ num(b.count) }}</span>
        <button class="cat-mv" :disabled="bi === 0" @click="blockUp(bi)" title="جلوتر">‹</button>
        <button class="cat-mv" :disabled="bi === blockRows.length - 1" @click="blockDown(bi)" title="عقب‌تر">›</button>
      </span>
      <button class="btn primary sm" :disabled="loading || saving || !blockRows.length" @click="applyBlockOrder">اعمال ترتیب دسته‌ها</button>
      <button v-if="categoryOrder.length" class="btn ghost sm" :disabled="saving" @click="clearBlocks">پاک‌کردن ترتیب دسته‌ها</button>
      <span class="cat-hint">این دکمه یک‌بار لیست را می‌چیند؛ بعدش هر محصول را هرجا خواستی ببر.</span>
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
          :data-order-idx="rows.indexOf(r)"
          :draggable="canDrag && !touchDrag"
          @dragstart="onDragStart(rows.indexOf(r), $event)"
          @dragover="onDragOver(rows.indexOf(r), $event)"
          @drop="onDrop(rows.indexOf(r), $event)"
          @dragend="onDragEnd"
        >
          <label class="row-check">
            <input type="checkbox" :checked="isSelected(r._id)" @change="toggleSelect(r._id)" />
          </label>
          <span class="pos">{{ num(rows.indexOf(r) + 1) }}</span>
          <span
            class="grip"
            :class="{ off: !canDrag }"
            aria-hidden="true"
            @pointerdown="onGripDown(rows.indexOf(r), $event)"
            @pointermove="onGripMove"
            @pointerup="onGripUp"
            @pointercancel="onGripUp"
          >⠿</span>
          <img v-if="r.mainImage" class="thumb" :src="getImageUrl(r.mainImage)" :alt="pick(r.name)" loading="lazy" />
          <span v-else class="thumb ph">◆</span>
          <span class="body">
            <span class="name">{{ pick(r.name) }}</span>
            <span class="sub">
              {{ price(r.price) }} تومان
              <span v-if="r.status === 'out_of_stock'" class="tag oos">ناموجود</span>
              <span v-if="!r.placed && meta.hasCustom" class="tag unplaced">چیده‌نشده</span>
              <span class="tag cat">{{ r.categoryName }}</span>
              <span v-if="r.sold" class="tag metric">فروش {{ num(r.sold) }}</span>
              <span v-if="isPinned(r._id)" class="tag pin">سنجاق</span>
            </span>
          </span>
          <span class="moves">
            <button class="mv pin-btn" :class="{ on: isPinned(r._id) }" @click="togglePin(r._id)" title="سنجاق">📌</button>
            <button class="mv" :disabled="rows.indexOf(r) === 0" @click="toTop(rows.indexOf(r))" title="اول">⤒</button>
            <button class="mv" :disabled="rows.indexOf(r) === 0" @click="up(rows.indexOf(r))" title="بالا">↑</button>
            <button class="mv" :disabled="rows.indexOf(r) === rows.length - 1" @click="down(rows.indexOf(r))" title="پایین">↓</button>
            <button class="mv" :disabled="rows.indexOf(r) === rows.length - 1" @click="toBottom(rows.indexOf(r))" title="آخر">⤓</button>
          </span>
        </li>
      </ul>
    </template>

    <!-- هـ) مودال کپی چیدمان -->
    <div v-if="showCopy" class="modal-backdrop" @click.self="showCopy = false">
      <div class="modal">
        <div class="modal-head">
          <b>کپی چیدمان از حوزهٔ دیگر</b>
          <button class="btn tiny" @click="showCopy = false">بستن ✕</button>
        </div>
        <p class="hint">
          چیدمان مبدأ در «{{ currentScope ? currentScope.label : '' }}» کپی می‌شود.
          فقط محصولاتی که در این حوزه هم هستند منتقل می‌شوند.
        </p>
        <label class="field">
          <span>مبدأ</span>
          <select v-model="copyFrom">
            <option value="">— انتخاب کنید —</option>
            <option v-for="s in copySources" :key="s.scope" :value="s.scope">
              {{ KIND_LABEL[s.kind] || s.kind }} · {{ s.label }} ({{ num(s.customCount) }})
            </option>
          </select>
        </label>
        <div class="modal-actions">
          <button class="btn primary" :disabled="!copyFrom || saving" @click="doCopy">کپی کن</button>
          <button class="btn ghost" :disabled="saving" @click="showCopy = false">انصراف</button>
        </div>
      </div>
    </div>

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

.btn { padding: 9px 16px; border-radius: 10px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: .85rem; cursor: pointer; }
.btn:disabled { opacity: .45; cursor: not-allowed; }
.btn.ghost:hover:not(:disabled) { background: color-mix(in srgb, var(--nm-text) 10%, transparent); }
.btn.warn { border-color: color-mix(in srgb, var(--nm-status-warning) 45%, transparent); color: var(--nm-warning); }
.btn.primary { border-color: color-mix(in srgb, var(--nm-gold) 60%, transparent); background: color-mix(in srgb, var(--nm-gold) 18%, transparent); color: var(--nm-gold-light); font-weight: 700; }

.scope-bar { display: flex; gap: 8px; flex-wrap: wrap; padding: 12px; border-radius: 14px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.scope-chip { position: relative; display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px; border-radius: 999px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: .8rem; cursor: pointer; }
.scope-chip.active { border-color: color-mix(in srgb, var(--nm-gold) 70%, transparent); background: color-mix(in srgb, var(--nm-gold) 16%, transparent); color: var(--nm-gold-light); }
.scope-chip .kind { font-size: .66rem; }
.scope-chip .count { font-size: .68rem; }
.scope-chip .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--nm-status-success-bright); }
.scope-chip:disabled { opacity: .5; cursor: not-allowed; }

.info-bar { display: flex; gap: 16px; flex-wrap: wrap; font-size: .82rem; opacity: .8; }
.info-bar b { color: var(--nm-gold-light); }
.inherit { color: var(--nm-blue); }
.custom-note { color: var(--nm-status-success-bright); }
.dirty-note { color: var(--nm-warning); }

.tools { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.search { flex: 1; min-width: 200px; min-height: 40px; line-height: normal; padding: 9px 12px; border-radius: 10px; background: var(--nm-admin-field-bg); border: 1px solid var(--nm-line-strong); color: var(--nm-text); font-family: inherit; font-size: .85rem; outline: none; }
.search:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.hint { font-size: .76rem; opacity: .55; }

.loading-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 50px 0; color: var(--nm-text-dim); }
.spinner { width: 34px; height: 34px; border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent); border-top-color: var(--nm-gold); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.empty-state { text-align: center; padding: 50px 0; opacity: .5; }

.order-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.order-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.order-row.dragging { opacity: .45; }
.order-row.over { border-color: color-mix(in srgb, var(--nm-gold) 75%, transparent); background: color-mix(in srgb, var(--nm-gold) 8%, transparent); }
.pos { min-width: 30px; text-align: center; font-size: .8rem; font-weight: 700; color: var(--nm-gold-light); }
.grip { cursor: grab; opacity: .4; font-size: 1rem; touch-action: none; user-select: none; }
.mode-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border-radius: 12px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.mode-btn { position: relative; padding: 7px 14px; border-radius: 10px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: .82rem; cursor: pointer; }
.mode-btn.on { border-color: color-mix(in srgb, var(--nm-gold) 65%, transparent); background: color-mix(in srgb, var(--nm-gold) 16%, transparent); color: var(--nm-gold-light); font-weight: 700; }
.mode-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--nm-status-success-bright); margin-inline-start: 6px; }
.mode-hint { font-size: .76rem; opacity: .55; }
.block-row .name { font-weight: 700; color: var(--nm-gold-light); }
.btn.sm { padding: 6px 12px; font-size: .78rem; }
.cat-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 12px; border-radius: 12px; background: color-mix(in srgb, var(--nm-gold) 6%, transparent); border: 1px solid color-mix(in srgb, var(--nm-gold) 22%, transparent); }
.cat-label { font-size: .78rem; opacity: .65; }
.cat-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); font-size: .78rem; cursor: grab; }
.cat-chip.dragging { opacity: .45; }
.cat-chip.over { border-color: color-mix(in srgb, var(--nm-gold) 80%, transparent); background: color-mix(in srgb, var(--nm-gold) 14%, transparent); }
.cat-grip { opacity: .4; }
.cat-name { color: var(--nm-gold-light); font-weight: 700; }
.cat-count { color: var(--nm-text-dim); font-size: .7rem; }
.cat-mv { width: 20px; height: 20px; border-radius: 6px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: .8rem; line-height: 1; cursor: pointer; }
.cat-mv:disabled { opacity: .3; cursor: not-allowed; }
.cat-hint { flex-basis: 100%; font-size: .74rem; opacity: .5; line-height: 1.9; }
.tag.cat { font-weight: 700; }
.grip.off { cursor: not-allowed; opacity: .15; }
.thumb { width: 46px; height: 46px; border-radius: 9px; object-fit: cover; background: var(--nm-bg-admin); flex-shrink: 0; }
.thumb.ph { display: flex; align-items: center; justify-content: center; color: var(--nm-gold); }
.body { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
.name { font-size: .88rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub { font-size: .72rem; color: var(--nm-text-dim); display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.tag { font-size: .64rem; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--nm-line-strong); }
.tag.oos { color: var(--nm-danger); border-color: color-mix(in srgb, var(--nm-status-danger) 40%, transparent); }
.tag.unplaced { color: var(--nm-warning); border-color: color-mix(in srgb, var(--nm-status-warning) 40%, transparent); }
.moves { display: flex; gap: 4px; flex-shrink: 0; }
.mv { width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: .8rem; cursor: pointer; }
.mv:hover:not(:disabled) { background: color-mix(in srgb, var(--nm-gold) 20%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 45%, transparent); }
.mv:disabled { opacity: .3; cursor: not-allowed; }

.auto-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 12px; border-radius: 12px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.auto-label { font-size: .78rem; opacity: .6; }
.chip-btn { padding: 5px 11px; border-radius: 999px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: .76rem; cursor: pointer; }
.chip-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--nm-gold) 18%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 45%, transparent); color: var(--nm-gold-light); }
.chip-btn:disabled { opacity: .4; cursor: not-allowed; }
.auto-bar .spacer { flex: 1; }
.sel-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--nm-gold) 6%, transparent); border: 1px solid color-mix(in srgb, var(--nm-gold) 22%, transparent); }
.check { display: inline-flex; align-items: center; gap: 7px; font-size: .82rem; cursor: pointer; }
.check input, .row-check input { width: 16px; height: 16px; accent-color: var(--nm-gold); cursor: pointer; }
.sel-info { font-size: .78rem; opacity: .7; }
.pin-info { font-size: .78rem; color: var(--nm-gold-light); margin-inline-start: auto; }
.row-check { display: flex; align-items: center; flex-shrink: 0; }
.tag.cat { color: var(--nm-blue); border-color: color-mix(in srgb, var(--nm-blue) 35%, transparent); }
.tag.metric { color: var(--nm-status-success-bright); border-color: color-mix(in srgb, var(--nm-status-success) 35%, transparent); }
.tag.pin { color: var(--nm-gold-light); border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); background: color-mix(in srgb, var(--nm-gold) 12%, transparent); }
.mv.pin-btn.on { background: color-mix(in srgb, var(--nm-gold) 25%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 60%, transparent); }
.btn.tiny { padding: 5px 10px; font-size: .74rem; }
.hint { font-size: .82rem; line-height: 1.9; opacity: .7; margin: 0 0 12px; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: .8rem; }
.field span { opacity: .6; }
.field select { min-height: 40px; line-height: normal; padding: 9px 12px; border-radius: 10px; background: var(--nm-admin-field-bg); border: 1px solid var(--nm-line-strong); color: var(--nm-text); font-family: inherit; font-size: .85rem; }
.field select option { background: var(--nm-admin-panel-solid); color: var(--nm-text); }
.modal-backdrop { position: fixed; inset: 0; z-index: 2000; background: var(--nm-overlay); display: flex; align-items: center; justify-content: center; padding: 20px; }
.modal { width: min(520px, 94vw); padding: 20px; border-radius: 16px; background: var(--nm-admin-panel-solid); border: 1px solid var(--nm-line-strong); }
.modal-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; }
.modal-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 14px; }
.toast { position: fixed; bottom: 24px; inset-inline-start: 24px; z-index: 3000; padding: 12px 18px; border-radius: 12px; background: var(--nm-admin-panel-solid); border: 1px solid color-mix(in srgb, var(--nm-gold) 40%, transparent); color: var(--nm-gold-light); font-size: .85rem; }
.fade-enter-active, .fade-leave-active { transition: opacity .25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

@media (max-width: 640px) {
  .order-row { gap: 8px; padding: 8px 10px; }
  .grip { display: inline-flex; align-items: center; padding: 6px 4px; opacity: .55; font-size: 1.15rem; }
  .thumb { width: 38px; height: 38px; }
  .name { font-size: .8rem; }
  .mv { width: 28px; height: 28px; }
}
</style>