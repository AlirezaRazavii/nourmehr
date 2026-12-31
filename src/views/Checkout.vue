<!-- src/views/Checkout.vue -->
<template>
  <section class="checkout-page">
    <div class="container">
      <!-- پیام خطا -->
      <Transition name="fade">
        <div v-if="errorMessage" class="error-message glass">
          <span class="error-icon">⚠️</span>
          <span>{{ errorMessage }}</span>
          <button class="close-btn" @click="errorMessage = ''">✕</button>
        </div>
      </Transition>

      <!-- تایید موفق -->
      <Transition name="success">
        <div v-if="orderComplete" class="order-success glass">
          <div class="success-animation">
            <div class="checkmark">
              <svg viewBox="0 0 52 52">
                <circle cx="26" cy="26" r="25" fill="none" stroke="currentColor" stroke-width="2" />
                <path fill="none" stroke="currentColor" stroke-width="3" d="M14 27l7 7 16-16" />
              </svg>
            </div>
          </div>

          <h1>{{ $t('checkout_success_title') }}</h1>
          <p class="order-number">{{ $t('checkout_order_number') }}: <strong>{{ orderNumber }}</strong></p>

          <!-- اطلاعات سفارش از بک‌اند -->
          <div v-if="orderData" class="order-details">
            <div class="order-detail-row">
              <span>{{ $t('checkout_subtotal') }}:</span>
              <span>{{ formatPrice(orderData.subtotal || orderData.totalAmount) }} {{ $t('products_currency') }}</span>
            </div>
            <div class="order-detail-row">
              <span>{{ $t('checkout_shipping_cost') }}:</span>
              <span v-if="isPostPaid">{{ $t('checkout_post_paid') }}</span>
              <span v-else>{{ orderData.shippingCost === 0 ? $t('checkout_free') : formatPrice(orderData.shippingCost) + ' ' + $t('products_currency') }}</span>
            </div>
            <div v-if="orderData.discountAmount" class="order-detail-row discount">
              <span>{{ $t('checkout_discount') }}:</span>
              <span>- {{ formatPrice(orderData.discountAmount) }} {{ $t('products_currency') }}</span>
            </div>
            <div class="order-detail-row total">
              <span>{{ $t('checkout_payable_amount') }}:</span>
              <span>{{ formatPrice(orderData.total) }} {{ $t('products_currency') }}</span>
            </div>
          </div>

          <p class="order-desc" v-html="$t('checkout_success_desc')"></p>

          <div class="success-actions">
            <button class="primary-btn" @click="goToHome">{{ $t('checkout_back_home') }}</button>
            <button class="secondary-btn" @click="goToProducts">{{ $t('checkout_continue_shopping') }}</button>
          </div>
        </div>
      </Transition>

      <!-- فرآیند چک‌اوت -->
      <div v-if="!orderComplete" class="checkout-content">
        <!-- مراحل -->
        <div class="steps-bar glass">
          <div v-for="step in steps" :key="step.id" class="step"
            :class="{ active: currentStep === step.id, completed: currentStep > step.id }">
            <div class="step-icon">
              <span v-if="currentStep > step.id">✓</span>
              <span v-else>{{ step.icon }}</span>
            </div>
            <span class="step-title">{{ $t(step.titleKey) }}</span>
            <div class="step-line" v-if="step.id < steps.length"></div>
          </div>
        </div>

        <div class="checkout-layout">
          <!-- فرم‌ها -->
          <div class="checkout-forms">
            <!-- مرحله ۱: اطلاعات ارسال -->
            <Transition name="step-fade" mode="out-in">
              <div v-if="currentStep === 1" key="step1" class="form-section glass">
                <h2><span class="section-icon">📍</span> {{ $t('checkout_step1_title') }}</h2>

                <div class="form-grid">
                  <div class="form-group">
                    <label for="fullName">{{ $t('checkout_label_full_name') }} <span class="required">*</span></label>
                    <input id="fullName" v-model="shippingForm.fullName" type="text" :placeholder="$t('checkout_placeholder_full_name')"
                      required />
                  </div>

                  <div class="form-group">
                    <label for="phone">{{ $t('checkout_label_phone') }} <span class="required">*</span></label>
                    <input id="phone" v-model="shippingForm.phone" type="tel" placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                      :class="{ 'input-error': touchedFields.phone && fieldErrors.phone }" @blur="touchField('phone')"
                      @input="validateField('phone')" required />
                    <span v-if="touchedFields.phone && fieldErrors.phone" class="field-error-msg">
                      ⚠ {{ fieldErrors.phone }}
                    </span>
                  </div>

                  <div class="form-group">
                    <label for="email">{{ $t('checkout_label_email') }}</label>
                    <input id="email" v-model="shippingForm.email" type="email" placeholder="example@email.com" />
                  </div>

                  <div class="form-group">
                    <label for="province">{{ $t('checkout_label_province') }} <span class="required">*</span></label>
                    <input id="province" v-model="shippingForm.province" type="text" :placeholder="$t('checkout_placeholder_province')" required />
                  </div>

                  <div class="form-group">
                    <label for="city">{{ $t('checkout_label_city') }} <span class="required">*</span></label>
                    <input id="city" v-model="shippingForm.city" type="text" :placeholder="$t('checkout_placeholder_city')" required />
                  </div>

                  <div class="form-group">
                    <label for="postalCode">{{ $t('checkout_label_postal_code') }} <span class="required">*</span></label>
                    <input id="postalCode" v-model="shippingForm.postalCode" type="text" placeholder="۱۲۳۴۵۶۷۸۹۰"
                      :class="{ 'input-error': touchedFields.postalCode && fieldErrors.postalCode }"
                      @blur="touchField('postalCode')" @input="validateField('postalCode')" required />
                    <span v-if="touchedFields.postalCode && fieldErrors.postalCode" class="field-error-msg">
                      ⚠ {{ fieldErrors.postalCode }}
                    </span>
                  </div>

                  <div class="form-group full-width">
                    <label for="address">{{ $t('checkout_label_address') }} <span class="required">*</span></label>
                    <textarea id="address" v-model="shippingForm.address" :placeholder="$t('checkout_placeholder_address')"
                      rows="3" required></textarea>
                  </div>

                  <div class="form-group full-width">
                    <label for="note">{{ $t('checkout_label_note') }}</label>
                    <textarea id="note" v-model="shippingForm.note"
                      :placeholder="$t('checkout_placeholder_note')" rows="2"></textarea>
                  </div>
                </div>

                <!-- روش ارسال -->
                <div class="shipping-methods">
                  <h3>{{ $t('checkout_shipping_method') }}</h3>
                  <div class="methods-grid">
                    <label v-for="method in shippingMethods" :key="method.id" class="method-card"
                      :class="{ selected: selectedShipping === method.id, disabled: method.minOrder && totalPrice < method.minOrder }">
                      <input type="radio" :value="method.id" v-model="selectedShipping"
                        :disabled="method.minOrder && totalPrice < method.minOrder" />
                      <span class="method-icon">{{ method.icon }}</span>
                      <div class="method-info">
                        <span class="method-name">{{ method.title || (method.nameKey ? $t(method.nameKey) : '') }}</span>
                        <span class="method-desc">{{ method.description || (method.descKey ? $t(method.descKey) : '') }}</span>
                        <span v-if="method.minOrder && totalPrice < method.minOrder" class="method-hint">
                          {{ $t('checkout_min_order') }}: {{ formatPrice(method.minOrder) }} {{ $t('products_currency') }}
                        </span>
                      </div>
                      <span v-if="method.postPaid !== false" class="method-price postpaid">
                        {{ $t('checkout_post_paid') }}
                      </span>
                      <span v-else-if="method.cost !== undefined || method.price !== undefined" class="method-price">
                        {{ (method.cost ?? method.price) === 0 ? $t('checkout_free') : formatPrice(method.cost ?? method.price) + ' ' + $t('products_currency') }}
                      </span>
                      <span class="check-mark">✓</span>
                    </label>
                  </div>
                </div>

                <div class="form-actions">
                  <button class="next-btn" :disabled="!isStep1Valid" @click="nextStep">
                    <span>{{ $t('checkout_continue_to_payment') }}</span>
                    <svg viewBox="0 0 24 24" width="20" height="20">
                      <path d="M5 12h14M12 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" />
                    </svg>
                  </button>
                </div>
              </div>

              <!-- مرحله ۲: پرداخت -->
              <div v-else-if="currentStep === 2" key="step2" class="form-section glass">
                <h2><span class="section-icon">💳</span> {{ $t('checkout_step2_title') }}</h2>

                <div class="payment-methods">
                  <label v-for="method in paymentMethods" :key="method.id" class="payment-card"
                    :class="{ selected: selectedPayment === method.id, disabled: isMethodDisabled(method) }">
                    <input type="radio" :value="method.id" v-model="selectedPayment" :disabled="isMethodDisabled(method)" />
                    <span class="payment-icon">
                      <img v-if="method.logo" :src="method.logo" :alt="method.title || 'TorobPay'" class="payment-logo" />
                      <template v-else>{{ method.icon }}</template>
                    </span>
                    <div class="payment-info">
                      <span class="payment-name">{{ method.title || $t(method.nameKey) }}</span>
                      <span class="payment-desc">{{ method.description || $t(method.descKey) }}</span>
                    </div>
                    <span class="check-mark">✓</span>
                  </label>
                </div>

                <!-- ⭐ هشدار زنده: درگاه انتخابی با کد اعمال‌شده مجاز نیست -->
                <p v-if="discountGatewayHint" class="discount-info error gateway-warning">{{ discountGatewayHint }}</p>

                <!-- ⭐ قفل درگاه اعتباری به‌خاطر تخفیف اقلام (مستقل از کد تخفیف) -->
                <p v-if="creditBlocked && !creditFeeOffer" class="discount-info error gateway-warning">{{ creditBlockMessage }}</p>

                <!-- ⭐ پیشنهاد کارمزد: کاربر می‌تواند با پذیرفتن کارمزد، اقساطی بخرد -->
                <div v-if="creditFeeOffer" class="credit-fee-box">
                  <div class="credit-fee-head">
                    <span class="credit-fee-icon">⚠️</span>
                    <span>{{ $t('checkout_credit_fee_title', { percent: formatPrice(creditFeeOffer.percent) }) }}</span>
                  </div>
                  <!-- ⭐ دلیل کارمزد — کاربر بداند چرا این مبلغ اضافه شده -->
                  <p class="credit-fee-reason">
                    {{ $t('checkout_credit_fee_reason', { threshold: formatPrice(paymentPolicy.creditBlockThreshold || 50) }) }}
                  </p>
                  <ul class="credit-fee-items">
                    <li v-for="(it, idx) in creditFeeOffer.items" :key="idx">
                      <span class="cf-name">
                        {{ it.name }}<template v-if="it.size"> — {{ it.size }}</template>
                        <span v-if="it.discountPercent" class="cf-badge">
                          {{ $t('checkout_credit_fee_item_badge', { percent: formatPrice(it.discountPercent) }) }}
                        </span>
                      </span>
                      <span class="cf-amount">+ {{ formatPrice(it.feeAmount) }} {{ $t('products_currency') }}</span>
                    </li>
                  </ul>
                  <div class="credit-fee-total">
                    <span>{{ $t('checkout_credit_fee_total') }}</span>
                    <span>{{ formatPrice(creditFeeOffer.amount) }} {{ $t('products_currency') }}</span>
                  </div>
                  <label class="credit-fee-accept">
                    <input type="checkbox" v-model="acceptCreditFee" />
                    <span>{{ $t('checkout_credit_fee_accept') }}</span>
                  </label>
                  <p v-if="!acceptCreditFee" class="credit-fee-hint">{{ $t('checkout_credit_fee_hint') }}</p>
                </div>
                <div class="discount-section">
                  <h3>{{ $t('checkout_discount_code') }}</h3>
                  <div class="discount-form">
                    <div v-if="appliedDiscount" class="applied-discount-badge">
                      <span class="applied-icon">✓</span>
                      <span>{{ $t('checkout_discount_applied', { code: appliedDiscount.code, amount: formatPrice(appliedDiscount.amount) }) }}</span>
                      <button type="button" class="remove-discount-btn" @click="removeDiscount">✕</button>
                    </div>
                    <!-- ⭐ نوت اعمال جزئی: فقط بخشی از اقلام سبد مشمول کد است -->
                    <div v-if="partialNote" class="discount-info partial-note">{{ partialNote }}</div>
                    <div v-if="!appliedDiscount" class="discount-input-wrapper">
                      <input v-model="discountCode" type="text" :placeholder="$t('checkout_placeholder_discount')" :disabled="isApplyingDiscount" />
                      <button type="button" class="apply-btn" @click="applyDiscount" :disabled="isApplyingDiscount">
                        <span v-if="isApplyingDiscount">...</span>
                        <span v-else>{{ $t('checkout_apply_btn') }}</span>
                      </button>
                    </div>
                    <span v-if="discountError" class="discount-info error">{{ discountError }}</span>
                    <span v-if="discountSuccess && !appliedDiscount" class="discount-info success">{{ discountSuccess }}</span>
                  </div>
                </div>

                <div class="form-actions">
                  <button class="back-btn" @click="prevStep">
                    <svg viewBox="0 0 24 24" width="18" height="18">
                      <path d="M19 12H5M12 19l-7-7 7-7" fill="none" stroke="currentColor" stroke-width="2" />
                    </svg>
                    <span>{{ $t('checkout_back') }}</span>
                  </button>
                  <button class="next-btn" :disabled="!isStep2Valid" @click="nextStep">
                    <span>{{ $t('checkout_final_review') }}</span>
                    <svg viewBox="0 0 24 24" width="20" height="20">
                      <path d="M5 12h14M12 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" />
                    </svg>
                  </button>
                </div>
              </div>

              <!-- مرحله ۳: تایید نهایی -->
              <div v-else-if="currentStep === 3" key="step3" class="form-section glass">
                <h2><span class="section-icon">✓</span> {{ $t('checkout_step3_title') }}</h2>

                <div class="review-block">
                  <div class="review-header">
                    <h4>📍 {{ $t('checkout_review_address') }}</h4>
                    <button @click="currentStep = 1">{{ $t('checkout_edit') }}</button>
                  </div>
                  <div class="review-content">
                    <p><strong>{{ shippingForm.fullName }}</strong></p>
                    <p>{{ shippingForm.province }}، {{ shippingForm.city }}</p>
                    <p>{{ shippingForm.address }}</p>
                    <p>{{ $t('checkout_label_postal_code') }}: {{ shippingForm.postalCode }}</p>
                    <p>{{ $t('checkout_label_phone') }}: {{ shippingForm.phone }}</p>
                  </div>
                </div>

                <div class="review-block">
                  <div class="review-header">
                    <h4>🛒 {{ $t('checkout_review_items', { count: totalItems }) }}</h4>
                  </div>
                  <div class="review-items">
                    <div v-for="item in cartItems" :key="item.productId" class="review-item">
                      <img :src="item.image || '/products/placeholder.png'" :alt="getLocalizedText(item.name)" />
                      <div class="review-item-info">
                        <span class="review-item-name">{{ getLocalizedText(item.name) }}</span>
                        <span class="review-item-qty">{{ $t('cart_quantity') }}: {{ item.quantity }}</span>
                      </div>
                      <span class="review-item-price">{{ formatPrice(item.unitPrice * item.quantity) }} {{ $t('products_currency') }}</span>
                    </div>
                  </div>
                </div>

                <div class="review-block">
                  <div class="review-header">
                    <h4>💳 {{ $t('checkout_review_payment') }}</h4>
                    <button @click="currentStep = 2">{{ $t('checkout_edit') }}</button>
                  </div>
                  <div class="review-content">
                    <p>{{ selectedPaymentName }}</p>
                  </div>
                </div>

                <div class="form-actions">
                  <button class="back-btn" @click="prevStep">
                    <svg viewBox="0 0 24 24" width="18" height="18">
                      <path d="M19 12H5M12 19l-7-7 7-7" fill="none" stroke="currentColor" stroke-width="2" />
                    </svg>
                    <span>{{ $t('checkout_back') }}</span>
                  </button>
                  <button class="submit-btn" :disabled="isProcessing" @click="submitOrder">
                    <span v-if="isProcessing" class="loading-spinner"></span>
                    <span v-else>{{ $t('checkout_submit_order') }}</span>
                  </button>
                </div>
              </div>
            </Transition>
          </div>

          <!-- خلاصه سفارش -->
          <aside class="order-summary glass">
            <h3>{{ $t('checkout_summary_title') }}</h3>

            <div class="summary-items">
              <div v-for="item in cartItems" :key="item.productId" class="summary-item">
                <div class="item-thumb">
                  <img :src="item.image || '/products/placeholder.png'" :alt="getLocalizedText(item.name)" />
                  <span class="item-qty">{{ item.quantity }}</span>
                </div>
                <div class="item-details">
                  <span class="item-name">{{ getLocalizedText(item.name) }}</span>
                  <span class="item-price">{{ formatPrice(item.unitPrice * item.quantity) }} {{ $t('products_currency') }}</span>
                </div>
              </div>
            </div>

            <div class="summary-divider"></div>

            <div class="summary-rows">
              <div class="summary-row">
                <span>{{ $t('checkout_subtotal') }}</span>
                <span>{{ totalPriceFormatted }}</span>
              </div>

              <div class="summary-row">
                <span>{{ $t('checkout_shipping_cost') }}</span>
                <span :class="{ free: !isPostPaid && shippingCost === 0, postpaid: isPostPaid }">{{ shippingCostFormatted }}</span>
              </div>



              <div v-if="creditFeeAmount > 0" class="summary-row credit-fee">
                <span>{{ $t('checkout_credit_fee_row', { percent: formatPrice(creditFeeOffer.percent) }) }}</span>
                <span class="credit-fee-value">+ {{ formatPrice(creditFeeAmount) }} {{ $t('products_currency') }}</span>
              </div>
              <div v-if="appliedDiscount" class="summary-row discount">
                <span>{{ $t('checkout_discount') }} ({{ appliedDiscount.code }})</span>
                <span class="discount-value">- {{ formatPrice(appliedDiscount.amount) }} {{ $t('products_currency') }}</span>
              </div>

              <div class="summary-divider"></div>

              <div class="summary-row total">
                <span>{{ $t('checkout_final_amount') }}</span>
                <span>{{ finalAmountFormatted }}</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useCart } from '../stores/cart'
import { useOrders } from '../stores/orders'
import { useAuth } from '../stores/auth'
import { useAddresses } from '../stores/addresses'
import torobpayLogo from '../assests/logo/torobpay.jpg'
import snappayLogo from '../assests/logo/snappay.png'
import digipayLogo from '../assests/logo/digipay.png'
import { trackGoogleEcommerce } from '../utils/analytics'

const { t, locale } = useI18n()

const getLocalizedText = (value) => {
  if (!value) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'object') {
    return value[locale.value] || value.fa || ''
  }
  return ''
}

const formatPrice = (n) => Number(n || 0).toLocaleString(locale.value === 'fa' ? 'fa-IR' : 'en-US')

const router = useRouter()
const route = useRoute()
const cartStore = useCart()
const { cartItems, totalItems, totalPrice, isEmpty, paymentPolicy } = storeToRefs(cartStore)
const { fetchCart } = cartStore
const ordersStore = useOrders()
const authStore = useAuth()
const { user } = storeToRefs(authStore)
const addressesStore = useAddresses()
const { addresses, defaultAddress } = storeToRefs(addressesStore)

const currentStep = ref(1)
const steps = [
  { id: 1, titleKey: 'checkout_step_1', icon: '📍' },
  { id: 2, titleKey: 'checkout_step_2', icon: '💳' },
  { id: 3, titleKey: 'checkout_step_3', icon: '✓' }
]

const shippingForm = ref({
  fullName: '', phone: '', email: '', province: '', city: '', address: '', postalCode: '', note: ''
})

const shippingMethods = ref([
  { id: 'express', title: 'ارسال پیشتاز', description: '۲ تا ۴ روز کاری', icon: '🚀', cost: 150000, price: 150000 },
  { id: 'normal', title: 'ارسال سفارشی', description: '۴ تا ۷ روز کاری', icon: '📦', cost: 80000, price: 80000 }
])
const selectedShipping = ref('normal')
const createdOrder = ref(null)

const paymentMethods = ref([
  { id: 'online', nameKey: 'checkout_payment_online_name', descKey: 'checkout_payment_online_desc', icon: '💳' }
])
const selectedPayment = ref('online')

/*قیف خرید */
const gaCartValue = () => (cartItems.value || []).reduce(
  (s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0), 0
)
let gaCheckoutStarted = false
const gaCheckoutStep = (step) => {
  const list = cartItems.value || []
  if (!list.length) return
  const valueToman = gaCartValue()
  if (!gaCheckoutStarted) {
    gaCheckoutStarted = true
    trackGoogleEcommerce('begin_checkout', { items: list, valueToman })
  }
  if (step === 2) {
    trackGoogleEcommerce('add_shipping_info', {
      items: list, valueToman,
      extra: { shipping_tier: String(selectedShipping.value || '') },
    })
  }
  if (step === 3) {
    trackGoogleEcommerce('add_payment_info', {
      items: list, valueToman,
      extra: { payment_type: String(selectedPayment.value || '') },
    })
  }
}
watch(currentStep, (s) => gaCheckoutStep(s))
watch(cartItems, () => { if (!gaCheckoutStarted) gaCheckoutStep(1) }, { immediate: true })

/* ---------- ترب‌پی (خرید اقساطی) ---------- */
const TOROBPAY_METHOD = {
  id: 'torobpay',
  nameKey: 'checkout_payment_online_name', // فقط جایگزین پایه — عنوان واقعی از API ترب‌پی می‌آید
  descKey: 'checkout_payment_online_desc',
  icon: '🛍️',
  logo: torobpayLogo,
  title: 'پرداخت اقساطی با ترب‌پی',
  description: 'دریافت اعتبار و خرید در ۴ قسط',
}
let torobpayLastCheckedAmount = null
let torobpayTimer = null

/* ---------- اسنپ‌پی (خرید اقساطی) ---------- */
const SNAPPAY_METHOD = {
  id: 'snappay',
  nameKey: 'checkout_payment_online_name',
  descKey: 'checkout_payment_online_desc',
  icon: '🛍️',
  logo: snappayLogo,
  title: 'پرداخت اقساطی با اسنپ‌پی',
  description: 'خرید اقساطی با اسنپ‌پی',
}
let snappayLastCheckedAmount = null
let snappayTimer = null
/* ---------- دیجی‌پی (کیف پول و اعتبار — UPG) ---------- */
// برخلاف اسنپ‌پی، دیجی‌پی API بررسی صلاحیت مبلغ ندارد؛
// فقط بررسی می‌کنیم درگاه روی سرور پیکربندی شده باشد یا نه
const DIGIPAY_METHOD = {
  id: 'digipay',
  nameKey: 'checkout_payment_online_name',
  descKey: 'checkout_payment_online_desc',
  icon: '👛',
  logo: digipayLogo,
  title: 'پرداخت با دیجی‌پی',
  description: 'کیف پول و اعتبار دیجی‌پی — نقدی و اقساطی',
}

const checkDigipayAvailability = async () => {
  try {
    const { paymentApi } = await import('../services/paymentApi')
    const res = await paymentApi.checkDigipayAvailability()
    const list = paymentMethods.value
    const idx = list.findIndex((m) => m.id === 'digipay')

    if (res && res.success && res.available) {
      if (idx === -1) {
        // بعد از اسنپ‌پی (اگر باشد) وگرنه بعد از ترب‌پی/پرداخت اینترنتی
        const snappIdx = list.findIndex((m) => m.id === 'snappay')
        const torobIdx = list.findIndex((m) => m.id === 'torobpay')
        const insertAt = snappIdx !== -1
          ? snappIdx + 1
          : torobIdx !== -1
          ? torobIdx + 1
          : list.findIndex((m) => m.id === 'online') + 1
        list.splice(insertAt, 0, { ...DIGIPAY_METHOD })
      }
    } else {
      if (idx !== -1) list.splice(idx, 1)
      if (selectedPayment.value === 'digipay') selectedPayment.value = 'online'
    }
  } catch (e) {
    // خطای بررسی دیجی‌پی نباید فرآیند checkout را متوقف کند — گزینه فقط نمایش داده نمی‌شود
  }
}

// پرسش از سرور: آیا برای این مبلغ، گزینه اقساطی نمایش داده شود؟
const checkTorobpayEligibility = async () => {
  const amount = Math.round(finalAmount.value)
  if (!Number.isFinite(amount) || amount <= 0) return
  if (amount === torobpayLastCheckedAmount) return

  try {
    const { paymentApi } = await import('../services/paymentApi')
    const res = await paymentApi.checkTorobPayEligibility(amount)
    const list = paymentMethods.value
    const idx = list.findIndex((m) => m.id === 'torobpay')

    if (res && res.success && res.eligible) {
      torobpayLastCheckedAmount = amount
      const method = { ...TOROBPAY_METHOD }
      method.title = res.title || method.title
      method.description = res.description || method.description
      if (idx === -1) list.splice(1, 0, method) // بعد از «پرداخت اینترنتی»، قبل از «در محل»
      else list.splice(idx, 1, method)
    } else {
      torobpayLastCheckedAmount = null
      if (idx !== -1) list.splice(idx, 1)
      if (selectedPayment.value === 'torobpay') selectedPayment.value = 'online'
    }
  } catch (e) {
    // خطای بررسی ترب‌پی نباید فرآیند checkout را متوقف کند — گزینه فقط نمایش داده نمی‌شود
  }
}

const scheduleTorobpayCheck = () => {
  if (torobpayTimer) clearTimeout(torobpayTimer)
  torobpayTimer = setTimeout(() => checkTorobpayEligibility(), 700)
}

// پرسش از سرور: آیا برای این مبلغ، گزینه اسنپ‌پی نمایش داده شود؟
const checkSnappPayEligibility = async () => {
  const amount = Math.round(finalAmount.value)
  if (!Number.isFinite(amount) || amount <= 0) return

  try {
    const { paymentApi } = await import('../services/paymentApi')
    const res = await paymentApi.checkSnappPayEligibility(amount)
    const list = paymentMethods.value
    const idx = list.findIndex((m) => m.id === 'snappay')

    if (res && res.success && res.eligible) {
      snappayLastCheckedAmount = amount
      const method = { ...SNAPPAY_METHOD }
      method.title = res.title || method.title
      method.description = res.description || method.description
      if (idx === -1) {
        // بعد از ترب‌پی (اگر باشد) وگرنه بعد از «پرداخت اینترنتی»
        const torobIdx = list.findIndex((m) => m.id === 'torobpay')
        const insertAt = torobIdx !== -1 ? torobIdx + 1 : list.findIndex((m) => m.id === 'online') + 1
        list.splice(insertAt, 0, method)
      } else {
        list.splice(idx, 1, method)
      }
    } else {
      snappayLastCheckedAmount = null
      if (idx !== -1) list.splice(idx, 1)
      if (selectedPayment.value === 'snappay') selectedPayment.value = 'online'
    }
  } catch (e) {
    // خطای بررسی اسنپ‌پی نباید فرآیند checkout را متوقف کند
  }
}

const scheduleSnappayCheck = () => {
  if (snappayTimer) clearTimeout(snappayTimer)
  snappayTimer = setTimeout(() => checkSnappPayEligibility(), 700)
}

const selectedPaymentName = computed(() => {
  const method = paymentMethods.value.find(m => m.id === selectedPayment.value)
  if (!method) return ''
  return method.title || t(method.nameKey)
})

const discountCode = ref('')
const discountError = ref('')
const discountSuccess = ref('')
const appliedDiscount = ref(null)
const isApplyingDiscount = ref(false)

const isProcessing = ref(false)
const orderComplete = ref(false)
const orderNumber = ref('')
const errorMessage = ref('')
const orderData = ref(null)

const shippingCost = computed(() => {
  const method = shippingMethods.value.find(m => m.id === selectedShipping.value)
  if (!method) return 0
  return method.cost !== undefined ? method.cost : (method.price || 0)
})

const shippingCostFormatted = computed(() =>
  shippingCost.value === 0 ? t('checkout_free') : formatPrice(shippingCost.value) + ' ' + t('products_currency')
)
const totalPriceFormatted = computed(() => formatPrice(totalPrice.value) + ' ' + t('products_currency'))
/* ---------- ⭐ کارمزد درگاه اعتباری ---------- */
const CREDIT_METHOD_IDS = ['torobpay', 'snappay', 'digipay']
// پیشنهاد سرور (null = قابلیت خاموش است یا سبد قلم مسدود ندارد)
const creditFeeOffer = computed(() => paymentPolicy.value?.creditFeeOffer || null)
const acceptCreditFee = ref(false)
// کارمزد فقط وقتی اعمال می‌شود که کاربر پذیرفته باشد و درگاه اعتباری انتخاب کرده باشد
const feeActive = computed(() =>
  acceptCreditFee.value === true &&
  !!creditFeeOffer.value &&
  CREDIT_METHOD_IDS.includes(selectedPayment.value)
)
const creditFeeAmount = computed(() => (feeActive.value ? Number(creditFeeOffer.value.amount) || 0 : 0))
// اگر پیشنهاد از بین رفت (سبد عوض شد / قابلیت خاموش شد)، رضایت هم ریست شود
watch(creditFeeOffer, (offer) => { if (!offer) acceptCreditFee.value = false })

const discountAmount = computed(() => appliedDiscount.value?.amount || 0)
const finalAmount = computed(() => totalPrice.value + creditFeeAmount.value - discountAmount.value + shippingCost.value)
const finalAmountFormatted = computed(() => formatPrice(finalAmount.value) + ' ' + t('products_currency'))

// با تغییر مبلغ نهایی، صلاحیت ترب‌پی و اسنپ‌پی دوباره بررسی می‌شود
watch(finalAmount, () => { scheduleTorobpayCheck(); scheduleSnappayCheck() })

const fieldErrors = ref({ fullName: '', phone: '', province: '', city: '', address: '', postalCode: '' })
const touchedFields = ref({ fullName: false, phone: false, province: false, city: false, address: false, postalCode: false })

const validatePhone = (value) => {
  if (!value || !value.trim()) return t('checkout_err_phone_required')
  const cleaned = value.replace(/[\s\-]/g, '')
  if (!/^09\d{9}$/.test(cleaned)) return t('checkout_err_phone_invalid')
  return ''
}

const validatePostalCode = (value) => {
  if (!value || !value.trim()) return t('checkout_err_postal_required')
  const cleaned = value.replace(/[\s\-]/g, '')
  if (!/^\d{10}$/.test(cleaned)) return t('checkout_err_postal_invalid')
  return ''
}

const validateField = (fieldName) => {
  if (!touchedFields.value[fieldName]) return
  const value = shippingForm.value[fieldName]
  switch (fieldName) {
    case 'fullName': fieldErrors.value.fullName = value.trim() ? '' : t('checkout_err_name_required'); break
    case 'phone': fieldErrors.value.phone = validatePhone(value); break
    case 'province': fieldErrors.value.province = value.trim() ? '' : t('checkout_err_province_required'); break
    case 'city': fieldErrors.value.city = value.trim() ? '' : t('checkout_err_city_required'); break
    case 'address': fieldErrors.value.address = value.trim() ? '' : t('checkout_err_address_required'); break
    case 'postalCode': fieldErrors.value.postalCode = validatePostalCode(value); break
  }
}

const touchField = (fieldName) => {
  touchedFields.value[fieldName] = true
  validateField(fieldName)
}

const isStep1Valid = computed(() =>
  shippingForm.value.fullName.trim() &&
  shippingForm.value.phone.trim() &&
  shippingForm.value.province.trim() &&
  shippingForm.value.city.trim() &&
  shippingForm.value.address.trim() &&
  shippingForm.value.postalCode.trim() &&
  validatePhone(shippingForm.value.phone) === '' &&
  validatePostalCode(shippingForm.value.postalCode) === ''
)

const isStep2Valid = computed(() => {
  if (!selectedPayment.value) return false
  const method = paymentMethods.value.find(m => m.id === selectedPayment.value)
  if (!method) return false
  return !isMethodDisabled(method)
})

const nextStep = () => {
  if (currentStep.value < 3) {
    currentStep.value++
    // Matomo: پیشرفت مراحل پرداخت (گام ۲ = اطلاعات ارسال، گام ۳ = انتخاب پرداخت)
    if (window._paq) {
      window._paq.push(['trackEvent', 'Checkout', 'step', String(currentStep.value)])
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

const prevStep = () => {
  if (currentStep.value > 1) currentStep.value--
}

const applyDiscount = async () => {
  discountError.value = ''
  discountSuccess.value = ''
  if (!discountCode.value.trim()) {
    discountError.value = t('checkout_err_discount_empty')
    return
  }
  isApplyingDiscount.value = true
  try {
    const { default: api } = await import('../services/api')
    // ⭐ درگاه انتخابی هم ارسال می‌شود — کد ممکن است فقط با بعضی درگاه‌ها مجاز باشد
    const res = await api.post('/orders/validate-discount', {
      code: discountCode.value.trim(),
      paymentMethod: selectedPayment.value,
      // ⭐ پیش‌نمایش کوپن باید با همان مبلغی باشد که در ثبت سفارش اعمال می‌شود
      acceptCreditFee: acceptCreditFee.value === true && CREDIT_METHOD_IDS.includes(selectedPayment.value)
    })
    appliedDiscount.value = {
      code: discountCode.value.trim().toUpperCase(),
      amount: res.data.discountAmount,
      // null = همه درگاه‌ها مجاز — آرایه = لیست سفید
      allowedPaymentMethods: res.data.allowedPaymentMethods || null,
      eligibleCount: res.data.eligibleCount,
      totalItems: res.data.totalItems
    }
    discountSuccess.value = res.data.message
  } catch (err) {
    appliedDiscount.value = null
    discountError.value = err.response?.data?.message || t('checkout_err_discount_invalid')
  } finally {
    isApplyingDiscount.value = false
  }
}

// ⭐ سیاست قفل اعتباری از سرور (مستقل از کد تخفیف)
const creditBlocked = computed(() => paymentPolicy.value?.creditBlocked === true)
const creditBlockMessage = computed(() => paymentPolicy.value?.creditBlockMessage || '')

// ⭐ درگاه به دو دلیل می‌تواند مسدود شود:
//    ۱) تخفیف اقلام از آستانه گذشته (سیاست سرور)  ۲) لیست سفید خود کد تخفیف
const isMethodDisabled = (method) => {
  if (method.disabled) return true
  // ⭐ با پذیرفتن کارمزد، درگاه‌های اعتباری باز می‌شوند (سرور هم مستقل چک می‌کند)
  const feeOk = acceptCreditFee.value === true && !!creditFeeOffer.value && CREDIT_METHOD_IDS.includes(method.id)
  const policyAllowed = paymentPolicy.value?.allowedPaymentMethods
  if (!feeOk && Array.isArray(policyAllowed) && policyAllowed.length && !policyAllowed.includes(method.id)) {
    return true
  }
  const allowed = appliedDiscount.value?.allowedPaymentMethods
  if (!allowed || !allowed.length) return false
  return !allowed.includes(method.id)
}

const discountGatewayHint = computed(() => {
  const allowed = appliedDiscount.value?.allowedPaymentMethods
  if (!allowed || !allowed.length) return ''
  if (!allowed.includes(selectedPayment.value)) {
    return t('checkout_discount_gateway_blocked')
  }
  return ''
})

// ⭐ اگر درگاه انتخابی مسدود شد، خودکار به «پرداخت آنلاین» برگرد
//    (فقط وقتی آن درگاه در لیست هست — تا حالت «ادامه سفارش» خراب نشود)
const syncPaymentSelection = () => {
  if (selectedPayment.value === 'online') return
  const method = paymentMethods.value.find(m => m.id === selectedPayment.value)
  if (method && isMethodDisabled(method)) selectedPayment.value = 'online'
}

watch(
  [selectedPayment, creditBlocked, acceptCreditFee, appliedDiscount, () => paymentMethods.value.length],
  syncPaymentSelection,
  { immediate: true }
)

const partialNote = computed(() => {
  const d = appliedDiscount.value
  if (!d || !d.totalItems || d.eligibleCount == null) return ''
  if (d.eligibleCount >= d.totalItems) return ''
  return t('checkout_discount_partial', { eligible: d.eligibleCount, total: d.totalItems })
})

// ⭐ با تغییر درگاه، کد اعمال‌شده با درگاه جدید دوباره اعتبارسنجی می‌شود —
//    اگر درگاه جدید مجاز نباشد، کد حذف و خطای واضح نمایش داده می‌شود
watch(selectedPayment, () => {
  if (appliedDiscount.value && discountCode.value.trim()) {
    applyDiscount()
  }
})

const removeDiscount = () => {
  appliedDiscount.value = null
  discountCode.value = ''
  discountError.value = ''
  discountSuccess.value = ''
}

const submitOrder = async () => {
  if (isProcessing.value) return
  isProcessing.value = true
  errorMessage.value = ''

  // ⭐ گارد کد تخفیف × درگاه (سرور هم در createOrder مستقل چک می‌کند — دفاع دوم)
  const allowed = appliedDiscount.value?.allowedPaymentMethods
  if (allowed && allowed.length && !allowed.includes(selectedPayment.value)) {
    errorMessage.value = t('checkout_discount_gateway_blocked')
    isProcessing.value = false
    return
  }

  // ⭐ گارد تخفیف اقلام × درگاه اعتباری — پیام دقیق از سرور
  const feeOkSubmit = acceptCreditFee.value === true && !!creditFeeOffer.value && CREDIT_METHOD_IDS.includes(selectedPayment.value)
  const policyAllowed = paymentPolicy.value?.allowedPaymentMethods
  if (!feeOkSubmit && Array.isArray(policyAllowed) && policyAllowed.length && !policyAllowed.includes(selectedPayment.value)) {
    errorMessage.value = creditBlockMessage.value || t('checkout_discount_gateway_blocked')
    isProcessing.value = false
    return
  }

  try {
    // ⭐ روش پرداخت را همین ابتدا «فریز» کن تا اگر وسطِ await عوض شد،
    //    سفارش و درگاه با دو روش متفاوت ساخته/صدا زده نشوند.
    const payMethod = selectedPayment.value

    // ⭐ همیشه سفارش را بساز/به‌روزرسانی کن. بک‌اند خودش همان سفارشِ پرداخت‌نشده
    //    را با paymentMethod جدید آپدیت می‌کند (شماره سفارش ثابت می‌ماند).
    //    کش‌کردن createdOrder باعث خطای «این سفارش برای پرداخت X ثبت نشده است» می‌شد.
    let order = null
    {
      const orderPayload = {
        shippingInfo: {
          fullName: shippingForm.value.fullName,
          phone: shippingForm.value.phone,
          email: shippingForm.value.email,
          province: shippingForm.value.province,
          city: shippingForm.value.city,
          address: shippingForm.value.address,
          postalCode: shippingForm.value.postalCode,
          note: shippingForm.value.note,
          shippingMethod: selectedShipping.value
        },
        paymentMethod: payMethod,
        // ⭐ فقط رضایت ارسال می‌شود؛ مبلغ کارمزد را سرور محاسبه می‌کند
        acceptCreditFee: acceptCreditFee.value === true && CREDIT_METHOD_IDS.includes(payMethod),
        discountCode: appliedDiscount.value?.code || null,
        items: cartItems.value.map(item => ({
          productId: item.productId,
          quantity: item.quantity
        }))
      }

      const result = await ordersStore.createOrder(orderPayload)
      if (!result.success) {
        throw new Error(result.error || t('checkout_err_submit'))
      }

      order = result.order
      createdOrder.value = order
      // ⚠️ سبد اینجا عمداً پاک نمی‌شود!
      // بک‌اند سبد را فقط بعد از «پرداخت موفق» (در callback درگاه) پاک می‌کند.
      // اگر پرداخت شکست بخورد، سبد می‌ماند تا کاربر دوباره تلاش کند.
    }

    orderData.value = order
    orderNumber.value = order.orderRef || order._id || ('NM-' + Date.now())

    // ---- Matomo: رویداد ثبت سفارش + اسنپ‌شات سبد برای صفحهٔ نتیجهٔ پرداخت ----
    // بک‌اند بعد از پرداخت موفق سبد را خالی می‌کند، بنابراین اقلام سفارش را
    // همین‌جا در localStorage ذخیره می‌کنیم تا PaymentCallback بتواند
    // trackEcommerceOrder را با اقلام و مبالغ واقعی ارسال کند.
    try {
      const snapOrderRef = order.orderRef || order._id || ''
      if (window._paq && snapOrderRef) {
        window._paq.push(['trackEvent', 'Checkout', 'submit_order', selectedPayment.value])
      }
      // پاک‌کردن اسنپ‌شات‌های قدیمی — در هر لحظه فقط یک سفارش در انتظار پرداخت داریم
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i)
        if (k && k.indexOf('matomo_pending_') === 0) localStorage.removeItem(k)
      }
      if (snapOrderRef) {
        localStorage.setItem(
          'matomo_pending_' + snapOrderRef,
          JSON.stringify({
            orderRef: snapOrderRef,
            items: cartItems.value.map((i) => ({
              productId: i.productId,
              name: typeof i.name === 'string'
                ? i.name
                : ((i.name && (i.name.fa || i.name.en)) || ''),
              color: i.color || '',
              size: i.size || '',
              unitPrice: Number(i.unitPrice) || 0,
              quantity: Number(i.quantity) || 0,
            })),
            totals: {
              subtotal: totalPrice.value,
              shipping: shippingCost.value,
              discount: discountAmount.value,
              total: finalAmount.value,
            },
            paymentMethod: selectedPayment.value,
            savedAt: Date.now(), coupon: appliedDiscount.value?.code || '',
          })
        )
      }
    } catch (e) { /* خطای تحلیل نباید فرآیند پرداخت را متوقف کند */ }

    // پرداخت آنلاین (زرین‌پال) یا اقساطی (ترب‌پی / اسنپ‌پی / دیجی‌پی)
    if (payMethod === 'online' || payMethod === 'torobpay' || payMethod === 'snappay' || payMethod === 'digipay') {
      try {
        const { paymentApi } = await import('../services/paymentApi')
        const paymentRes = payMethod === 'torobpay'
          ? await paymentApi.initiateTorobPayPayment(order._id)
          : payMethod === 'snappay'
          ? await paymentApi.initiateSnappPayPayment(order._id)
          : payMethod === 'digipay'
          ? await paymentApi.initiateDigipayPayment(order._id)
          : await paymentApi.initiatePayment(order._id)

        const gatewayUrl = paymentRes.paymentPageUrl || paymentRes.paymentUrl
        if (paymentRes.success && gatewayUrl) {
          window.location.href = gatewayUrl
          return
        }
        throw new Error(paymentRes.message || t('checkout_err_payment_gateway'))
      } catch (payErr) {
        console.error('Payment initiation error:', payErr)
        // سفارش در createdOrder می‌ماند؛ کاربر می‌تواند دوباره تلاش کند
        // یا روش پرداخت را عوض کند (سفارش قبلی لغو و جدید ساخته می‌شود)
        errorMessage.value = payErr.response?.data?.message || payErr.message || t('checkout_err_payment_gateway')
        isProcessing.value = false
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
    }

    // روش پرداخت نامعتبر (فقط online و torobpay مجازند — پرداخت در محل حذف شده است)
    throw new Error(t('checkout_err_payment_gateway'))
  } catch (err) {
    console.error('Order submission error:', err)
    errorMessage.value = err.message || t('checkout_err_submit_retry')
    isProcessing.value = false
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}


const goToHome = () => router.push('/')
const goToProducts = () => router.push('/products')

onMounted(async () => {
  // دریافت تنظیمات پویای روش‌های ارسال از بک‌اند
  try {
    const { default: api } = await import('../services/api')
    const settingsRes = await api.get('/settings')
    if (settingsRes.data?.success && settingsRes.data?.data?.shippingOptions?.length > 0) {
      const activeOptions = settingsRes.data.data.shippingOptions.filter(o => o.isActive !== false)
      if (activeOptions.length > 0) {
        shippingMethods.value = activeOptions.map(opt => ({
          id: opt.id,
          title: opt.title,
          // روش پس‌کرایه‌ای: توضیحات قدیمی (زمان تحویل) پاک و هزینه صفر می‌شود
          description: opt.postPaid !== false ? '' : (opt.description || ''),
          postPaid: opt.postPaid !== false,
          icon: opt.icon || '📦',
          cost: opt.postPaid !== false ? 0 : (opt.cost || 0),
          price: opt.postPaid !== false ? 0 : (opt.cost || 0),
          minOrder: opt.minOrder || 0
        }))
        if (!shippingMethods.value.some(m => m.id === selectedShipping.value)) {
          selectedShipping.value = shippingMethods.value[0].id
        }
      }
    }
  } catch (e) {
    console.error('Failed to load dynamic shipping options:', e)
  }

  // ابتدا سبد را از سرور تازه‌سازی کن و منتظر بمان تا items همگام شود
  // این کار از نمایش اشتباهِ «سبد خرید خالی است» هنگام رفرش یا ورود مستقیم جلوگیری می‌کند
  try {
    await fetchCart()
  } catch (e) { /* ignore */ }

  // --- حالت «ادامه سفارش ناتمام»: آدرس ?order=ORDER_ID ---
  let continueOrder = null
  if (route.query.order) {
    try {
      const res = await ordersStore.fetchOrderById(route.query.order)
      if (res?.success) continueOrder = res.data
    } catch (e) { /* ignore */ }

    // سبد با اقلام «همین سفارش» جایگزین می‌شود — ادامه همان سفارش
    if (continueOrder) {
      try {
        const { default: api } = await import('../services/api')
        await api.post(`/orders/${continueOrder._id}/restore-cart`)
        await fetchCart()
      } catch (e) { /* ignore */ }
    }
  }

  // حالا که سبد قطعاً همگام شده، بررسی خالی‌بودن انجام بده
  if (isEmpty.value && !orderComplete.value) {
    router.push('/cart')
    return
  }

  // Matomo: شروع فرآیند پرداخت + ثبت وضعیت فعلی سبد در همین بازدید
  // (برای گزارش «سبد رهاشده»: بازدیدی که سبد داشت اما سفارشی ثبت نشد)
  try {
    if (window._paq && !isEmpty.value) {
      window._paq.push(['trackEvent', 'Checkout', 'start', String(totalItems.value) + ' items'])
      cartStore.trackMatomoCartUpdate()
    }
  } catch (e) { /* ignore */ }

  try {
    await addressesStore.fetchAddresses()
  } catch (e) { /* ignore */ }

  // اگر حالت «ادامه سفارش» است، فرم از خودِ سفارش پر می‌شود
  // تا کاربر همه اطلاعات را ببیند و هرچه بخواهد ویرایش کند
  if (continueOrder?.shippingInfo) {
    const si = continueOrder.shippingInfo
    shippingForm.value.fullName = si.fullName || ''
    shippingForm.value.phone = si.phone || ''
    shippingForm.value.email = si.email || ''
    shippingForm.value.province = si.province || ''
    shippingForm.value.city = si.city || ''
    shippingForm.value.address = si.address || ''
    shippingForm.value.postalCode = si.postalCode || ''
    shippingForm.value.note = si.note || ''
    // روش پرداخت قبلی خودکار انتخاب می‌شود
    if (continueOrder.paymentMethod) selectedPayment.value = continueOrder.paymentMethod
    // روش ارسال قبلی (فقط اگر هنوز در لیست فعال باشد)
    if (si.shippingMethod && shippingMethods.value.some(m => m.id === si.shippingMethod)) {
      selectedShipping.value = si.shippingMethod
    }
    // کد تخفیف قبلی خودکار اعمال می‌شود
    if (continueOrder.discountCode && !appliedDiscount.value) {
      discountCode.value = continueOrder.discountCode
      applyDiscount().catch(() => {})
    }
  } else {
    const addr = defaultAddress.value || (addresses.value && addresses.value[0])
    if (addr) {
      shippingForm.value.fullName = addr.fullName || ''
      shippingForm.value.phone = addr.phone || ''
      shippingForm.value.province = addr.province || ''
      shippingForm.value.city = addr.city || ''
      shippingForm.value.address = addr.address || ''
      shippingForm.value.postalCode = addr.postalCode || ''
    }
  }
  if (!shippingForm.value.fullName) shippingForm.value.fullName = user.value?.name || ''
  if (!shippingForm.value.phone) shippingForm.value.phone = user.value?.phone || ''
  if (!shippingForm.value.email) shippingForm.value.email = user.value?.email || ''

  // بررسی صلاحیت ترب‌پی و اسنپ‌پی برای مبلغ فعلی سبد (پس از همگام‌سازی سبد با سرور)
  scheduleTorobpayCheck()
  scheduleSnappayCheck()
  checkDigipayAvailability()
})
</script>



<style scoped>
/* ⭐ کارمزد درگاه اعتباری */
.credit-fee-box {
  margin: 10px 0 0;
  padding: 14px 16px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--nm-gold) 8%, transparent);
  border: 1px solid var(--nm-line-gold);
}
.credit-fee-head { display: flex; align-items: flex-start; gap: 8px; font-size: .86rem; color: var(--nm-gold-light); line-height: 1.8; }
.credit-fee-reason {
  margin: 8px 0 0;
  font-size: .78rem;
  line-height: 1.95;
  color: var(--nm-text-dim);
}
.cf-badge {
  display: inline-block;
  margin-inline-start: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--nm-gold-soft);
  border: 1px solid var(--nm-line-gold);
  color: var(--nm-gold-light);
  font-size: .72rem;
  font-weight: 600;
  white-space: nowrap;
}
.credit-fee-icon { flex-shrink: 0; }
.credit-fee-items { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.credit-fee-items li { display: flex; justify-content: space-between; gap: 10px; font-size: .82rem; color: var(--nm-text-dim); flex-wrap: wrap; }
.cf-name { min-width: 0; }
.cf-amount { color: var(--nm-gold-light); font-weight: 600; white-space: nowrap; }
.credit-fee-total {
  display: flex; justify-content: space-between; gap: 10px; margin-top: 10px; padding-top: 8px;
  border-top: 1px solid var(--nm-line-gold-soft); font-size: .88rem; font-weight: 700; color: var(--nm-gold-light);
}
.credit-fee-accept { display: flex; align-items: flex-start; gap: 10px; margin-top: 12px; cursor: pointer; font-size: .86rem; line-height: 1.7; }
.credit-fee-accept input { width: 18px; height: 18px; flex-shrink: 0; margin-top: 2px; accent-color: var(--nm-gold); cursor: pointer; }
.credit-fee-hint { margin: 8px 0 0; font-size: .78rem; color: var(--nm-text-dim); }
.summary-row.credit-fee .credit-fee-value { color: var(--nm-gold-light); font-weight: 600; }

/* جلوگیری قطعی از اسکرول افقی در موبایل */
.checkout-page { overflow-x: hidden; }
.checkout-page *, .checkout-page *::before, .checkout-page *::after { box-sizing: border-box !important; }

.checkout-page {
  min-height: 100vh;
  padding: 120px 20px 80px; /* کاهش پدینگ چپ و راست برای موبایل */
  background: radial-gradient(circle at top, color-mix(in srgb, var(--nm-gold) 12%, transparent), transparent 50%), var(--nm-bg);
  color: var(--nm-text);
}
.container { max-width: 1200px; margin: 0 auto; width: 100%; }

.glass {
  background: var(--nm-bg-card);
  backdrop-filter: blur(20px);
  border: 1px solid var(--nm-line);
  border-radius: 20px;
}

/* پیام خطا */
.error-message {
  display: flex; align-items: center; gap: 10px;
  padding: 16px 20px; margin-bottom: 24px; border-radius: 14px;
  background: var(--nm-danger-soft); border: 1px solid color-mix(in srgb, var(--nm-danger) 30%, transparent); color: var(--nm-danger); font-size: .92rem;
}
.error-message .close-btn { margin-right: auto; background: none; border: none; color: var(--nm-text-dim); cursor: pointer; font-size: 1rem; }
.fade-enter-active,.fade-leave-active { transition: opacity .3s; }
.fade-enter-from,.fade-leave-to { opacity: 0; }

/* تایید موفق */
.order-success { max-width: 640px; margin: 40px auto; padding: 56px 40px; text-align: center; }
.success-animation { margin-bottom: 24px; }
.checkmark {
  width: 90px; height: 90px; margin: 0 auto; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  color: var(--nm-success); background: var(--nm-success-soft);
}
.checkmark svg { width: 50px; height: 50px; }
.checkmark circle { stroke-dasharray: 166; stroke-dashoffset: 166; animation: circle-draw .6s ease forwards; }
.checkmark path { stroke-dasharray: 48; stroke-dashoffset: 48; animation: check-draw .4s .5s ease forwards; }
@keyframes circle-draw { to { stroke-dashoffset: 0; } }
@keyframes check-draw { to { stroke-dashoffset: 0; } }
.order-success h1 { font-size: 1.5rem; margin: 0 0 10px; }
.order-number { color: var(--nm-text-dim); margin-bottom: 28px; }
.order-number strong { color: var(--nm-gold-light); }
.order-details {
  text-align: right; background: var(--nm-bg-subtle); border-radius: 14px;
  padding: 18px 20px; margin-bottom: 24px; display: flex; flex-direction: column; gap: 10px;
}
.order-detail-row { display: flex; justify-content: space-between; font-size: .92rem; color: var(--nm-text-dim); flex-wrap: wrap; gap: 5px; }
.order-detail-row.discount span:last-child { color: var(--nm-success); }
.gateway-warning { margin: 8px 0 0; }
.partial-note { margin: 6px 0 0; color: var(--nm-gold-light); }
.order-detail-row.total { padding-top: 10px; border-top: 1px solid var(--nm-line); font-size: 1.05rem; font-weight: 700; color: var(--nm-gold-light); }
.order-desc { font-size: .88rem; line-height: 1.9; color: var(--nm-text-dim); margin-bottom: 30px; }
.success-actions { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; }
.primary-btn,.secondary-btn { padding: 13px 28px; border-radius: 12px; font-size: .92rem; font-weight: 600; cursor: pointer; font-family: inherit; transition: all .25s; }
.primary-btn { background: var(--nm-gold-gradient); color: var(--nm-text-on-gold); border: none; }
.primary-btn:hover { transform: translateY(-2px); box-shadow: 0 10px 26px color-mix(in srgb, var(--nm-gold) 35%, transparent); }
.secondary-btn { background: transparent; border: 1px solid var(--nm-line-strong); color: var(--nm-text); }
.secondary-btn:hover { background: var(--nm-bg-hover); }
.success-enter-active { transition: all .4s ease; }
.success-enter-from { opacity: 0; transform: translateY(20px); }

/* نوار مراحل */
.steps-bar {
  display: flex; align-items: center; justify-content: center;
  padding: 24px 10px; margin-bottom: 28px; flex-wrap: wrap; gap: 20px;
}
.step {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  position: relative; min-width: 80px;
}
.step-icon {
  width: 44px; height: 44px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: var(--nm-bg-hover); border: 1px solid var(--nm-line);
  font-size: 1.1rem; color: var(--nm-text-dim); transition: all .3s; z-index: 2;
}
.step.active .step-icon {
  background: var(--nm-gold-gradient); border-color: transparent;
  color: var(--nm-text-on-gold); box-shadow: 0 0 0 6px var(--nm-gold-soft);
}
.step.completed .step-icon { background: var(--nm-success-soft); border-color: color-mix(in srgb, var(--nm-success) 40%, transparent); color: var(--nm-success); }
.step-title { font-size: .82rem; color: var(--nm-text-dim); white-space: nowrap; text-align: center; }
.step.active .step-title { color: var(--nm-gold-light); font-weight: 600; }
.step.completed .step-title { color: var(--nm-text); }
.step-line {
  position: absolute; top: 22px; right: -20px; width: 40px;
  height: 1px; background: var(--nm-line); z-index: 1;
}

/* چیدمان */
.checkout-layout { display: grid; grid-template-columns: 1fr 320px; gap: 24px; align-items: start; }
.checkout-forms { min-width: 0; }
.form-section { padding: 32px; }
.form-section h2 { display: flex; align-items: center; gap: 10px; font-size: 1.15rem; margin: 0 0 24px; }
.section-icon { font-size: 1.2rem; }

/* فرم - قفل شده برای جلوگیری از بیرون زدن */
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 28px; }
.form-group { display: flex; flex-direction: column; gap: 8px; min-width: 0; max-width: 100%; }
.form-group.full-width { grid-column: 1 / -1; }
.form-group label { font-size: .85rem; color: var(--nm-text-dim); }
.required { color: var(--nm-danger); }
.form-group input, .form-group textarea {
  background: var(--nm-bg-input); 
  border: 1px solid var(--nm-line); 
  border-radius: 10px;
  padding: 12px 14px; 
  color: var(--nm-text); 
  font-family: inherit; 
  font-size: .92rem; 
  outline: none;
  transition: border-color .2s,background .2s; 
  resize: vertical; 
  width: 100% !important;
  max-width: 100% !important;
  box-sizing: border-box !important;
}
.form-group input::placeholder,.form-group textarea::placeholder { color: var(--nm-text-faint); }
.form-group input:focus,.form-group textarea:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); background: var(--nm-bg-hover); }
.form-group input.input-error { border-color: color-mix(in srgb, var(--nm-danger) 60%, transparent); }
.field-error-msg { font-size: .78rem; color: var(--nm-danger); }

/* روش ارسال / پرداخت */
.shipping-methods h3,.discount-section h3 { font-size: .95rem; margin: 0 0 14px; color: var(--nm-text); }
.methods-grid,.payment-methods { display: flex; flex-direction: column; gap: 12px; margin-bottom: 28px; }
.method-card,.payment-card {
  position: relative; display: flex; align-items: center; gap: 16px;
  padding: 16px 18px; border-radius: 14px;
  background: var(--nm-bg-subtle); border: 1px solid var(--nm-line);
  cursor: pointer; transition: all .2s;
}
.method-card:hover,.payment-card:hover { border-color: var(--nm-line-strong); }
.method-card.selected,.payment-card.selected { border-color: var(--nm-gold); background: var(--nm-gold-soft); }
.method-card.disabled { opacity: .45; cursor: not-allowed; }
.method-card input,.payment-card input { position: absolute; opacity: 0; width: 0; height: 0; }
.method-icon,.payment-icon {
  width: 42px; height: 42px; display: flex; align-items: center; justify-content: center;
  font-size: 1.3rem; border-radius: 10px; background: var(--nm-bg-hover); flex-shrink: 0;
}
.payment-logo { width: 36px; height: 36px; object-fit: contain; border-radius: 8px; }
.method-info,.payment-info { flex: 1; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.method-name,.payment-name { font-size: .92rem; font-weight: 600; }
.method-desc,.payment-desc { font-size: .8rem; color: var(--nm-text-dim); }
.method-hint { font-size: .75rem; color: var(--nm-gold-light); margin-top: 2px; }
.method-price { font-size: .9rem; font-weight: 600; color: var(--nm-gold-light); white-space: nowrap; }
.method-price.postpaid {
  background: var(--nm-gold-soft);
  border: 1px solid var(--nm-line-gold);
  color: var(--nm-gold-light);
  padding: 4px 14px;
  border-radius: 999px;
  font-size: .82rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: auto !important;
  min-width: fit-content;
  align-self: center;
  white-space: nowrap;
}
.check-mark {
  width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--nm-line-strong);
  display: flex; align-items: center; justify-content: center;
  font-size: .7rem; color: transparent; flex-shrink: 0; transition: all .2s;
}
.method-card.selected .check-mark,.payment-card.selected .check-mark {
  background: var(--nm-gold); border-color: var(--nm-gold); color: var(--nm-text-on-gold);
}

/* تخفیف */
.discount-section { margin-bottom: 28px; }
.discount-input-wrapper { display: flex; gap: 10px; flex-wrap: wrap; }
.discount-input-wrapper input {
  flex: 1; background: var(--nm-bg-input); border: 1px solid var(--nm-line);
  border-radius: 10px; padding: 12px 14px; color: var(--nm-text); font-family: inherit; outline: none; min-width: 150px;
}
.discount-input-wrapper input:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.apply-btn {
  padding: 0 22px; border-radius: 10px; border: 1px solid var(--nm-line-gold);
  background: var(--nm-gold-soft); color: var(--nm-gold-light); font-family: inherit; font-size: .88rem;
  font-weight: 600; cursor: pointer; transition: all .2s; white-space: nowrap;
}
.apply-btn:hover:not(:disabled) { background: var(--nm-bg-active); }
.apply-btn:disabled { opacity: .6; cursor: not-allowed; }
.applied-discount-badge {
  display: flex; align-items: center; gap: 10px;
  background: var(--nm-success-soft); border: 1px solid color-mix(in srgb, var(--nm-success) 35%, transparent);
  border-radius: 10px; padding: 10px 14px; color: var(--nm-success); font-size: .9rem;
}
.applied-discount-badge .applied-icon { font-weight: bold; font-size: 1rem; }
.remove-discount-btn {
  margin-right: auto; background: none; border: none; color: var(--nm-text-faint);
  cursor: pointer; font-size: 1rem; padding: 0 4px; line-height: 1; transition: color .2s;
}
.remove-discount-btn:hover { color: var(--nm-danger); }
.discount-info { display: block; margin-top: 8px; font-size: .85rem; }
.discount-info.error { color: var(--nm-danger); }
.discount-info.success { color: var(--nm-success); }

/* دکمه‌ها */
.form-actions { display: flex; justify-content: space-between; gap: 14px; margin-top: 8px; flex-wrap: wrap; }
.next-btn,.submit-btn {
  display: flex; align-items: center; gap: 8px; padding: 13px 26px; border-radius: 12px;
  background: var(--nm-gold-gradient); color: var(--nm-text-on-gold); border: none;
  font-family: inherit; font-size: .92rem; font-weight: 700; cursor: pointer; transition: all .25s; margin-right: auto;
}
.next-btn:hover:not(:disabled),.submit-btn:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 10px 26px color-mix(in srgb, var(--nm-gold) 35%, transparent); }
.next-btn:disabled,.submit-btn:disabled { opacity: .5; cursor: not-allowed; transform: none; box-shadow: none; }
.back-btn {
  display: flex; align-items: center; gap: 8px; padding: 13px 22px; border-radius: 12px;
  background: transparent; border: 1px solid var(--nm-line-strong);
  color: var(--nm-text); font-family: inherit; font-size: .9rem; cursor: pointer; transition: all .2s;
}
.back-btn:hover { background: var(--nm-bg-hover); }
.loading-spinner {
  width: 18px; height: 18px; border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--nm-text-on-gold) 30%, transparent); border-top-color: var(--nm-text-on-gold);
  animation: spin .7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.step-fade-enter-active,.step-fade-leave-active { transition: all .25s ease; }
.step-fade-enter-from { opacity: 0; transform: translateX(-10px); }
.step-fade-leave-to { opacity: 0; transform: translateX(10px); }

/* بررسی نهایی */
.review-block {
  background: var(--nm-bg-subtle); border: 1px solid var(--nm-line-soft);
  border-radius: 14px; padding: 18px 20px; margin-bottom: 16px;
}
.review-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; flex-wrap: wrap; gap: 10px; }
.review-header h4 { font-size: .95rem; margin: 0; color: var(--nm-text); }
.review-header button { background: none; border: none; color: var(--nm-gold-light); font-size: .82rem; cursor: pointer; font-family: inherit; padding: 4px 8px; }
.review-header button:hover { text-decoration: underline; }
.review-content p { margin: 0 0 6px; font-size: .88rem; color: var(--nm-text-dim); line-height: 1.7; }
.review-content p:last-child { margin-bottom: 0; }
.review-content p strong { color: var(--nm-text); font-size: .95rem; }
.review-items { display: flex; flex-direction: column; gap: 10px; }
.review-item { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.review-item img { width: 48px; height: 48px; border-radius: 10px; object-fit: cover; background: var(--nm-bg-hover); flex-shrink: 0; }
.review-item-info { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 120px; }
.review-item-name { font-size: .86rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.review-item-qty { font-size: .76rem; color: var(--nm-text-dim); }
.review-item-price { font-size: .85rem; font-weight: 600; color: var(--nm-gold-light); white-space: nowrap; }

/* خلاصه سفارش */
.order-summary { padding: 24px; position: sticky; top: 110px; }
.order-summary h3 { font-size: 1rem; margin: 0 0 18px; }
.summary-items { display: flex; flex-direction: column; gap: 14px; margin-bottom: 18px; max-height: 280px; overflow-y: auto; }
.summary-item { display: flex; align-items: center; gap: 12px; }
.item-thumb { position: relative; width: 50px; height: 50px; flex-shrink: 0; }
.item-thumb img { width: 100%; height: 100%; border-radius: 10px; object-fit: cover; background: var(--nm-bg-hover); }
.item-qty {
  position: absolute; top: -6px; left: -6px; width: 20px; height: 20px;
  border-radius: 50%; background: var(--nm-gold); color: var(--nm-text-on-gold);
  font-size: .7rem; font-weight: 700; display: flex; align-items: center; justify-content: center;
}
.item-details { flex: 1; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.item-name { font-size: .84rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item-price { font-size: .82rem; color: var(--nm-gold-light); font-weight: 600; }
.summary-divider { height: 1px; background: var(--nm-line); margin: 16px 0; }
.summary-rows { display: flex; flex-direction: column; gap: 12px; }
.summary-row { display: flex; justify-content: space-between; font-size: .88rem; color: var(--nm-text-dim); flex-wrap: wrap; gap: 5px; }
.summary-row .free { color: var(--nm-success); font-weight: 600; }
.summary-row .postpaid { color: var(--nm-gold-light); font-weight: 600; }
.summary-row.total { font-size: 1.05rem; font-weight: 700; color: var(--nm-gold-light); }
.summary-row.discount .discount-value { color: var(--nm-success); font-weight: 600; }
.free-shipping-hint-sidebar {
  font-size: .76rem; color: var(--nm-text-dim); background: var(--nm-bg-subtle);
  border-radius: 8px; padding: 8px 10px; line-height: 1.6;
}

@media (max-width: 900px) {
  .checkout-layout { grid-template-columns: 1fr; }
  .order-summary { position: static; margin-top: 24px; }
}

@media (max-width: 768px) {
  .checkout-page { padding: 100px 15px 60px; }
  .form-section { padding: 20px 15px; }
  .form-grid { grid-template-columns: 1fr; }
  .order-success { padding: 30px 20px; }
  .step-title { font-size: .75rem; }
  .step-line { display: none; }
  .steps-bar { gap: 15px; padding: 20px 10px; }
  .step { min-width: 60px; }
  .step-icon { width: 36px; height: 36px; font-size: 1rem; }
  .method-card, .payment-card { flex-wrap: wrap; padding: 14px; }
  .method-info, .payment-info { width: 100%; }
  .method-price { width: 100%; text-align: left; margin-top: 5px; }
  .next-btn, .submit-btn { width: 100%; justify-content: center; margin-top: 10px; }
  .back-btn { width: 100%; justify-content: center; }
  .form-actions { flex-direction: column-reverse; }
}

/* ---- FIX: بج پس‌کرایه در موبایل نباید کشیده شود ---- */
@media (max-width: 768px) {
  .method-price.postpaid {
    width: auto !important;
    flex: 0 0 auto !important;
    align-self: flex-start !important;
    margin-top: 8px;
  }
  
  .method-card {
    flex-wrap: wrap;
    gap: 10px 12px;
  }
  
  .method-info {
    flex: 1 1 calc(100% - 130px);
    min-width: 0;
  }
}

</style>