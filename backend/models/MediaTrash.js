// backend/models/MediaTrash.js
const mongoose = require('mongoose');

const mediaTrashSchema = new mongoose.Schema(
  {
    // کلید پایدار: "<store>:<filename>" — یکتا، چون یک فایل دوبار در سطل نمی‌رود
    key: { type: String, required: true, unique: true },
    store: {
      type: String,
      required: true,
      enum: ['products', 'blogs', 'articles', 'hero'],
    },
    filename: { type: String, required: true },
    // آدرس عمومیِ قبلی — فقط برای نمایش در پنل
    originalUrl: { type: String, default: '' },
    // مسیر نسبی داخل .media-trash (مثلاً "products/xxx.webp")
    trashPath: { type: String, required: true },
    size: { type: Number, default: 0 },
    contentType: { type: String, default: '' },
    deletedBy: { type: String, default: '' },
    // manual = ادمین دستی | orphan = پاک‌سازی یتیم‌ها | auto = حذف خودکار سیستم
    reason: { type: String, enum: ['manual', 'orphan', 'auto'], default: 'manual' },
    deletedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

mediaTrashSchema.index({ expiresAt: 1 });
mediaTrashSchema.index({ store: 1, deletedAt: -1 });

module.exports = mongoose.model('MediaTrash', mediaTrashSchema);