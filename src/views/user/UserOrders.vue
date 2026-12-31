<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { useOrders } from '../../stores/orders'
import { getImageUrl } from '../../utils/imageUrl'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const ordersStore = useOrders()
const { orders, isLoading } = storeToRefs(ordersStore)
const { getStatusStyle, fetchOrders, cancelOrder } = ordersStore

const selectedOrder = ref(null)

/* ---------- تشخیص «پس کرایه» ---------- */
const shippingInfoMap = ref({}) // id روش ارسال → postPaid

const isOrderPostPaid = (order) => {
  // سفارش‌های قدیمی که هزینه واقعی پرداخت شده بودند
  if (Number(order?.shippingCost || 0) > 0) return false
  const info = shippingInfoMap.value[order?.shippingInfo?.shippingMethod]
  if (info) return info.postPaid === true
  // روش نامشخص و بدون هزینه → چون فروشگاه پس‌کرایه‌ای است
  return true
}

const formatDate = (d) => {
  if (!d) return ''
  try { return new Date(d).toLocaleDateString(locale.value === 'fa' ? 'fa-IR' : 'en-US') } catch { return '' }
}
const formatPrice = (n) => Number(n || 0).toLocaleString(locale.value === 'fa' ? 'fa-IR' : 'en-US')

// نمایش نام آیتم — هم رشته ساده (سفارش‌های جدید) هم آبجکت دوزبانه (سفارش‌های قدیمی)
const getLocalizedText = (value) => {
  if (!value) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'object') return value[locale.value] || value.fa || ''
  return ''
}

const goToOrderDetail = (orderId) => {
  selectedOrder.value = orders.value.find(o => (o._id || o.id) === orderId)
}

const closeOrderDetail = () => {
  selectedOrder.value = null
}

const handleCancelOrder = async (orderId) => {
  if (!confirm(t('user_orders_cancel_confirm'))) return

  const result = await cancelOrder(orderId)
  if (result.success) {
    alert(t('user_orders_cancel_success'))
    await fetchOrders()
    selectedOrder.value = null
  } else {
    alert(result.error || t('user_orders_cancel_error'))
  }
}

/* ---------- ادامه پرداخت سفارش ناتمام ---------- */
const payingId = ref(null)

const canPayOrder = (order) =>
  ['pending', 'awaiting_payment'].includes(order.status) && order.paymentStatus !== 'paid'

const resumePayment = async (order) => {
  if (payingId.value) return
  payingId.value = order._id
  try {
    const { paymentApi } = await import('../../services/paymentApi')
    // بر اساس روش پرداخت خود سفارش، درگاه درست را صدا بزن
    const res = order.paymentMethod === 'torobpay'
      ? await paymentApi.initiateTorobPayPayment(order._id)
      : order.paymentMethod === 'snappay'
      ? await paymentApi.initiateSnappPayPayment(order._id)
      : order.paymentMethod === 'digipay'
      ? await paymentApi.initiateDigipayPayment(order._id)
      : await paymentApi.initiatePayment(order._id)

    const url = res.paymentUrl || res.paymentPageUrl
    if (res.success && url) {
      window.location.href = url
      return
    }
    alert(res.message || 'خطا در شروع پرداخت')
  } catch (err) {
    alert(err.response?.data?.message || err.message || 'خطا در شروع پرداخت')
  } finally {
    payingId.value = null
  }
}

// ویرایش سفارش ناتمام: رفتن به checkout با اطلاعات همین سفارش
const editOrder = (order) => {
  router.push({ name: 'Checkout', params: { lang: locale.value }, query: { order: order._id } })
}

/* ---------- خط زمانی روند سفارش ---------- */
const ORDER_TIMELINE_STEPS = [
  { key: 'pending', icon: '📝', titleKey: 'user_orders_step_registered' },
  { key: 'confirmed', icon: '💳', titleKey: 'user_orders_step_paid' },
  { key: 'processing', icon: '📦', titleKey: 'user_orders_step_processing' },
  { key: 'shipped', icon: '🚚', titleKey: 'user_orders_step_shipped' },
  { key: 'delivered', icon: '🏠', titleKey: 'user_orders_step_delivered' },
]

const currentStepIndex = computed(() => {
  // وضعیت قدیمی 'paid' هم مثل confirmed رفتار می‌کند
  const s = selectedOrder.value?.status === 'paid' ? 'confirmed' : selectedOrder.value?.status
  return ORDER_TIMELINE_STEPS.findIndex(st => st.key === s)
})

const showTimeline = computed(() => currentStepIndex.value >= 0)

onMounted(async () => {
  // دریافت تنظیمات ارسال برای تشخیص «پس کرایه»
  try {
    const { default: api } = await import('../../services/api')
    const res = await api.get('/settings')
    const opts = res?.data?.data?.shippingOptions || []
    shippingInfoMap.value = Object.fromEntries(
      opts.map(o => [o.id, { postPaid: o.postPaid !== false }])
    )
  } catch (e) { /* ignore */ }

  await fetchOrders()
  if (route.query.orderRef) {
    const target = (orders.value || []).find(o => o.orderRef === route.query.orderRef || o._id === route.query.orderRef)
    if (target) {
      selectedOrder.value = target
    }
  }
})
</script>

<template>
  <div class="user-orders">
    <div v-if="!selectedOrder" class="orders-list">
      <h3>{{ $t('user_orders_title') }}</h3>
      
      <div v-if="isLoading" class="loading-state">
        <div class="loading-spinner"></div>
        <span>{{ $t('loading') }}</span>
      </div>
      
      <div v-else-if="(orders || []).length === 0" class="empty-state">
        <span class="empty-icon">📦</span>
        <h4>{{ $t('user_orders_empty') }}</h4>
        <router-link :to="{ name: 'Products', params: { lang: locale } }" class="browse-btn">{{ $t('user_orders_view_products') }}</router-link>
      </div>
      
      <TransitionGroup v-else name="orders" tag="div" class="orders-grid">
        <article
          v-for="order in orders"
          :key="order._id"
          class="order-card glass"
          @click="goToOrderDetail(order._id)"
        >
          <div class="order-header">
            <div class="order-id">{{ $t('user_orders_order') }} {{ order.orderRef || order._id }}</div>
            <div
              class="order-status"
              :style="{
                background: getStatusStyle(order.status).bg,
                color: getStatusStyle(order.status).color
              }"
            >
              <span>{{ getStatusStyle(order.status).icon }}</span>
              <span>{{ getStatusStyle(order.status).text }}</span>
            </div>
          </div>

          <div class="order-date">{{ formatDate(order.createdAt) }}</div>

          <div class="order-items-preview">
            <div
              v-for="item in order.items.slice(0, 3)"
              :key="item._id"
              class="order-item-thumb"
            >
              <img :src="getImageUrl(item.image)" :alt="item.name" /> 
            </div>
            <span v-if="order.items.length > 3" class="more-items">+{{ order.items.length - 3 }}</span>
          </div>

          <div class="order-footer">
            <div class="order-total">
              {{ formatPrice(order.total) }} {{ $t('products_currency') }}
              <span v-if="isOrderPostPaid(order)" class="postpaid-badge">{{ $t('checkout_post_paid') }}</span>
            </div>
            <div class="footer-actions">
              <button
                v-if="canPayOrder(order)"
                class="pay-btn"
                :disabled="payingId === order._id"
                @click.stop="resumePayment(order)"
              >
                {{ payingId === order._id ? '...' : $t('user_orders_pay_now') }}
              </button>
              <button
                v-if="canPayOrder(order)"
                class="edit-btn"
                @click.stop="editOrder(order)"
              >
                {{ $t('user_orders_edit') }}
              </button>
              <button
                v-if="['pending', 'awaiting_payment'].includes(order.status)"
                class="cancel-btn"
                @click.stop="handleCancelOrder(order._id)"
              >
                {{ $t('user_orders_cancel') }}
              </button>
            </div>
          </div>
        </article>
      </TransitionGroup>
    </div>
    
    <Transition name="slide">
      <div v-if="selectedOrder" class="order-detail">
        <button class="back-btn" @click="closeOrderDetail">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M19 12H5M12 19l-7-7 7-7" fill="none" stroke="currentColor" stroke-width="2"/>
          </svg>
          {{ $t('user_orders_back_to_list') }}
        </button>
        
        <div class="detail-card glass">
          <div class="detail-header">
            <div>
              <h3>{{ $t('user_orders_order') }} {{ selectedOrder.orderRef || selectedOrder._id }}</h3>
              <p class="detail-date">{{ formatDate(selectedOrder.createdAt) }}</p>
            </div>
            <div
              class="status-badge"
              :style="{
                background: getStatusStyle(selectedOrder.status).bg,
                color: getStatusStyle(selectedOrder.status).color
              }"
            >
              <span>{{ getStatusStyle(selectedOrder.status).icon }}</span>
              <span>{{ getStatusStyle(selectedOrder.status).text }}</span>
            </div>
          </div>

          <!-- خط زمانی روند سفارش -->
          <div v-if="showTimeline" class="order-timeline">
            <h4>🚚 {{ $t('user_orders_timeline_title') }}</h4>
            <div class="timeline">
              <div
                v-for="(step, idx) in ORDER_TIMELINE_STEPS"
                :key="step.key"
                class="tl-step"
                :class="{ done: idx < currentStepIndex, current: idx === currentStepIndex }"
              >
                <div class="tl-marker">
                  <span class="tl-icon">{{ step.icon }}</span>
                  <span v-if="idx < ORDER_TIMELINE_STEPS.length - 1" class="tl-line"></span>
                </div>
                <div class="tl-content">
                  <span class="tl-title">{{ $t(step.titleKey) }}</span>
                  <span
                    v-if="idx === currentStepIndex && step.key === 'shipped' && selectedOrder.tracking?.code"
                    class="tl-code"
                  >
                    {{ $t('user_orders_tracking_code') }}: {{ selectedOrder.tracking.code }}
                    <template v-if="selectedOrder.tracking.carrier">({{ selectedOrder.tracking.carrier }})</template>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="selectedOrder.shippingInfo" class="detail-section">
            <h4>📍 {{ $t('user_orders_shipping_address') }}</h4>
            <div class="shipping-info">
              <p><strong>{{ selectedOrder.shippingInfo.fullName }}</strong></p>
              <p>{{ selectedOrder.shippingInfo.province }}، {{ selectedOrder.shippingInfo.city }} - {{ selectedOrder.shippingInfo.address }}</p>
              <p>{{ $t('checkout_label_phone') }}: {{ selectedOrder.shippingInfo.phone }}</p>
            </div>
          </div>
          
          <div v-if="selectedOrder.tracking" class="detail-section">
            <h4>📦 {{ $t('user_orders_tracking_code') }}</h4>
            <div class="tracking-info">
              <span class="tracking-code">{{ selectedOrder.tracking.code }}</span>
              <span class="tracking-carrier">{{ selectedOrder.tracking.carrier }}</span>
            </div>
          </div>
          
          <div class="detail-section">
            <h4>🛒 {{ $t('user_orders_products') }} ({{ $t('user_order_items_count', { count: selectedOrder.items.length }) }})</h4>
            <div class="detail-items">
              <div v-for="item in selectedOrder.items" :key="item._id" class="detail-item">
                <img :src="getImageUrl(item.image)" :alt="getLocalizedText(item.name)" />
                <div class="item-info">
                  <span class="item-name">{{ getLocalizedText(item.name) }}</span>
                  <span v-if="item.size" class="item-size">{{ $t('user_orders_item_size') }}: {{ item.size }}</span>
                  <span class="item-qty">{{ $t('user_orders_quantity') }}: {{ item.quantity }}</span>
                </div>
                <span class="item-price">{{ formatPrice(item.price) }} {{ $t('products_currency') }}</span>
              </div>
            </div>
          </div>
          
          <!-- خلاصه هزینه‌ها -->
          <div class="costs-summary">
            <div class="costs-row">
              <span>{{ $t('checkout_shipping_cost') }}</span>
              <span v-if="isOrderPostPaid(selectedOrder)" class="postpaid-text">{{ $t('checkout_post_paid') }}</span>
              <span v-else>{{ formatPrice(selectedOrder.shippingCost) }} {{ $t('products_currency') }}</span>
            </div>
            <!-- ⭐ کارمزد درگاه اقساطی — داخل جمع اقلام لحاظ شده (جمع‌شدنی نیست) -->
            <div v-if="selectedOrder.creditFee?.accepted && selectedOrder.creditFee?.amount" class="costs-row fee-included">
              <span>{{ $t('checkout_credit_fee_included', { percent: formatPrice(selectedOrder.creditFee.percent) }) }}</span>
              <span class="fee-text">{{ formatPrice(selectedOrder.creditFee.amount) }} {{ $t('products_currency') }}</span>
            </div>
            <div v-if="selectedOrder.discountAmount" class="costs-row">
              <span>{{ $t('checkout_discount') }}</span>
              <span class="discount-text">- {{ formatPrice(selectedOrder.discountAmount) }} {{ $t('products_currency') }}</span>
            </div>
            <div v-if="isOrderPostPaid(selectedOrder)" class="postpaid-hint">
              {{ $t('checkout_post_paid_desc') }}
            </div>
          </div>

          <div class="detail-total">
            <span>{{ $t('user_orders_total_amount') }}</span>
            <span class="total-price">{{ formatPrice(selectedOrder.total) }} {{ $t('products_currency') }}</span>
          </div>

          <div v-if="canPayOrder(selectedOrder)" class="detail-actions">
            <button class="pay-btn" :disabled="payingId === selectedOrder._id" @click="resumePayment(selectedOrder)">
              {{ payingId === selectedOrder._id ? '...' : $t('user_orders_pay_now') }}
            </button>
            <button class="edit-btn" @click="editOrder(selectedOrder)">{{ $t('user_orders_edit') }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.user-orders { display: flex; flex-direction: column; gap: 24px; box-sizing: border-box; }
.orders-list h3 { font-size: 1.4rem; margin: 0 0 20px; }
.loading-state { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 60px; }
.loading-spinner { width: 50px; height: 50px; border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent); border-top-color: var(--nm-gold); border-radius: 50%; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.empty-state { text-align: center; padding: 60px; }
.empty-icon { font-size: 4rem; display: block; margin-bottom: 16px; }
.empty-state h4 { margin: 0 0 16px; }
.browse-btn { display: inline-block; padding: 12px 24px; border-radius: 999px; background: var(--nm-gold-gradient); color: var(--nm-text-on-gold); text-decoration: none; font-weight: 600; }
.orders-grid { display: flex; flex-direction: column; gap: 16px; }
.order-card { padding: 20px; border-radius: 16px; background: var(--nm-bg-card); border: 1px solid var(--nm-line); cursor: pointer; transition: all 0.3s ease; box-sizing: border-box; }
.order-card:hover { transform: translateY(-4px); border-color: var(--nm-gold-border-hover); }
.order-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 10px; flex-wrap: wrap; }
.order-id { font-weight: 600; word-break: break-word; }
.order-status { display: flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; font-size: 0.85rem; flex-shrink: 0; }
.order-date { font-size: 0.85rem; opacity: 0.7; margin-bottom: 16px; }
.order-items-preview { display: flex; align-items: center; gap: 10px; margin-bottom: 16px; flex-wrap: wrap; }
.order-item-thumb { width: 45px; height: 45px; border-radius: 10px; background: var(--nm-bg-input-solid); overflow: hidden; flex-shrink: 0; }
.order-item-thumb img { width: 100%; height: 100%; object-fit: contain; padding: 6px; }
.more-items { font-size: 0.8rem; opacity: 0.7; }
.order-footer { display: flex; justify-content: space-between; align-items: center; padding-top: 16px; border-top: 1px solid var(--nm-line); gap: 10px; flex-wrap: wrap; }
.order-total { font-weight: 600; color: var(--nm-gold-light); }
.cancel-btn { padding: 8px 16px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--nm-danger) 40%, transparent); background: var(--nm-danger-soft); color: var(--nm-danger); font-size: 0.85rem; cursor: pointer; transition: all 0.25s ease; flex-shrink: 0; }
.cancel-btn:hover { background: var(--nm-danger); color: var(--nm-badge-red-text); }
.footer-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.pay-btn {
  padding: 8px 20px;
  border-radius: 999px;
  border: none;
  background: var(--nm-gold-gradient);
  color: var(--nm-text-on-gold);
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.25s ease;
  flex-shrink: 0;
  font-family: inherit;
}
.pay-btn:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 6px 18px color-mix(in srgb, var(--nm-gold) 40%, transparent); }
.pay-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.edit-btn {
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid var(--nm-line-gold);
  background: var(--nm-gold-soft);
  color: var(--nm-gold-light);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.25s ease;
  flex-shrink: 0;
  font-family: inherit;
}
.edit-btn:hover { background: var(--nm-bg-active); }
.detail-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }

.order-detail { flex: 1; box-sizing: border-box; }
.back-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 20px; border-radius: 999px; border: 1px solid var(--nm-line-strong); background: var(--nm-bg-input-solid); color: var(--nm-text); cursor: pointer; margin-bottom: 20px; }
.back-btn:hover { background: var(--nm-bg-hover); }
.detail-card { padding: 30px; border-radius: 20px; box-sizing: border-box; }
.detail-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; padding-bottom: 20px; border-bottom: 1px solid var(--nm-line); gap: 15px; flex-wrap: wrap; }
.detail-header h3 { margin: 0 0 4px; font-size: 1.3rem; word-break: break-word; }
.detail-date { opacity: 0.7; font-size: 0.9rem; }
.status-badge { display: flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 999px; font-size: 0.9rem; font-weight: 600; flex-shrink: 0; }
.detail-section { margin-bottom: 24px; }

/* خط زمانی روند سفارش */
.order-timeline {
  background: var(--nm-bg-subtle);
  border-radius: 14px;
  padding: 18px 20px;
  margin-bottom: 24px;
}
.order-timeline h4 { font-size: 1rem; margin: 0 0 16px; color: var(--nm-gold-light); }
.timeline { display: flex; flex-direction: column; }
.tl-step { display: flex; gap: 14px; }
.tl-marker { display: flex; flex-direction: column; align-items: center; flex-shrink: 0; }
.tl-icon {
  width: 38px; height: 38px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: var(--nm-bg-hover); border: 1px solid var(--nm-line);
  font-size: 1rem; transition: all 0.3s ease;
}
.tl-line { width: 2px; flex: 1; min-height: 22px; background: var(--nm-line); margin: 4px 0; }
.tl-step.done .tl-icon { background: var(--nm-success-soft); border-color: color-mix(in srgb, var(--nm-success) 35%, transparent); }
.tl-step.done .tl-line { background: color-mix(in srgb, var(--nm-success) 35%, transparent); }
.tl-step.current .tl-icon {
  background: var(--nm-gold-soft);
  border-color: var(--nm-gold);
  box-shadow: 0 0 0 4px var(--nm-gold-soft);
}
.tl-content { padding: 8px 0 16px; }
.tl-step:last-child .tl-content { padding-bottom: 0; }
.tl-title { font-size: 0.9rem; color: var(--nm-text-faint); font-weight: 500; }
.tl-step.done .tl-title { color: var(--nm-text); }
.tl-step.current .tl-title { color: var(--nm-gold-light); font-weight: 700; }
.tl-code { display: block; font-size: 0.8rem; color: var(--nm-gold-light); font-family: monospace; margin-top: 4px; }
.detail-section h4 { font-size: 1rem; margin: 0 0 12px; color: var(--nm-gold-light); }
.shipping-info p, .tracking-info { font-size: 0.9rem; line-height: 1.8; margin: 0; word-break: break-word; }
.tracking-info { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
.tracking-code { display: inline-block; padding: 6px 12px; border-radius: 8px; background: var(--nm-gold-soft); color: var(--nm-gold-light); font-family: monospace; }
.tracking-carrier { opacity: 0.8; }
.detail-items { display: flex; flex-direction: column; gap: 12px; }
.detail-item { display: flex; align-items: center; gap: 14px; padding: 14px; border-radius: 12px; background: var(--nm-bg-item); box-sizing: border-box; flex-wrap: wrap; }
.detail-item img { width: 55px; height: 55px; border-radius: 10px; object-fit: contain; background: var(--nm-bg-input-solid); padding: 6px; flex-shrink: 0; }
.item-info { flex: 1; min-width: 120px; }
.item-name { display: block; font-weight: 600; margin-bottom: 4px; word-break: break-word; }
.item-qty { font-size: 0.85rem; opacity: 0.7; }
.item-size { display: block; font-size: 0.8rem; color: var(--nm-gold-light); margin-top: 2px; }
.item-price { font-weight: 600; color: var(--nm-gold-light); margin-inline-start: auto; }
/* خلاصه هزینه‌ها */
.costs-summary { display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 12px; background: var(--nm-bg-subtle); margin-bottom: 16px; }
.costs-row { display: flex; justify-content: space-between; font-size: 0.9rem; opacity: 0.85; flex-wrap: wrap; gap: 6px; }
.costs-row .postpaid-text { color: var(--nm-gold-light); font-weight: 600; }
.costs-row .discount-text { color: var(--nm-success); font-weight: 600; }
.costs-row.fee-included { font-size: .82rem; opacity: .75; }
.costs-row .fee-text { color: var(--nm-gold-light); font-weight: 600; }
.postpaid-hint { font-size: 0.8rem; color: var(--nm-text-dim); background: color-mix(in srgb, var(--nm-gold) 8%, transparent); border: 1px dashed var(--nm-line-gold); border-radius: 10px; padding: 10px 14px; line-height: 1.8; }
.postpaid-badge { display: inline-block; padding: 2px 10px; border-radius: 999px; background: var(--nm-gold-soft); border: 1px solid var(--nm-line-gold); color: var(--nm-gold-light); font-size: 0.72rem; font-weight: 600; margin-inline-start: 8px; vertical-align: middle; }

.detail-total { display: flex; justify-content: space-between; align-items: center; padding-top: 20px; border-top: 1px solid var(--nm-line); font-size: 1.1rem; flex-wrap: wrap; gap: 10px; }
.total-price { font-weight: 700; color: var(--nm-gold-light); font-size: 1.3rem; }

.orders-enter-active, .orders-leave-active { transition: all 0.4s ease; }
.orders-enter-from { opacity: 0; transform: translateY(20px); }
.orders-leave-active { position: absolute; }
.orders-leave-to { opacity: 0; transform: translateX(-30px); }
.slide-enter-active, .slide-leave-active { transition: all 0.3s ease; }
.slide-enter-from { opacity: 0; transform: translateX(30px); }
.slide-leave-to { opacity: 0; transform: translateX(-30px); }

/* ریسپانسیو مخصوص موبایل */
@media (max-width: 768px) {
  .orders-grid { gap: 12px; }
  .order-card { padding: 16px; }
  .detail-card { padding: 20px; }
  .detail-header { flex-direction: column; align-items: flex-start; gap: 12px; }
  
  /* در موبایل، عکس محصول می‌رود کنار نام، و قیمت می‌رود خط پایین */
  .detail-item {
    flex-direction: row;
    align-items: center;
  }
  .item-info {
    flex: 1;
    min-width: 0; /* این خط باعث میشه متن نام محصول توی موبایل بشکنه و بیرون نزنه */
  }
  .item-price {
    width: 100%;
    text-align: left;
    margin-inline-start: 0;
  }
}
</style>