// backend/routes/agentRoutes.js
/**
 * درگاه دستیار هوشمند — /api/agent
 *
 * فقط یک مسیر دارد:
 *   GET /api/agent/ping — بررسی اعتبار کلید (هدر X-API-Key) و سلامت اتصال
 *
 * خود عملیات (نوشتن و ویرایش مقاله و ...) از همان مسیرهای ادمین انجام می‌شود:
 *   GET  /api/admin/articles        فهرست مقالات
 *   POST /api/admin/articles        ساخت مقاله جدید
 *   PUT  /api/admin/articles/:id    ویرایش مقاله
 * همه با هدر X-API-Key — جزئیات کامل و نمونه‌ی payload: backend/docs/AGENT.md
 *
 * نکته: اگر AGENT_API_KEY در env تنظیم نشده باشد، این مسیر 503 برمی‌گرداند
 * و قابلیت دسترسی ایجنت کاملاً خاموش است.
 */
const express = require('express');
const crypto = require('crypto');
const User = require('../models/User');
const { PERMISSIONS } = require('../config/permissions');

const router = express.Router();

const AGENT_KEY = String(process.env.AGENT_API_KEY || '').trim();
const AGENT_USER_ID = String(process.env.AGENT_USER_ID || '').trim();

// مقایسه‌ی امن برای جلوگیری از حملات زمانی (timing attack)
const safeEqual = (a, b) => {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

/* ---------------------------- GET /api/agent/ping ---------------------------- */
// اولین درخواستی که دستیار بعد از گرفتن کلید می‌فرستد؛
// جواب 200 یعنی «کلید درست است و دستیار می‌تواند مقاله بنویسد».
router.get('/ping', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');

  if (!AGENT_KEY) {
    return res.status(503).json({
      success: false,
      message: 'دسترسی ایجنت فعال نیست؛ AGENT_API_KEY در env تنظیم نشده است'
    });
  }

  const key = String(req.headers['x-api-key'] || '').trim();
  // کلید غایب و کلید اشتباه هر دو یک جواب می‌گیرند تا وجودِ کلید لو نرود
  if (!key || !safeEqual(key, AGENT_KEY)) {
    return res.status(401).json({ success: false, message: 'کلید ایجنتی نامعتبر است' });
  }

  if (!AGENT_USER_ID) {
    return res.status(500).json({ success: false, message: 'AGENT_USER_ID تنظیم نشده است' });
  }

  try {
    const user = await User.findById(AGENT_USER_ID).select('name role status isSuperAdmin permissions');
    if (!user || user.role !== 'admin' || user.status !== 'active') {
      return res.status(403).json({ success: false, message: 'کاربر ایجنتی معتبر نیست' });
    }

    return res.json({
      success: true,
      message: 'اتصال دستیار برقرار است',
      data: {
        agent: user.name || 'مدیر',
        isSuperAdmin: user.isSuperAdmin === true,
        canWriteArticles:
          user.isSuperAdmin === true ||
          (user.permissions || []).includes(PERMISSIONS.BLOGS),
        serverTime: new Date().toISOString()
      }
    });
  } catch {
    return res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
});

module.exports = router;
