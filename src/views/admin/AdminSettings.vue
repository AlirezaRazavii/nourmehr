<script setup>
import { ref, onMounted } from 'vue'
import { adminApi } from '../../services/adminApi'

const loading = ref(true)
const saving = ref(false)
const settings = ref({
  siteName: '',
  siteTagline: '',
  currency: 'تومان',
  currencySymbol: 'ت',
  enableRegistration: true,
  enableGoogleLogin: false,
  enableSmsLogin: false,
  adminOrderSmsEnabled: true,
  adminNotifyPhones: [],
  adminSmsTemplate: '',
  paymentMethods: [],
  shippingOptions: [],
  contactPhone: '',
  contactEmail: '',
  address: '',
  contactHours: '',
  mapUrl: '',
  socialMedia: { instagram: '', telegram: '', whatsapp: '' },
  seo: { title: '', description: '' },
  creditFee: { enabled: false, percent: 14 },
})

const ensureNested = (data) => ({
  ...settings.value,
  ...data,
  socialMedia: {
    instagram: '',
    telegram: '',
    whatsapp: '',
    ...(data?.socialMedia || {})
  },
  seo: {
    title: '',
    description: '',
    ...(data?.seo || {})
  },
  paymentMethods: data?.paymentMethods || [],
  shippingMethods: data?.shippingMethods || [],
  shippingOptions: data?.shippingOptions || []
})

const fetchSettings = async () => {
  loading.value = true
  try {
    const res = await adminApi.getSettings()
    if (res.success && res.data) {
      settings.value = {
        ...settings.value,
        ...res.data,
        socialMedia: {
          instagram: '',
          telegram: '',
          whatsapp: '',
          ...(res.data.socialMedia || {})
        },
        seo: {
          title: '',
          description: '',
          ...(res.data.seo || {})
        },
        paymentMethods: res.data.paymentMethods || [],
        shippingMethods: res.data.shippingMethods || [],
        shippingOptions: (res.data.shippingOptions || []).map(o => ({ ...o, postPaid: o.postPaid !== false })),
        adminOrderSmsEnabled: res.data.adminOrderSmsEnabled !== false,
        adminNotifyPhones: Array.isArray(res.data.adminNotifyPhones) ? res.data.adminNotifyPhones : [],
        adminSmsTemplate: res.data.adminSmsTemplate || '',
        creditFee: {
          enabled: res.data.creditFee?.enabled === true,
          percent: Number(res.data.creditFee?.percent) || 14
        }
      }
    }
  } catch (err) {
    console.error('[Settings] fetch error:', err)
  } finally {
    loading.value = false
  }
}

onMounted(fetchSettings)

const saveSettings = async () => {
  saving.value = true
  try {
    const payload = {
      ...settings.value,
      shippingOptions: (settings.value.shippingOptions || []).map(o => ({
        ...o,
        cost: o.postPaid ? 0 : (Number(o.cost) || 0)
      })),
      // ⭐ فقط شماره‌های موبایل معتبر ذخیره شوند (ارقام فارسی/عربی خودکار به لاتین تبدیل می‌شوند)
      adminNotifyPhones: (settings.value.adminNotifyPhones || [])
        .map(p => String(p).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .map(p => p.replace(/\D/g, ''))
        .filter(p => /^09\d{9}$/.test(p)),
      // ⭐ درصد کارمزد باید عدد معتبر بین ۱ تا ۹۹ باشد (سرور هم مستقل چک می‌کند)
      creditFee: {
        enabled: settings.value.creditFee?.enabled === true,
        percent: (() => {
          const p = Number(settings.value.creditFee?.percent)
          return Number.isFinite(p) && p > 0 && p < 100 ? p : 14
        })()
      }
    }
    const res = await adminApi.updateSettings(payload)
    if (res.success) {
      alert('تنظیمات با موفقیت ذخیره شد!')
    } else {
      throw new Error(res.message || 'خطا در ذخیره')
    }
  } catch (err) {
    alert('خطا: ' + (err.response?.data?.message || err.message || 'ذخیره ناموفق بود'))
  } finally {
    saving.value = false
  }
}

const addTag = (field) => {
  const value = prompt(field === 'paymentMethods' ? 'نام روش پرداخت جدید:' : 'نام روش ارسال جدید:')
  if (value && value.trim()) {
    if (!settings.value[field]) settings.value[field] = []
    settings.value[field].push(value.trim())
  }
}

const removeTag = (field, idx) => {
  settings.value[field].splice(idx, 1)
}

const addShippingOption = () => {
  if (!settings.value.shippingOptions) settings.value.shippingOptions = []
  settings.value.shippingOptions.push({
    id: 'shipping_' + Date.now(),
    title: '',
    description: '',
    postPaid: true,
    cost: 0,
    icon: '📦',
    isActive: true,
    minOrder: 0
  })
}

const removeShippingOption = (idx) => {
  settings.value.shippingOptions.splice(idx, 1)
}


// ⭐ شماره‌های ادمین برای پیامک اطلاع‌رسانی سفارش
const addAdminPhone = () => {
  if (!Array.isArray(settings.value.adminNotifyPhones)) settings.value.adminNotifyPhones = []
  settings.value.adminNotifyPhones.push('')
}

const removeAdminPhone = (idx) => {
  settings.value.adminNotifyPhones.splice(idx, 1)
}

</script>

<template>
  <div class="admin-settings">
    <div class="page-header">
      <div>
        <h1 class="page-title">تنظیمات سایت</h1>
        <p class="page-subtitle">مدیریت تنظیمات general سایت</p>
      </div>
      <button class="submit-btn" :disabled="saving" @click="saveSettings">
        <span v-if="saving" class="loading-spinner"></span>
        <span v-else>ذخیره تغییرات</span>
      </button>
    </div>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <span>در حال بارگذاری...</span>
    </div>

    <div v-else class="settings-content">
      <div class="settings-section glass-card">
        <h3 class="section-title">اطلاعات اصلی</h3>
        <div class="settings-grid">
          <div class="form-group">
            <label class="form-label">نام سایت</label>
            <input v-model="settings.siteName" type="text" class="form-input" />
          </div>
          <div class="form-group">
            <label class="form-label">شعار سایت</label>
            <input v-model="settings.siteTagline" type="text" class="form-input" />
          </div>
          <div class="form-group">
            <label class="form-label">واحد پول</label>
            <input v-model="settings.currency" type="text" class="form-input" />
          </div>
          <div class="form-group">
            <label class="form-label">نماد واحد پول</label>
            <input v-model="settings.currencySymbol" type="text" class="form-input" />
          </div>
        </div>
      </div>

      <div class="settings-section glass-card">
        <h3 class="section-title">تنظیمات کاربران</h3>
        <div class="toggle-group">
          <div class="toggle-item">
            <div class="toggle-info">
              <span class="toggle-label">ثبت‌نام کاربران</span>
              <span class="toggle-desc">امکان ثبت‌نام جدید کاربران در سایت</span>
            </div>
            <label class="toggle-switch">
              <input v-model="settings.enableRegistration" type="checkbox" />
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="toggle-item">
            <div class="toggle-info">
              <span class="toggle-label">ورود با گوگل</span>
              <span class="toggle-desc">فعال کردن ورود با حساب گوگل</span>
            </div>
            <label class="toggle-switch">
              <input v-model="settings.enableGoogleLogin" type="checkbox" />
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="toggle-item">
            <div class="toggle-info">
              <span class="toggle-label">ورود با پیامک</span>
              <span class="toggle-desc">فعال کردن ورود با شماره موبایل</span>
            </div>
            <label class="toggle-switch">
              <input v-model="settings.enableSmsLogin" type="checkbox" />
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
      </div>

      <div class="settings-section glass-card">
        <h3 class="section-title">روش‌های پرداخت</h3>
        <div class="tags-group">
          <span v-for="(method, idx) in settings.paymentMethods" :key="idx" class="tag" @click="removeTag('paymentMethods', idx)" title="برای حذف کلیک کنید">{{ method }} ×</span>
          <button class="add-tag-btn" @click="addTag('paymentMethods')">+ افزودن</button>
        </div>
      </div>

      <!-- ⭐ کارمزد درگاه اعتباری (ترب‌پی / اسنپ‌پی / دیجی‌پی) -->
      <div class="settings-section glass-card">
        <h3 class="section-title">کارمزد درگاه اقساطی</h3>
        <div class="toggle-group">
          <div class="toggle-item">
            <div class="toggle-info">
              <span class="toggle-label">اجازه خرید اقساطی با پرداخت کارمزد</span>
              <span class="toggle-desc">اگر تخفیف یک قلم از حد مجاز گذشته باشد، مشتری می‌تواند با پذیرفتن کارمزد، همان قلم را اقساطی بخرد. کارمزد فقط به مبلغ همان قلم اضافه می‌شود.</span>
            </div>
            <label class="toggle-switch">
              <input v-model="settings.creditFee.enabled" type="checkbox" />
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
        <div class="settings-grid" style="margin-top: 16px;">
          <div class="form-group">
            <label class="form-label">درصد کارمزد درگاه</label>
            <input v-model.number="settings.creditFee.percent" type="number" min="1" max="99" step="0.5" class="form-input" placeholder="14" dir="ltr" />
          </div>
        </div>
        <p class="credit-fee-note">
          مبلغ طوری محاسبه می‌شود که پس از کسر کارمزدِ درگاه، دقیقاً قیمت تخفیف‌خوردهٔ محصول به فروشگاه برسد.
          مشتری باید در صفحهٔ پرداخت تیک «کارمزد را می‌پذیرم» را بزند؛ در غیر این صورت فقط پرداخت آنلاین فعال می‌ماند.
        </p>
      </div>

      <!-- مدیریت روش‌های ارسال پویا -->
      <div class="settings-section glass-card">
        <div class="section-header-flex">
          <div>
            <h3 class="section-title" style="margin-bottom: 4px;">روش‌های ارسال</h3>
            <p class="section-desc">عنوان و نحوه پرداخت کرایه هر روش ارسال را مدیریت کنید</p>
          </div>
          <button class="add-shipping-btn" @click="addShippingOption">+ افزودن روش ارسال جدید</button>
        </div>

        <div v-if="!settings.shippingOptions || settings.shippingOptions.length === 0" class="empty-shipping">
          <span>هیچ روش ارسالی تعریف نشده است. جهت ایجاد اولین روش روی دکمه افزودن کلیک کنید.</span>
        </div>

        <div class="shipping-list">
          <div v-for="(option, idx) in settings.shippingOptions" :key="option.id || idx" class="shipping-card-item">
            <div class="shipping-card-header">
              <div class="shipping-icon-picker">
                <input v-model="option.icon" type="text" class="icon-input" title="آیکون یا ایموجی روش ارسال" placeholder="🚀" />
              </div>
              <div class="shipping-title-group">
                <input v-model="option.title" type="text" class="form-input title-input" placeholder="عنوان روش ارسال (مثلاً ارسال پیشتاز)" />
              </div>
              <div class="shipping-actions">
                <label class="toggle-switch" title="فعال / غیرفعال">
                  <input v-model="option.isActive" type="checkbox" />
                  <span class="toggle-slider"></span>
                </label>
                <button class="delete-shipping-btn" @click="removeShippingOption(idx)" title="حذف این روش ارسال">✕</button>
              </div>
            </div>

            <div class="shipping-card-body">
              <!-- پس کرایه: هزینه ارسال با گیرنده -->
              <div class="postpaid-row" :class="{ active: option.postPaid }">
                <div class="toggle-info">
                  <span class="toggle-label">پس کرایه</span>
                  <span class="toggle-desc">هزینه ارسال هنگام تحویل کالا توسط مشتری پرداخت می‌شود و به مبلغ سفارش اضافه نمی‌شود</span>
                </div>
                <label class="toggle-switch">
                  <input v-model="option.postPaid" type="checkbox" />
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <!-- فقط وقتی پس کرایه خاموش باشد، فیلد قیمت نمایش داده می‌شود -->
              <div v-if="!option.postPaid" class="form-group">
                <label class="form-label">هزینه ارسال (تومان)</label>
                <input v-model.number="option.cost" type="number" min="0" step="1000" class="form-input" placeholder="مثلاً 150000" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="settings-section glass-card">
        <h3 class="section-title">تماس با ما</h3>
        <div class="settings-grid">
          <div class="form-group">
            <label class="form-label">شماره تماس</label>
            <input v-model="settings.contactPhone" type="text" class="form-input" />
          </div>
          <div class="form-group">
            <label class="form-label">ایمیل</label>
            <input v-model="settings.contactEmail" type="email" class="form-input" />
          </div>
          <div class="form-group full">
            <label class="form-label">آدرس</label>
            <input v-model="settings.address" type="text" class="form-input" />
          </div>
          <div class="form-group full">
            <label class="form-label">ساعات کاری</label>
            <input v-model="settings.contactHours" type="text" class="form-input" placeholder="مثلاً شنبه تا پنج‌شنبه: ۹ تا ۱۸" />
          </div>
          <div class="form-group full">
            <label class="form-label">لینک نقشه / موقعیت مکانی</label>
            <input v-model="settings.mapUrl" type="text" class="form-input" placeholder="لینک گوگل‌مپ موقعیت فروشگاه (https://maps.app.goo.gl/... یا https://maps.google.com/...)" />
          </div>
        </div>
      </div>

      <!-- ⭐ پیامک اطلاع‌رسانی سفارش برای ادمین‌ها -->
      <div class="settings-section glass-card">
        <h3 class="section-title">پیامک اطلاع‌رسانی سفارش</h3>
        <div class="toggle-group">
          <div class="toggle-item">
            <div class="toggle-info">
              <span class="toggle-label">فعال‌سازی پیامک سفارش</span>
              <span class="toggle-desc">وقتی سفارشی پرداخت و تایید می‌شود، برای شماره‌های زیر پیامک اطلاع‌رسانی ارسال شود</span>
            </div>
            <label class="toggle-switch">
              <input v-model="settings.adminOrderSmsEnabled" type="checkbox" />
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
        <div class="settings-grid" style="margin-top: 16px;">
          <div class="form-group full">
            <label class="form-label">نام الگو در کاوه‌نگار</label>
            <input v-model="settings.adminSmsTemplate" type="text" class="form-input" placeholder="مثلاً order-notify" dir="ltr" />
          </div>
        </div>

        <div class="admin-phones-list">
          <div v-for="(phone, idx) in settings.adminNotifyPhones" :key="idx" class="admin-phone-row">
            <div class="form-group" style="flex: 1;">
              <label class="form-label">شماره ادمین {{ idx + 1 }}</label>
              <input v-model="settings.adminNotifyPhones[idx]" type="tel" class="form-input" placeholder="09123456789" dir="ltr" />
            </div>
            <button class="delete-shipping-btn" type="button" @click="removeAdminPhone(idx)" title="حذف این شماره">✕</button>
          </div>
          <button class="add-shipping-btn" type="button" @click="addAdminPhone">+ افزودن شماره ادمین</button>
        </div>
      </div>


      <div class="settings-section glass-card">
        <h3 class="section-title">شبکه‌های اجتماعی</h3>
        <div class="settings-grid">
          <div class="form-group">
            <label class="form-label">اینستاگرام</label>
            <input v-model="settings.socialMedia.instagram" type="text" class="form-input" placeholder="https://instagram.com/..." />
          </div>
          <div class="form-group">
            <label class="form-label">تلگرام</label>
            <input v-model="settings.socialMedia.telegram" type="text" class="form-input" placeholder="https://t.me/..." />
          </div>
          <div class="form-group">
            <label class="form-label">واتساپ</label>
            <input v-model="settings.socialMedia.whatsapp" type="text" class="form-input" placeholder="https://wa.me/..." />
          </div>
        </div>
      </div>

      <div class="settings-section glass-card">
        <h3 class="section-title">SEO</h3>
        <div class="settings-grid">
          <div class="form-group full">
            <label class="form-label">عنوان سایت</label>
            <input v-model="settings.seo.title" type="text" class="form-input" />
          </div>
          <div class="form-group full">
            <label class="form-label">توضیحات متا</label>
            <textarea v-model="settings.seo.description" class="form-input form-textarea" rows="3"></textarea>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-settings {
  display: flex;
  flex-direction: column;
  gap: 24px;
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

.submit-btn {
  padding: 10px 24px;
  border-radius: 10px;
  border: none;
  background: linear-gradient(135deg, #c5a059, #8f7032);
  color: #000;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  font-family: inherit;
}

.submit-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 4px 15px rgba(197,160,89,0.5);
}

.submit-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.loading-spinner {
  width: 18px;
  height: 18px;
  border: 2px solid rgba(0,0,0,0.2);
  border-top-color: #000;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  display: inline-block;
  vertical-align: middle;
  margin-left: 6px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.settings-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.settings-section {
  padding: 24px;
  border-radius: 16px;
  background: rgba(5,8,20,0.9);
  border: 1px solid rgba(255,255,255,0.06);
}

.section-title {
  font-size: 1rem;
  font-weight: 600;
  margin: 0 0 16px;
  color: #facc6b;
}

.settings-grid {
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
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  color: #fff;
  font-size: 0.9rem;
  font-family: inherit;
  outline: none;
  transition: border-color 0.2s ease;
}

.form-input:focus {
  border-color: rgba(197,160,89,0.5);
}

.form-input::placeholder {
  color: rgba(255,255,255,0.3);
}

.form-textarea {
  resize: vertical;
  min-height: 80px;
}

.toggle-group {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.toggle-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid rgba(255,255,255,0.04);
}

.toggle-item:last-child {
  border-bottom: none;
}

.toggle-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.toggle-label {
  font-size: 0.95rem;
  font-weight: 500;
}

.toggle-desc {
  font-size: 0.8rem;
  opacity: 0.5;
}

.toggle-switch {
  position: relative;
  width: 48px;
  height: 26px;
  flex-shrink: 0;
}

.toggle-switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.toggle-slider {
  position: absolute;
  inset: 0;
  background: rgba(255,255,255,0.1);
  border-radius: 999px;
  transition: all 0.3s ease;
  cursor: pointer;
}

.toggle-slider::before {
  content: '';
  position: absolute;
  width: 20px;
  height: 20px;
  left: 3px;
  bottom: 3px;
  background: #fff;
  border-radius: 50%;
  transition: all 0.3s ease;
}

.toggle-switch input:checked + .toggle-slider {
  background: #c5a059;
}

.toggle-switch input:checked + .toggle-slider::before {
  transform: translateX(22px);
  background: #000;
}

.tags-group {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.tag {
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(197,160,89,0.1);
  border: 1px solid rgba(197,160,89,0.3);
  color: #facc6b;
  font-size: 0.85rem;
  cursor: pointer;
  transition: all 0.2s ease;
}

.tag:hover {
  background: rgba(239,68,68,0.15);
  border-color: rgba(239,68,68,0.4);
  color: #f87171;
}

.add-tag-btn {
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px dashed rgba(255,255,255,0.2);
  background: transparent;
  color: rgba(255,255,255,0.5);
  font-size: 0.85rem;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.add-tag-btn:hover {
  border-color: rgba(197,160,89,0.5);
  color: #facc6b;
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 60px 0;
  color: rgba(255,255,255,0.5);
}

.spinner {
  width: 36px;
  height: 36px;
  border: 3px solid rgba(197,160,89,0.2);
  border-top-color: #c5a059;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* استایل‌های مدیریت روش‌های ارسال پویا */
.section-header-flex {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
  flex-wrap: wrap;
  gap: 12px;
}

.section-desc {
  font-size: 0.82rem;
  opacity: 0.5;
  margin: 0;
}

/* ⭐ کارمزد درگاه اقساطی */
.credit-fee-note {
  margin: 14px 0 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(197,160,89,0.08);
  border: 1px solid rgba(197,160,89,0.25);
  font-size: 0.8rem;
  line-height: 1.9;
  color: rgba(255,255,255,0.6);
}

.add-shipping-btn {
  padding: 8px 16px;
  border-radius: 10px;
  border: 1px dashed rgba(197,160,89,0.5);
  background: rgba(197,160,89,0.08);
  color: #facc6b;
  font-size: 0.85rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.add-shipping-btn:hover {
  background: rgba(197,160,89,0.2);
  border-color: #c5a059;
}


/* ⭐ شماره‌های ادمین برای پیامک اطلاع‌رسانی سفارش */
.admin-phones-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 16px;
}

.admin-phone-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.admin-phone-row .delete-shipping-btn {
  flex-shrink: 0;
  margin-bottom: 4px;
}

.empty-shipping {
  padding: 24px;
  text-align: center;
  border: 1px dashed rgba(255,255,255,0.1);
  border-radius: 12px;
  color: rgba(255,255,255,0.4);
  font-size: 0.88rem;
}

.shipping-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.shipping-card-item {
  background: rgba(255,255,255,0.03);
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 14px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  transition: border-color 0.2s ease;
}

.shipping-card-item:hover {
  border-color: rgba(197,160,89,0.3);
}

.shipping-card-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.shipping-icon-picker {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
}

.icon-input {
  width: 42px;
  height: 42px;
  text-align: center;
  font-size: 1.2rem;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 10px;
  color: #fff;
  outline: none;
}

.icon-input:focus {
  border-color: #c5a059;
}

.shipping-title-group {
  flex: 1;
}

.title-input {
  width: 100%;
  font-weight: 600;
}

.shipping-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.delete-shipping-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid rgba(239,68,68,0.3);
  background: rgba(239,68,68,0.1);
  color: #f87171;
  font-size: 0.9rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.delete-shipping-btn:hover {
  background: rgba(239,68,68,0.25);
  color: #fff;
}

.shipping-card-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* ردیف پس کرایه */
.postpaid-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(255,255,255,0.03);
  border: 1px solid rgba(255,255,255,0.08);
  transition: background 0.2s ease, border-color 0.2s ease;
}
.postpaid-row.active {
  background: rgba(197,160,89,0.12);
  border-color: rgba(197,160,89,0.4);
}

@media (max-width: 640px) {
  .shipping-card-body {
    grid-template-columns: 1fr;
  }
}
</style>
