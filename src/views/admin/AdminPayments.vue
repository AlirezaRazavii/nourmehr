<script setup>
import { ref, onMounted, computed, watch, onUnmounted } from 'vue'
import { adminApi } from '../../services/adminApi'

const loading = ref(true)
const payments = ref([])
const statusFilter = ref('all')
const processingId = ref(null)
const searchQuery = ref('')
const total = ref(0)
const refundBox = ref({ open: false, step: 1, payment: null, agreed: false })

const statusColors = {
  paid: { bg: 'var(--nm-status-success-bg)', color: 'var(--nm-status-success)', text: 'پرداخت شده' },
  pending: { bg: 'var(--nm-status-warning-bg)', color: 'var(--nm-status-warning)', text: 'در انتظار' },
  processing: { bg: 'var(--nm-status-indigo-bg)', color: 'var(--nm-status-indigo)', text: 'در حال پردازش' },
  failed: { bg: 'var(--nm-status-danger-bg)', color: 'var(--nm-status-danger)', text: 'ناموفق' },
  refunded: { bg: 'var(--nm-status-neutral-bg)', color: 'var(--nm-status-neutral)', text: 'بازگشت وجه' },
}

const methodLabels = {
  online: 'آنلاین',
  cod: 'پرداخت در محل',
  wallet: 'کیف پول',
  snappay: 'اسنپ‌پی',
  torobpay: 'ترب‌پی',
  digipay: 'دیجی‌پی',
}

const tabs = [
  { label: 'همه', value: 'all' },
  { label: 'پرداخت شده', value: 'paid' },
  { label: 'در انتظار', value: 'pending' },
  { label: 'در حال پردازش', value: 'processing' },
  { label: 'ناموفق', value: 'failed' },
  { label: 'بازگشت وجه', value: 'refunded' },
]

const page = ref(1)
const pageSize = 20
const totalPages = ref(1)

const fetchPayments = async () => {
  loading.value = true
  try {
    const params = { page: page.value, limit: pageSize }
    if (statusFilter.value !== 'all') params.status = statusFilter.value
    if (searchQuery.value.trim()) params.search = searchQuery.value.trim()
    const res = await adminApi.getPayments(params)
    if (res.success) {
      payments.value = res.data || []
      total.value = res.total ?? payments.value.length
      totalPages.value = res.totalPages || Math.max(1, Math.ceil(total.value / pageSize))
    }
  } catch (err) {
    console.error('خطا در دریافت پرداخت‌ها:', err)
  } finally {
    loading.value = false
  }
}

/* ---------- صفحه‌بندی ---------- */
const goToPage = (p) => {
  const target = Math.min(Math.max(1, p), totalPages.value)
  if (target === page.value) return
  page.value = target
  fetchPayments()
}
const visiblePages = computed(() => {
  const t = totalPages.value
  const c = page.value
  if (t <= 7) return Array.from({ length: t }, (_, i) => i + 1)
  const list = [1]
  if (c > 3) list.push('...')
  for (let i = Math.max(2, c - 1); i <= Math.min(t - 1, c + 1); i++) list.push(i)
  if (c < t - 2) list.push('...')
  list.push(t)
  return list
})
const rangeStart = computed(() => (total.value === 0 ? 0 : (page.value - 1) * pageSize + 1))
const rangeEnd = computed(() => Math.min(page.value * pageSize, total.value))

/* فیلتر و جستجو سمت سرور انجام می‌شود؛ با تغییرشان به صفحهٔ اول برگرد */
let searchTimer = null
watch(searchQuery, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { page.value = 1; fetchPayments() }, 400)
})
watch(statusFilter, () => { page.value = 1; fetchPayments() })
onUnmounted(() => clearTimeout(searchTimer))

const clearSearch = () => {
  searchQuery.value = ''
  fetchPayments()
}

onMounted(fetchPayments)

// فیلتر وضعیت سمت سرور اعمال شده؛ دیگر فیلتر سمت کلاینت لازم نیست
// (قبلاً روی همان ۵۰ رکوردِ لودشده دوباره فیلتر می‌شد و رکوردها گم می‌شدند)
const filteredPayments = computed(() => payments.value)

const formatDate = (d) => d ? new Date(d).toLocaleDateString('fa-IR') : '-'

const verifyPayment = async (pay) => {
  const id = pay._id || pay.id
  processingId.value = id
  try {
    const res = await adminApi.verifyPayment(id)
    if (!res.success) throw new Error(res.message)
    pay.status = 'paid'
  } catch (err) {
    alert('خطا: ' + (err.response?.data?.message || err.message || 'عملیات ناموفق بود'))
  } finally {
    processingId.value = null
  }
}

/* ---------- بازگشت وجه با تأیید دو مرحله‌ای (الزام اسنپ‌پی) ---------- */
const askRefund = (pay) => {
  refundBox.value = { open: true, step: 1, payment: pay, agreed: false }
}

const doRefund = async () => {
  const pay = refundBox.value.payment
  if (!pay) return
  const id = pay._id || pay.id
  processingId.value = id
  try {
    const res = await adminApi.refundPayment(id)
    if (!res.success) throw new Error(res.message)
    pay.status = 'refunded'
    refundBox.value.open = false
    alert('بازگشت وجه با موفقیت ثبت شد ✅')
  } catch (err) {
    alert('خطا: ' + (err.response?.data?.message || err.message || 'عملیات ناموفق بود'))
  } finally {
    processingId.value = null
  }
}
</script>

<template>
  <div class="admin-payments">
    <div class="page-header">
      <div>
        <h1 class="page-title">مدیریت پرداخت‌ها</h1>
        <p class="page-subtitle">پیگیری و تایید تراکنش‌های پرداختی</p>
      </div>
      <div class="header-stats">
        <span class="stat-pill">{{ total || payments.length }} تراکنش</span>
      </div>
    </div>

    <div class="tabs">
      <button v-for="tab in tabs" :key="tab.value" class="tab" :class="{ active: statusFilter === tab.value }" @click="statusFilter = tab.value; fetchPayments()">
        {{ tab.label }}
      </button>
    </div>

    <!-- جستجوی پرداخت بر اساس کد مرجع / شماره سفارش / توکن -->
    <div class="search-bar">
      <input
        v-model="searchQuery"
        type="text"
        class="search-input"
        placeholder="کد مرجع، شماره سفارش (NM-…) یا توکن پرداخت…"
        @keyup.enter="fetchPayments"
      />
      <button class="search-btn" :disabled="loading" @click="fetchPayments">جستجو</button>
      <button v-if="searchQuery" class="search-clear" @click="clearSearch">✕ پاک‌کردن</button>
    </div>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <span>در حال بارگذاری...</span>
    </div>

    <div v-else class="glass-card">
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>شناسه پرداخت</th>
              <th>شماره سفارش</th>
              <th>مشتری</th>
              <th>مبلغ</th>
              <th>روش پرداخت</th>
              <th>ارائه‌دهنده</th>
              <th>وضعیت</th>
              <th>کد مرجع</th>
              <th>تاریخ</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pay in filteredPayments" :key="pay._id">
              <td class="font-mono">{{ (pay._id || '').toString().slice(-8) }}</td>
              <td class="font-mono">{{ pay.order?.orderRef || '-' }}</td>
              <td>{{ pay.user?.name || 'نامشخص' }}</td>
              <td class="font-mono">{{ pay.amount.toLocaleString('fa-IR') }} <small>تومان</small></td>
              <td>{{ methodLabels[pay.method] || pay.method }}</td>
              <td>{{ pay.provider || '-' }}</td>
              <td>
                <span class="status-badge" :style="{ background: statusColors[pay.status]?.bg, color: statusColors[pay.status]?.color }">
                  {{ statusColors[pay.status]?.text || pay.status }}
                </span>
              </td>
              <td class="font-mono">{{ pay.refId || '-' }}</td>
              <td class="text-muted">{{ formatDate(pay.createdAt) }}</td>
              <td>
                <div class="action-btns">
                  <button v-if="pay.status === 'pending'" class="action-btn verify" :disabled="processingId === (pay._id || pay.id)" @click="verifyPayment(pay)">تایید</button>
                  <button v-if="pay.status === 'paid'" class="action-btn refund" :disabled="processingId === (pay._id || pay.id)" @click="askRefund(pay)">بازگشت وجه</button>
                </div>
              </td>
            </tr>
            <tr v-if="filteredPayments.length === 0">
              <td colspan="10" class="empty-row">
                <span class="empty-icon">💳</span>
                <span>تراکنشی یافت نشد</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- صفحه‌بندی -->
      <div v-if="total > pageSize" class="pagination-bar">
        <span class="pagination-info">
          نمایش {{ rangeStart.toLocaleString('fa-IR') }} تا {{ rangeEnd.toLocaleString('fa-IR') }} از {{ total.toLocaleString('fa-IR') }} تراکنش
        </span>
        <div class="pagination-btns">
          <button class="page-btn" :disabled="page <= 1 || loading" @click="goToPage(page - 1)">قبلی</button>
          <template v-for="(p, idx) in visiblePages" :key="idx">
            <span v-if="p === '...'" class="page-dots">…</span>
            <button v-else class="page-btn" :class="{ active: p === page }" :disabled="loading" @click="goToPage(p)">
              {{ p.toLocaleString('fa-IR') }}
            </button>
          </template>
          <button class="page-btn" :disabled="page >= totalPages || loading" @click="goToPage(page + 1)">بعدی</button>
        </div>
      </div>
    </div>

    <!-- پاپ‌آپ تأیید دو مرحله‌ای بازگشت وجه (الزام اسنپ‌پی) -->
    <div v-if="refundBox.open" class="modal-overlay" @click.self="refundBox.open = false">
      <div class="modal-content">
        <div class="confirm-steps">
          <span class="step" :class="{ active: refundBox.step === 1, done: refundBox.step === 2 }">۱. بررسی</span>
          <span class="step" :class="{ active: refundBox.step === 2 }">۲. تأیید نهایی</span>
        </div>
        <h3 class="modal-title">بازگشت وجه پرداخت</h3>

        <!-- مرحله ۱: بررسی اطلاعات -->
        <template v-if="refundBox.step === 1">
          <div class="refund-summary">
            <div class="row"><span>شماره سفارش:</span><strong class="font-mono">{{ refundBox.payment?.order?.orderRef || '-' }}</strong></div>
            <div class="row"><span>کد مرجع:</span><strong class="font-mono">{{ refundBox.payment?.refId || '-' }}</strong></div>
            <div class="row"><span>مبلغ:</span><strong>{{ refundBox.payment?.amount?.toLocaleString('fa-IR') }} تومان</strong></div>
            <div class="row"><span>درگاه:</span><strong>{{ refundBox.payment?.provider || '-' }}</strong></div>
          </div>
          <p class="modal-note">
            با ثبت بازگشت وجه، وضعیت پرداخت و سفارش «عودت داده شده» می‌شود، تخفیف مصرف‌شده برمی‌گردد و موجودی کالاها به انبار برمی‌گردد.
          </p>
          <div class="modal-btns">
            <button class="btn-ghost" @click="refundBox.open = false">انصراف</button>
            <button class="btn-gold" @click="refundBox.step = 2">ادامه به تأیید نهایی ←</button>
          </div>
        </template>

        <!-- مرحله ۲: تأیید نهایی -->
        <template v-else>
          <label class="confirm-check">
            <input v-model="refundBox.agreed" type="checkbox" />
            <span>می‌دانم این عملیات <strong>بازگشت وجه قطعی</strong> است و پس از انجام، قابل لغو نیست.</span>
          </label>
          <div class="modal-btns">
            <button class="btn-ghost" @click="refundBox.step = 1">→ بازگشت</button>
            <button class="btn-danger" :disabled="processingId !== null || !refundBox.agreed" @click="doRefund">
              {{ processingId !== null ? 'در حال انجام...' : 'بله، بازگشت وجه نهایی شود' }}
            </button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pagination-bar { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-top: 16px; padding: 12px 16px; border-radius: 12px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.pagination-info { font-size: 0.82rem; opacity: 0.65; }
.pagination-btns { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.page-btn { min-width: 34px; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: 0.82rem; cursor: pointer; }
.page-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--nm-text) 10%, transparent); }
.page-btn.active { background: color-mix(in srgb, var(--nm-gold) 20%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); color: var(--nm-gold-light); }
.page-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.page-dots { padding: 0 4px; opacity: 0.4; }
.admin-payments {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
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

.header-stats {
  display: flex;
  gap: 8px;
}

.stat-pill {
  padding: 6px 14px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--nm-gold) 10%, transparent);
  color: var(--nm-gold-light);
  font-size: 0.85rem;
  font-weight: 500;
}

.tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.tab {
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid var(--nm-line);
  background: transparent;
  color: var(--nm-text-dim);
  font-size: 0.85rem;
  cursor: pointer;
  transition: all 0.2s ease;
}

.tab:hover {
  background: color-mix(in srgb, var(--nm-text) 6%, transparent);
}

.tab.active {
  background: color-mix(in srgb, var(--nm-gold) 15%, transparent);
  border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent);
  color: var(--nm-gold-light);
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

.glass-card {
  border-radius: 16px;
  background: var(--nm-admin-glass);
  border: 1px solid var(--nm-line-soft);
}

.table-wrapper {
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}

.data-table th,
.data-table td {
  padding: 14px 16px;
  text-align: right;
  border-bottom: 1px solid var(--nm-line-soft);
  white-space: nowrap;
}

.data-table th {
  font-size: 0.8rem;
  opacity: 0.5;
  font-weight: 500;
}

.data-table tbody tr:hover {
  background: var(--nm-bg-subtle);
}

.font-mono {
  font-family: ui-monospace, monospace;
  font-size: 0.85rem;
  opacity: 0.8;
}

.status-badge {
  display: inline-flex;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 500;
}

.text-muted {
  opacity: 0.5;
  font-size: 0.85rem;
}

.action-btns {
  display: flex;
  gap: 6px;
}

.action-btn {
  padding: 6px 12px;
  border-radius: 8px;
  border: none;
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.action-btn.verify {
  background: var(--nm-status-success-bg);
  color: var(--nm-status-success);
}

.action-btn.verify:hover {
  background: color-mix(in srgb, var(--nm-status-success) 25%, transparent);
}

.action-btn.refund {
  background: var(--nm-status-warning-bg);
  color: var(--nm-status-warning);
}

.action-btn.refund:hover {
  background: color-mix(in srgb, var(--nm-status-warning) 25%, transparent);
}

.action-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.empty-row {
  text-align: center;
  padding: 60px !important;
  color: var(--nm-text-faint);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.empty-icon {
  font-size: 2.5rem;
}

/* ---------- جستجو ---------- */
.search-bar { display: flex; gap: 8px; flex-wrap: wrap; }
.search-input {
  flex: 1;
  min-width: 220px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--nm-line);
  background: var(--nm-admin-input-navy);
  color: var(--nm-text);
  font-size: 0.9rem;
  font-family: inherit;
  outline: none;
}
.search-input:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.search-input::placeholder { color: var(--nm-text-faint); }
.search-btn {
  padding: 10px 22px;
  border-radius: 10px;
  border: none;
  background: var(--nm-gold);
  color: var(--nm-text-on-gold);
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
  font-family: inherit;
}
.search-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.search-clear {
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--nm-line-strong);
  background: transparent;
  color: var(--nm-text-dim);
  font-size: 0.85rem;
  cursor: pointer;
  font-family: inherit;
}

/* ---------- پاپ‌آپ تأیید دو مرحله‌ای ---------- */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: var(--nm-overlay);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 20px;
}
.modal-content {
  width: 100%;
  max-width: 460px;
  border-radius: 16px;
  background: var(--nm-admin-modal);
  border: 1px solid var(--nm-line);
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.modal-title { margin: 0; font-size: 1.05rem; color: var(--nm-gold-light); }
.confirm-steps { display: flex; gap: 8px; }
.confirm-steps .step {
  flex: 1;
  text-align: center;
  padding: 6px 0;
  border-radius: 8px;
  font-size: 0.78rem;
  border: 1px solid var(--nm-line);
  color: var(--nm-text-faint);
}
.confirm-steps .step.active {
  border-color: color-mix(in srgb, var(--nm-gold-light) 60%, transparent);
  color: var(--nm-gold-light);
  background: color-mix(in srgb, var(--nm-gold) 10%, transparent);
}
.confirm-steps .step.done {
  border-color: color-mix(in srgb, var(--nm-status-success) 50%, transparent);
  color: var(--nm-status-success);
}
.refund-summary { display: flex; flex-direction: column; gap: 8px; }
.refund-summary .row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--nm-admin-panel);
  font-size: 0.88rem;
}
.modal-note { margin: 0; font-size: 0.85rem; line-height: 1.9; opacity: 0.75; }
.confirm-check {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--nm-status-danger) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--nm-status-danger) 30%, transparent);
  font-size: 0.85rem;
  line-height: 1.8;
  cursor: pointer;
}
.confirm-check input { margin-top: 6px; accent-color: var(--nm-status-danger); cursor: pointer; }
.modal-btns { display: flex; gap: 10px; justify-content: flex-end; }
.btn-ghost {
  padding: 9px 18px;
  border-radius: 10px;
  border: 1px solid var(--nm-line-strong);
  background: transparent;
  color: var(--nm-text-dim);
  font-size: 0.85rem;
  cursor: pointer;
  font-family: inherit;
}
.btn-gold {
  padding: 9px 18px;
  border-radius: 10px;
  border: none;
  background: var(--nm-gold-gradient);
  color: var(--nm-text-on-gold);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}
.btn-danger {
  padding: 9px 18px;
  border-radius: 10px;
  border: none;
  background: var(--nm-danger-btn-gradient);
  color: var(--nm-on-accent-text);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}
.btn-danger:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
