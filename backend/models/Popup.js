const mongoose = require('mongoose');

/**
 * پاپ‌آپ / اعلان شناور سایت.
 * محتوا دوزبانه است (مثل Hero و Campaign) و می‌تواند مستقل باشد یا به
 * کمپین، کد تخفیف، دسته‌بندی یا کالکشن متصل شود.
 */
const bilingual = () => ({
  fa: { type: String, trim: true, default: '' },
  en: { type: String, trim: true, default: '' },
});

const popupSchema = new mongoose.Schema(
  {
    title: bilingual(),
    subtitle: bilingual(),
    body: bilingual(),
    image: { type: String, trim: true, default: '' },
    buttonText: bilingual(),
    buttonLink: { type: String, trim: true, default: '' },

    // قالب نمایش: مودال وسط صفحه / کارت گوشه / بنر بالای صفحه
    layout: { type: String, enum: ['modal', 'corner', 'topbar'], default: 'modal' },
    themeColor: { type: String, trim: true, default: '#c5a059' },

    // اتصال به محتوای موجود (none = مستقل)
    connection: {
      type: { type: String, enum: ['none', 'campaign', 'discount', 'category', 'collection'], default: 'none' },
      campaign: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', default: null },
      discount: { type: mongoose.Schema.Types.ObjectId, ref: 'Discount', default: null },
      category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
      collection: { type: mongoose.Schema.Types.ObjectId, ref: 'Collection', default: null },
    },
    // فقط برای اتصال به کمپین: نمایش شمارش معکوس
    showCountdown: { type: Boolean, default: true },

    // محرک نمایش
    trigger: {
      type: { type: String, enum: ['delay', 'scroll', 'exitIntent', 'pageEnter'], default: 'delay' },
      delaySeconds: { type: Number, default: 3, min: 0, max: 300 },
      scrollPercent: { type: Number, default: 50, min: 5, max: 100 },
    },

    // صفحات مجاز نمایش: همه صفحات عمومی یا لیست انتخاب‌شده
    pages: {
      mode: { type: String, enum: ['all', 'selected'], default: 'all' },
      list: { type: [String], default: [] },
    },

    // کنترل تکرار نمایش برای هر بازدیدکننده
    frequency: { type: String, enum: ['always', 'session', 'daily', 'once'], default: 'session' },

    // null = بدون محدودیت زمانی در آن سمت
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['draft', 'scheduled', 'active', 'expired', 'archived'],
      default: 'draft',
    },

    // کمپین با priority بالاتر برنده است
    priority: { type: Number, default: 0 },

    // آمار نمایش / کلیک / بستن
    stats: {
      impressions: { type: Number, default: 0, min: 0 },
      clicks: { type: Number, default: 0, min: 0 },
      dismissals: { type: Number, default: 0, min: 0 },
    },
  },
  { timestamps: true }
);

popupSchema.index({ status: 1, startsAt: 1, endsAt: 1 });

/**
 * وضعیت مؤثر بر اساس زمان — همان الگوی Campaign.
 * draft و archived دستی‌اند و زمان تغییری در آن‌ها نمی‌دهد.
 */
popupSchema.statics.computeStatus = function (doc, now = new Date()) {
  const current = doc.status || 'draft';
  if (current === 'draft' || current === 'archived') return current;

  const starts = doc.startsAt ? new Date(doc.startsAt) : null;
  const ends = doc.endsAt ? new Date(doc.endsAt) : null;

  if (ends && now >= ends) return 'expired';
  if (starts && now < starts) return 'scheduled';
  return 'active';
};

module.exports = mongoose.model('Popup', popupSchema);
