// backend/models/ProductOrder.js
const mongoose = require('mongoose');

/**
 * چیدمان دستی محصولات — یک سند به ازای هر «حوزه» (scope).
 *
 *   scope = 'global'                 → صفحهٔ «همهٔ محصولات»
 *   scope = 'category:<categoryId>'   → داخل یک دسته (و زیردسته‌هایش)
 *   scope = 'collection:<collectionId>' → داخل یک کالکشن
 *
 * چرا لیستِ شناسه و نه یک عدد روی Product؟
 *  • هر حوزه ترتیب «مستقل» دارد؛ جابه‌جایی در یک دسته، چیدمان global را خراب نمی‌کند.
 *  • کاتالوگ دست‌نخورده می‌ماند (هم‌راستا با اصل «قیمت/کاتالوگ را بازنویسی نکن»).
 *  • محصولِ تازه‌ساخته‌شده خودکار ته لیست می‌آید؛ لازم نیست دستی اضافه شود.
 *
 * ترتیب فقط «حالت پیش‌فرض» است: جستجو و سورت‌های قیمت/محبوبیت آن را کنار می‌زنند.
 */
const SCOPE_RE = /^(global|(category|collection):[0-9a-fA-F]{24})$/;

const productOrderSchema = new mongoose.Schema(
  {
    scope: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      validate: {
        validator: (v) => SCOPE_RE.test(String(v || '')),
        message: 'حوزهٔ چیدمان نامعتبر است',
      },
    },
    // آرایهٔ مرتب‌شده؛ ایندکس آرایه = جایگاه نمایش (ترتیب داخل هر بلوک)
    productIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 2000,
        message: 'حداکثر ۲۰۰۰ محصول در هر چیدمان مجاز است',
      },
    },
    categoryOrder: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 500,
        message: 'حداکثر ۵۰۰ دسته در ترتیب بلوک‌ها مجاز است',
      },
    },
    pins: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 100,
        message: 'حداکثر ۱۰۰ محصول سنجاق‌شده مجاز است',
      },
    },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProductOrder', productOrderSchema);