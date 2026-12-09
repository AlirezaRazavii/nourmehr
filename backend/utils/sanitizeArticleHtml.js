// backend/utils/sanitizeArticleHtml.js
/**
 * ⭐ پاکسازی HTML مقالات — سمت سرور (مرجع نهایی امنیت).
 *
 * چرا لازم است؟ چند نفر مقاله می‌نویسند و رندر ربات، HTML را خام چاپ می‌کند.
 * پاکسازی سمت مرورگر (DOMPurify) برای نمایش خوب است ولی «سرور هرگز نباید
 * به مرورگر اعتماد کند» — ورودی می‌تواند مستقیم از API آمده باشد.
 *
 * لیست مجاز، همان چیزی است که ادیتور TipTap تولید می‌کند (+ جدول برای قدم بعد).
 * هرچه بیرون از این لیست باشد حذف می‌شود؛ متنِ داخل تگ‌های حذف‌شده می‌ماند.
 */
const sanitizeHtml = require('sanitize-html');

const SITE_HOSTS = ['nourmehr.ir', 'www.nourmehr.ir'];

const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'strike',
  'mark', 'small', 'sub', 'sup', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a', 'img',
  'figure', 'figcaption', 'span', 'div',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col'
];

const ALLOWED_ATTRIBUTES = {
  '*': ['class', 'dir', 'title'],
  a: ['href', 'target', 'rel'],
  img: ['src', 'srcset', 'alt', 'width', 'height', 'loading', 'sizes'],
  th: ['colspan', 'rowspan'],
  td: ['colspan', 'rowspan'],
  col: ['span', 'width'],
  ol: ['start'],
  // ⭐ استایل فقط روی این تگ‌ها و فقط با ویژگی‌های لیست‌شده در allowedStyles
  span: ['style'],
  p: ['style'],
  h2: ['style'],
  h3: ['style'],
  h4: ['style'],
  h5: ['style'],
  h6: ['style']
};

// داخلی = مسیر نسبی، لنگر، ایمیل/تلفن، یا دامنهٔ خودمان
const isInternalHref = (href) => {
  const u = String(href || '').trim();
  if (!u) return false;
  if (u.startsWith('/') || u.startsWith('#')) return true;
  if (/^(mailto:|tel:)/i.test(u)) return true;
  try {
    const h = new URL(u).hostname.toLowerCase();
    return SITE_HOSTS.some((d) => h === d || h.endsWith('.' + d));
  } catch (e) {
    return false;
  }
};

const OPTIONS = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: ALLOWED_ATTRIBUTES,
  // ⭐ ftp و data عمداً مجاز نیستند
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  nestingLimit: 24,
  // ⭐ فقط این چهار ویژگی CSS و فقط با همین مقدارها عبور می‌کنند
  allowedStyles: {
    '*': {
      'color': [/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i],
      'background-color': [/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i],
      'font-size': [/^(?:0\.9|1\.25|1\.6)rem$/],
      'text-align': [/^(?:left|center|right)$/]
    }
  },
  transformTags: {
    // سیاست لینک: داخلی follow / خارجی nofollow + تب جدید
    a: (tagName, attribs) => {
      const out = { ...attribs };
      if (isInternalHref(out.href)) {
        out.target = '_self';
        out.rel = 'noopener';
      } else {
        out.target = '_blank';
        out.rel = 'noopener noreferrer nofollow';
      }
      return { tagName: 'a', attribs: out };
    }
  },
  // لینکی که href آن حذف شده (مثلاً javascript:) → فقط متنش بماند
  exclusiveFilter: (frame) => (frame.tag === 'a' && !frame.attribs.href ? 'excludeTag' : false)
};

const escapeAll = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/[\x27]/g, '&#39;');

/** HTML مقاله را پاک می‌کند. در خطای غیرمنتظره، همه‌چیز escape می‌شود (متن حفظ می‌شود). */
const sanitizeArticleHtml = (html) => {
  const raw = String(html || '');
  if (!raw.trim()) return '';
  try {
    return sanitizeHtml(raw, OPTIONS);
  } catch (e) {
    console.error('[sanitizeArticleHtml] fallback to escape:', e.message);
    return escapeAll(raw);
  }
};

/* --- پاکسازی JSON تیپ‌تپ: فقط آدرس‌های خطرناک در attrs حذف می‌شوند ---
   خودِ ادیتور با schema محدود است، ولی API می‌تواند JSON دلخواه بفرستد. */
const BAD_SCHEME = /^\s*(javascript|vbscript|data|file)\s*:/i;

const scrubTiptap = (node, depth = 0) => {
  if (!node || depth > 40) return node;
  if (Array.isArray(node)) return node.map((n) => scrubTiptap(n, depth + 1));
  if (typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (/^on/i.test(k)) continue;                 // onclick و امثالش
    if ((k === 'src' || k === 'href') && typeof v === 'string' && BAD_SCHEME.test(v)) continue;
    out[k] = scrubTiptap(v, depth + 1);
  }
  return out;
};

module.exports = { sanitizeArticleHtml, scrubTiptap, isInternalHref };