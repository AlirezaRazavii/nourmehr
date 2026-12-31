<script setup>
import { ref, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { useAuth } from '../stores/auth'
import Toast from '../components/Toast.vue'
import logoImg from '../assests/logo/Nourmehr-gold.webp'
import { sanitizeRedirect } from '../utils/safeRedirect'


const { t, locale } = useI18n()
const router = useRouter()
const authStore = useAuth()
const { isLoading } = storeToRefs(authStore)
const { requestSmsCode, verifySmsCode } = authStore

const toast = ref({ show: false, message: '', type: 'success' })
const showToast = (message, type = 'success') => {
  toast.value = { show: true, message, type }
  setTimeout(() => { toast.value.show = false }, 3000)
}

const step = ref('phone') // phone | code
const phone = ref('')
const code = ref('')
const resendCountdown = ref(0)
let countdownTimer = null

/* ---------- پاک‌سازی کد تایید (رفع باگ پیست) ---------- */
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'

const sanitizeCode = (raw) => {
  if (!raw) return ''
  return String(raw)
    // تبدیل ارقام فارسی/عربی به انگلیسی
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    // حذف هر کاراکتر غیررقمی (کاراکترهای نامرئی، فاصله، علامت RTL و...)
    .replace(/\D/g, '')
    .slice(0, 6)
}

// هر مقداری که وارد شود (تایپ، پیست یا autofill) خودکار پاک‌سازی می‌شود
watch(code, (val) => {
  const cleaned = sanitizeCode(val)
  if (cleaned !== val) code.value = cleaned
})

/* ---------- پاک‌سازی شماره موبایل (ارقام فارسی + فرمت بین‌المللی) ---------- */
const sanitizePhone = (raw) => {
  if (!raw) return ''
  let cleaned = String(raw)
    // تبدیل ارقام فارسی/عربی به انگلیسی
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    // فقط ارقام بمانند (+ ، فاصله، خط تیره و کاراکترهای نامرئی حذف می‌شوند)
    .replace(/\D/g, '')

  // فرمت بین‌المللی: +989123456789 یا 00989123456789 → 09123456789
  if (cleaned.startsWith('0098')) cleaned = '0' + cleaned.slice(4)
  else if (cleaned.startsWith('98') && cleaned.length >= 12) cleaned = '0' + cleaned.slice(2)

  return cleaned.slice(0, 11)
}

// هر مقداری که وارد شود (تایپ یا پیست) خودکار پاک‌سازی می‌شود
watch(phone, (val) => {
  const cleaned = sanitizePhone(val)
  if (cleaned !== val) phone.value = cleaned
})

const startCountdown = (seconds = 120) => {
  resendCountdown.value = seconds
  clearInterval(countdownTimer)
  countdownTimer = setInterval(() => {
    resendCountdown.value--
    if (resendCountdown.value <= 0) clearInterval(countdownTimer)
  }, 1000)
}

const validatePhone = (value) => /^09\d{9}$/.test(value)

const redirectAfterLogin = (result) => {
  // fallback خالی می‌دهیم تا بتوانیم «مقصدی وجود ندارد» را از «/» تشخیص دهیم
  const redirect = sanitizeRedirect(router.currentRoute.value.query.redirect, '')

  if (result.needsProfile) {
    router.push({
      name: 'CompleteProfile',
      params: { lang: locale.value },
      // مقصد را حفظ می‌کنیم تا بعد از تکمیل پروفایل گم نشود
      query: redirect ? { redirect } : {},
    })
    return
  }

  if (redirect) {
    window.location.href = redirect
    return
  }

  if (result.user?.role === 'admin') {
    window.location.href = '/admin/dashboard'
  } else {
    router.push({ name: 'UserDashboard', params: { lang: locale.value } })
  }
}

// بازگشت از ورود با گوگل: سرور توکن را در کوکی HttpOnly گذاشته و به /login?google=1 ریدایرکت کرده است
onMounted(async () => {
  if (authStore.isAuthenticated) return
  const user = await authStore.fetchProfile()
  if (user) redirectAfterLogin({ needsProfile: !user.isProfileComplete, user })
})


const handleSendCode = async () => {
  if (!validatePhone(phone.value)) {
    showToast(t('login_err_phone_invalid') || 'شماره موبایل معتبر نیست', 'warning')
    return
  }
  const result = await requestSmsCode(phone.value)

  if (!result.success) {
    if (result.remaining && result.remaining > 0) {
      step.value = 'code'
      startCountdown(result.remaining)
      showToast(result.error, 'warning')
      return
    }
    showToast(result.error || 'خطا در ارسال کد', 'error')
    return
  }

  step.value = 'code'
  startCountdown(result.remaining || 120)
  showToast(result.message || 'کد تایید ارسال شد', 'success')
}
const handleVerify = async () => {
  if (!/^\d{6}$/.test(code.value)) {
    showToast(t('login_err_code_invalid') || 'کد تایید باید ۶ رقم باشد', 'warning')
    return
  }
  const result = await verifySmsCode(phone.value, code.value)
  if (!result.success) {
    showToast(result.error || 'کد نامعتبر است', 'error')
    return
  }
  redirectAfterLogin(result)
}

/* ---------- پر کردن خودکار کد از پیامک ---------- */
// اندروید (کروم): با Web OTP API کد مستقیم از پیامک خوانده می‌شود
// iOS: با autocomplete="one-time-code" کد به‌صورت پیشنهاد بالای کیبورد می‌آید
const setupSmsAutoFill = () => {
  if (!('OTPCredential' in window) || !navigator.credentials?.get) return

  try {
    const ac = new AbortController()
    window.addEventListener('pagehide', () => ac.abort(), { once: true })

    navigator.credentials.get({
      otp: { format: 'text' },
      signal: ac.signal,
    }).then((otp) => {
      if (otp?.code) {
        code.value = sanitizeCode(otp.code)
        handleVerify() // تایید خودکار بعد از پر شدن کد
      }
    }).catch(() => { /* cancel یا عدم پشتیبانی — بی‌اهمیت */ })
  } catch (e) { /* مرورگر پشتیبانی نمی‌کند */ }
}

// هر وقت وارد مرحله «کد» شدیم، شنود پیامک شروع شود
watch(step, (val) => {
  if (val === 'code') setupSmsAutoFill()
})

const handleResend = async () => {
  if (resendCountdown.value > 0) return
  await handleSendCode()
}

const changeNumber = () => {
  step.value = 'phone'
  code.value = ''
  clearInterval(countdownTimer)
  resendCountdown.value = 0
}
</script>

<template>
  <section class="login-page">
    <div class="login-bg"></div>
    <div class="login-overlay"></div>

    <div class="login-container">
      <div class="form-card glass">
        <div class="login-logo-wrapper">
          <img :src="logoImg" alt="Nourmehr Logo" class="login-logo" />
        </div>

        <!-- مرحله ۱: وارد کردن شماره -->
        <div v-if="step === 'phone'" class="form-step">
          <div class="form-header">
            <h2>{{ $t('login_title') || 'ورود / ثبت‌نام' }}</h2>
            <p>{{ $t('login_phone_subtitle') || 'شماره موبایل خود را وارد کنید' }}</p>
          </div>

          <form @submit.prevent="handleSendCode" class="auth-form">
            <div class="form-group">
              <label for="phone">{{ $t('login_label_phone') || 'شماره موبایل' }}</label>
              <div class="input-wrapper">
                <svg viewBox="0 0 24 24" class="input-icon">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" fill="none" stroke="currentColor" stroke-width="2"/>
                </svg>
                <input
                  id="phone"
                  v-model="phone"
                  type="tel"
                  inputmode="numeric"
                  autocomplete="tel"
                  name="phone"
                  enterkeyhint="next"
                  placeholder="09123456789"
                  autofocus
                />
              </div>
            </div>

            <button type="submit" class="submit-btn" :disabled="isLoading">
              <span v-if="isLoading" class="loading-spinner"></span>
              <span v-else>{{ $t('login_send_code') || 'دریافت کد تایید' }}</span>
            </button>
          </form>
        </div>

        <!-- مرحله ۲: وارد کردن کد -->
        <div v-else class="form-step">
          <div class="form-header">
            <h2>{{ $t('login_code_title') || 'کد تایید' }}</h2>
            <p>{{ $t('login_code_subtitle') || 'کد ارسال‌شده به شماره زیر را وارد کنید' }}</p>
            <span class="phone-display">{{ phone }}</span>
          </div>

          <form @submit.prevent="handleVerify" class="auth-form">
            <div class="form-group">
              <label for="code">{{ $t('login_label_sms_code') || 'کد تایید' }}</label>
              <div class="input-wrapper">
                <svg viewBox="0 0 24 24" class="input-icon">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" fill="none" stroke="currentColor" stroke-width="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" fill="none" stroke="currentColor" stroke-width="2"/>
                </svg>
                <input
                  id="code"
                  v-model="code"
                  type="text"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  name="otp"
                  enterkeyhint="done"
                  placeholder="------"
                  class="code-input"
                  autofocus
                />
              </div>
            </div>

            <button type="submit" class="submit-btn" :disabled="isLoading">
              <span v-if="isLoading" class="loading-spinner"></span>
              <span v-else>{{ $t('login_verify_btn') || 'تایید و ورود' }}</span>
            </button>

            <div class="code-actions">
              <button type="button" class="text-btn" @click="changeNumber">
                {{ $t('login_change_number') || 'تغییر شماره' }}
              </button>
              <button
                type="button"
                class="text-btn"
                :disabled="resendCountdown > 0"
                @click="handleResend"
              >
                <span v-if="resendCountdown > 0">
                  {{ $t('login_resend_in') || 'ارسال مجدد تا' }} {{ resendCountdown }}
                </span>
                <span v-else>{{ $t('login_resend') || 'ارسال مجدد کد' }}</span>
              </button>
            </div>
          </form>
        </div>

        <router-link :to="{ name: 'Home', params: { lang: locale } }" class="back-home">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M19 12H5M12 19l-7-7 7-7" fill="none" stroke="currentColor" stroke-width="2"/>
          </svg>
          <span>{{ $t('login_back_home') || 'بازگشت به خانه' }}</span>
        </router-link>
      </div>
    </div>

    <Teleport to="body">
      <Toast :show="toast.show" :message="toast.message" :type="toast.type" @close="toast.show = false" />
    </Teleport>
  </section>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--nm-bg);
  color: var(--nm-text);
  position: relative;
  overflow: hidden;
  padding: 20px;
}
.login-bg {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at top right, color-mix(in srgb, var(--nm-gold) 15%, transparent), transparent 50%),
    radial-gradient(circle at bottom left, color-mix(in srgb, var(--nm-blue) 10%, transparent), transparent 50%);
}
.login-overlay { position: absolute; inset: 0; opacity: 0.03; }
.login-container {
  position: relative;
  width: 100%;
  max-width: 440px;
}
.form-card {
  background: var(--nm-bg-card);
  border: 1px solid var(--nm-line-gold-soft);
  border-radius: 24px;
  padding: 40px 32px;
  box-shadow: var(--nm-shadow);
  -webkit-backdrop-filter: blur(14px);
  backdrop-filter: blur(14px);
}
.login-logo-wrapper {
  display: flex;
  justify-content: center;
  margin-bottom: 24px;
}
.login-logo {
  width: 130px;
  height: auto;
  object-fit: contain;
}
.form-header { margin-bottom: 24px; text-align: center; }
.form-header h2 { font-size: 1.4rem; margin: 0 0 8px; }
.form-header p { font-size: 0.9rem; opacity: 0.7; margin: 0; }
.phone-display { display: inline-block; margin-top: 8px; color: var(--nm-gold-light); font-weight: 600; direction: ltr; }
.auth-form { display: flex; flex-direction: column; gap: 20px; }
.form-group { display: flex; flex-direction: column; gap: 8px; }
.form-group label { font-size: 0.85rem; font-weight: 500; }
.input-wrapper { position: relative; display: flex; align-items: center; }
.input-icon { position: absolute; right: 14px; width: 18px; height: 18px; color: var(--nm-text-faint); pointer-events: none; }
.input-wrapper input {
  width: 100%; padding: 14px 44px; border-radius: 12px;
  border: 1px solid var(--nm-line);
  background: var(--nm-bg-input-solid); color: var(--nm-text);
  font-size: 0.95rem; font-family: inherit; outline: none;
  transition: border-color 0.25s ease, box-shadow 0.25s ease;
  direction: ltr; text-align: center;
}
.input-wrapper input::placeholder { color: var(--nm-text-faint); }
.input-wrapper input:focus { border-color: color-mix(in srgb, var(--nm-gold) 60%, transparent); box-shadow: 0 0 0 3px var(--nm-gold-soft); }
.code-input { letter-spacing: 0.5em; font-size: 1.3rem; }
.submit-btn {
  width: 100%; padding: 16px; border-radius: 999px; border: none;
  background: var(--nm-gold-gradient);
  color: var(--nm-text-on-gold); font-size: 1rem; font-weight: 600; cursor: pointer;
  transition: transform 0.3s ease, box-shadow 0.3s ease;
  display: flex; align-items: center; justify-content: center;
}
.submit-btn:hover:not(:disabled) { transform: translateY(-3px); box-shadow: 0 8px 30px color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.submit-btn:disabled { opacity: 0.7; cursor: not-allowed; }
.loading-spinner {
  width: 20px; height: 20px; border: 2px solid color-mix(in srgb, var(--nm-text-on-gold) 20%, transparent);
  border-top-color: var(--nm-text-on-gold); border-radius: 50%;
  animation: spin 0.8s linear infinite; display: inline-block;
}
@keyframes spin { to { transform: rotate(360deg); } }
.code-actions { display: flex; justify-content: space-between; align-items: center; }
.text-btn { background: none; border: none; color: var(--nm-gold-light); font-size: 0.85rem; cursor: pointer; }
.text-btn:disabled { color: var(--nm-text-faint); cursor: not-allowed; }
.back-home {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  margin-top: 24px; color: var(--nm-text-dim); text-decoration: none; font-size: 0.85rem;
  transition: color 0.2s;
}
.back-home:hover { color: var(--nm-gold-light); }
@media (max-width: 480px) {
  .form-card { padding: 32px 20px; }
}
</style>
