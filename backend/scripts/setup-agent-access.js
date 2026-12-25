// backend/scripts/setup-agent-access.js
/**
 * فعال‌سازی دسترسی دستیار هوشمند (AI Agent) برای نوشتن مقاله در سایت
 * ---------------------------------------------------------------------------
 * این اسکریپت سه کار می‌کند:
 *   ۱) یک ادمین (پیش‌فرض: مدیرکل) را پیدا می‌کند و شناسه‌اش را برمی‌دارد
 *   ۲) یک کلید API قوی و تصادفی می‌سازد
 *   ۳) هر دو را به شکل دو خط آماده‌ی env چاپ می‌کند (یا با --write در .env می‌نویسد)
 *
 * استفاده — داخل پوشه‌ی backend روی سرور:
 *   node scripts/setup-agent-access.js                فقط نمایش کلید (کپی دستی)
 *   node scripts/setup-agent-access.js --write         نوشتن خودکار در backend/.env
 *   node scripts/setup-agent-access.js --phone 09xxxxxxxxx   انتخاب ادمین مشخص
 *
 * بعد از اجرا:
 *   ۱) اگر --write ندادید، دو خط چاپ‌شده را به backend/.env اضافه کنید
 *   ۲) بک‌اند را ری‌استارت کنید (مثلاً: pm2 restart nourmehr-backend)
 *   ۳) تست: curl -H "X-API-Key: <کلید>" https://<دامنه>/api/agent/ping
 *   ۴) کلید را فقط از طریق کانال مطمئن در اختیار دستیار بگذارید
 *
 * نکته: هر بار اجرای این اسکریپت یک کلید جدید می‌سازد؛ یعنی کلید قبلی باطل
 * می‌شود (پس از ری‌استارت). همین روش، راهِ ابطال دسترسی هم هست.
 */
require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const User = require('../models/User');
const { PERMISSIONS } = require('../config/permissions');

/* --------------------------------- ورودی‌ها --------------------------------- */
const args = process.argv.slice(2);
const DO_WRITE = args.includes('--write');
const phoneIdx = args.indexOf('--phone');
const PHONE = phoneIdx !== -1 && args[phoneIdx + 1] ? args[phoneIdx + 1].trim() : null;

const ENV_PATH = path.join(__dirname, '..', '.env');

/* --------------------------------- ابزارها --------------------------------- */
const maskPhone = (p) => `${String(p).slice(0, 4)}***${String(p).slice(-3)}`;

// nm_ + 43 کاراکتر تصادفی (256 بیت آنتروپی) — با مرورگر یا curl هم قابل کپی است
const generateKey = () => 'nm_' + crypto.randomBytes(32).toString('base64url');

/* ------------------------------ انتخاب ادمین ------------------------------ */
const pickCandidate = async () => {
  if (PHONE) {
    if (!/^09\d{9}$/.test(PHONE)) throw new Error('شماره موبایل نامعتبر است (الگو: 09xxxxxxxxx)');
    return User.findOne({ phone: PHONE, role: 'admin', status: 'active' });
  }
  // ترجیح: مدیرکل — به همه‌ی مجوزها (از جمله اخبار و مقالات) دسترسی دارد
  const superAdmin = await User.findOne({ role: 'admin', status: 'active', isSuperAdmin: true }).sort({ updatedAt: -1 });
  if (superAdmin) return superAdmin;
  return User.findOne({ role: 'admin', status: 'active' }).sort({ updatedAt: -1 });
};

const printAdmins = async () => {
  const admins = await User.find({ role: 'admin', status: 'active' })
    .select('name phone isSuperAdmin permissions')
    .limit(10)
    .lean();
  if (!admins.length) {
    console.error('هیچ ادمین فعالی پیدا نشد. ابتدا یک ادمین (ترجیحاً مدیرکل) بسازید و دوباره اجرا کنید.');
    return;
  }
  console.log('ادمین‌های فعال سایت:');
  admins.forEach((a, i) => {
    const canBlog = a.isSuperAdmin || (a.permissions || []).includes(PERMISSIONS.BLOGS);
    console.log(
      `  ${i + 1}) ${a.name || 'بدون نام'} | ${maskPhone(a.phone)} | ${a.isSuperAdmin ? 'مدیرکل' : 'ادمین'} | دسترسی مقاله: ${canBlog ? 'دارد' : 'ندارد'}`
    );
  });
  console.log('\nبرای انتخاب ادمین مشخص، دستور را این‌طور اجرا کنید:');
  console.log('  node scripts/setup-agent-access.js --phone 09xxxxxxxxx');
};

/* ------------------------------ نوشتن در .env ------------------------------ */
const upsertEnv = (key, userId) => {
  let raw = '';
  try {
    raw = fs.readFileSync(ENV_PATH, 'utf8');
  } catch {
    // فایل .env هنوز وجود ندارد؛ از صفر ساخته می‌شود
  }

  // اگر مقدار قبلی هست، حذف شود (چرخش کلید)
  const kept = raw.split(/\r?\n/).filter(
    (line) => !/^\s*#*\s*(AGENT_API_KEY|AGENT_USER_ID)\s*=/.test(line)
  );
  while (kept.length && kept[kept.length - 1].trim() === '') kept.pop();

  const block = [
    '',
    '# --- دسترسی دستیار هوشمند (AI Agent) — docs/AGENT.md ---',
    `AGENT_API_KEY=${key}`,
    `AGENT_USER_ID=${userId}`,
    ''
  ];
  fs.writeFileSync(ENV_PATH, (kept.length ? kept.join('\n') + '\n' : '') + block.join('\n'), 'utf8');
};

/* ---------------------------------- اجرا ---------------------------------- */
const main = async () => {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGO_URI (یا MONGODB_URI) در env تعریف نشده است. این اسکریپت را داخل پوشه‌ی backend اجرا کنید.');
  }

  console.log('در حال اتصال به دیتابیس...');
  await mongoose.connect(mongoUri);

  const candidate = await pickCandidate();
  if (!candidate) {
    console.error('ادمین فعالی پیدا نشد.');
    await printAdmins();
    return;
  }

  const canBlog = candidate.isSuperAdmin || (candidate.permissions || []).includes(PERMISSIONS.BLOGS);

  console.log('\nکاربر ایجنتی انتخاب شد:');
  console.log(`  نام:    ${candidate.name || 'بدون نام'}`);
  console.log(`  شماره:  ${maskPhone(candidate.phone)}`);
  console.log(`  نقش:    ${candidate.isSuperAdmin ? 'مدیرکل' : 'ادمین'}`);
  if (!canBlog) {
    console.warn('\n[هشدار] این کاربر مجوز «اخبار و مقالات» ندارد؛ کلید کار می‌کند');
    console.warn('اما نوشتن مقاله با خطای 403 رد می‌شود. بهتر است از مدیرکل استفاده کنید.');
  }

  const key = generateKey();

  console.log('\n--------------------------------------------------------------');
  console.log('AGENT_API_KEY=' + key);
  console.log('AGENT_USER_ID=' + String(candidate._id));
  console.log('--------------------------------------------------------------');

  if (DO_WRITE) {
    try {
      fs.copyFileSync(ENV_PATH, ENV_PATH + '.agent-backup');
    } catch {
      // پشتیبان لازم نبود (فایل قبلی وجود نداشت)
    }
    upsertEnv(key, String(candidate._id));
    console.log('\n[OK] در فایل backend/.env نوشته شد. (نسخه‌ی پشتیبان: .env.agent-backup)');
  } else {
    console.log('\nاین دو خط را به انتهای فایل backend/.env اضافه کنید،');
    console.log('یا همان دستور را با --write اجرا کنید تا خودکار نوشته شود:');
    console.log('  node scripts/setup-agent-access.js --write');
  }

  console.log('\nمراحل بعدی:');
  console.log('  ۱) بک‌اند را ری‌استارت کنید (مثلاً: pm2 restart nourmehr-backend)');
  console.log('  ۲) تست اتصال: curl -H "X-API-Key: <کلید>" https://<دامنه>/api/agent/ping');
  console.log('  ۳) کلید را در اختیار دستیار بگذارید (فقط از طریق کانال مطمئن).');
  console.log('\nبرای ابطال دسترسی در هر زمان: این اسکریپت را دوباره اجرا کنید (کلید جدید = کلید قبلی باطل) و ری‌استارت کنید.');
};

main()
  .catch((err) => {
    console.error('خطا:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
