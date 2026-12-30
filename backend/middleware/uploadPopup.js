const multer = require('multer')

// فایل موقتاً در حافظه نگه داشته می‌شود؛ ذخیره در GridFS داخل کنترلر انجام می‌شود
const storage = multer.memoryStorage()

const fileFilter = (req, file, cb) => {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
  if (allowed.includes(file.mimetype)) return cb(null, true)
  const err = new Error('فقط فایل‌های تصویری مجاز هستند (jpg, png, webp, gif, avif)')
  err.status = 400
  cb(err, false)
}

const uploadPopup = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // حداکثر ۱۰ مگابایت
})

module.exports = uploadPopup
