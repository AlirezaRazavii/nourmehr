<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminApi } from '../../services/adminApi'

const { locale } = useI18n()

const loading = ref(true)
const discounts = ref([])
const showModal = ref(false)
const editingDiscount = ref(null)
// ⭐ حالت مودال: 'single' = ساخت/ویرایش یک کد — 'bulk' = تولید گروهی
const modalMode = ref('single')

const form = ref({
  code: '', type: 'percent', value: '', minPurchase: '', maxDiscount: '',
  usageLimit: '', perUserLimit: '', firstPurchaseOnly: false,
  startDate: '', endDate: '', descriptionFa: '',
  descriptionEn: '', status: 'active', isPublic: false,
  // ⭐ محدودیت‌ها — خالی = نامحدود
  products: [],
  categories: [],
  allowedPaymentMethods: [],
})

// ⭐ تنظیمات تولید گروهی
const bulkExtra = ref({ count: 50, prefix: 'NM-', codeLength: 8 })
const bulkResults = ref(null)

// ⭐ روش‌های پرداخت قابل محدودکردن (لیست سفید — هیچ تیک = همه مجاز)
const PAYMENT_METHOD_OPTIONS = [
  { id: 'online', label: 'پرداخت آنلاین (زرین‌پال)' },
  { id: 'cod', label: 'پرداخت در محل' },
  { id: 'wallet', label: 'کیف پول' },
  { id: 'torobpay', label: 'ترب‌پی' },
  { id: 'snappay', label: 'اسنپ‌پی' },
  { id: 'digipay', label: 'دیجی‌پی' },
]

const statusColors = {
  active: { bg: 'var(--nm-status-success-bg)', color: 'var(--nm-status-success)', text: 'فعال' },
  inactive: { bg: 'var(--nm-status-warning-bg)', color: 'var(--nm-warning)', text: 'غیرفعال' },
  expired: { bg: 'var(--nm-status-neutral-bg)', color: 'var(--nm-status-neutral)', text: 'منقضی شده' },
}

// تابع کمکی: نام دوزبانه → رشته‌ی زبان فعال
const localName = (n) => {
  if (!n) return ''
  if (typeof n === 'string') return n
  return (locale.value === 'en' && n.en) || n.fa || n.en || ''
}

const getLocalizedDesc = (desc) => {
  if (!desc) return ''
  if (typeof desc === 'string') return desc
  return desc[locale.value] || desc.fa || desc.en || ''
}

/* ---------- دسته‌ها (برای انتخاب محدودیت) ---------- */
const categories = ref([])

const fetchCategories = async () => {
  try {
    const res = await adminApi.getCategories()
    categories.value = res.data || []
  } catch { /* بدون دسته‌ها هم فرم کار می‌کند */ }
}

/* ---------- جستجوی چندانتخابی محصولات ---------- */
const productQuery = ref('')
const productResults = ref([])
const productSearching = ref(false)
let productSearchTimer = null
// نام محصولاتِ انتخاب‌شده برای نمایش chips (حتی بعد از بستن نتایج جستجو)
const productMeta = ref(new Map())

const onProductSearch = () => {
  clearTimeout(productSearchTimer)
  const q = productQuery.value.trim()
  if (!q) { productResults.value = []; return }
  productSearching.value = true
  productSearchTimer = setTimeout(async () => {
    try {
      const res = await adminApi.getProducts({ search: q, limit: 20, sort: 'newest' })
      productResults.value = res.data || []
    } catch {
      productResults.value = []
    } finally {
      productSearching.value = false
    }
  }, 350)
}

const addProduct = (p) => {
  const id = String(p._id)
  if (!form.value.products.includes(id)) {
    form.value.products.push(id)
  }
  productMeta.value.set(id, localName(p.name) || 'محصول')
  productQuery.value = ''
  productResults.value = []
}

const removeProduct = (id) => {
  form.value.products = form.value.products.filter((x) => x !== id)
}

const productName = (id) => productMeta.value.get(String(id)) || 'محصول انتخاب‌شده'

const isCategorySelected = (id) => form.value.categories.includes(String(id))
const toggleCategory = (id) => {
  const sid = String(id)
  if (form.value.categories.includes(sid)) {
    form.value.categories = form.value.categories.filter((x) => x !== sid)
  } else {
    form.value.categories.push(sid)
  }
}

const togglePaymentMethod = (id) => {
  if (form.value.allowedPaymentMethods.includes(id)) {
    form.value.allowedPaymentMethods = form.value.allowedPaymentMethods.filter((x) => x !== id)
  } else {
    form.value.allowedPaymentMethods.push(id)
  }
}

// خلاصه‌ی محدودیت‌های یک کد — برای نمایش روی کارت
const restrictionSummary = (d) => {
  const parts = []
  const cats = (d.categories || []).map((c) => localName(c.name)).filter(Boolean)
  if (cats.length) parts.push(`دسته‌ها: ${cats.join('، ')}`)
  if (d.products && d.products.length) parts.push(`${d.products.length} محصول منتخب`)
  if (d.allowedPaymentMethods && d.allowedPaymentMethods.length) {
    const labels = d.allowedPaymentMethods.map((m) => (PAYMENT_METHOD_OPTIONS.find((o) => o.id === m) || {}).label || m)
    parts.push(`درگاه‌ها: ${labels.join('، ')}`)
  }
  return parts.join(' | ')
}

/* ---------- کپی کد تخفیف ---------- */
const copyToClipboard = async (text) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    return true
  } catch (err) {
    return false
  }
}

const copiedId = ref(null)
let copyTimer = null

const copyCode = async (discount) => {
  const code = String(discount.code || '').trim()
  if (!code) return
  const ok = await copyToClipboard(code)
  if (ok) {
    copiedId.value = discount._id || discount.id
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => { copiedId.value = null }, 2000)
  } else {
    alert('کپی خودکار نشد — دستی کپی کنید: ' + code)
  }
}

const copiedFormCode = ref(false)

const copyFormCode = async () => {
  const code = String(form.value.code || '').trim()
  if (!code) {
    alert('اول کد تخفیف را وارد کن')
    return
  }
  const ok = await copyToClipboard(code)
  if (ok) {
    copiedFormCode.value = true
    setTimeout(() => { copiedFormCode.value = false }, 2000)
  } else {
    alert('کپی خودکار نشد — دستی کپی کنید: ' + code)
  }
}

/* ---------- لیست ---------- */
const fetchDiscounts = async () => {
  loading.value = true
  const res = await adminApi.getDiscounts()
  if (res.success) {
    discounts.value = (res.data || []).map(d => ({
      ...d,
      value: d.value ?? 0,
      minPurchase: d.minPurchase ?? 0,
      usageLimit: d.usageLimit ?? 1,
      usedCount: d.usedCount ?? 0,
    }))
  }
  loading.value = false
}

onMounted(() => { fetchDiscounts(); fetchCategories() })

/* ---------- مودال ---------- */
const modalTitle = computed(() => {
  if (modalMode.value === 'bulk') return 'تولید گروهی کد تخفیف'
  return editingDiscount.value ? 'ویرایش کد تخفیف' : 'کد تخفیف جدید'
})

const openCreate = () => {
  editingDiscount.value = null
  modalMode.value = 'single'
  bulkResults.value = null
  form.value = {
    code: '', type: 'percent', value: '', minPurchase: '', maxDiscount: '',
    usageLimit: '', perUserLimit: '', firstPurchaseOnly: false,
    startDate: '', endDate: '', descriptionFa: '',
    descriptionEn: '', status: 'active', isPublic: false,
    products: [], categories: [], allowedPaymentMethods: [],
  }
  productMeta.value = new Map()
  showModal.value = true
}

const openBulk = () => {
  editingDiscount.value = null
  modalMode.value = 'bulk'
  bulkResults.value = null
  form.value = {
    code: '', type: 'percent', value: '', minPurchase: '', maxDiscount: '',
    usageLimit: '', perUserLimit: '', firstPurchaseOnly: false,
    startDate: '', endDate: '', descriptionFa: '',
    descriptionEn: '', status: 'active', isPublic: false,
    products: [], categories: [], allowedPaymentMethods: [],
  }
  bulkExtra.value = { count: 50, prefix: 'NM-', codeLength: 8 }
  productMeta.value = new Map()
  showModal.value = true
}

const openEdit = (discount) => {
  editingDiscount.value = discount
  modalMode.value = 'single'
  bulkResults.value = null

  let descFa = ''
  let descEn = ''
  if (discount.description) {
    if (typeof discount.description === 'string') {
      descFa = discount.description
    } else {
      descFa = discount.description.fa || ''
      descEn = discount.description.en || ''
    }
  }

  // نام محصولاتِ محدودشده (populate شده از بک‌اند) برای chips
  productMeta.value = new Map()
  const productIds = []
  for (const p of (discount.products || [])) {
    const id = String(p._id || p)
    productIds.push(id)
    productMeta.value.set(id, localName(p.name) || 'محصول')
  }
  const categoryIds = (discount.categories || []).map((c) => String(c._id || c))

  form.value = {
    code: discount.code || '',
    type: discount.type || 'percent',
    value: discount.value ?? '',
    minPurchase: discount.minPurchase ?? '',
    maxDiscount: discount.maxDiscount ?? '',
    usageLimit: discount.usageLimit ?? '',
    perUserLimit: discount.perUserLimit ?? '',
    firstPurchaseOnly: discount.firstPurchaseOnly || false,
    startDate: discount.startDate ? discount.startDate.substring(0, 10) : '',
    endDate: discount.endDate ? discount.endDate.substring(0, 10) : '',
    descriptionFa: descFa,
    descriptionEn: descEn,
    status: discount.status || 'active',
    isPublic: discount.isPublic ?? false,
    products: productIds,
    categories: categoryIds,
    allowedPaymentMethods: [...(discount.allowedPaymentMethods || [])],
  }
  showModal.value = true
}

// بدنه‌ی مشترک ارسالی به بک‌اند (بدون code)
const buildSharedData = () => ({
  type: form.value.type,
  value: form.value.value === '' ? 0 : Number(form.value.value),
  minPurchase: form.value.minPurchase === '' ? 0 : Number(form.value.minPurchase),
  maxDiscount: form.value.maxDiscount === '' ? null : Number(form.value.maxDiscount),
  usageLimit: form.value.usageLimit === '' ? 1 : Number(form.value.usageLimit),
  perUserLimit: form.value.perUserLimit === '' ? 1 : Number(form.value.perUserLimit),
  firstPurchaseOnly: !!form.value.firstPurchaseOnly,
  startDate: form.value.startDate,
  endDate: form.value.endDate === '' ? null : form.value.endDate,
  status: form.value.status,
  isPublic: !!form.value.isPublic,
  description: {
    fa: form.value.descriptionFa || '',
    en: form.value.descriptionEn || '',
  },
  products: form.value.products,
  categories: form.value.categories,
  allowedPaymentMethods: form.value.allowedPaymentMethods,
})

const saveDiscount = async () => {
  try {
    if (modalMode.value === 'bulk') {
      // اگر نتایج نمایش داده شده، دکمه یعنی «بازگشت به لیست»
      if (bulkResults.value) { showModal.value = false; return }
      await saveBulk()
      return
    }
    const id = editingDiscount.value?._id || editingDiscount.value?.id
    const data = { ...buildSharedData(), code: form.value.code }

    if (editingDiscount.value) {
      const res = await adminApi.updateDiscount(id, data)
      if (!res.success) throw new Error(res.message || 'خطا در ویرایش')
    } else {
      const res = await adminApi.createDiscount(data)
      if (!res.success) throw new Error(res.message || 'خطا در ایجاد')
    }
    showModal.value = false
    await fetchDiscounts()
  } catch (err) {
    alert('خطا: ' + (err.response?.data?.message || err.message || 'عملیات ناموفق بود'))
  }
}

/* ---------- تولید گروهی + CSV ---------- */
const saveBulk = async () => {
  try {
    const count = Number(bulkExtra.value.count)
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      alert('تعداد باید بین ۱ تا ۵۰۰ باشد')
      return
    }
    const data = {
      ...buildSharedData(),
      count,
      prefix: String(bulkExtra.value.prefix || '').trim().toUpperCase(),
      codeLength: Number(bulkExtra.value.codeLength) || 8,
    }
    const res = await adminApi.createDiscountsBulk(data)
    if (!res.success) throw new Error(res.message || 'خطا در تولید کدها')
    bulkResults.value = res.data
    await fetchDiscounts()
  } catch (err) {
    alert('خطا: ' + (err.response?.data?.message || err.message || 'عملیات ناموفق بود'))
  }
}

const csvCopied = ref(false)

const copyAllCodes = async () => {
  if (!bulkResults.value?.created?.length) return
  const ok = await copyToClipboard(bulkResults.value.created.map((d) => d.code).join('\n'))
  if (ok) {
    csvCopied.value = true
    setTimeout(() => { csvCopied.value = false }, 2000)
  }
}

// CSV با BOM تا اکسل فارسی را درست باز کند
const downloadCsv = () => {
  if (!bulkResults.value?.created?.length) return
  const rows = bulkResults.value.created.map((d) => [d.code, d.type, String(d.value)])
  const csv = '\uFEFF' + ['code,type,value', ...rows.map((r) => r.join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `nourmehr-discounts-${Date.now()}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

const deleteDiscount = async (id) => {
  if (!confirm('آیا از حذف این کد تخفیف اطمینان دارید؟')) return
  try {
    const res = await adminApi.deleteDiscount(id)
    if (!res.success) throw new Error(res.message || 'خطا در حذف')
    discounts.value = discounts.value.filter(d => (d._id || d.id) !== id)
  } catch (err) {
    alert('خطا در حذف: ' + (err.response?.data?.message || err.message || 'عملیات ناموفق بود'))
  }
}
</script>

<template>
  <div class="admin-discounts">
    <div class="page-header">
      <div>
        <h1 class="page-title">مدیریت تخفیف‌ها</h1>
        <p class="page-subtitle">ایجاد و مدیریت کدهای تخفیف با محدودیت محصول / دسته / درگاه</p>
      </div>
      <div class="header-actions">
        <button class="create-btn secondary" @click="openBulk">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h10"/></svg>
          تولید گروهی
        </button>
        <button class="create-btn" @click="openCreate">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
          کد تخفیف جدید
        </button>
      </div>
    </div>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <span>در حال بارگذاری...</span>
    </div>

    <div v-else class="discounts-grid">
      <div v-for="discount in discounts" :key="discount._id || discount.id" class="discount-card glass">
        <div class="discount-header">
          <div class="code-group">
            <div class="discount-code">{{ discount.code }}</div>
            <button
              class="copy-btn"
              :class="{ copied: copiedId === (discount._id || discount.id) }"
              :title="copiedId === (discount._id || discount.id) ? 'کپی شد!' : 'کپی کد'"
              @click="copyCode(discount)"
            >
              <svg v-if="copiedId !== (discount._id || discount.id)" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6L9 17l-5-5"/></svg>
              <span>{{ copiedId === (discount._id || discount.id) ? 'کپی شد!' : 'کپی' }}</span>
            </button>
          </div>
          <span class="status-badge" :style="{ background: statusColors[discount.status]?.bg, color: statusColors[discount.status]?.color }">
            {{ statusColors[discount.status]?.text }}
          </span>
        </div>

        <p class="discount-desc">{{ getLocalizedDesc(discount.description) }}</p>

        <!-- ⭐ خلاصه محدودیت‌ها -->
        <div v-if="restrictionSummary(discount)" class="discount-restrictions">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <span>{{ restrictionSummary(discount) }}</span>
        </div>

        <div class="discount-details">
          <div class="detail-item">
            <span class="detail-label">نوع:</span>
            <span class="detail-value">{{ discount.type === 'percent' ? 'درصدی' : 'ثابت' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">مقدار:</span>
            <span class="detail-value highlight">
              {{ discount.type === 'percent' ? (discount.value ?? 0) + '٪' : (discount.value ?? 0).toLocaleString('fa-IR') + ' تومان' }}
            </span>
          </div>
          <div class="detail-item">
            <span class="detail-label">حداقل خرید:</span>
            <span class="detail-value">{{ (discount.minPurchase ?? 0).toLocaleString('fa-IR') }} تومان</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">بازه:</span>
            <span class="detail-value">{{ discount.startDate ? new Date(discount.startDate).toLocaleDateString('fa-IR') : '—' }} تا {{ discount.endDate ? new Date(discount.endDate).toLocaleDateString('fa-IR') : 'بدون پایان' }}</span>
          </div>
        </div>

        <div class="discount-usage">
          <div class="usage-bar">
            <div class="usage-fill" :style="{ width: ((discount.usedCount ?? 0) / (discount.usageLimit || 1) * 100) + '%' }"></div>
          </div>
          <span class="usage-text">{{ discount.usedCount ?? 0 }} / {{ discount.usageLimit ?? 0 }} استفاده شده</span>
        </div>

        <div class="discount-actions">
          <button class="action-btn edit" @click="openEdit(discount)">ویرایش</button>
          <button class="action-btn delete" @click="deleteDiscount(discount._id || discount.id)">حذف</button>
        </div>
      </div>

      <div v-if="discounts.length === 0" class="empty-state">
        <span class="empty-icon">🎫</span>
        <p>هنوز هیچ کد تخفیفی ثبت نشده است</p>
      </div>
    </div>

    <!-- Create/Edit/Bulk Modal -->
    <Transition name="modal">
      <div v-if="showModal" class="modal-overlay" @click.self="showModal = false">
        <div class="modal-content glass">
          <div class="modal-header">
            <h2>{{ modalTitle }}</h2>
            <button class="modal-close" @click="showModal = false">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>

          <div class="modal-body">
            <div class="form-grid">
              <!-- حالت تکی: کد -->
              <div v-if="modalMode === 'single'" class="form-group">
                <label class="form-label">کد تخفیف</label>
                <div class="code-input-row">
                  <input v-model="form.code" type="text" class="form-input" placeholder="مثال: NOURMEHR" />
                  <button type="button" class="copy-btn" :class="{ copied: copiedFormCode }" @click="copyFormCode">
                    {{ copiedFormCode ? 'کپی شد!' : 'کپی' }}
                  </button>
                </div>
              </div>

              <!-- حالت گروهی: تعداد/پیشوند/طول -->
              <template v-else>
                <div class="form-group">
                  <label class="form-label">تعداد کدها (۱ تا ۵۰۰)</label>
                  <input v-model="bulkExtra.count" type="number" min="1" max="500" class="form-input" />
                </div>
                <div class="form-group">
                  <label class="form-label">پیشوند کدها (اختیاری)</label>
                  <input v-model="bulkExtra.prefix" type="text" class="form-input" placeholder="مثال: NM-" dir="ltr" />
                </div>
                <div class="form-group">
                  <label class="form-label">طول بخش تصادفی کد</label>
                  <input v-model="bulkExtra.codeLength" type="number" min="4" max="16" class="form-input" />
                </div>
              </template>

              <div class="form-group">
                <label class="form-label">نوع تخفیف</label>
                <select v-model="form.type" class="form-select">
                  <option value="percent">درصدی</option>
                  <option value="fixed">ثابت (تومان)</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">مقدار تخفیف</label>
                <input v-model="form.value" type="number" class="form-input" placeholder="مقدار" />
              </div>
              <div class="form-group">
                <label class="form-label">حداقل خرید (تومان — از اقلام مجاز)</label>
                <input v-model="form.minPurchase" type="number" class="form-input" placeholder="۰" />
              </div>
              <div class="form-group">
                <label class="form-label">حداکثر تخفیف (تومان)</label>
                <input v-model="form.maxDiscount" type="number" class="form-input" placeholder="۰" />
              </div>
              <div class="form-group">
                <label class="form-label">تعداد استفاده مجاز</label>
                <input v-model="form.usageLimit" type="number" class="form-input" placeholder="۱۰۰" />
              </div>
              <div class="form-group">
                <label class="form-label">سقف استفاده هر کاربر</label>
                <input v-model="form.perUserLimit" type="number" class="form-input" placeholder="۱" />
              </div>
              <div class="form-group">
                <label class="form-label">فقط اولین خرید</label>
                <select v-model="form.firstPurchaseOnly" class="form-select">
                  <option :value="false">خیر</option>
                  <option :value="true">بله</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">تاریخ شروع</label>
                <input v-model="form.startDate" type="date" class="form-input" />
              </div>
              <div class="form-group">
                <label class="form-label">تاریخ پایان (خالی = بی‌پایان)</label>
                <input v-model="form.endDate" type="date" class="form-input" />
              </div>
              <div v-if="modalMode === 'single'" class="form-group">
                <label class="form-label">وضعیت</label>
                <select v-model="form.status" class="form-select">
                  <option value="active">فعال</option>
                  <option value="inactive">غیرفعال</option>
                  <option value="expired">منقضی شده</option>
                </select>
              </div>
            </div>

            <!-- ⭐⭐ محدودیت‌ها ⭐⭐ -->
            <div class="restrictions-section">
              <h4 class="restrictions-title">
                محدودیت‌های اعمال کد
                <span class="restrictions-hint">هر سه خالی = بدون محدودیت (همه محصولات / همه درگاه‌ها)</span>
              </h4>

              <!-- محصولات مجاز -->
              <div class="restriction-block">
                <label class="form-label">فقط برای محصولات خاص (جستجو و انتخاب)</label>
                <div class="chips" v-if="form.products.length">
                  <span v-for="pid in form.products" :key="pid" class="chip">
                    {{ productName(pid) }}
                    <button type="button" class="chip-remove" @click="removeProduct(pid)">✕</button>
                  </span>
                </div>
                <div class="product-search">
                  <input
                    v-model="productQuery"
                    type="text"
                    class="form-input"
                    placeholder="نام محصول را جستجو کن..."
                    @input="onProductSearch"
                  />
                  <span v-if="productSearching" class="search-hint">در حال جستجو...</span>
                  <div v-if="productResults.length" class="product-results">
                    <button
                      v-for="p in productResults"
                      :key="p._id"
                      type="button"
                      class="product-result"
                      :class="{ selected: form.products.includes(String(p._id)) }"
                      @click="addProduct(p)"
                    >
                      <span>{{ localName(p.name) || p.slug }}</span>
                      <span class="result-price">{{ (p.price ?? 0).toLocaleString('fa-IR') }} تومان</span>
                    </button>
                  </div>
                </div>
              </div>

              <!-- دسته‌های مجاز -->
              <div class="restriction-block">
                <label class="form-label">فقط برای این دسته‌بندی‌ها</label>
                <div class="chips categories">
                  <button
                    v-for="cat in categories"
                    :key="cat._id"
                    type="button"
                    class="chip toggle"
                    :class="{ active: isCategorySelected(cat._id) }"
                    @click="toggleCategory(cat._id)"
                  >
                    {{ localName(cat.name) || cat.slug || 'دسته' }}
                  </button>
                </div>
              </div>

              <!-- درگاه‌های مجاز -->
              <div class="restriction-block">
                <label class="form-label">فقط با این روش‌های پرداخت قابل استفاده</label>
                <div class="payment-checks">
                  <label v-for="opt in PAYMENT_METHOD_OPTIONS" :key="opt.id" class="payment-check">
                    <input
                      type="checkbox"
                      :checked="form.allowedPaymentMethods.includes(opt.id)"
                      @change="togglePaymentMethod(opt.id)"
                    />
                    <span>{{ opt.label }}</span>
                  </label>
                </div>
                <span class="checkbox-hint">هیچ تیکی نخورده = با همه‌ی روش‌های پرداخت قابل استفاده</span>
              </div>
            </div>

            <div class="form-group full">
              <label class="form-label">توضیحات (فارسی)</label>
              <textarea v-model="form.descriptionFa" class="form-input form-textarea" placeholder="توضیحات فارسی این کد تخفیف..." rows="3"></textarea>
            </div>

            <div class="form-group full">
              <label class="form-label">توضیحات (انگلیسی)</label>
              <textarea v-model="form.descriptionEn" class="form-input form-textarea" placeholder="English description..." rows="3" dir="ltr"></textarea>
            </div>

            <div class="form-group full">
              <label class="checkbox-row">
                <input type="checkbox" v-model="form.isPublic" />
                <span>نمایش این کد در صفحه‌ی عمومی تخفیف‌ها</span>
              </label>
              <span class="checkbox-hint">اگر فعال باشد، همه‌ی کاربران این کد را در صفحه‌ی تخفیف‌ها می‌بینند.</span>
            </div>

            <!-- ⭐ نتایج تولید گروهی -->
            <div v-if="modalMode === 'bulk' && bulkResults" class="bulk-results">
              <h4>
                {{ bulkResults.created.length }} کد ساخته شد
                <span v-if="bulkResults.failed">— {{ bulkResults.failed }} کد یکتا نماند (دوباره تلاش کنید)</span>
              </h4>
              <div class="bulk-codes">
                <span v-for="d in bulkResults.created" :key="d._id" class="chip code-chip">{{ d.code }}</span>
              </div>
              <div class="bulk-actions">
                <button type="button" class="action-btn edit" @click="downloadCsv">دانلود CSV</button>
                <button type="button" class="action-btn edit" @click="copyAllCodes">{{ csvCopied ? 'کپی شد!' : 'کپی همه کدها' }}</button>
              </div>
            </div>

            <div class="modal-actions">
              <button class="cancel-btn" @click="showModal = false">انصراف</button>
              <button class="submit-btn" @click="saveDiscount">
                {{ modalMode === 'bulk' ? (bulkResults ? 'بازگشت به لیست' : 'تولید کدها') : 'ذخیره' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.admin-discounts {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.header-actions {
  display: flex;
  gap: 10px;
}

.page-title {
  font-size: 1.5rem;
  font-weight: 700;
  margin: 0;
}

.page-subtitle {
  font-size: 0.9rem;
  opacity: 0.5;
  margin: 4px 0 0;
}

.create-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border-radius: 10px;
  border: none;
  background: var(--nm-gold-gradient);
  color: var(--nm-text-on-gold);
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  font-family: inherit;
}

.create-btn.secondary {
  background: color-mix(in srgb, var(--nm-gold) 12%, transparent);
  color: var(--nm-gold-light);
  border: 1px solid color-mix(in srgb, var(--nm-gold) 35%, transparent);
}

.create-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 15px color-mix(in srgb, var(--nm-gold) 50%, transparent);
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 60px 0;
  color: var(--nm-text-dim);
}

.spinner {
  width: 36px;
  height: 36px;
  border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent);
  border-top-color: var(--nm-gold);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.discounts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 20px;
}

.discount-card {
  padding: 24px;
  border-radius: 20px;
  background: var(--nm-admin-glass);
  border: 1px solid var(--nm-line-soft);
  display: flex;
  flex-direction: column;
  gap: 16px;
  transition: all 0.3s ease;
}

.discount-card:hover {
  border-color: color-mix(in srgb, var(--nm-gold) 30%, transparent);
  transform: translateY(-2px);
}

.discount-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.code-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--nm-gold) 35%, transparent);
  background: color-mix(in srgb, var(--nm-gold) 10%, transparent);
  color: var(--nm-gold-light);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
  flex-shrink: 0;
}
.copy-btn:hover { background: color-mix(in srgb, var(--nm-gold) 20%, transparent); }
.copy-btn.copied {
  background: var(--nm-status-success-bg);
  border-color: color-mix(in srgb, var(--nm-status-success) 40%, transparent);
  color: var(--nm-status-success);
}

.code-input-row { display: flex; gap: 8px; }
.code-input-row .form-input { flex: 1; min-width: 0; }

.discount-code {
  font-size: 1.3rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--nm-gold-light);
  font-family: ui-monospace, monospace;
}

.status-badge {
  display: inline-flex;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 500;
}

.discount-desc {
  font-size: 0.9rem;
  opacity: 0.7;
  line-height: 1.6;
  margin: 0;
}

/* ⭐ خط محدودیت‌ها روی کارت */
.discount-restrictions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--nm-gold) 8%, transparent);
  border: 1px dashed color-mix(in srgb, var(--nm-gold) 35%, transparent);
  color: var(--nm-gold-light);
  font-size: 0.8rem;
  line-height: 1.6;
  flex-wrap: wrap;
}

.discount-details {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.detail-item {
  display: flex;
  justify-content: space-between;
  font-size: 0.85rem;
}

.detail-label { opacity: 0.72; }

.detail-value { font-weight: 500; }
.detail-value.highlight { color: var(--nm-gold-light); }

.discount-usage {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.usage-bar {
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--nm-text) 8%, transparent);
  overflow: hidden;
}

.usage-fill {
  height: 100%;
  background: linear-gradient(to right, var(--nm-gold), var(--nm-gold-light));
  border-radius: 999px;
  transition: width 0.3s ease;
}

.usage-text {
  font-size: 0.8rem;
  opacity: 0.6;
}

.discount-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.action-btn {
  padding: 8px 16px;
  border-radius: 8px;
  border: none;
  font-size: 0.85rem;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.action-btn.edit {
  background: color-mix(in srgb, var(--nm-gold) 15%, transparent);
  color: var(--nm-gold-light);
}

.action-btn.edit:hover { background: color-mix(in srgb, var(--nm-gold) 25%, transparent); }

.action-btn.delete {
  background: var(--nm-status-danger-bg);
  color: var(--nm-status-danger);
}

.action-btn.delete:hover { background: color-mix(in srgb, var(--nm-status-danger) 25%, transparent); }

.empty-state {
  text-align: center;
  padding: 60px;
  color: var(--nm-text-faint);
  grid-column: 1 / -1;
}

.empty-icon {
  font-size: 2.5rem;
  display: block;
  margin-bottom: 8px;
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: var(--nm-overlay);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  padding: 20px;
}

.modal-content {
  width: 100%;
  max-width: 640px;
  max-height: 85vh;
  overflow-y: auto;
  border-radius: 20px;
  padding: 0;
  background: var(--nm-admin-modal);
  border: 1px solid var(--nm-line);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid var(--nm-line-soft);
}

.modal-header h2 {
  font-size: 1.2rem;
  margin: 0;
}

.modal-close {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: var(--nm-text);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.modal-close:hover { background: color-mix(in srgb, var(--nm-text) 10%, transparent); }

.modal-body {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group.full {
  grid-column: 1 / -1;
}

.form-label {
  font-size: 0.85rem;
  opacity: 0.7;
}

.form-input {
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--nm-admin-panel);
  border: 1px solid var(--nm-line);
  color: var(--nm-text);
  font-size: 0.9rem;
  font-family: inherit;
  outline: none;
  transition: border-color 0.2s ease;
}

.form-input:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }

.form-input::placeholder { color: var(--nm-text-faint); }

.form-select {
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--nm-admin-panel);
  border: 1px solid var(--nm-line);
  color: var(--nm-text);
  font-size: 0.9rem;
  font-family: inherit;
  outline: none;
  cursor: pointer;
}

.form-select option {
  background: var(--nm-admin-modal);
  color: var(--nm-text);
}

.form-textarea {
  resize: vertical;
  min-height: 80px;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 8px;
}

.cancel-btn {
  padding: 10px 24px;
  border-radius: 10px;
  border: 1px solid var(--nm-line);
  background: transparent;
  color: var(--nm-text-dim);
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.cancel-btn:hover { background: color-mix(in srgb, var(--nm-text) 6%, transparent); }

.submit-btn {
  padding: 10px 24px;
  border-radius: 10px;
  border: none;
  background: var(--nm-gold-gradient);
  color: var(--nm-text-on-gold);
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  font-family: inherit;
}

.submit-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 15px color-mix(in srgb, var(--nm-gold) 50%, transparent);
}

.modal-enter-active,
.modal-leave-active {
  transition: all 0.3s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
  transform: scale(0.95);
}

.checkbox-row {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  font-size: 0.9rem;
}
.checkbox-row input {
  width: 18px;
  height: 18px;
  accent-color: var(--nm-gold);
  cursor: pointer;
}
.checkbox-hint {
  display: block;
  margin-top: 6px;
  font-size: 0.78rem;
  opacity: 0.5;
}

/* ⭐⭐ بخش محدودیت‌ها ⭐⭐ */
.restrictions-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border-radius: 14px;
  background: var(--nm-bg-subtle);
  border: 1px solid var(--nm-line-soft);
}

.restrictions-title {
  font-size: 0.95rem;
  margin: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.restrictions-hint {
  font-size: 0.75rem;
  font-weight: 400;
  opacity: 0.5;
}

.restriction-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--nm-gold) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--nm-gold) 35%, transparent);
  color: var(--nm-gold-light);
  font-size: 0.8rem;
  font-weight: 500;
}

.chip-remove {
  background: none;
  border: none;
  color: var(--nm-gold-light);
  cursor: pointer;
  padding: 0;
  font-size: 0.75rem;
  font-family: inherit;
}
.chip-remove:hover { color: var(--nm-status-danger); }

.chip.toggle {
  cursor: pointer;
  background: var(--nm-admin-panel);
  border-color: var(--nm-line);
  color: var(--nm-text-dim);
  font-family: inherit;
  transition: all 0.15s ease;
}
.chip.toggle.active {
  background: color-mix(in srgb, var(--nm-gold) 15%, transparent);
  border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent);
  color: var(--nm-gold-light);
}

.product-search {
  position: relative;
}

.search-hint {
  font-size: 0.75rem;
  opacity: 0.5;
  margin-top: 4px;
  display: block;
}

.product-results {
  margin-top: 8px;
  border-radius: 10px;
  border: 1px solid var(--nm-line);
  background: var(--nm-admin-header-bg);
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.product-result {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: transparent;
  border: none;
  border-bottom: 1px solid var(--nm-line-soft);
  color: var(--nm-text);
  font-size: 0.85rem;
  cursor: pointer;
  text-align: right;
  font-family: inherit;
  transition: background 0.15s ease;
}
.product-result:last-child { border-bottom: none; }
.product-result:hover { background: color-mix(in srgb, var(--nm-gold) 8%, transparent); }
.product-result.selected { opacity: 0.45; }

.result-price {
  font-size: 0.75rem;
  opacity: 0.5;
  flex-shrink: 0;
}

.payment-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
}

.payment-check {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 0.85rem;
}

.payment-check input {
  width: 16px;
  height: 16px;
  accent-color: var(--nm-gold);
  cursor: pointer;
}

/* ⭐ نتایج تولید گروهی */
.bulk-results {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--nm-status-success) 6%, transparent);
  border: 1px solid color-mix(in srgb, var(--nm-status-success) 25%, transparent);
}

.bulk-results h4 {
  margin: 0;
  font-size: 0.95rem;
  color: var(--nm-status-success);
}

.bulk-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-height: 180px;
  overflow-y: auto;
}

.code-chip {
  font-family: ui-monospace, monospace;
  letter-spacing: 0.05em;
}

.bulk-actions {
  display: flex;
  gap: 10px;
}
</style>
