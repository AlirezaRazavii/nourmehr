const mongoose = require('mongoose');

const shippingOptionSchema = new mongoose.Schema({
  id: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  postPaid: { type: Boolean, default: true },
  cost: { type: Number, default: 0, min: 0 },
  icon: { type: String, default: '📦' },
  isActive: { type: Boolean, default: true },
  minOrder: { type: Number, default: 0 }
}, { _id: false });

const settingSchema = new mongoose.Schema({
  siteName: { type: String, default: 'NOURMEHR' },
  siteTagline: { type: String, default: 'Luxury Persian Art' },
  currency: { type: String, default: 'تومان' },
  currencySymbol: { type: String, default: 'ت' },
  enableRegistration: { type: Boolean, default: true },
  enableGoogleLogin: { type: Boolean, default: true },
  enableSmsLogin: { type: Boolean, default: true },
  adminOrderSmsEnabled: { type: Boolean, default: true },
  adminNotifyPhones: { type: [String], default: [] },
    // نام الگوی کاوه‌نگار برای پیامک سفارش (مثل order-notify)
  adminSmsTemplate: { type: String, default: '' },
    paymentMethods: [String],

  // ⭐ کارمزد درگاه اعتباری برای اقلام با تخفیف بالا
  // enabled پیش‌فرض false → تا وقتی از پنل روشن نشود، رفتار سایت عوض نمی‌شود
  creditFee: {
    enabled: { type: Boolean, default: false },
    percent: { type: Number, default: 14, min: 0, max: 99 }
  },
  shippingMethods: [String],
  shippingOptions: {
    type: [shippingOptionSchema],
    default: [
      { id: 'bus', title: 'ارسال با اتوبوس', description: '', postPaid: true, cost: 0, icon: '🚌', isActive: true, minOrder: 0 },
      { id: 'post', title: 'ارسال با پست', description: '', postPaid: true, cost: 0, icon: '📮', isActive: true, minOrder: 0 }
    ]
  },
  contactPhone: String,
  contactEmail: String,
  address: String,
  contactHours: String,
  mapUrl: String,
  socialMedia: {
    instagram: String,
    telegram: String,
    whatsapp: String
  },
  seo: {
    title: String,
    description: String
  }
}, { timestamps: true });

module.exports = mongoose.model('Setting', settingSchema);