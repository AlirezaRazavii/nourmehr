<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import {
  getPopupsAdmin,
  getPopupOptions,
  createPopup,
  updatePopup,
  deletePopup,
  uploadPopupImage,
} from '../../services/popupApi'
import { getImageUrl } from '../../utils/imageUrl'

/* ───────── ثابت‌ها ───────── */
const statusMeta = {
  draft:     { bg: 'var(--nm-status-neutral-bg)', color: 'var(--nm-status-neutral)', text: 'پیش‌نویس' },
  scheduled: { bg: 'var(--nm-status-sky-bg)',  color: 'var(--nm-status-sky)', text: 'زمان‌بندی‌شده' },
  active:    { bg: 'var(--nm-status-success-bg)',   color: 'var(--nm-status-success)', text: 'فعال' },
  expired:   { bg: 'var(--nm-status-warning-bg)',  color: 'var(--nm-status-warning)', text: 'منقضی' },
  archived:  { bg: 'var(--nm-status-neutral-bg)', color: 'var(--nm-status-neutral)', text: 'بایگانی' },
}

const layoutMeta = {
  modal:  { text: 'مودال وسط صفحه' },
  corner: { text: 'کارت گوشه' },
  topbar: { text: 'بنر بالای صفحه' },
}

const triggerMeta = {
  delay:      { text: 'تأخیر زمانی' },
  scroll:     { text: 'اسکرول صفحه' },
  exitIntent: { text: 'قصد خروج' },
  pageEnter:  { text: 'ورود به صفحه' },
}

const freqMeta = {
  always:  { text: 'هر بار' },
  session: { text: 'یک بار در هر سشن' },
  daily:   { text: 'یک بار در روز' },
  once:    { text: 'یک بار تا ابد' },
}

const connMeta = {
  none:       { text: 'مستقل' },
  campaign:   { text: 'متصل به کمپین' },
  discount:   { text: 'متصل به کد تخفیف' },
  category:   { text: 'متصل به دسته‌بندی' },
  collection: { text: 'متصل به کالکشن' },
}

const PAGE_OPTIONS = [
  { value: 'Home', label: 'صفحه اصلی' },
  { value: 'Products', label: 'لیست محصولات' },
  { value: 'ProductDetails', label: 'صفحه محصول' },
  { value: 'Collection', label: 'صفحه کالکشن' },
  { value: 'Cart', label: 'سبد خرید' },
  { value: 'Checkout', label: 'تسویه حساب' },
  { value: 'Discounts', label: 'صفحه تخفیف‌ها' },
  { value: 'NewsCenter', label: 'مرکز مقالات' },
  { value: 'ArticleView', label: 'صفحه مقاله' },
  { value: 'Search', label: 'جستجو' },
  { value: 'About', label: 'درباره ما' },
  { value: 'Contact', label: 'تماس با ما' },
  { value: 'Terms', label: 'قوانین و مقررات' },
  { value: 'Privacy', label: 'حریم خصوصی' },
]

/* ───────── state ───────── */
const loading = ref(true)
const popups = ref([])
const options = reactive({ campaigns: [], discounts: [], categories: [], collections: [] })
const searchQuery = ref('')
const statusFilter = ref('all')
const toast = ref('')
let toastTimer = null

const showToast = (msg) => {
  toast.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 2600)
}

const fa = (n) => Number(n || 0).toLocaleString('fa-IR')

const fetchAll = async () => {
  loading.value = true
  try {
    const [listRes, optRes] = await Promise.all([getPopupsAdmin(), getPopupOptions()])
    if (listRes.data?.success) popups.value = listRes.data.data || []
    const o = optRes.data?.data || {}
    options.campaigns = o.campaigns || []
    options.discounts = o.discounts || []
    options.categories = o.categories || []
    options.collections = o.collections || []
  } catch (err) {
    showToast('خطا در دریافت اطلاعات: ' + (err.response?.data?.message || err.message))
  } finally {
    loading.value = false
  }
}

onMounted(fetchAll)

const filteredPopups = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return popups.value.filter((p) => {
    if (statusFilter.value !== 'all' && (p.effectiveStatus || p.status) !== statusFilter.value) return false
    if (!q) return true
    const hay = [
      p.title?.fa, p.title?.en, p.subtitle?.fa, p.body?.fa, p.body?.en,
      connLabel(p),
    ].filter(Boolean).join(' ').toLowerCase()
    return hay.includes(q)
  })
})

/* ───────── helpers ───────── */
const fmtDateTime = (v) => {
  if (!v) return '—'
  try {
    return new Date(v).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })
  } catch { return '—' }
}

const toLocalInput = (v) => {
  if (!v) return ''
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null)

const triggerSummary = (p) => {
  const t = p.trigger || {}
  if (t.type === 'scroll') return `اسکرول ${fa(t.scrollPercent || 50)}٪`
  if (t.type === 'exitIntent') return 'قصد خروج'
  if (t.type === 'pageEnter') return 'ورود به صفحه'
  return `تأخیر ${fa(t.delaySeconds ?? 3)} ثانیه`
}

const pagesSummary = (p) => {
  if ((p.pages?.mode || 'all') === 'all') return 'همه صفحات عمومی'
  const n = (p.pages?.list || []).length
  return n ? `${fa(n)} صفحه انتخاب‌شده` : 'هیچ صفحه‌ای انتخاب نشده'
}

const connLabel = (p) => {
  const c = p.connection || {}
  if (!c.type || c.type === 'none') return 'مستقل'
  if (c.type === 'campaign') return c.campaign?.name?.fa || c.campaign?.name?.en || 'کمپین'
  if (c.type === 'discount') return c.discount?.code ? `کد ${c.discount.code}` : 'کد تخفیف'
  if (c.type === 'category') return c.category?.name?.fa || c.category?.name?.en || 'دسته‌بندی'
  if (c.type === 'collection') return c.collection?.name?.fa || c.collection?.name?.en || 'کالکشن'
  return 'مستقل'
}

/* ───────── فرم ───────── */
const showModal = ref(false)
const editing = ref(null)
const saving = ref(false)
const uploading = ref(false)

const blankForm = () => ({
  title: { fa: '', en: '' },
  subtitle: { fa: '', en: '' },
  body: { fa: '', en: '' },
  image: '',
  buttonText: { fa: '', en: '' },
  buttonLink: '',
  layout: 'modal',
  themeColor: '#c5a059',
  connection: { type: 'none', campaign: '', discount: '', category: '', collection: '' },
  showCountdown: true,
  trigger: { type: 'delay', delaySeconds: 3, scrollPercent: 50 },
  pages: { mode: 'all', list: [] },
  frequency: 'session',
  startsAt: '',
  endsAt: '',
  status: 'draft',
  priority: 0,
})
const form = ref(blankForm())

const openCreate = () => {
  editing.value = null
  form.value = blankForm()
  showModal.value = true
}

const openEdit = (p) => {
  editing.value = p
  const c = p.connection || {}
  const refId = (v) => (v && typeof v === 'object' ? String(v._id || '') : String(v || ''))
  form.value = {
    title: { fa: p.title?.fa || '', en: p.title?.en || '' },
    subtitle: { fa: p.subtitle?.fa || '', en: p.subtitle?.en || '' },
    body: { fa: p.body?.fa || '', en: p.body?.en || '' },
    image: p.image || '',
    buttonText: { fa: p.buttonText?.fa || '', en: p.buttonText?.en || '' },
    buttonLink: p.buttonLink || '',
    layout: p.layout || 'modal',
    themeColor: p.themeColor || '#c5a059',
    connection: {
      type: c.type || 'none',
      campaign: refId(c.campaign),
      discount: refId(c.discount),
      category: refId(c.category),
      collection: refId(c.collection),
    },
    showCountdown: p.showCountdown !== false,
    trigger: {
      type: p.trigger?.type || 'delay',
      delaySeconds: p.trigger?.delaySeconds ?? 3,
      scrollPercent: p.trigger?.scrollPercent ?? 50,
    },
    pages: {
      mode: p.pages?.mode === 'selected' ? 'selected' : 'all',
      list: (p.pages?.list || []).map((v) => ({ News: 'NewsCenter', NewsDetails: 'ArticleView' }[v] || v)),
    },
    frequency: p.frequency || 'session',
    startsAt: toLocalInput(p.startsAt),
    endsAt: toLocalInput(p.endsAt),
    status: ['expired'].includes(p.status) ? 'active' : (p.status || 'draft'),
    priority: p.priority ?? 0,
  }
  showModal.value = true
}

const closeModal = () => {
  if (saving.value) return
  showModal.value = false
  editing.value = null
}

const onFile = async (e) => {
  const file = e.target.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const res = await uploadPopupImage(file)
    const data = res.data ?? res
    if (!data?.url) throw new Error(data?.message || 'آپلود ناموفق بود')
    form.value.image = data.url
    showToast('تصویر آپلود شد ✓')
  } catch (err) {
    showToast('خطا در آپلود تصویر: ' + (err.response?.data?.message || err.message))
  } finally {
    uploading.value = false
    e.target.value = ''
  }
}

const togglePage = (value) => {
  const list = form.value.pages.list
  const i = list.indexOf(value)
  if (i === -1) list.push(value)
  else list.splice(i, 1)
}

const save = async () => {
  saving.value = true
  try {
    const f = form.value
    const payload = {
      title: f.title,
      subtitle: f.subtitle,
      body: f.body,
      image: f.image,
      buttonText: f.buttonText,
      buttonLink: f.buttonLink,
      layout: f.layout,
      themeColor: f.themeColor,
      connection: {
        type: f.connection.type,
        campaign: f.connection.type === 'campaign' ? f.connection.campaign : null,
        discount: f.connection.type === 'discount' ? f.connection.discount : null,
        category: f.connection.type === 'category' ? f.connection.category : null,
        collection: f.connection.type === 'collection' ? f.connection.collection : null,
      },
      showCountdown: f.showCountdown,
      trigger: {
        type: f.trigger.type,
        delaySeconds: Number(f.trigger.delaySeconds) || 0,
        scrollPercent: Number(f.trigger.scrollPercent) || 50,
      },
      pages: {
        mode: f.pages.mode,
        list: f.pages.mode === 'selected' ? f.pages.list : [],
      },
      frequency: f.frequency,
      startsAt: fromLocalInput(f.startsAt),
      endsAt: fromLocalInput(f.endsAt),
      priority: Number(f.priority) || 0,
      status: f.status,
    }
    if (editing.value?._id) {
      await updatePopup(editing.value._id, payload)
      showToast('پاپ‌آپ ویرایش شد ✓')
    } else {
      await createPopup(payload)
      showToast('پاپ‌آپ ساخته شد ✓')
    }
    showModal.value = false
    editing.value = null
    await fetchAll()
  } catch (err) {
    showToast('خطا در ذخیره: ' + (err.response?.data?.message || err.message))
  } finally {
    saving.value = false
  }
}

/* ───────── حذف ───────── */
const deletingId = ref(null)
const deleting = ref(false)

const confirmDelete = async () => {
  if (!deletingId.value) return
  deleting.value = true
  try {
    await deletePopup(deletingId.value)
    showToast('پاپ‌آپ حذف شد')
    deletingId.value = null
    await fetchAll()
  } catch (err) {
    showToast('خطا در حذف: ' + (err.response?.data?.message || err.message))
  } finally {
    deleting.value = false
  }
}

/* ───────── پیش‌نمایش داخل فرم ───────── */
const previewTitle = computed(() => form.value.title.fa || form.value.title.en || 'عنوان پاپ‌آپ')
const previewBody = computed(() => form.value.body.fa || form.value.body.en || '')
const previewButton = computed(() => form.value.buttonText.fa || form.value.buttonText.en || '')
const previewDiscount = computed(() => {
  if (form.value.connection.type !== 'discount') return null
  const d = options.discounts.find((x) => String(x._id) === String(form.value.connection.discount))
  return d || null
})
</script>

<template>
  <div class="admin-popups">
    <div class="page-header">
      <div>
        <h1 class="page-title">پاپ‌آپ‌ها و اعلان‌ها</h1>
        <p class="page-subtitle">اعلان‌های شناور برای تخفیف‌ها، کمپین‌ها، اخبار و معرفی دسته‌بندی/کالکشن — با زمان‌بندی و کنترل تکرار نمایش</p>
      </div>
      <button class="create-btn" @click="openCreate">+ پاپ‌آپ جدید</button>
    </div>

    <div class="toolbar">
      <div class="search-box">
        <input v-model="searchQuery" type="text" placeholder="جستجوی پاپ‌آپ..." />
      </div>
      <select v-model="statusFilter" class="form-select status-filter">
        <option value="all">همه وضعیت‌ها</option>
        <option value="active">فعال</option>
        <option value="scheduled">زمان‌بندی‌شده</option>
        <option value="draft">پیش‌نویس</option>
        <option value="expired">منقضی</option>
        <option value="archived">بایگانی</option>
      </select>
    </div>

    <div v-if="loading" class="loading-state">در حال بارگذاری...</div>

    <div v-else class="popups-grid">
      <div v-for="p in filteredPopups" :key="p._id" class="popup-card">
        <div class="card-head">
          <div class="head-text">
            <h3 class="p-name">{{ p.title?.fa || p.title?.en || 'بدون عنوان' }}</h3>
            <span class="p-sub">{{ p.subtitle?.fa || p.subtitle?.en || '—' }}</span>
          </div>
          <span
            class="status-badge"
            :style="{
              background: statusMeta[p.effectiveStatus || p.status]?.bg,
              color: statusMeta[p.effectiveStatus || p.status]?.color,
            }"
          >
            {{ statusMeta[p.effectiveStatus || p.status]?.text || p.status }}
          </span>
        </div>

        <div class="p-meta">
          <span class="chip gold">{{ layoutMeta[p.layout]?.text || p.layout }}</span>
          <span class="chip">{{ connMeta[p.connection?.type || 'none']?.text || 'مستقل' }}<template v-if="(p.connection?.type || 'none') !== 'none'"> · {{ connLabel(p) }}</template></span>
          <span class="chip">{{ triggerSummary(p) }}</span>
          <span class="chip">{{ pagesSummary(p) }}</span>
          <span class="chip">{{ freqMeta[p.frequency]?.text || p.frequency }}</span>
          <span class="chip">اولویت {{ fa(p.priority) }}</span>
        </div>

        <div class="p-dates">
          <span>شروع: {{ fmtDateTime(p.startsAt) }}</span>
          <span>پایان: {{ fmtDateTime(p.endsAt) }}</span>
        </div>

        <div class="p-stats">
          <span>نمایش: {{ fa(p.stats?.impressions) }}</span>
          <span>کلیک: {{ fa(p.stats?.clicks) }}</span>
          <span>بستن: {{ fa(p.stats?.dismissals) }}</span>
        </div>

        <div class="p-actions">
          <button class="action-btn edit" @click="openEdit(p)">ویرایش</button>
          <button class="action-btn delete" @click="deletingId = p._id">حذف</button>
        </div>
      </div>

      <div v-if="filteredPopups.length === 0" class="empty-state">پاپ‌آپی یافت نشد</div>
    </div>

    <!-- فرم ساخت/ویرایش -->
    <Transition name="modal">
      <div v-if="showModal" class="modal-overlay" @click.self="closeModal">
        <div class="modal-content">
          <div class="modal-header">
            <h2>{{ editing ? 'ویرایش پاپ‌آپ' : 'پاپ‌آپ جدید' }}</h2>
            <button class="modal-close" @click="closeModal">✕</button>
          </div>

          <div class="modal-body">
            <!-- پیش‌نمایش -->
            <div class="preview-box" :style="{ '--accent': form.themeColor }">
              <span class="preview-label">پیش‌نمایش</span>
              <div class="preview-card" :class="`layout-${form.layout}`">
                <span class="preview-close" aria-hidden="true">✕</span>
                <img v-if="form.image" :src="getImageUrl(form.image)" alt="" class="preview-img" />
                <div class="preview-text">
                  <span class="preview-brand">نورمهر</span>
                  <strong class="preview-title">{{ previewTitle }}</strong>
                  <span v-if="form.subtitle.fa || form.subtitle.en" class="preview-sub">{{ form.subtitle.fa || form.subtitle.en }}</span>
                  <p v-if="previewBody" class="preview-body">{{ previewBody }}</p>
                  <div v-if="previewDiscount" class="preview-code">
                    <span class="preview-code-label">کد تخفیف</span>
                    <div class="preview-code-row">
                      <code>{{ previewDiscount.code }}</code>
                      <span class="preview-copy">کپی کد</span>
                    </div>
                  </div>
                  <span v-if="previewButton" class="preview-btn">{{ previewButton }}</span>
                </div>
              </div>
            </div>

            <!-- محتوا -->
            <section class="form-section">
              <h3 class="section-title">محتوا</h3>
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label">عنوان (فارسی)</label>
                  <input v-model="form.title.fa" type="text" class="form-input" placeholder="مثلاً جشنواره پایان فصل" />
                </div>
                <div class="form-group">
                  <label class="form-label">عنوان (انگلیسی)</label>
                  <input v-model="form.title.en" type="text" class="form-input" placeholder="Season Sale" dir="ltr" />
                </div>

                <div class="form-group">
                  <label class="form-label">زیرعنوان (فارسی)</label>
                  <input v-model="form.subtitle.fa" type="text" class="form-input" placeholder="اختیاری" />
                </div>
                <div class="form-group">
                  <label class="form-label">زیرعنوان (انگلیسی)</label>
                  <input v-model="form.subtitle.en" type="text" class="form-input" placeholder="Optional" dir="ltr" />
                </div>

                <div class="form-group full">
                  <label class="form-label">متن (فارسی)</label>
                  <textarea v-model="form.body.fa" class="form-input" rows="2" placeholder="متن اعلان..."></textarea>
                </div>
                <div class="form-group full">
                  <label class="form-label">متن (انگلیسی)</label>
                  <textarea v-model="form.body.en" class="form-input" rows="2" placeholder="Announcement text..." dir="ltr"></textarea>
                </div>

                <div class="form-group full">
                  <label class="form-label">تصویر</label>
                  <div class="upload-row">
                    <div v-if="form.image" class="img-preview">
                      <img :src="getImageUrl(form.image)" alt="" />
                      <button type="button" class="remove-btn" @click="form.image = ''">حذف تصویر</button>
                    </div>
                    <label class="upload-box">
                      <input type="file" accept="image/*" @change="onFile" />
                      <span>{{ uploading ? 'در حال آپلود...' : 'انتخاب و آپلود تصویر (حداکثر ۱۰ مگابایت)' }}</span>
                    </label>
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label">متن دکمه (فارسی)</label>
                  <input v-model="form.buttonText.fa" type="text" class="form-input" placeholder="مثلاً مشاهده تخفیف‌ها" />
                </div>
                <div class="form-group">
                  <label class="form-label">متن دکمه (انگلیسی)</label>
                  <input v-model="form.buttonText.en" type="text" class="form-input" placeholder="View offers" dir="ltr" />
                </div>
                <div class="form-group full">
                  <label class="form-label">لینک دکمه</label>
                  <input v-model="form.buttonLink" type="text" class="form-input" placeholder="مثلاً /products یا /fa/discounts (خالی = لینک خودکار اتصال)" dir="ltr" />
                  <p class="hint">برای اتصال به دسته‌بندی/کالکشن اگر خالی بگذاری، لینک به‌صورت خودکار ساخته می‌شود.</p>
                </div>
              </div>
            </section>

            <!-- قالب -->
            <section class="form-section">
              <h3 class="section-title">قالب و ظاهر</h3>
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label">قالب نمایش</label>
                  <select v-model="form.layout" class="form-select">
                    <option value="modal">مودال وسط صفحه</option>
                    <option value="corner">کارت گوشه</option>
                    <option value="topbar">بنر بالای صفحه</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">رنگ اصلی</label>
                  <div class="color-row">
                    <input v-model="form.themeColor" type="color" class="form-color" />
                    <input v-model="form.themeColor" type="text" class="form-input" dir="ltr" placeholder="#c5a059" />
                  </div>
                </div>
              </div>
            </section>

            <!-- اتصال -->
            <section class="form-section">
              <h3 class="section-title">اتصال به محتوای سایت</h3>
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label">نوع اتصال</label>
                  <select v-model="form.connection.type" class="form-select">
                    <option value="none">مستقل (بدون اتصال)</option>
                    <option value="campaign">کمپین</option>
                    <option value="discount">کد تخفیف</option>
                    <option value="category">دسته‌بندی</option>
                    <option value="collection">کالکشن</option>
                  </select>
                </div>

                <div v-if="form.connection.type === 'campaign'" class="form-group">
                  <label class="form-label">کمپین</label>
                  <select v-model="form.connection.campaign" class="form-select">
                    <option value="">— انتخاب کمپین —</option>
                    <option v-for="c in options.campaigns" :key="c._id" :value="String(c._id)">
                      {{ c.name?.fa || c.name?.en || c.slug }} ({{ statusMeta[c.status]?.text || c.status }})
                    </option>
                  </select>
                  <p class="hint">با پایان یا شروع‌نشدن کمپین، پاپ‌آپ خودکار مخفی می‌شود. اگر عنوان/متن خالی باشد از نام کمپین استفاده می‌شود.</p>
                </div>

                <div v-if="form.connection.type === 'discount'" class="form-group">
                  <label class="form-label">کد تخفیف</label>
                  <select v-model="form.connection.discount" class="form-select">
                    <option value="">— انتخاب کد تخفیف —</option>
                    <option v-for="d in options.discounts" :key="d._id" :value="String(d._id)">
                      {{ d.code }} — {{ d.type === 'percent' ? `${fa(d.value)}٪` : fa(d.value) }} {{ d.activeNow ? '· فعال' : '· غیرفعال/منقضی' }}
                    </option>
                  </select>
                  <p class="hint">کد تخفیف با دکمهٔ کپی در پاپ‌آپ نمایش داده می‌شود و با انقضا یا اتمام ظرفیت کد، پاپ‌آپ مخفی می‌شود.</p>
                </div>

                <div v-if="form.connection.type === 'category'" class="form-group">
                  <label class="form-label">دسته‌بندی</label>
                  <select v-model="form.connection.category" class="form-select">
                    <option value="">— انتخاب دسته‌بندی —</option>
                    <option v-for="c in options.categories" :key="c._id" :value="String(c._id)">
                      {{ c.name?.fa || c.name?.en || c.slug }}
                    </option>
                  </select>
                  <p class="hint">اگر عنوان یا لینک دکمه خالی باشد، از نام دسته و صفحهٔ محصولات همان دسته پر می‌شود.</p>
                </div>

                <div v-if="form.connection.type === 'collection'" class="form-group">
                  <label class="form-label">کالکشن</label>
                  <select v-model="form.connection.collection" class="form-select">
                    <option value="">— انتخاب کالکشن —</option>
                    <option v-for="c in options.collections" :key="c._id" :value="String(c._id)">
                      {{ c.name?.fa || c.name?.en || c.slug }}
                    </option>
                  </select>
                  <p class="hint">اگر عنوان یا لینک دکمه خالی باشد، از نام کالکشن و صفحهٔ آن پر می‌شود.</p>
                </div>

                <div v-if="form.connection.type === 'campaign'" class="form-group checkbox-group">
                  <label class="checkbox-label">
                    <input v-model="form.showCountdown" type="checkbox" />
                    نمایش شمارش معکوس کمپین
                  </label>
                </div>
              </div>
            </section>

            <!-- نمایش و زمان‌بندی -->
            <section class="form-section">
              <h3 class="section-title">نمایش و زمان‌بندی</h3>
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label">محرک نمایش</label>
                  <select v-model="form.trigger.type" class="form-select">
                    <option value="delay">تأخیر بعد از باز شدن صفحه</option>
                    <option value="scroll">اسکرول صفحه</option>
                    <option value="exitIntent">قصد خروج (Exit Intent)</option>
                    <option value="pageEnter">ورود به صفحه</option>
                  </select>
                </div>

                <div v-if="form.trigger.type === 'delay'" class="form-group">
                  <label class="form-label">تأخیر (ثانیه)</label>
                  <input v-model.number="form.trigger.delaySeconds" type="number" min="0" max="300" class="form-input" />
                </div>
                <div v-if="form.trigger.type === 'scroll'" class="form-group">
                  <label class="form-label">درصد اسکرول</label>
                  <input v-model.number="form.trigger.scrollPercent" type="number" min="5" max="100" class="form-input" />
                </div>
                <div v-if="form.trigger.type === 'exitIntent' || form.trigger.type === 'pageEnter'" class="form-group">
                  <label class="form-label">&nbsp;</label>
                  <p class="hint trigger-hint">
                    {{ form.trigger.type === 'exitIntent'
                      ? 'وقتی نشانگر ماوس به سمت بالای صفحه (بستن تب) حرکت کند نمایش داده می‌شود؛ در موبایل جایگزین ندارد.'
                      : 'به‌محض ورود به یکی از صفحات انتخاب‌شده نمایش داده می‌شود.' }}
                  </p>
                </div>

                <div class="form-group full">
                  <label class="form-label">صفحات نمایش</label>
                  <div class="pages-mode">
                    <label class="checkbox-label">
                      <input v-model="form.pages.mode" type="radio" value="all" />
                      همه صفحات عمومی
                    </label>
                    <label class="checkbox-label">
                      <input v-model="form.pages.mode" type="radio" value="selected" />
                      فقط صفحات انتخاب‌شده
                    </label>
                  </div>
                  <div v-if="form.pages.mode === 'selected'" class="page-chips">
                    <button
                      v-for="pg in PAGE_OPTIONS"
                      :key="pg.value"
                      type="button"
                      class="size-chip"
                      :class="{ on: form.pages.list.includes(pg.value) }"
                      @click="togglePage(pg.value)"
                    >
                      {{ pg.label }}
                    </button>
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label">تکرار نمایش برای هر کاربر</label>
                  <select v-model="form.frequency" class="form-select">
                    <option value="always">هر بار (بدون محدودیت)</option>
                    <option value="session">یک بار در هر سشن</option>
                    <option value="daily">یک بار در روز</option>
                    <option value="once">یک بار تا ابد</option>
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label">اولویت (بزرگ‌تر برنده است)</label>
                  <input v-model.number="form.priority" type="number" class="form-input" placeholder="0" />
                </div>

                <div class="form-group">
                  <label class="form-label">شروع (خالی = از همین حالا)</label>
                  <input v-model="form.startsAt" type="datetime-local" class="form-input" />
                </div>
                <div class="form-group">
                  <label class="form-label">پایان (خالی = بی‌پایان)</label>
                  <input v-model="form.endsAt" type="datetime-local" class="form-input" />
                </div>

                <div class="form-group">
                  <label class="form-label">وضعیت</label>
                  <select v-model="form.status" class="form-select">
                    <option value="draft">پیش‌نویس (نمایش داده نمی‌شود)</option>
                    <option value="scheduled">زمان‌بندی‌شده</option>
                    <option value="active">فعال</option>
                    <option v-if="editing" value="archived">بایگانی</option>
                  </select>
                </div>
              </div>
            </section>
          </div>

          <div class="modal-footer">
            <button class="cancel-btn" type="button" @click="closeModal">انصراف</button>
            <button class="submit-btn" type="button" :disabled="saving || uploading" @click="save">
              {{ saving ? 'در حال ذخیره...' : (editing ? 'ذخیره تغییرات' : 'ساخت پاپ‌آپ') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- تأیید حذف -->
    <Transition name="modal">
      <div v-if="deletingId" class="modal-overlay" @click.self="deletingId = null">
        <div class="modal-content small">
          <div class="modal-header">
            <h2>حذف پاپ‌آپ</h2>
            <button class="modal-close" @click="deletingId = null">✕</button>
          </div>
          <div class="modal-body">
            <p class="confirm-text">آیا از حذف این پاپ‌آپ مطمئن هستید؟ این عملیات قابل بازگشت نیست.</p>
            <div class="modal-actions">
              <button class="cancel-btn" @click="deletingId = null">انصراف</button>
              <button class="delete-btn" :disabled="deleting" @click="confirmDelete">
                {{ deleting ? 'در حال حذف...' : 'حذف کن' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Toast -->
    <Transition name="toast">
      <div v-if="toast" class="toast">{{ toast }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.admin-popups { display: flex; flex-direction: column; gap: 20px; }
.page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.page-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
.page-subtitle { font-size: .88rem; opacity: .5; margin: 4px 0 0; }
.create-btn, .submit-btn { padding: 10px 20px; border-radius: 10px; border: none; background: var(--nm-gold-gradient); color: var(--nm-text-on-gold); font-weight: 600; cursor: pointer; font-family: inherit; }
.submit-btn:disabled { opacity: .6; cursor: not-allowed; }
.toolbar { display: flex; gap: 10px; flex-wrap: wrap; }
.search-box { flex: 1; min-width: 220px; display: flex; padding: 10px 16px; border-radius: 10px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.search-box input { flex: 1; background: none; border: none; color: var(--nm-text); outline: none; font-family: inherit; font-size: .9rem; }
.status-filter { width: 190px; }
.loading-state, .empty-state { padding: 40px; text-align: center; color: var(--nm-text-dim); grid-column: 1/-1; }
.popups-grid { display: grid; grid-template-columns: repeat(auto-fill,minmax(340px,1fr)); gap: 18px; }
.popup-card { padding: 22px; border-radius: 18px; background: var(--nm-admin-glass); border: 1px solid var(--nm-line-soft); display: flex; flex-direction: column; gap: 13px; }
.card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.head-text { min-width: 0; }
.p-name { font-size: 1.05rem; margin: 0 0 3px; }
.p-sub { font-size: .8rem; opacity: .45; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.status-badge { padding: 4px 10px; border-radius: 999px; font-size: .75rem; white-space: nowrap; flex-shrink: 0; }
.p-meta { display: flex; gap: 7px; flex-wrap: wrap; }
.chip { font-size: .76rem; padding: 5px 10px; border-radius: 8px; background: var(--nm-admin-panel); opacity: .75; }
.chip.gold { color: var(--nm-gold-light); background: color-mix(in srgb, var(--nm-gold) 12%, transparent); opacity: 1; }
.p-dates { display: flex; gap: 14px; flex-wrap: wrap; font-size: .78rem; opacity: .55; }
.p-stats { display: flex; gap: 14px; flex-wrap: wrap; font-size: .8rem; color: var(--nm-gold-light); }
.p-actions { display: flex; gap: 8px; }
.action-btn { flex: 1; padding: 9px; border-radius: 10px; border: none; font-size: .85rem; cursor: pointer; font-family: inherit; }
.action-btn.edit { background: color-mix(in srgb, var(--nm-gold) 15%, transparent); color: var(--nm-gold-light); }
.action-btn.delete { background: var(--nm-status-danger-bg); color: var(--nm-status-danger); }
.modal-overlay { position: fixed; inset: 0; background: var(--nm-overlay); display: flex; align-items: center; justify-content: center; z-index: 2000; padding: 20px; }
.modal-content { width: 100%; max-width: 820px; max-height: 90vh; display: flex; flex-direction: column; border-radius: 20px; background: var(--nm-admin-modal); border: 1px solid var(--nm-line); overflow: hidden; }
.modal-content.small { max-width: 440px; }
.modal-header { display: flex; justify-content: space-between; align-items: center; padding: 18px 22px; border-bottom: 1px solid var(--nm-line-soft); flex-shrink: 0; }
.modal-header h2 { font-size: 1.15rem; margin: 0; }
.modal-close { width: 34px; height: 34px; border-radius: 50%; border: none; background: transparent; color: var(--nm-text); cursor: pointer; }
.modal-body { padding: 22px; display: flex; flex-direction: column; gap: 20px; overflow-y: auto; }
.modal-footer { display: flex; justify-content: flex-end; gap: 12px; padding: 16px 22px; border-top: 1px solid var(--nm-line-soft); flex-shrink: 0; }
.preview-box { border: 1px dashed var(--nm-line-strong); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 10px; background: var(--nm-bg-subtle); }
.preview-label { font-size: .76rem; opacity: .5; }
.preview-card { position: relative; isolation: isolate; display: flex; flex-direction: column; gap: 10px; border-radius: 16px; padding: 16px; max-width: 420px; margin-inline: auto; text-align: center; overflow: hidden; background: radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--accent) 15%, transparent), transparent 62%), #0b101d; border: 1px solid color-mix(in srgb, var(--accent) 34%, transparent); box-shadow: 0 18px 40px -18px rgba(0,0,0,.8); }
.preview-card::before { content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none; background: var(--accent); opacity: .055; -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'%3E%3Cg fill='none' stroke='%23000' stroke-width='1'%3E%3Crect x='10' y='10' width='36' height='36'/%3E%3Crect x='10' y='10' width='36' height='36' transform='rotate(45 28 28)'/%3E%3Ccircle cx='28' cy='28' r='6'/%3E%3Cpath d='M0 0l8 8M56 0l-8 8M0 56l8-8M56 56l-8-8'/%3E%3C/g%3E%3C/svg%3E"); mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'%3E%3Cg fill='none' stroke='%23000' stroke-width='1'%3E%3Crect x='10' y='10' width='36' height='36'/%3E%3Crect x='10' y='10' width='36' height='36' transform='rotate(45 28 28)'/%3E%3Ccircle cx='28' cy='28' r='6'/%3E%3Cpath d='M0 0l8 8M56 0l-8 8M0 56l8-8M56 56l-8-8'/%3E%3C/g%3E%3C/svg%3E"); -webkit-mask-size: 44px 44px; mask-size: 44px 44px; }
.preview-card::after { content: ''; position: absolute; inset: 4px; z-index: 1; pointer-events: none; border: 1px solid color-mix(in srgb, var(--accent) 22%, transparent); border-radius: 12px; }
.preview-card > * { position: relative; z-index: 2; }
.preview-card.layout-corner { max-width: 300px; margin-inline: 0; text-align: start; }
.preview-card.layout-corner .preview-text { align-items: flex-start; }
.preview-card.layout-topbar { max-width: 100%; flex-direction: row; align-items: center; text-align: start; padding-block: 12px; padding-inline-start: 14px; padding-inline-end: 36px; gap: 12px; }
.preview-card.layout-topbar .preview-text { flex: 1; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 5px 10px; }
.preview-card.layout-topbar .preview-brand { display: none; }
.preview-close { position: absolute; top: 8px; inset-inline-end: 8px; z-index: 3; width: 22px; height: 22px; border-radius: 50%; border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent); background: rgba(7,10,20,.6); color: rgba(255,255,255,.8); font-size: .55rem; display: inline-flex; align-items: center; justify-content: center; }
.preview-img { width: 100%; height: 104px; object-fit: cover; border-radius: 10px; flex-shrink: 0; }
.preview-card.layout-topbar .preview-img { width: 64px; height: 46px; }
.preview-text { display: flex; flex-direction: column; align-items: center; gap: 5px; min-width: 0; }
.preview-brand { display: inline-flex; align-items: center; gap: 5px; font-size: .62rem; font-weight: 700; color: var(--accent); color: color-mix(in srgb, var(--accent) 74%, #fff); }
.preview-brand::before { content: ''; width: 5px; height: 5px; transform: rotate(45deg); background: color-mix(in srgb, var(--accent) 70%, transparent); }
.preview-title { font-size: 1rem; font-weight: 800; line-height: 1.6; background: linear-gradient(105deg, #fff 28%, color-mix(in srgb, var(--accent) 72%, #fff) 100%); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
.preview-sub { font-size: .76rem; font-weight: 600; color: var(--accent); }
.preview-body { font-size: .78rem; line-height: 1.9; opacity: .72; margin: 0; white-space: pre-line; }
.preview-code { width: 100%; max-width: 280px; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--accent) 34%, transparent); background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 14%, transparent), color-mix(in srgb, var(--accent) 4%, transparent)); overflow: hidden; }
.preview-code-label { display: flex; align-items: center; justify-content: center; height: 22px; border-bottom: 1px dashed color-mix(in srgb, var(--accent) 32%, transparent); font-size: .6rem; color: var(--accent); color: color-mix(in srgb, var(--accent) 78%, #fff); }
.preview-code-row { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 6px 8px; }
.preview-code-row code { flex: 1; min-width: 0; font-family: ui-monospace, monospace; font-size: .86rem; font-weight: 700; letter-spacing: .14em; direction: ltr; text-align: center; color: var(--accent); color: color-mix(in srgb, var(--accent) 52%, #fff); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.preview-copy { padding: 4px 8px; border-radius: 7px; border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent); background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); color: color-mix(in srgb, var(--accent) 70%, #fff); font-size: .64rem; font-weight: 700; white-space: nowrap; }
.preview-card.layout-corner .preview-code,
.preview-card.layout-topbar .preview-code { width: auto; max-width: none; }
.preview-card.layout-topbar .preview-code { display: flex; align-items: center; }
.preview-card.layout-topbar .preview-code-label { display: none; }
.preview-card.layout-topbar .preview-code-row { padding: 3px 6px; }
.preview-card.layout-topbar .preview-body { max-width: 24ch; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.preview-btn { align-self: center; padding: 7px 18px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--accent) 55%, #fff); background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 52%, #fff), var(--accent) 44%, color-mix(in srgb, var(--accent) 78%, #2a1c05)); color: #1a1305; font-size: .76rem; font-weight: 800; box-shadow: 0 8px 20px -8px color-mix(in srgb, var(--accent) 55%, transparent); }
.preview-card.layout-corner .preview-btn,
.preview-card.layout-topbar .preview-btn { align-self: flex-start; padding: 5px 14px; font-size: .7rem; }
.form-section { display: flex; flex-direction: column; gap: 12px; border-top: 1px solid var(--nm-line-soft); padding-top: 16px; }
.section-title { font-size: .95rem; margin: 0; color: var(--nm-gold-light); }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; }
.form-group { display: flex; flex-direction: column; gap: 6px; }
.form-group.full { grid-column: 1/-1; }
.form-label { font-size: .84rem; opacity: .7; }
.form-input, .form-select { padding: 10px 13px; border-radius: 10px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); color: var(--nm-text); font-family: inherit; font-size: .9rem; outline: none; width: 100%; box-sizing: border-box; }
textarea.form-input { resize: vertical; line-height: 1.8; }
.form-select option { background: var(--nm-admin-modal); }
.form-color { width: 52px; height: 42px; border-radius: 10px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); cursor: pointer; padding: 2px; }
.color-row { display: flex; gap: 10px; align-items: center; }
.lang-inputs { display: flex; gap: 10px; }
.checkbox-group { justify-content: flex-end; }
.checkbox-label { display: flex; align-items: center; gap: 9px; font-size: .88rem; cursor: pointer; }
.checkbox-label input { width: 18px; height: 18px; }
.hint { font-size: .76rem; opacity: .5; margin: 0; line-height: 1.7; }
.trigger-hint { padding: 10px 12px; border-radius: 10px; background: var(--nm-admin-panel); }
.upload-row { display: flex; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
.img-preview { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
.img-preview img { width: 110px; height: 80px; object-fit: cover; border-radius: 10px; border: 1px solid var(--nm-line); }
.upload-box { display: inline-flex; align-items: center; padding: 11px 16px; border-radius: 10px; border: 1px dashed color-mix(in srgb, var(--nm-gold) 45%, transparent); background: color-mix(in srgb, var(--nm-gold) 8%, transparent); color: var(--nm-gold-light); cursor: pointer; font-size: .84rem; }
.upload-box input { display: none; }
.remove-btn { padding: 6px 12px; border-radius: 8px; border: none; background: var(--nm-status-danger-bg); color: var(--nm-status-danger); cursor: pointer; font-family: inherit; font-size: .78rem; }
.pages-mode { display: flex; gap: 22px; flex-wrap: wrap; }
.page-chips { display: flex; gap: 7px; flex-wrap: wrap; margin-top: 4px; }
.size-chip { padding: 5px 11px; border-radius: 999px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text-dim); font-size: .75rem; cursor: pointer; font-family: inherit; }
.size-chip.on { border-color: var(--nm-gold); background: color-mix(in srgb, var(--nm-gold) 15%, transparent); color: var(--nm-gold-light); }
.modal-actions { display: flex; justify-content: flex-end; gap: 12px; }
.cancel-btn { padding: 10px 22px; border-radius: 10px; border: 1px solid var(--nm-line); background: transparent; color: var(--nm-text-dim); cursor: pointer; font-family: inherit; }
.delete-btn { padding: 10px 22px; border-radius: 10px; border: none; background: var(--nm-status-danger); color: var(--nm-on-accent-text); font-weight: 600; cursor: pointer; font-family: inherit; }
.delete-btn:disabled { opacity: .6; cursor: not-allowed; }
.confirm-text { font-size: .92rem; opacity: .8; line-height: 1.8; margin: 0; }
.toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); padding: 11px 22px; border-radius: 12px; background: color-mix(in srgb, var(--nm-gold) 95%, transparent); color: var(--nm-text-on-gold); font-size: .86rem; font-weight: 600; z-index: 3000; box-shadow: 0 8px 28px rgba(0,0,0,.4); }
.toast-enter-active, .toast-leave-active { transition: all .25s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateX(-50%) translateY(12px); }
.modal-enter-active, .modal-leave-active { transition: all .25s ease; }
.modal-enter-from, .modal-leave-to { opacity: 0; transform: scale(.96); }
@media (max-width: 768px) {
  .popups-grid, .form-grid { grid-template-columns: 1fr; }
  .preview-card { flex-direction: column; }
}
</style>
