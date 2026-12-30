const mongoose = require('mongoose');
const crypto = require('crypto');
const path = require('path');
const { GridFSBucket } = require('mongoose').mongo;

const Popup = require('../../models/Popup');
const Campaign = require('../../models/Campaign');
const Discount = require('../../models/Discount');
const Category = require('../../models/Category');
const Collection = require('../../models/Collection');
const { invalidatePopupsCache } = require('../../utils/cache');

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const CONNECTION_TYPES = ['none', 'campaign', 'discount', 'category', 'collection'];
const CONNECTION_MODEL = {
  campaign: Campaign,
  discount: Discount,
  category: Category,
  collection: Collection,
};
const LAYOUTS = ['modal', 'corner', 'topbar'];
const TRIGGERS = ['delay', 'scroll', 'exitIntent', 'pageEnter'];
const FREQUENCIES = ['always', 'session', 'daily', 'once'];
const EDITABLE_STATUSES = ['draft', 'scheduled', 'active', 'archived'];

const handleError = (res, error) => {
  if (error?.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: Object.values(error.errors).map((e) => e.message).join(' | '),
    });
  }
  if (error?.name === 'CastError') {
    return res.status(400).json({ success: false, message: 'شناسه ارسال‌شده نامعتبر است' });
  }
  if (error?.status) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error('[AdminPopup]', error);
  return res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
};

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

const toDateOrNull = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

const bilingual = (v) => ({
  fa: String((v && typeof v === 'object' ? v.fa : '') ?? '').trim(),
  en: String((v && typeof v === 'object' ? v.en : '') ?? '').trim(),
});

const hasText = (v) => Boolean((v?.fa || '').trim() || (v?.en || '').trim());

const isHexColor = (c) => typeof c === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c);

const clampInt = (v, min, max, def) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
};

const isDiscountUsable = (d, now) => {
  if (!d || d.status !== 'active') return false;
  if (d.startDate && new Date(d.startDate) > now) return false;
  if (d.endDate && new Date(d.endDate) < now) return false;
  const used = Number(d.usedCount) || 0;
  const limit = d.usageLimit == null ? Infinity : Number(d.usageLimit);
  return used < limit;
};

/* فیلدهای مجازِ ورودی — جلوگیری از نوشتن مستقیم req.body */
const buildPayload = (body = {}, { isCreate }) => {
  const b = body || {};
  const out = {};

  if (b.title !== undefined) out.title = bilingual(b.title);
  if (b.subtitle !== undefined) out.subtitle = bilingual(b.subtitle);
  if (b.body !== undefined) out.body = bilingual(b.body);
  if (b.buttonText !== undefined) out.buttonText = bilingual(b.buttonText);
  if (b.buttonLink !== undefined) out.buttonLink = String(b.buttonLink || '').trim();
  if (b.image !== undefined) out.image = String(b.image || '').trim();
  if (b.layout !== undefined && LAYOUTS.includes(b.layout)) out.layout = b.layout;
  if (b.themeColor !== undefined && isHexColor(b.themeColor)) out.themeColor = b.themeColor;
  if (b.showCountdown !== undefined) out.showCountdown = b.showCountdown === true;

  if (b.connection && typeof b.connection === 'object') {
    const type = CONNECTION_TYPES.includes(b.connection.type) ? b.connection.type : 'none';
    const pickId = (key) =>
      type === key && isValidId(b.connection[key]) ? String(b.connection[key]) : null;
    out.connection = {
      type,
      campaign: pickId('campaign'),
      discount: pickId('discount'),
      category: pickId('category'),
      collection: pickId('collection'),
    };
  }

  if (b.trigger && typeof b.trigger === 'object') {
    const t = b.trigger;
    out.trigger = {
      type: TRIGGERS.includes(t.type) ? t.type : 'delay',
      delaySeconds: clampInt(t.delaySeconds, 0, 300, 3),
      scrollPercent: clampInt(t.scrollPercent, 5, 100, 50),
    };
  }

  if (b.pages && typeof b.pages === 'object') {
    const list = Array.isArray(b.pages.list) ? b.pages.list : [];
    out.pages = {
      mode: b.pages.mode === 'selected' ? 'selected' : 'all',
      list: [
        ...new Set(
          list.map((x) => String(x || '').trim()).filter(Boolean)
        ),
      ].slice(0, 60),
    };
  }

  if (b.frequency !== undefined && FREQUENCIES.includes(b.frequency)) out.frequency = b.frequency;
  if (b.startsAt !== undefined) out.startsAt = toDateOrNull(b.startsAt);
  if (b.endsAt !== undefined) out.endsAt = toDateOrNull(b.endsAt);
  if (b.priority !== undefined) out.priority = Number(b.priority) || 0;

  if (isCreate) {
    out.status = ['draft', 'scheduled', 'active'].includes(b.status) ? b.status : 'draft';
  } else if (b.status !== undefined && EDITABLE_STATUSES.includes(b.status)) {
    out.status = b.status;
  }

  return out;
};

const validateDates = (startsAt, endsAt) =>
  startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)
    ? 'زمان پایان باید بعد از زمان شروع باشد'
    : '';

const validateConnection = async (connection) => {
  const conn = connection || { type: 'none' };
  if (!conn.type || conn.type === 'none') return;
  const Model = CONNECTION_MODEL[conn.type];
  if (!Model) throw badRequest('نوع اتصال نامعتبر است');
  const refId = conn[conn.type];
  if (!refId || !isValidId(String(refId))) {
    throw badRequest('مورد انتخاب‌شده برای اتصال معتبر نیست');
  }
  const exists = await Model.exists({ _id: refId });
  if (!exists) throw badRequest('مورد انتخاب‌شده برای اتصال یافت نشد');
};

const validateContent = (doc) => {
  const connType = doc.connection?.type || 'none';
  const hasContent = Boolean(doc.image) || hasText(doc.title) || hasText(doc.body) || connType !== 'none';
  if (!hasContent) {
    throw badRequest('حداقل یک عنوان، متن، تصویر یا اتصال برای پاپ‌آپ لازم است');
  }
};

/* --------------------------------- READ ---------------------------------- */
const getPopups = async (req, res) => {
  try {
    const list = await Popup.find()
      .sort({ priority: -1, createdAt: -1 })
      .populate('connection.campaign', 'name slug startsAt endsAt status themeColor')
      .populate('connection.discount', 'code type value status startDate endDate isPublic usageLimit usedCount description')
      .populate('connection.category', 'name slug image status')
      .populate('connection.collection', 'name slug image status')
      .lean();
    const now = new Date();
    const data = list.map((p) => ({
      ...p,
      effectiveStatus: Popup.computeStatus(p, now),
    }));
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data, serverTime: now.getTime() });
  } catch (error) {
    handleError(res, error);
  }
};

/* گزینه‌های اتصال (کمپین/تخفیف/دسته/کالکشن) با دسترسی مستقل popups */
const getOptions = async (req, res) => {
  try {
    const now = new Date();
    const [campaigns, discounts, categories, collections] = await Promise.all([
      Campaign.find({ status: { $ne: 'archived' } })
        .select('name slug startsAt endsAt status')
        .sort({ createdAt: -1 })
        .limit(300)
        .lean(),
      Discount.find({ status: { $ne: 'inactive' } })
        .select('code type value status startDate endDate isPublic usageLimit usedCount description')
        .sort({ createdAt: -1 })
        .limit(300)
        .lean(),
      Category.find({ status: 'active' })
        .select('name slug image')
        .sort({ sortOrder: 1 })
        .limit(500)
        .lean(),
      Collection.find({ status: 'active' })
        .select('name slug image')
        .sort({ sortOrder: 1 })
        .limit(500)
        .lean(),
    ]);

    res.set('Cache-Control', 'no-store');
    res.json({
      success: true,
      data: {
        campaigns: campaigns.map((c) => ({
          _id: c._id,
          name: c.name,
          slug: c.slug,
          startsAt: c.startsAt,
          endsAt: c.endsAt,
          status: Campaign.computeStatus(c, now),
        })),
        discounts: discounts.map((d) => ({
          _id: d._id,
          code: d.code,
          type: d.type,
          value: d.value,
          status: d.status,
          startDate: d.startDate,
          endDate: d.endDate,
          isPublic: d.isPublic !== false,
          description: d.description,
          activeNow: isDiscountUsable(d, now),
        })),
        categories: categories.map((c) => ({
          _id: c._id,
          name: c.name,
          slug: c.slug,
          image: c.image || '',
        })),
        collections: collections.map((c) => ({
          _id: c._id,
          name: c.name,
          slug: c.slug,
          image: c.image || '',
        })),
      },
    });
  } catch (error) {
    handleError(res, error);
  }
};

/* --------------------------------- UPLOAD -------------------------------- */
// POST /api/admin/popups/upload — ذخیره در همان باکت GridFS تصاویر هیرو
const uploadPopupImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'فایلی ارسال نشده است' });
    }

    const db = mongoose.connection.db;
    if (!db) return res.status(503).json({ success: false, message: 'اتصال دیتابیس آماده نیست' });

    const bucket = new GridFSBucket(db, { bucketName: 'heroImages' });

    const rawExt = (path.extname(req.file.originalname) || '').toLowerCase();
    const ext = /^\.(jpe?g|png|webp|gif|avif)$/.test(rawExt) ? rawExt : '.png';
    const filename = `popup-${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;

    const uploadStream = bucket.openUploadStream(filename, {
      contentType: req.file.mimetype,
      metadata: {
        originalName: req.file.originalname,
        uploadedBy: req.user?._id || null,
        size: req.file.size,
        kind: 'popup',
      },
    });

    uploadStream.end(req.file.buffer);

    uploadStream.on('finish', () => {
      res.status(201).json({
        success: true,
        url: `/api/hero-images/${filename}`,
        filename,
        id: uploadStream.id,
      });
    });

    uploadStream.on('error', (err) => {
      console.error('popup upload GridFS error:', err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: 'خطا در ذخیره تصویر در دیتابیس' });
      }
    });
  } catch (err) {
    console.error('uploadPopupImage error:', err);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'خطا در آپلود تصویر' });
    }
  }
};

/* -------------------------------- CREATE --------------------------------- */
const createPopup = async (req, res) => {
  try {
    const payload = buildPayload(req.body || {}, { isCreate: true });

    const dateErr = validateDates(payload.startsAt, payload.endsAt);
    if (dateErr) throw badRequest(dateErr);

    await validateConnection(payload.connection);
    validateContent(payload);

    payload.status = Popup.computeStatus(payload, new Date());

    const doc = await Popup.create(payload);
    invalidatePopupsCache();
    res.status(201).json({ success: true, data: doc });
  } catch (error) {
    handleError(res, error);
  }
};

/* -------------------------------- UPDATE --------------------------------- */
const updatePopup = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'شناسه پاپ‌آپ نامعتبر است' });
    }
    const existing = await Popup.findById(id).lean();
    if (!existing) return res.status(404).json({ success: false, message: 'پاپ‌آپ یافت نشد' });

    const payload = buildPayload(req.body || {}, { isCreate: false });

    const dateErr = validateDates(
      payload.startsAt !== undefined ? payload.startsAt : existing.startsAt,
      payload.endsAt !== undefined ? payload.endsAt : existing.endsAt
    );
    if (dateErr) throw badRequest(dateErr);

    const mergedConnection = payload.connection !== undefined ? payload.connection : existing.connection;
    await validateConnection(mergedConnection);

    validateContent({ ...existing, ...payload, connection: mergedConnection });

    const doc = await Popup.findByIdAndUpdate(
      id,
      { $set: payload },
      { new: true, runValidators: true, context: 'query' }
    );
    if (!doc) return res.status(404).json({ success: false, message: 'پاپ‌آپ یافت نشد' });

    // وضعیت مؤثر بلافاصله اعمال شود (بدون انتظار برای زمان‌بندی)
    const next = Popup.computeStatus(doc.toObject(), new Date());
    if (next !== doc.status) {
      doc.status = next;
      await doc.save();
    }

    invalidatePopupsCache();
    res.json({ success: true, data: doc });
  } catch (error) {
    handleError(res, error);
  }
};

/* -------------------------------- DELETE --------------------------------- */
const deletePopup = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'شناسه پاپ‌آپ نامعتبر است' });
    }
    const doc = await Popup.findByIdAndDelete(id);
    if (!doc) return res.status(404).json({ success: false, message: 'پاپ‌آپ یافت نشد' });

    invalidatePopupsCache();
    res.json({ success: true, message: 'پاپ‌آپ حذف شد' });
  } catch (error) {
    handleError(res, error);
  }
};

module.exports = {
  getPopups,
  getOptions,
  uploadPopupImage,
  createPopup,
  updatePopup,
  deletePopup,
};
