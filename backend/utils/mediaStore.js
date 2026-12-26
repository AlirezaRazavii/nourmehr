// backend/utils/mediaStore.js
/**
 * لایهٔ یکسان روی چهار انبار رسانهٔ پروژه:
 *   products / blogs / articles  → فایل روی دیسک در uploads/<store>/
 *   hero                         → GridFS باکت heroImages (داخل مونگو)
 *
 * کلید هر رسانه: "<store>:<filename>"  (مثال: products:product-123-abc.webp)
 *
 * سطل زباله همیشه روی دیسک است: <root>/.media-trash/<store>/<filename>
 * (خواهرِ uploads، نه داخلش — چون express.static روی uploads سرو می‌شود.)
 *
 * امنیت: نام فایل فقط از لیست سفیدِ کاراکترها عبور می‌کند؛ هر چیزی شبیه
 * پیمایش مسیر رد می‌شود. هیچ مسیر دلخواهی از ورودی ساخته نمی‌شود.
 */
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const mongoose = require('mongoose');

const ROOT = path.join(__dirname, '../..');
const UPLOADS_DIR = path.join(ROOT, 'uploads');
const TRASH_DIR = path.join(ROOT, '.media-trash');

const DISK_STORES = ['products', 'blogs', 'articles'];
const HERO_STORE = 'hero';
const STORES = [...DISK_STORES, HERO_STORE];
const HERO_BUCKET = 'heroImages';

// نام‌های واقعی پروژه: product-<ts>-<rand>.webp / blog-… / article-…-480.webp / hero-<ts>-<hex>.png
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/;

const EXT_CONTENT = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.avif': 'image/avif',
};

const isDiskStore = (store) => DISK_STORES.includes(store);
const isSafeName = (name) =>
  typeof name === 'string' && SAFE_NAME.test(name) && !name.includes('..');

const keyOf = (store, filename) => `${store}:${filename}`;

const parseKey = (key) => {
  const raw = String(key || '');
  const i = raw.indexOf(':');
  if (i < 1) return null;
  const store = raw.slice(0, i);
  const filename = raw.slice(i + 1);
  if (!STORES.includes(store) || !isSafeName(filename)) return null;
  return { store, filename };
};

const publicUrl = (store, filename) =>
  store === HERO_STORE ? `/api/hero-images/${filename}` : `/uploads/${store}/${filename}`;

const contentTypeOf = (filename) =>
  EXT_CONTENT[path.extname(String(filename)).toLowerCase()] || 'application/octet-stream';

const diskPath = (store, filename) => path.join(UPLOADS_DIR, store, filename);
const trashPath = (store, filename) => path.join(TRASH_DIR, store, filename);
const relTrash = (store, filename) => `${store}/${filename}`;

/* ------------------------------- GridFS ------------------------------- */
const getBucket = () => {
  if (!mongoose.connection || mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('اتصال دیتابیس آماده نیست');
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: HERO_BUCKET });
};

// کش متادیتای هیرو ۱۵ دقیقه است؛ بعد از هر تغییر باید پاک شود.
// require تنبل داخل تابع تا وابستگی حلقه‌ای در زمان بارگذاری پیش نیاید.
const bustHeroCache = () => {
  try { require('../controllers/heroImageController').clearHeroImageMetaCache(); } catch (e) { /* بی‌خطر */ }
};

const heroFiles = async (filename) => {
  const filter = filename ? { filename } : {};
  return getBucket().find(filter).toArray();
};

const streamToBuffer = (stream) => new Promise((resolve, reject) => {
  const chunks = [];
  stream.on('data', (c) => chunks.push(c));
  stream.on('error', reject);
  stream.on('end', () => resolve(Buffer.concat(chunks)));
});

/* ------------------------------- فهرست ------------------------------- */
const listDiskStore = async (store) => {
  const dir = path.join(UPLOADS_DIR, store);
  let names = [];
  try { names = await fsp.readdir(dir); } catch (e) { return []; }
  const out = [];
  for (const filename of names) {
    if (!isSafeName(filename)) continue;
    try {
      const st = await fsp.stat(path.join(dir, filename));
      if (!st.isFile()) continue;
      out.push({
        key: keyOf(store, filename), store, filename,
        url: publicUrl(store, filename),
        size: st.size, mtime: st.mtime,
        contentType: contentTypeOf(filename),
      });
    } catch (e) { /* فایل ناپدید شد */ }
  }
  return out;
};

const listHeroStore = async () => {
  let docs = [];
  try { docs = await heroFiles(null); } catch (e) { return []; }
  return docs
    .filter((d) => isSafeName(d.filename))
    .map((d) => ({
      key: keyOf(HERO_STORE, d.filename), store: HERO_STORE, filename: d.filename,
      url: publicUrl(HERO_STORE, d.filename),
      size: Number(d.length) || 0,
      mtime: d.uploadDate || new Date(),
      contentType: d.contentType || contentTypeOf(d.filename),
    }));
};

const listStore = (store) => (store === HERO_STORE ? listHeroStore() : listDiskStore(store));

const listAll = async () => {
  const groups = await Promise.all(STORES.map((s) => listStore(s)));
  return groups.flat().sort((a, b) => new Date(b.mtime) - new Date(a.mtime));
};

const statAll = async () => {
  const items = await listAll();
  const byStore = {};
  for (const s of STORES) byStore[s] = { count: 0, bytes: 0 };
  for (const it of items) {
    byStore[it.store].count += 1;
    byStore[it.store].bytes += it.size;
  }
  return {
    byStore,
    total: { count: items.length, bytes: items.reduce((n, it) => n + it.size, 0) },
  };
};

/* ------------------------------- وجود / خواندن ------------------------------- */
const exists = async (key) => {
  const p = parseKey(key);
  if (!p) return false;
  if (p.store === HERO_STORE) {
    try { return (await heroFiles(p.filename)).length > 0; } catch (e) { return false; }
  }
  try { await fsp.access(diskPath(p.store, p.filename)); return true; } catch (e) { return false; }
};

const readBuffer = async (key) => {
  const p = parseKey(key);
  if (!p) throw new Error('کلید رسانه نامعتبر است');
  if (p.store === HERO_STORE) {
    return streamToBuffer(getBucket().openDownloadStreamByName(p.filename));
  }
  return fsp.readFile(diskPath(p.store, p.filename));
};

/* ------------------------------- سطل زباله ------------------------------- */
const ensureTrashDir = async (store) => {
  await fsp.mkdir(path.join(TRASH_DIR, store), { recursive: true });
};

const writeTrash = async (store, filename, buffer) => {
  if (!STORES.includes(store) || !isSafeName(filename)) throw new Error('مقصد سطل نامعتبر است');
  await ensureTrashDir(store);
  await fsp.writeFile(trashPath(store, filename), buffer);
  return relTrash(store, filename);
};

const readTrash = async (store, filename) => {
  if (!STORES.includes(store) || !isSafeName(filename)) throw new Error('مسیر سطل نامعتبر است');
  return fsp.readFile(trashPath(store, filename));
};

/* وجود فایل در «سطل» (نه در کتابخانه) — برای فعال/غیرفعال‌کردن دکمهٔ بازگردانی */
const trashExists = async (store, filename) => {
  if (!STORES.includes(store) || !isSafeName(filename)) return false;
  try { await fsp.access(trashPath(store, filename)); return true; } catch (e) { return false; }
};

const removeTrash = async (store, filename) => {
  if (!STORES.includes(store) || !isSafeName(filename)) return false;
  try { await fsp.unlink(trashPath(store, filename)); return true; } catch (e) { return false; }
};

/* فهرست فایل‌های داخل سطل با زمان تغییر — برای جاروی فایل‌های بی‌سند */
const listTrashFiles = async () => {
  const out = [];
  for (const s of STORES) {
    let names = [];
    try { names = await fsp.readdir(path.join(TRASH_DIR, s)); } catch (e) { continue; }
    for (const n of names) {
      if (!isSafeName(n)) continue;
      try {
        const st = await fsp.stat(trashPath(s, n));
        if (st.isFile()) out.push({ store: s, filename: n, size: st.size, mtime: st.mtime });
      } catch (e) { /* ignore */ }
    }
  }
  return out;
};

const trashStat = async () => {
  let count = 0, bytes = 0;
  for (const s of STORES) {
    let names = [];
    try { names = await fsp.readdir(path.join(TRASH_DIR, s)); } catch (e) { continue; }
    for (const n of names) {
      if (!isSafeName(n)) continue;
      try {
        const st = await fsp.stat(trashPath(s, n));
        if (st.isFile()) { count += 1; bytes += st.size; }
      } catch (e) { /* ignore */ }
    }
  }
  return { count, bytes };
};

/* ------------------------------- حذف اصل ------------------------------- */
const removeOriginal = async (key) => {
  const p = parseKey(key);
  if (!p) return false;
  if (p.store === HERO_STORE) {
    const docs = await heroFiles(p.filename);
    if (!docs.length) return false;
    const bucket = getBucket();
    for (const doc of docs) await bucket.delete(doc._id);
    bustHeroCache();
    return true;
  }
  try { await fsp.unlink(diskPath(p.store, p.filename)); return true; } catch (e) { return false; }
};

/* ------------------------------- بازگردانی ------------------------------- */
const restoreOriginal = async (key, buffer, contentType) => {
  const p = parseKey(key);
  if (!p) throw new Error('کلید رسانه نامعتبر است');
  if (await exists(key)) return { restored: false, reason: 'exists' };

  if (p.store === HERO_STORE) {
    const bucket = getBucket();
    await new Promise((resolve, reject) => {
      const up = bucket.openUploadStream(p.filename, {
        contentType: contentType || contentTypeOf(p.filename),
      });
      up.on('error', reject);
      up.on('finish', resolve);
      up.end(buffer);
    });
    bustHeroCache();
    return { restored: true };
  }

  await fsp.mkdir(path.join(UPLOADS_DIR, p.store), { recursive: true });
  // wx = اگر فایل هم‌نام ساخته شده، بازنویسی نکن
  try {
    await fsp.writeFile(diskPath(p.store, p.filename), buffer, { flag: 'wx' });
  } catch (e) {
    if (e && e.code === 'EEXIST') return { restored: false, reason: 'exists' };
    throw e;
  }
  return { restored: true };
};

module.exports = {
  ROOT, UPLOADS_DIR, TRASH_DIR, STORES, DISK_STORES, HERO_STORE, HERO_BUCKET,
  isDiskStore, isSafeName, keyOf, parseKey, publicUrl, contentTypeOf,
  diskPath, trashPath, relTrash,
  listStore, listAll, statAll, exists, readBuffer,
  writeTrash, readTrash, trashExists, removeTrash, trashStat, listTrashFiles,
  removeOriginal, restoreOriginal, bustHeroCache,
};