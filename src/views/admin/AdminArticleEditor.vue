<template>
  <div class="art-editor" v-if="loaded">
    <!-- هدر -->
    <div class="editor-header">
      <div class="header-right">
        <button class="btn ghost" @click="$router.push('/admin/articles')">← بازگشت</button>
        <h1>{{ isEdit ? 'ویرایش مقاله' : 'مقاله جدید' }}</h1>
        <span v-if="lastSavedAt" class="save-state">{{ autosaving ? 'در حال ذخیره…' : 'ذخیره‌شده ' + lastSavedAt }}</span>
      </div>
      <div class="header-actions">
        <button class="btn ghost" @click="showBotPreview = true">👁 چشم گوگل‌بات</button>
        <button class="btn primary" :disabled="saving" @click="save(false)">
          {{ saving ? 'در حال ذخیره…' : (form.status === 'published' ? 'ذخیره' : 'انتشار') }}
        </button>
      </div>
    </div>

    <div class="editor-grid">
      <!-- ================= ستون اصلی ================= -->
      <div class="editor-main">
        <!-- تب زبان با نقطه تکمیل -->
        <div class="lang-tabs">
          <button class="lang-tab" :class="{ active: activeLang === 'fa' }" @click="activeLang = 'fa'">
            فارسی <i class="dot" :class="completion.fa"></i>
          </button>
          <button class="lang-tab" :class="{ active: activeLang === 'en' }" @click="activeLang = 'en'">
            English <i class="dot" :class="completion.en"></i>
          </button>
        </div>

        <div class="panel">
          <!-- عنوان -->
          <div class="form-group">
            <label>عنوان {{ activeLang === 'fa' ? 'فارسی *' : 'انگلیسی' }}</label>
            <input v-model="form.title[activeLang]" type="text" dir="auto" :placeholder="activeLang === 'fa' ? 'عنوان مقاله' : 'English title'" />
          </div>

          <!-- اسلاگ مستقل هر زبان -->
          <div class="form-row">
            <div class="form-group">
              <label>اسلاگ {{ activeLang === 'fa' ? 'فارسی' : 'انگلیسی' }} (آدرس URL)</label>
              <input v-model="form.slug[activeLang]" type="text" dir="ltr" :placeholder="activeLang === 'fa' ? 'مثلاً: قالی-اصفهان' : 'e.g.: isfahan-carpet'" />
            </div>
            <div class="form-group">
              <label>پیش‌نمایش آدرس</label>
              <div class="url-preview" dir="ltr">nourmehr.ir/{{ activeLang }}/news/{{ form.slug[activeLang] || '…' }}</div>
            </div>
          </div>

          <!-- خلاصه -->
          <div class="form-group">
            <label>خلاصه (برای کارت و متا)</label>
            <textarea v-model="form.excerpt[activeLang]" rows="2" dir="auto"></textarea>
          </div>

          <!-- ادیتور تیپ‌تپ -->
          <div class="form-group">
            <div class="label-row">
              <label>محتوای کامل</label>
              <span class="word-count">{{ wordCount }} کلمه</span>
            </div>
<div class="toolbar" v-if="editor">
              <button type="button" class="tool" :class="{ active: editor.isActive('bold') }" @click="editor.chain().focus().toggleBold().run()" title="درشت (Ctrl+B)">B</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('italic') }" @click="editor.chain().focus().toggleItalic().run()" title="مورب (Ctrl+I)">I</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('underline') }" @click="editor.chain().focus().toggleUnderline().run()" title="زیرخط (Ctrl+U)"><u>U</u></button>
              <button type="button" class="tool" :class="{ active: editor.isActive('strike') }" @click="editor.chain().focus().toggleStrike().run()" title="خط‌خورده"><s>S</s></button>
              <button type="button" class="tool" :class="{ active: editor.isActive('highlight') }" @click="editor.chain().focus().toggleHighlight().run()" title="هایلایت">🖍</button>
              <select class="tool-select" :value="editor.getAttributes('textStyle').color || ''" @change="applyColor($event.target.value)" title="رنگ متن">
                <option value="">رنگ متن</option>
                <option v-for="c in TEXT_COLORS" :key="c.value" :value="c.value">{{ c.label }}</option>
              </select>
              <select class="tool-select" :value="editor.getAttributes('textStyle').fontSize || ''" @change="applySize($event.target.value)" title="اندازه متن">
                <option value="">اندازه</option>
                <option value="0.9rem">کوچک</option>
                <option value="1.25rem">بزرگ</option>
                <option value="1.6rem">درشت</option>
              </select>
              <span class="tool-sep"></span>
              <button type="button" class="tool" :class="{ active: editor.isActive({ textAlign: 'right' }) }" @click="editor.chain().focus().setTextAlign('right').run()" title="راست‌چین">⫸</button>
              <button type="button" class="tool" :class="{ active: editor.isActive({ textAlign: 'center' }) }" @click="editor.chain().focus().setTextAlign('center').run()" title="وسط‌چین">≡</button>
              <button type="button" class="tool" :class="{ active: editor.isActive({ textAlign: 'left' }) }" @click="editor.chain().focus().setTextAlign('left').run()" title="چپ‌چین">⫷</button>
              <button type="button" class="tool" @click="editor.chain().focus().unsetTextAlign().run()" title="حذف چینش">↺</button>
              <span class="tool-sep"></span>
              <button type="button" class="tool" :class="{ active: editor.isActive('heading', { level: 2 }) }" @click="editor.chain().focus().toggleHeading({ level: 2 }).run()" title="تیتر ۲ (در فهرست مطالب)">H2</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('heading', { level: 3 }) }" @click="editor.chain().focus().toggleHeading({ level: 3 }).run()" title="تیتر ۳">H3</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('heading', { level: 4 }) }" @click="editor.chain().focus().toggleHeading({ level: 4 }).run()" title="تیتر ۴">H4</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('paragraph') }" @click="editor.chain().focus().setParagraph().run()" title="متن معمولی">¶</button>
              <span class="tool-sep"></span>
              <button type="button" class="tool" :class="{ active: editor.isActive('bulletList') }" @click="editor.chain().focus().toggleBulletList().run()" title="لیست نقطه‌ای">•—</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('orderedList') }" @click="editor.chain().focus().toggleOrderedList().run()" title="لیست شماره‌دار">1.</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('blockquote') }" @click="editor.chain().focus().toggleBlockquote().run()" title="نقل‌قول">❝</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('code') }" @click="editor.chain().focus().toggleCode().run()" title="کد داخل خط">&lt;/&gt;</button>
              <button type="button" class="tool" :class="{ active: editor.isActive('codeBlock') }" @click="editor.chain().focus().toggleCodeBlock().run()" title="بلوک کد">▤</button>
              <button type="button" class="tool" @click="editor.chain().focus().setHorizontalRule().run()" title="خط جداکننده">―</button>
              <span class="tool-sep"></span>
              <button type="button" class="tool" :class="{ active: editor.isActive('link') }" @click="openLinkPicker" title="لینک داخلی (محصول/مقاله)">🔗+</button>
              <button type="button" class="tool" @click="openUrlDialog" title="لینک دلخواه / ویرایش لینک (Ctrl+K)">🌐</button>
              <button type="button" class="tool" :disabled="!editor.isActive('link')" @click="editor.chain().focus().extendMarkRange('link').unsetLink().run()" title="حذف لینک">🔗✕</button>
              <button type="button" class="tool" @click="triggerImageUpload" title="تصویر (WebP خودکار)">🖼</button>
              <input ref="imgInput" type="file" accept="image/*" style="display:none" @change="uploadImage" />
              <button type="button" class="tool" @click="openEmbedPicker" title="درج کارت محصول">🛍</button>
              <button type="button" class="tool" @click="openCategoryPicker" title="درج کارت دسته‌بندی">🗂</button>
              <span class="tool-sep"></span>
              <button type="button" class="tool" @click="editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()" title="درج جدول">▦</button>
              <template v-if="editor.isActive('table')">
                <button type="button" class="tool" @click="editor.chain().focus().addRowAfter().run()" title="افزودن ردیف پایین">＋↕</button>
                <button type="button" class="tool" @click="editor.chain().focus().addColumnAfter().run()" title="افزودن ستون">＋↔</button>
                <button type="button" class="tool" @click="editor.chain().focus().deleteRow().run()" title="حذف ردیف">－↕</button>
                <button type="button" class="tool" @click="editor.chain().focus().deleteColumn().run()" title="حذف ستون">－↔</button>
                <button type="button" class="tool" @click="editor.chain().focus().mergeOrSplit().run()" title="ادغام / تفکیک سلول">⧉</button>
                <button type="button" class="tool" :class="{ active: editor.isActive('tableHeader') }" @click="editor.chain().focus().toggleHeaderRow().run()" title="ردیف عنوان">▤</button>
                <button type="button" class="tool" @click="editor.chain().focus().deleteTable().run()" title="حذف کل جدول">✕▦</button>
              </template>
              <span class="tool-sep"></span>
              <button type="button" class="tool" :disabled="!editor.can().undo()" @click="editor.chain().focus().undo().run()" title="واگرد (Ctrl+Z)">↶</button>
              <button type="button" class="tool" :disabled="!editor.can().redo()" @click="editor.chain().focus().redo().run()" title="ازنو (Ctrl+Shift+Z)">↷</button>
            </div>
            <EditorContent v-if="editor" :editor="editor" class="tiptap-wrap" :dir="activeLang === 'fa' ? 'rtl' : 'ltr'" />
          </div>
        </div>

        <!-- پنل سئو -->
        <div class="panel">
          <h2 class="panel-title">🔎 سئو — {{ activeLang === 'fa' ? 'فارسی' : 'English' }}</h2>
          <div class="google-preview">
            <div class="gp-url" dir="ltr">nourmehr.ir › {{ activeLang }} › news › {{ form.slug[activeLang] || '…' }}</div>
            <div class="gp-title">{{ seoTitlePreview }}</div>
            <div class="gp-desc">{{ seoDescPreview }}</div>
          </div>
          <div class="form-group">
            <label>عنوان متا <span class="counter" :class="{ warn: form.seo[activeLang].title.length > 60 }">{{ form.seo[activeLang].title.length }}/60</span></label>
            <input v-model="form.seo[activeLang].title" type="text" dir="auto" placeholder="خالی = عنوان مقاله" />
          </div>
          <div class="form-group">
            <label>توضیحات متا <span class="counter" :class="{ warn: form.seo[activeLang].description.length > 160 }">{{ form.seo[activeLang].description.length }}/160</span></label>
            <textarea v-model="form.seo[activeLang].description" rows="2" dir="auto" placeholder="خالی = خلاصه مقاله"></textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>کلمه کلیدی کانونی</label>
              <input v-model="form.seo[activeLang].focusKeyword" type="text" dir="auto" />
            </div>
            <div class="form-group">
              <label>Canonical (اختیاری)</label>
              <input v-model="form.seo[activeLang].canonicalUrl" type="text" dir="ltr" placeholder="https://nourmehr.ir/..." />
            </div>
          </div>
          <label class="check-row">
            <input type="checkbox" v-model="form.seo[activeLang].noIndex" />
            این نسخه زبان از ایندکس خارج شود (noindex)
          </label>
        </div>

        <!-- FAQ -->
        <div class="panel">
          <div class="label-row">
            <h2 class="panel-title">❓ پرسش‌های متداول (FAQ)</h2>
            <button class="btn small" type="button" @click="addFaq">+ افزودن</button>
          </div>
          <p class="hint">سوالات پربازتاب کاربران را بنویسید — JSON-LD نوع FAQPage ساخته می‌شود و شانس ریچ‌ریزالت را بالا می‌برد.</p>
          <div v-for="(f, i) in form.faq" :key="i" class="faq-item">
            <div class="faq-head">
              <span>سوال {{ i + 1 }}</span>
              <button type="button" class="btn small danger" @click="form.faq.splice(i, 1)">حذف</button>
            </div>
            <div class="form-group"><label>سوال (فارسی)</label><input v-model="f.question.fa" type="text" dir="rtl" /></div>
            <div class="form-group"><label>پاسخ (فارسی)</label><textarea v-model="f.answer.fa" rows="2" dir="rtl"></textarea></div>
            <div class="form-row">
              <div class="form-group"><label>Question (EN)</label><input v-model="f.question.en" type="text" dir="ltr" /></div>
              <div class="form-group"><label>Answer (EN)</label><textarea v-model="f.answer.en" rows="2" dir="ltr"></textarea></div>
            </div>
          </div>
        </div>
      </div>

      <!-- ================= ستون کناری ================= -->
      <aside class="editor-aside">
        <!-- انتشار -->
        <div class="panel">
          <h2 class="panel-title">📌 انتشار</h2>
          <div class="form-group">
            <label>وضعیت</label>
            <select v-model="form.status">
              <option value="draft">پیش‌نویس</option>
              <option value="review">در انتظار بازبینی</option>
              <option value="scheduled">زمان‌بندی‌شده</option>
              <option value="published">منتشرشده</option>
              <option value="archived">آرشیو</option>
            </select>
          </div>
          <div v-if="form.status === 'scheduled' || form.status === 'published'" class="form-group">
            <label>تاریخ انتشار</label>
            <input v-model="publishAtInput" type="datetime-local" />
            <!-- پیش‌نمایش شمسی بدون هیچ کتابخانه‌ای -->
            <p v-if="jalaliPreview" class="jalali">🗓 {{ jalaliPreview }}</p>
          </div>
          <label class="check-row"><input type="checkbox" v-model="form.featured" /> نمایش در صفحه اصلی + هیروی رسانه (پست ویژه)</label>
        </div>

        <!-- دسته و نوع -->
        <div class="panel">
          <h2 class="panel-title">🗂 دسته‌بندی</h2>
          <div class="form-group">
            <label>نوع محتوا</label>
            <select v-model="form.type">
              <option value="news">خبر</option>
              <option value="event">رویداد</option>
              <option value="article">مقاله</option>
            </select>
          </div>
          <div class="form-group">
            <label>دسته</label>
            <select v-model="form.category">
              <option :value="null">— بدون دسته —</option>
              <option v-for="c in categories" :key="c._id" :value="c._id">{{ c.name?.fa || c.slug }}</option>
            </select>
          </div>
          <div class="form-group">
            <label>تگ‌ها (با کاما جدا کنید)</label>
            <input v-model="tagsInput" type="text" dir="auto" placeholder="قالی, میناکاری, اصفهان" @blur="parseTags" />
          </div>
        </div>

        <!-- تصویر شاخص -->
        <div class="panel">
          <h2 class="panel-title">🖼 تصویر شاخص</h2>
          <img v-if="form.image" :src="getImageUrl(form.image)" class="cover-preview" alt="cover" />
          <button class="btn small" type="button" @click="triggerCoverUpload">{{ form.image ? 'تغییر تصویر' : 'آپلود تصویر' }}</button>
          <button v-if="form.image" class="btn small danger" type="button" @click="form.image = ''; form.imageVariants = []">حذف</button>
          <input ref="coverInput" type="file" accept="image/*" style="display:none" @change="uploadCover" />
          <div class="form-group" style="margin-top:10px">
            <label>متن جایگزین (alt)</label>
            <input v-model="form.imageAlt[activeLang]" type="text" dir="auto" />
          </div>
          <p v-if="form.imageVariants?.length" class="hint">✓ {{ form.imageVariants.length }} عرض WebP تولید شد (srcset)</p>
        </div>

        <!-- لینک‌های دستی (فاز ۳) -->
        <div class="panel">
          <div class="label-row">
            <h2 class="panel-title">🔗 لینک‌های دستی</h2>
          </div>
          <p class="hint">لینک‌هایی که زیر مقاله نمایش داده می‌شوند — با عنوان دوزبانه. مقصد: دسته‌بندی، محصول یا URL آزاد. (حداکثر ۶)</p>

          <div class="form-group">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <input v-model="linkDraft.titleFa" type="text" dir="rtl" placeholder="عنوان فارسی — مثلاً: محصولات الماس‌تراش" />
              <input v-model="linkDraft.titleEn" type="text" dir="ltr" placeholder="English title (اختیاری)" />
            </div>
          </div>

          <div class="form-group">
            <select v-model="linkDraft.type">
              <option value="category">📁 دسته‌بندی</option>
              <option value="product">🛒 محصول</option>
              <option value="url">🔗 URL آزاد</option>
            </select>
          </div>

          <div v-if="linkDraft.type === 'url'" class="form-group">
            <input v-model="linkDraft.url" type="text" dir="ltr" placeholder="https://nourmehr.ir/... یا /fa/collection/..." />
          </div>

          <div v-else class="form-group" style="position:relative">
            <input v-model="targetSearch" type="text" :placeholder="linkDraft.type === 'category' ? 'جستجوی دسته‌بندی…' : 'جستجوی محصول…'" @input="searchTarget" />
            <div v-if="targetResults.length" class="search-dropdown">
              <button v-for="t in targetResults" :key="t.id" type="button" @click="pickTarget(t)">
                {{ t.title }} <small v-if="t.slug" dir="ltr">{{ t.slug }}</small>
              </button>
            </div>
          </div>

          <div v-if="linkDraft.category || linkDraft.product" class="related-item">
            <span>🎯 {{ linkDraft.type === 'category' ? linkDraft.categoryTitle : linkDraft.productTitle }}</span>
            <button type="button" class="btn small danger" @click="clearTarget">✕</button>
          </div>

          <button type="button" class="btn small primary" style="margin-top:10px" @click="addManualLink">+ افزودن لینک</button>

          <div v-for="(l, i) in form.manualLinks" :key="i" class="related-item" style="margin-top:6px">
            <span>{{ linkIcon(l.type) }} {{ l.title.fa || l.title.en || 'بدون عنوان' }}<small v-if="linkTargetLabel(l)" style="display:block;opacity:.55;font-size:.72rem;margin-top:2px">{{ linkTargetLabel(l) }}</small></span>
            <button type="button" class="btn small danger" @click="form.manualLinks.splice(i, 1)">✕</button>
          </div>
        </div>

                <!-- مقالات مرتبط (انتخاب دستی) -->
        <div class="panel">
          <div class="label-row">
            <h2 class="panel-title">🔗 مقالات مرتبط</h2>
          </div>
          <p class="hint">فقط مقالاتی که اینجا انتخاب می‌کنی نمایش داده می‌شوند؛ اگر خالی بماند هیچ مقاله‌ای نشان داده نمی‌شود. (حداکثر ۶)</p>
          <div class="form-group" style="position:relative">
            <input v-model="relatedSearch" type="text" placeholder="جستجوی مقاله…" @input="searchRelated" />
            <div v-if="relatedResults.length" class="search-dropdown">
              <button v-for="a in relatedResults" :key="a.id" type="button" @click="addRelated(a)">
                {{ a.title }} <small v-if="a.slug" dir="ltr">{{ a.slug }}</small>
              </button>
            </div>
          </div>
          <div v-for="(r, i) in form.relatedArticles" :key="r._id" class="related-item">
            <span>{{ r.title }}</span>
            <button type="button" class="btn small danger" @click="form.relatedArticles.splice(i, 1)">✕</button>
          </div>
        </div>

                <!-- قبلی/بعدی (اورراید دستی — فاز ۲) -->
        <div class="panel">
          <div class="label-row">
            <h2 class="panel-title">⏮️⏭️ مقاله قبلی / بعدی (دستی)</h2>
          </div>
          <p class="hint">اگر خالی بمانند، قبلی/بعدی خودکار بر اساس تاریخ انتشار انتخاب می‌شود. با انتخاب دستی، دقیقاً همان مقاله نمایش داده می‌شود.</p>

          <div class="form-group" style="position:relative">
            <input v-model="adjSearch.prevArticle" type="text" placeholder="جستجو برای مقاله قبلی…" @input="searchAdjacent('prevArticle')" />
            <div v-if="adjResults.prevArticle.length" class="search-dropdown">
              <button v-for="a in adjResults.prevArticle" :key="a.id" type="button" @click="pickAdjacent('prevArticle', a)">
                {{ a.title }} <small v-if="a.slug" dir="ltr">{{ a.slug }}</small>
              </button>
            </div>
            <div v-if="form.prevArticle" class="related-item">
              <span>{{ form.prevArticle.title }}</span>
              <button type="button" class="btn small danger" @click="clearAdjacent('prevArticle')">✕</button>
            </div>
          </div>

          <div class="form-group" style="position:relative">
            <input v-model="adjSearch.nextArticle" type="text" placeholder="جستجو برای مقاله بعدی…" @input="searchAdjacent('nextArticle')" />
            <div v-if="adjResults.nextArticle.length" class="search-dropdown">
              <button v-for="a in adjResults.nextArticle" :key="a.id" type="button" @click="pickAdjacent('nextArticle', a)">
                {{ a.title }} <small v-if="a.slug" dir="ltr">{{ a.slug }}</small>
              </button>
            </div>
            <div v-if="form.nextArticle" class="related-item">
              <span>{{ form.nextArticle.title }}</span>
              <button type="button" class="btn small danger" @click="clearAdjacent('nextArticle')">✕</button>
            </div>
          </div>
        </div>

        <!-- تاریخچه نسخه‌ها -->

        <!-- تاریخچه نسخه‌ها -->
        <div v-if="isEdit && form.revisions?.length" class="panel">
          <h2 class="panel-title">🕘 تاریخچه نسخه‌ها</h2>
          <div class="revisions-list">
            <div v-for="(rev, i) in [...form.revisions].reverse().slice(0, 8)" :key="i" class="rev-item">
              <div class="rev-info">
                <b>{{ rev.savedBy || '—' }}</b>
                <span>{{ fmtRevDate(rev.savedAt) }}</span>
                <small v-if="rev.note">{{ rev.note }}</small>
              </div>
              <button class="btn small" type="button" @click="restoreRev(form.revisions.length - 1 - i)">بازگردانی</button>
            </div>
          </div>
        </div>
      </aside>
    </div>

    <!-- مودال پیش‌نمایش گوگل‌بات -->
    <div v-if="showBotPreview" class="modal-backdrop" @click.self="showBotPreview = false">
      <div class="modal">
        <div class="modal-head">
          <b>👁 پیش‌نمایش چشم گوگل‌بات {{ activeLang === 'fa' ? '(فارسی)' : '(English)' }}</b>
          <button class="btn small" @click="showBotPreview = false">بستن ✕</button>
        </div>
        <p class="hint">این دقیقاً همان HTML است که ربات گوگل می‌بیند — تضمین هم‌ارزی با همین تست روزانه چک می‌شود.</p>
        <div v-if="botHtml" class="bot-frame"><iframe :srcdoc="botHtml" title="bot preview"></iframe></div>
        <div v-else class="bot-loading">در حال ساخت پیش‌نمایش… (اول یک بار ذخیره کنید)</div>
      </div>
    </div>

    <!-- مودال انتخاب لینک داخلی -->
    <div v-if="showLinkPicker" class="modal-backdrop" @click.self="showLinkPicker = false">
      <div class="modal">
        <div class="modal-head">
          <b>🔗 درج لینک داخلی</b>
          <button class="btn small" @click="showLinkPicker = false">بستن ✕</button>
        </div>
        <div class="form-group">
          <input v-model="linkQuery" type="text" placeholder="جستجوی محصول یا مقاله…" @input="searchLinks" />
        </div>
        <div class="link-results">
          <button v-for="item in linkResults" :key="item.type + item.id" type="button" class="link-item" @click="insertLink(item)">
            <span class="type-chip" :class="item.type">{{ item.type === 'product' ? 'محصول' : 'مقاله' }}</span>
            {{ item.title }}
          </button>
        </div>
      </div>
    </div>
    <!-- ⭐ مودال لینک دلخواه (URL آزاد) -->
    <div v-if="showUrlDialog" class="modal-backdrop" @click.self="showUrlDialog = false">
      <div class="modal url-modal">
        <div class="modal-head">
          <b>🌐 لینک دلخواه</b>
          <button class="btn small" @click="showUrlDialog = false">بستن ✕</button>
        </div>
        <div class="form-group">
          <label>آدرس لینک</label>
          <input v-model="urlInput" type="text" dir="ltr" placeholder="https://example.com یا /fa/product/…" @keyup.enter="applyUrl" />
        </div>
        <div v-if="urlIsExternal" class="url-tab-row">
          <label class="url-check">
            <input v-model="urlNewTab" type="checkbox" />
            <span>در تب جدید باز شود</span>
          </label>
          <span class="url-hint">لینک خارجی خودکار nofollow می‌گیرد.</span>
        </div>
        <p v-else class="url-hint">لینک داخلی: همان تب و بدون nofollow (برای سئو بهتر).</p>
        <span v-if="urlError" class="url-error">{{ urlError }}</span>
        <div class="url-actions">
          <button class="btn primary" @click="applyUrl">ذخیره لینک</button>
          <button class="btn danger" :disabled="!editor || !editor.isActive('link')" @click="removeLinkAtCursor">حذف لینک</button>
        </div>
        <p class="url-hint">اگر متنی را انتخاب کرده باشید، لینک روی همان متن می‌نشیند.</p>
      </div>
    </div>
    <!-- ⭐ مودال انتخاب محصول برای درج کارت -->
    <div v-if="showEmbedPicker" class="modal-backdrop" @click.self="showEmbedPicker = false">
      <div class="modal url-modal">
        <div class="modal-head">
          <b>🛍 درج کارت محصول</b>
          <button class="btn small" @click="showEmbedPicker = false">بستن ✕</button>
        </div>
        <div class="form-group">
          <input v-model="embedQuery" type="text" placeholder="نام محصول را جستجو کنید…" @input="searchEmbed" />
        </div>
        <div class="link-results">
          <button v-for="item in embedResults" :key="item.id" type="button" class="link-item" @click="insertEmbed(item)">
            <span class="type-chip product">محصول</span>
            {{ item.title }}
          </button>
        </div>
        <p class="url-hint">کارت وسط متن درج می‌شود. در صفحهٔ مقاله با عکس و قیمت نمایش داده خواهد شد.</p>
      </div>
    </div>
    <!-- ⭐ مودال انتخاب دسته‌بندی برای درج کارت -->
    <div v-if="showCategoryPicker" class="modal-backdrop" @click.self="showCategoryPicker = false">
      <div class="modal url-modal">
        <div class="modal-head">
          <b>🗂 درج کارت دسته‌بندی</b>
          <button class="btn small" @click="showCategoryPicker = false">بستن ✕</button>
        </div>
        <div class="form-group">
          <input v-model="categoryQuery" type="text" placeholder="جستجوی دسته‌بندی…" />
        </div>
        <div class="link-results">
          <button v-for="c in embedCategoryList" :key="c._id || c.slug" type="button" class="link-item" @click="insertCategoryEmbed(c)">
            <span class="type-chip">دسته</span>
            {{ catLabel(c) }}
          </button>
        </div>
        <p v-if="embedCategoriesLoading" class="url-hint">در حال بارگذاری دسته‌بندی‌ها…</p>
        <p v-else-if="!embedCategoryList.length" class="url-hint">دسته‌ای یافت نشد.</p>
        <p class="url-hint">کارت به صفحهٔ محصولاتِ همان دسته لینک می‌شود.</p>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * AdminArticleEditor — ادیتور مقالات
 *
 * امکانات:
 *  ۱) اسلاگ مستقل fa/en با پیش‌نمایش زنده URL و ۳۰۱ خودکار هنگام تغییر
 *  ۲) ذخیره خودکار ۲ ثانیه‌ای (autosave بدون ثبت نسخه) + ذخیره دستی (ثبت نسخه)
 *  ۳) تاریخچه نسخه‌ها + بازگردانی
 *  ۴) FAQ دوزبانه (JSON-LD FAQPage)
 *  ۵) محصولات مرتبط (لینک‌سازی داخلی)
 *  ۶) آپلود تصویر با پایپ‌لاین sharp (WebP چندعرضی)
 *  ۷) دکمه «چشم گوگل‌بات» — همان HTML ربات در iframe
 *  ۸) انتخاب‌گر لینک داخلی در نوار ابزار
 *  ۹) پیش‌نمایش شمسی تاریخ انتشار (Intl — بدون کتابخانه)
 */
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { useEditor, EditorContent } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import ImageExtension from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'
import { TextStyleKit } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import EmbedCard from '../../components/editor/EmbedCard'
import { getPublicCategories } from '../../services/categoryApi'
import { TableKit } from '@tiptap/extension-table'
import {
  adminGetArticle, adminCreateArticle, adminUpdateArticle,
  adminUploadArticleImage, adminLinkSearch, adminRestoreRevision, adminBotPreview,
  adminGetCategories
} from '../../services/articleApi'
import { getImageUrl } from '../../utils/imageUrl'

const route = useRoute()
const isEdit = Boolean(route.params.id)

const loaded = ref(false)
const saving = ref(false)
const autosaving = ref(false)
const lastSavedAt = ref('')
const showBotPreview = ref(false)
const showLinkPicker = ref(false)
const showUrlDialog = ref(false)
const urlInput = ref('')
const urlNewTab = ref(true)
const urlError = ref('')
const botHtml = ref('')

const activeLang = ref('fa')
const categories = ref([])
const tagsInput = ref('')
// لینک‌های دستی (فاز ۳)
const linkDraft = reactive({
  titleFa: '', titleEn: '', type: 'category',
  category: null, categoryTitle: '', product: null, productTitle: '', url: ''
})
const targetSearch = ref('')
const targetResults = ref([])
let targetTimer = null
const relatedSearch = ref('')
const relatedResults = ref([])
// قبلی/بعدی (اورراید دستی)
const adjSearch = reactive({ prevArticle: '', nextArticle: '' })
const adjResults = reactive({ prevArticle: [], nextArticle: [] })
const adjTimers = { prevArticle: null, nextArticle: null }
const linkQuery = ref('')
const linkResults = ref([])
const publishAtInput = ref('')

const form = reactive({
  title: { fa: '', en: '' },
  slug: { fa: '', en: '' },
  excerpt: { fa: '', en: '' },
  image: '',
  imageVariants: [],
  imageAlt: { fa: '', en: '' },
  type: 'news',
  category: null,
  tags: [],
  status: 'draft',
  publishedAt: null,
  featured: false,
  faq: [],
  manualLinks: [], // [{ title:{fa,en}, type, category, categoryTitle, product, productTitle, url }]
  relatedArticles: [], // [{ _id, title }]
  prevArticle: null, // { _id, title } — null یعنی خودکار
  nextArticle: null, // { _id, title } — null یعنی خودکار
  revisions: [],
  seo: {
    fa: { title: '', description: '', focusKeyword: '', canonicalUrl: '', noIndex: false },
    en: { title: '', description: '', focusKeyword: '', canonicalUrl: '', noIndex: false }
  }
})

/* ------------------------------ نقطه تکمیل زبان ------------------------------ */
const completion = computed(() => {
  const grade = (lang) => {
    const t = form.title[lang], c = contentHtml[lang]
    if (t && c && form.excerpt[lang] && form.slug[lang]) return 'full'
    if (t && c) return 'partial'
    return 'empty'
  }
  return { fa: grade('fa'), en: grade('en') }
})

const editor = useEditor({
  content: '',
  extensions: [
    StarterKit.configure({
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' }
      }
    }),
    ImageExtension,
    // ⭐ رنگ و اندازه متن (روی <span style="..."> می‌نشیند)
    TextStyleKit,
    // ⭐ چینش — types پیش‌فرض خالی است، باید صریح داده شود
    TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right'] }),
    Highlight.configure({ multicolor: false }),
    // ⭐ جدول — resizable:false تا عرض ستون‌ها ثابتِ پیکسلی ذخیره نشود
    //    و جدول در موبایل روان (fluid) بماند. renderWrapper برای اسکرول افقی.
    TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
    EmbedCard,
    Placeholder.configure({ placeholder: 'نوشتن را شروع کنید…' })
  ],
  editorProps: {
    attributes: { class: 'tiptap-content' },
    handleKeyDown: (view, event) => {
      if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
        event.preventDefault()
        openUrlDialog()
        return true
      }
      return false
    }
  },
  onUpdate: () => { touchAutosave() }
})

// HTML فعلی هر زبان — ادیتور تک‌نمونه‌ای بین زبان‌ها سوییچ می‌شود
const contentStore = reactive({ fa: { tiptap: null, html: '' }, en: { tiptap: null, html: '' } })
const contentHtml = contentStore

const switchLangContent = (lang) => {
  if (!editor.value) return
  // ذخیره زبان فعلی
  contentStore[lang === 'fa' ? 'en' : 'fa'] = {
    tiptap: editor.value.getJSON(),
    html: editor.value.getHTML()
  }
  // بارگذاری زبان جدید
  editor.value.commands.setContent(contentStore[lang]?.tiptap || contentStore[lang]?.html || '', false)
}
watch(activeLang, switchLangContent)

const wordCount = computed(() => {
  const text = editor.value?.getText() || ''
  return text.trim() ? text.trim().split(/\s+/).length : 0
})

/* ------------------------------ اسلاگ خودکار ------------------------------ */
const slugify = (s) => String(s || '').toLowerCase().trim()
  .replace(/\s+/g, '-').replace(/[^a-z0-9\u0600-\u06FF-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '')

// اگر اسلاگ هنوز «خودکار» است (دست‌کاری نشده)، با تغییر عنوان به‌روز می‌شود
watch(() => form.title.fa, (v, old) => {
  if (form.slug.fa === slugify(old)) form.slug.fa = slugify(v)
})
watch(() => form.title.en, (v, old) => {
  if (form.slug.en === slugify(old)) form.slug.en = slugify(v || form.title.fa)
})

/* ------------------------------ پیش‌نمایش‌ها ------------------------------ */
const seoTitlePreview = computed(() =>
  (form.seo[activeLang.value].title || form.title[activeLang.value] || 'عنوان مقاله').slice(0, 62) + ' | نورمهر'
)
const seoDescPreview = computed(() =>
  (form.seo[activeLang.value].description || form.excerpt[activeLang.value] || 'توضیحات متا…').slice(0, 165)
)

const jalaliPreview = computed(() => {
  if (!publishAtInput.value) return ''
  try {
    // تاریخ شمسی بدون کتابخانه — Intl خودش تقویم فارسی را دارد
    return new Date(publishAtInput.value).toLocaleString('fa-IR', { dateStyle: 'full', timeStyle: 'short' })
  } catch { return '' }
})

watch(publishAtInput, (v) => {
  if (v) form.publishedAt = new Date(v).toISOString()
})

/* ------------------------------ ذخیره خودکار ------------------------------ */
let autosaveTimer = null
let suspendWatch = false // هنگام اعمال پاسخ سرور، واچ را موقتاً خاموش می‌کنیم (جلوگیری از لوپ autosave)
const dirty = ref(false)

const touchAutosave = () => {
  if (suspendWatch) return
  dirty.value = true
  if (!isEdit) return // مقاله جدید: هنوز id نداریم
  clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => doSave(true), 2000)
}

const collectPayload = (autosave) => {
  // محتوای زبان فعال را هم از ادیتور بردار
  if (editor.value) {
    contentStore[activeLang.value] = { tiptap: editor.value.getJSON(), html: editor.value.getHTML() }
  }
  return {
    title: { ...form.title },
    slug: { ...form.slug },
    excerpt: { ...form.excerpt },
    content: JSON.parse(JSON.stringify(contentStore)),
    image: form.image,
    imageVariants: form.imageVariants,
    imageAlt: { ...form.imageAlt },
    type: form.type,
    category: form.category || null,
    tags: form.tags,
    status: form.status,
    publishedAt: form.publishedAt,
    featured: form.featured,
    faq: form.faq,
    manualLinks: form.manualLinks.map(l => ({
      title: { fa: l.title.fa, en: l.title.en },
      type: l.type,
      category: l.type === 'category' ? l.category : null,
      product: l.type === 'product' ? l.product : null,
      url: l.type === 'url' ? l.url : ''
    })),
    relatedArticles: form.relatedArticles.map(r => r._id),
    prevArticle: form.prevArticle?._id || null,
    nextArticle: form.nextArticle?._id || null,
    seo: form.seo,
    autosave
  }
}

const doSave = async (autosave) => {
  if (autosave) autosaving.value = true; else saving.value = true
  try {
    const res = isEdit
      ? await adminUpdateArticle(route.params.id, collectPayload(autosave))
      : await adminCreateArticle(collectPayload(false))
    if (res.success) {
      lastSavedAt.value = new Date().toLocaleTimeString('fa-IR')
      suspendWatch = true
      if (!isEdit) {
        // مقاله تازه ساخته شد → به حالت ویرایش برو (تا autosave و نسخه‌ها کار کند)
        window.location.href = `/admin/articles/${res.data._id}/edit`
        return
      }
      if (!autosave) {
        form.revisions = res.data.revisions || form.revisions
        dirty.value = false
      }
      await nextTick()
      suspendWatch = false
    }
  } finally {
    autosaving.value = false
    saving.value = false
  }
}

const save = async (autosave) => doSave(autosave)

onBeforeUnmount(() => {
  clearTimeout(autosaveTimer)
  // ذخیره آخرین تغییرات معلق هنگام خروج
  if (isEdit && dirty.value) doSave(true).catch(() => {})
})

/* ------------------------------ آپلود تصاویر ------------------------------ */
const imgInput = ref(null)
const coverInput = ref(null)
const triggerImageUpload = () => imgInput.value?.click()
const triggerCoverUpload = () => coverInput.value?.click()

const uploadImage = async (e) => {
  const file = e.target.files?.[0]
  if (!file) return
  const alt = prompt('متن جایگزین (alt) تصویر چیست؟\nبرای سئو حیاتی است:') || ''
  const res = await adminUploadArticleImage(file, alt)
  if (res.success) {
    editor.value?.chain().focus().setImage({ src: res.url, alt }).run()
  }
  e.target.value = ''
}

const uploadCover = async (e) => {
  const file = e.target.files?.[0]
  if (!file) return
  const alt = form.imageAlt.fa || form.title.fa
  const res = await adminUploadArticleImage(file, alt)
  if (res.success) {
    form.image = res.url
    form.imageVariants = res.variants || []
  }
  e.target.value = ''
}

/* ------------------------------ لینک داخلی ------------------------------ */
let linkTimer = null
const openLinkPicker = () => { showLinkPicker.value = true; linkQuery.value = '' }
const searchLinks = () => {
  clearTimeout(linkTimer)
  linkTimer = setTimeout(async () => {
    if (linkQuery.value.trim().length < 2) { linkResults.value = []; return }
    const res = await adminLinkSearch(linkQuery.value.trim())
    if (res.success) linkResults.value = res.data
  }, 300)
}
const insertLink = (item) => {
  const lang = activeLang.value
  const url = item.type === 'product'
    ? `/${lang}/product/${encodeURIComponent(item.slug)}`
    : `/${lang}/news/${encodeURIComponent(item.slug)}`
  editor.value?.chain().focus().extendMarkRange('link')
    .setLink({ href: url, target: '_self', rel: 'noopener' }).run()
  showLinkPicker.value = false
}

const SITE_HOSTS = ['nourmehr.ir', 'www.nourmehr.ir']

// داخلی = مسیر نسبی، لنگر، ایمیل/تلفن، یا دامنهٔ خودمان
const isInternalUrl = (u) => {
  if (u.startsWith('/') || u.startsWith('#')) return true
  if (/^(mailto:|tel:)/i.test(u)) return true
  try {
    const h = new URL(u).hostname.toLowerCase()
    return SITE_HOSTS.some((d) => h === d || h.endsWith('.' + d))
  } catch (e) { return false }
}

// اعتبارسنجی + نرمال‌سازی — جلوی javascript: و data: گرفته می‌شود
const normalizeUrl = (raw) => {
  let u = String(raw || '').trim()
  if (!u) return { error: 'آدرس لینک را وارد کنید' }
  if (/^(javascript|data|vbscript|file):/i.test(u)) return { error: 'این نوع آدرس مجاز نیست' }
  if (u.startsWith('/') || u.startsWith('#')) return { url: u }
  if (/^(mailto:|tel:)/i.test(u)) return { url: u }
  if (!/^https?:\/\//i.test(u)) {
    if (/^[\w.-]+\.[a-z]{2,}([/?#]|$)/i.test(u)) u = 'https://' + u
    else return { error: 'آدرس باید با https:// یا / شروع شود' }
  }
  try { new URL(u) } catch (e) { return { error: 'آدرس معتبر نیست' } }
  return { url: u }
}

const openUrlDialog = () => {
  const attrs = editor.value?.getAttributes('link') || {}
  urlInput.value = attrs.href || ''
  urlNewTab.value = attrs.target ? attrs.target === '_blank' : true
  urlError.value = ''
  showUrlDialog.value = true
}

const urlIsExternal = computed(() => {
  const r = normalizeUrl(urlInput.value)
  return !r.error && !isInternalUrl(r.url)
})

const applyUrl = () => {
  const res = normalizeUrl(urlInput.value)
  if (res.error) { urlError.value = res.error; return }
  const internal = isInternalUrl(res.url)
  // داخلی: همان تب + follow · خارجی: تب جدید + nofollow
  const target = internal ? '_self' : (urlNewTab.value ? '_blank' : '_self')
  const rel = internal ? 'noopener' : (target === '_blank' ? 'noopener noreferrer nofollow' : 'noopener nofollow')
  editor.value?.chain().focus().extendMarkRange('link')
    .setLink({ href: res.url, target: target, rel: rel }).run()
  showUrlDialog.value = false
}

const removeLinkAtCursor = () => {
  editor.value?.chain().focus().extendMarkRange('link').unsetLink().run()
  showUrlDialog.value = false
}

/* --------------------- ⭐ رنگ / اندازه متن --------------------- */
// پالت محدود هم‌خوان با برند — مقدارها باید با لیست مجاز سرور یکی باشند
const TEXT_COLORS = [
  { label: 'طلایی', value: '#c5a059' },
  { label: 'طلایی روشن', value: '#facc6b' },
  { label: 'سفید', value: '#ffffff' },
  { label: 'خاکستری', value: '#9ca3af' },
  { label: 'سبز', value: '#22c55e' },
  { label: 'قرمز', value: '#ef4444' },
  { label: 'آبی', value: '#60a5fa' }
]

const applyColor = (value) => {
  if (!editor.value) return
  if (!value) editor.value.chain().focus().unsetColor().run()
  else editor.value.chain().focus().setColor(value).run()
}

const applySize = (value) => {
  if (!editor.value) return
  if (!value) editor.value.chain().focus().unsetFontSize().run()
  else editor.value.chain().focus().setFontSize(value).run()
}

const showEmbedPicker = ref(false)
const embedQuery = ref('')
const embedResults = ref([])
let embedTimer = null

const openEmbedPicker = () => {
  embedQuery.value = ''
  embedResults.value = []
  showEmbedPicker.value = true
}

const searchEmbed = () => {
  clearTimeout(embedTimer)
  embedTimer = setTimeout(async () => {
    const q = embedQuery.value.trim()
    if (q.length < 2) { embedResults.value = []; return }
    try {
      const res = await adminLinkSearch(q)
      if (res.success) embedResults.value = (res.data || []).filter((i) => i.type === 'product')
    } catch (e) { embedResults.value = [] }
  }, 300)
}

const insertEmbed = (item) => {
  const slug = item && item.slug
  if (!slug || !editor.value) return
  const lang = activeLang.value
  editor.value.chain().focus().insertContent({
    type: 'embedCard',
    attrs: {
      kind: 'product',
      href: `/${lang}/product/${encodeURIComponent(slug)}`,
      label: item.title || ''
    }
  }).run()
  showEmbedPicker.value = false
}

/* --------------------- ⭐ کارت دسته‌بندی داخل مقاله --------------------- */
const showCategoryPicker = ref(false)
const categoryQuery = ref('')
// ⭐ دسته‌بندی «محصولات» — جدا از categories که دسته‌بندی مقالات است
const embedCategories = ref([])
const embedCategoriesLoading = ref(false)

const catLabel = (c) => {
  const n = c && c.name
  if (!n) return ''
  return typeof n === 'string' ? n : (n.fa || n.en || '')
}

// ⭐ دسته‌های «محصولات» از /api/categories می‌آید (همان منبع صفحهٔ اصلی)
//    categories در این فایل، دسته‌بندی مقالات است — برای کارت محصول به کار نمی‌آید
const embedCategoryList = computed(() => {
  const q = categoryQuery.value.trim().toLowerCase()
  const list = (embedCategories.value || []).filter((c) => c && c.slug)
  if (!q) return list
  return list.filter((c) => catLabel(c).toLowerCase().includes(q) || String(c.slug).toLowerCase().includes(q))
})

const openCategoryPicker = async () => {
  categoryQuery.value = ''
  showCategoryPicker.value = true
  if (embedCategories.value.length) return
  embedCategoriesLoading.value = true
  try {
    embedCategories.value = (await getPublicCategories()) || []
  } catch (e) {
    embedCategories.value = []
  } finally {
    embedCategoriesLoading.value = false
  }
}

const insertCategoryEmbed = (c) => {
  const slug = c && c.slug
  if (!slug || !editor.value) return
  const lang = activeLang.value
  editor.value.chain().focus().insertContent({
    type: 'embedCard',
    attrs: {
      kind: 'category',
      href: `/${lang}/products?category=${encodeURIComponent(slug)}`,
      label: catLabel(c) || slug
    }
  }).run()
  showCategoryPicker.value = false
}

/* ------------------------------ لینک‌های دستی (فاز ۳) ------------------------------ */
const searchTarget = () => {
  clearTimeout(targetTimer)
  targetTimer = setTimeout(async () => {
    if (targetSearch.value.trim().length < 2) { targetResults.value = []; return }
    const res = await adminLinkSearch(targetSearch.value.trim())
    if (res.success) targetResults.value = res.data.filter(x => x.type === linkDraft.type)
  }, 300)
}
const pickTarget = (t) => {
  // توجه: linkSearch فیلد را id برمی‌گرداند نه _id
  if (linkDraft.type === 'category') {
    linkDraft.category = t.id
    linkDraft.categoryTitle = t.title
  } else {
    linkDraft.product = t.id
    linkDraft.productTitle = t.title
  }
  targetSearch.value = ''
  targetResults.value = []
}
const clearTarget = () => {
  linkDraft.category = null; linkDraft.categoryTitle = ''
  linkDraft.product = null; linkDraft.productTitle = ''
}
const linkIcon = (t) => (t === 'category' ? '📁' : t === 'product' ? '🛒' : '🔗')
const linkTargetLabel = (l) => {
  if (l.type === 'category') return l.categoryTitle
  if (l.type === 'product') return l.productTitle
  return l.url
}
const addManualLink = () => {
  if (form.manualLinks.length >= 6) return alert('حداکثر ۶ لینک مجاز است')
  if (!linkDraft.titleFa.trim() && !linkDraft.titleEn.trim()) return alert('عنوان لینک (فارسی یا انگلیسی) الزامی است')
  if (linkDraft.type === 'category' && !linkDraft.category) return alert('دسته‌بندی مقصد را از جستجو انتخاب کن')
  if (linkDraft.type === 'product' && !linkDraft.product) return alert('محصول مقصد را از جستجو انتخاب کن')
  if (linkDraft.type === 'url') {
    const u = linkDraft.url.trim()
    if (!u) return alert('URL مقصد را وارد کن')
    if (!/^https?:\/\//i.test(u) && !u.startsWith('/')) return alert('URL باید با https:// یا http:// یا / شروع شود')
  }
  form.manualLinks.push({
    title: { fa: linkDraft.titleFa.trim(), en: linkDraft.titleEn.trim() },
    type: linkDraft.type,
    category: linkDraft.type === 'category' ? linkDraft.category : null,
    categoryTitle: linkDraft.type === 'category' ? linkDraft.categoryTitle : '',
    product: linkDraft.type === 'product' ? linkDraft.product : null,
    productTitle: linkDraft.type === 'product' ? linkDraft.productTitle : '',
    url: linkDraft.type === 'url' ? linkDraft.url.trim() : ''
  })
  linkDraft.titleFa = ''
  linkDraft.titleEn = ''
  linkDraft.url = ''
  clearTarget()
}

/* ------------------------------ مقالات مرتبط (دستی) ------------------------------ */
let relatedTimer = null
const searchRelated = () => {
  clearTimeout(relatedTimer)
  relatedTimer = setTimeout(async () => {
    if (relatedSearch.value.trim().length < 2) { relatedResults.value = []; return }
    const res = await adminLinkSearch(relatedSearch.value.trim())
    if (res.success) relatedResults.value = res.data.filter(x => x.type === 'article')
  }, 300)
}
const addRelated = (a) => {
  // توجه: linkSearch فیلد را id برمی‌گرداند نه _id (علت باگ محصولات مرتبط)
  if (form.relatedArticles.some(r => r._id === a.id)) return
  form.relatedArticles.push({ _id: a.id, title: a.title })
  relatedSearch.value = ''
  relatedResults.value = []
}

/* --------------------- قبلی/بعدی (اورراید دستی — فاز ۲) --------------------- */
// which: 'prevArticle' یا 'nextArticle'
const searchAdjacent = (which) => {
  clearTimeout(adjTimers[which])
  adjTimers[which] = setTimeout(async () => {
    const q = adjSearch[which].trim()
    if (q.length < 2) { adjResults[which] = []; return }
    const res = await adminLinkSearch(q)
    if (res.success) adjResults[which] = res.data.filter(x => x.type === 'article')
  }, 300)
}
const pickAdjacent = (which, a) => {
  // توجه: linkSearch فیلد را id برمی‌گرداند نه _id
  form[which] = { _id: a.id, title: a.title }
  adjSearch[which] = ''
  adjResults[which] = []
}
const clearAdjacent = (which) => { form[which] = null }

/* ------------------------------ FAQ / تگ‌ها ------------------------------ */
const addFaq = () => {
  form.faq.push({ question: { fa: '', en: '' }, answer: { fa: '', en: '' } })
}
const parseTags = () => {
  form.tags = tagsInput.value.split(/[,،]/).map(s => s.trim()).filter(Boolean)
    .map(name => ({ slug: slugify(name), fa: name, en: '' }))
}

/* ------------------------------ نسخه‌ها ------------------------------ */
const fmtRevDate = (d) => { try { return new Date(d).toLocaleString('fa-IR') } catch { return '' } }
const restoreRev = async (index) => {
  if (!confirm('بازگردانی به این نسخه؟ وضعیت فعلی هم به‌عنوان یک نسخه ذخیره می‌شود.')) return
  const res = await adminRestoreRevision(route.params.id, index)
  if (res.success) window.location.reload()
}

/* ------------------------------ گوگل‌بات ------------------------------ */
watch(showBotPreview, async (v) => {
  if (!v || !isEdit) return
  botHtml.value = ''
  const res = await adminBotPreview(route.params.id, activeLang.value)
  if (res.success) botHtml.value = res.html
})

/* ------------------------------ بارگذاری اولیه ------------------------------ */
onMounted(async () => {
  if (isEdit) {
    const res = await adminGetArticle(route.params.id)
    if (res.success) {
      const a = res.data
      Object.assign(form, {
        title: a.title || { fa: '', en: '' },
        slug: a.slug || { fa: '', en: '' },
        excerpt: a.excerpt || { fa: '', en: '' },
        image: a.image || '',
        imageVariants: a.imageVariants || [],
        imageAlt: a.imageAlt || { fa: '', en: '' },
        type: a.type || 'news',
        category: a.category?._id || null,
        tags: a.tags || [],
        status: a.status || 'draft',
        publishedAt: a.publishedAt,
        featured: Boolean(a.featured),
        faq: a.faq || [],
        revisions: a.revisions || [],
        manualLinks: (a.manualLinks || []).map(l => ({
          title: { fa: l.title?.fa || '', en: l.title?.en || '' },
          type: l.type,
          category: l.type === 'category' ? (l.category?._id || null) : null,
          categoryTitle: l.category ? (l.category.name?.fa || l.category.name?.en || '') + (l.category.status === 'inactive' ? ' (غیرفعال)' : '') : '',
          product: l.type === 'product' ? (l.product?._id || null) : null,
          productTitle: l.product ? (l.product.name?.fa || l.product.name?.en || '') + (!['active', 'out_of_stock'].includes(l.product.status) ? ' (غیرفعال)' : '') : '',
          url: l.url || ''
        })),
        relatedArticles: (a.relatedArticles || []).map(ra => ({
          _id: ra._id,
          title: (ra.title?.fa || ra.title?.en || 'مقاله') + (ra.status !== 'published' ? ' (پیش‌نویس)' : '')
        })),
        prevArticle: a.prevArticle ? {
          _id: a.prevArticle._id,
          title: (a.prevArticle.title?.fa || a.prevArticle.title?.en || 'مقاله') + (a.prevArticle.status !== 'published' ? ' (پیش‌نویس)' : '')
        } : null,
        nextArticle: a.nextArticle ? {
          _id: a.nextArticle._id,
          title: (a.nextArticle.title?.fa || a.nextArticle.title?.en || 'مقاله') + (a.nextArticle.status !== 'published' ? ' (پیش‌نویس)' : '')
        } : null
      })
      if (a.seo) {
        for (const lang of ['fa', 'en']) {
          form.seo[lang] = { ...form.seo[lang], ...(a.seo[lang] || {}) }
        }
      }
      contentStore.fa = a.content?.fa || { tiptap: null, html: '' }
      contentStore.en = a.content?.en || { tiptap: null, html: '' }
      editor.value?.commands.setContent(contentStore.fa.tiptap || contentStore.fa.html || '', false)
      if (a.publishedAt) {
        const d = new Date(a.publishedAt)
        publishAtInput.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      }
      tagsInput.value = (a.tags || []).map(t => t.fa || t.en || t.slug).join('، ')
    }
  }
  try {
    const res = await adminGetCategories()
    if (res.success) categories.value = res.data
  } catch { /* بی‌خطر */ }
  await nextTick()
  loaded.value = true
  suspendWatch = false
})

// تغییر هر فیلد فرم → autosave (در حین اعمال پاسخ سرور معلق است)
watch(form, () => { if (loaded.value) touchAutosave() }, { deep: true })
</script>

<style scoped>
.art-editor { padding: 20px; max-width: 1400px; margin: 0 auto; color: var(--nm-text); }
.editor-header { display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 20px; }
.header-right { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.header-right h1 { margin: 0; font-size: 1.3rem; }
.save-state { font-size: .75rem; color: var(--nm-teal); background: var(--nm-teal-soft); padding: 4px 12px; border-radius: 999px; }
.header-actions { display: flex; gap: 10px; }

.editor-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 20px; align-items: start; }
@media (max-width: 1100px) { .editor-grid { grid-template-columns: 1fr; } }

.panel { background: var(--nm-admin-panel); border: 1px solid var(--nm-line); border-radius: 16px; padding: 20px; margin-bottom: 18px; }
.panel-title { margin: 0 0 14px; font-size: 1rem; }
.label-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; }

.btn { padding: 9px 18px; border-radius: 10px; border: 1px solid var(--nm-line-strong); background: transparent; color: var(--nm-text); font: inherit; font-size: .84rem; cursor: pointer; transition: all .2s; }
.btn:hover { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.btn.primary { background: var(--nm-gold-gradient); border: none; color: var(--nm-text-on-gold); font-weight: 700; }
.btn.small { padding: 5px 12px; font-size: .75rem; }
.btn.danger { border-color: color-mix(in srgb, var(--nm-status-danger) 40%, transparent); color: var(--nm-danger); }

.lang-tabs { display: flex; gap: 8px; margin-bottom: 14px; }
.lang-tab { padding: 9px 22px; border-radius: 999px; border: 1px solid var(--nm-line-strong); background: transparent; color: var(--nm-text); font: inherit; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; }
.lang-tab.active { background: color-mix(in srgb, var(--nm-gold) 18%, transparent); border-color: var(--nm-gold); color: var(--nm-gold-light); }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.dot.full { background: var(--nm-status-success); }
.dot.partial { background: var(--nm-warning); }
.dot.empty { background: color-mix(in srgb, var(--nm-text) 20%, transparent); }

.form-group { margin-bottom: 14px; }
.form-group label { display: block; font-size: .8rem; opacity: .7; margin-bottom: 6px; }
.form-group input, .form-group textarea, .form-group select {
  width: 100%; padding: 10px 14px; border-radius: 10px;
  background: var(--nm-admin-panel); border: 1px solid var(--nm-line);
  color: var(--nm-text); font: inherit; font-size: .9rem; outline: none;
}
.form-group input:focus, .form-group textarea:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }


.form-group select {
  height: auto; min-height: 42px;
  line-height: normal;
  padding: 10px 14px 10px 38px;
  font-family: inherit; font-size: .9rem;
  background-color: var(--nm-admin-panel);
  background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%23c5a059' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: left 14px center;
  background-size: 11px 8px;
  cursor: pointer;
  -webkit-appearance: none; -moz-appearance: none; appearance: none;
  text-overflow: ellipsis; white-space: nowrap;
}
.form-group select:focus { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.form-group select option { background: var(--nm-admin-panel-solid); color: var(--nm-text); padding: 6px; }
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
@media (max-width: 640px) { .form-row { grid-template-columns: 1fr; } }
.counter { float: left; font-size: .7rem; opacity: .6; }
.counter.warn { color: var(--nm-danger); opacity: 1; }
.check-row { display: flex; align-items: center; gap: 8px; font-size: .84rem; cursor: pointer; margin: 8px 0; }
.hint { font-size: .74rem; opacity: .55; line-height: 1.8; margin: 6px 0; }
.word-count { font-size: .72rem; opacity: .5; }
.url-preview { padding: 10px 14px; border-radius: 10px; background: color-mix(in srgb, var(--nm-blue) 6%, transparent); border: 1px dashed color-mix(in srgb, var(--nm-blue) 30%, transparent); color: var(--nm-blue); font-size: .78rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.jalali { font-size: .8rem; color: var(--nm-gold-light); margin: 8px 0 0; }

.toolbar { display: flex; gap: 6px; flex-wrap: wrap; padding: 8px; border: 1px solid var(--nm-line); border-radius: 10px 10px 0 0; background: var(--nm-admin-panel); }
.tool { min-width: 34px; padding: 6px 10px; border: none; border-radius: 8px; background: transparent; color: var(--nm-text); font: inherit; font-size: .82rem; cursor: pointer; }
.tool:hover { background: color-mix(in srgb, var(--nm-text) 8%, transparent); }
.tool.active { background: color-mix(in srgb, var(--nm-gold) 20%, transparent); color: var(--nm-gold-light); }
.tool-sep { width: 1px; background: color-mix(in srgb, var(--nm-text) 12%, transparent); margin: 2px 4px; }
/* ⭐ نمای کارت داخل ادیتور */
.tiptap-wrap :deep(.nm-embed-view) {
  display: flex; flex-direction: column; gap: 4px;
  margin: 14px 0; padding: 14px 16px; border-radius: 12px;
  background: color-mix(in srgb, var(--nm-gold) 8%, transparent); border: 1px dashed color-mix(in srgb, var(--nm-gold) 45%, transparent);
}
.tiptap-wrap :deep(.nm-embed-badge) { font-size: .74rem; color: var(--nm-gold-light); }
.tiptap-wrap :deep(.nm-embed-view b) { font-size: .95rem; }
.tiptap-wrap :deep(.nm-embed-view small) { font-size: .72rem; opacity: .55; direction: ltr; }
/* ⭐ سلکت‌های نوار ابزار — عرض ثابت + فلش سفارشی تا متن کامل دیده شود */
/* ⭐ سلکت‌های نوار ابزار — ارتفاع با padding ساخته می‌شود (نه line-height)
   تا گلیف‌های فارسی که دنباله دارند از پایین بریده نشوند */
.tool-select {
  flex: 0 0 auto;
  width: 122px; max-width: 122px;
  height: auto; min-height: 34px;
  line-height: normal;
  padding: 7px 26px 7px 10px;
  border-radius: 8px;
  font-family: inherit; font-size: .8rem;
  background-color: color-mix(in srgb, var(--nm-text) 6%, transparent);
  background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%23c5a059' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 9px center;
  background-size: 10px 7px;
  border: 1px solid var(--nm-line-strong);
  color: var(--nm-text); cursor: pointer; outline: none;
  -webkit-appearance: none; -moz-appearance: none; appearance: none;
  text-overflow: ellipsis; white-space: nowrap;
}
[dir="ltr"] .tool-select { padding: 7px 10px 7px 26px; background-position: left 9px center; }
.tool-select:hover { border-color: color-mix(in srgb, var(--nm-gold) 40%, transparent); }
.tool-select:focus { border-color: color-mix(in srgb, var(--nm-gold) 60%, transparent); }
/* لیست بازشو باید پس‌زمینهٔ تیره و متن روشن داشته باشد */
.tool-select option { background: var(--nm-admin-panel-solid); color: var(--nm-text); padding: 6px; }
.tiptap-wrap :deep(.tiptap-content mark) { background: color-mix(in srgb, var(--nm-gold) 28%, transparent); color: inherit; padding: 1px 3px; border-radius: 4px; }

.tiptap-wrap { border: 1px solid var(--nm-line); border-top: none; border-radius: 0 0 10px 10px; background: var(--nm-bg-subtle); }
.tiptap-wrap :deep(.tiptap-content) { min-height: 340px; padding: 16px 18px; outline: none; font-size: .95rem; line-height: 2; }
.tiptap-wrap :deep(.tiptap-content p.is-editor-empty:first-child)::before { content: attr(data-placeholder); opacity: .35; height: 0; pointer-events: none; }
.tiptap-wrap :deep(.tiptap-content img) { max-width: 100%; border-radius: 10px; }
.tiptap-wrap :deep(.tiptap-content h2) { font-size: 1.35rem; margin: 1em 0 .5em; }
.tiptap-wrap :deep(.tiptap-content h3) { font-size: 1.1rem; margin: .9em 0 .4em; }
.tiptap-wrap :deep(.tiptap-content blockquote) { border-inline-start: 3px solid var(--nm-gold); padding-inline-start: 14px; opacity: .85; }

/* ⭐ جدول داخل ادیتور */
.tiptap-wrap :deep(.tiptap-content .tableWrapper) { overflow-x: auto; margin: 1em 0; }
.tiptap-wrap :deep(.tiptap-content table) { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: .88rem; }
.tiptap-wrap :deep(.tiptap-content th),
.tiptap-wrap :deep(.tiptap-content td) { border: 1px solid var(--nm-line-strong); padding: 8px 10px; text-align: start; vertical-align: top; position: relative; min-width: 60px; }
.tiptap-wrap :deep(.tiptap-content th) { background: color-mix(in srgb, var(--nm-gold) 12%, transparent); color: var(--nm-gold-light); font-weight: 700; }
.tiptap-wrap :deep(.tiptap-content th p),
.tiptap-wrap :deep(.tiptap-content td p) { margin: 0; }
.tiptap-wrap :deep(.tiptap-content .selectedCell)::after {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: color-mix(in srgb, var(--nm-gold) 16%, transparent);
}

.google-preview { background: #fff; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px; color: #1a0dab; }
.gp-url { font-size: .72rem; color: #0f9d58; direction: ltr; text-align: left; }
.gp-title { font-size: 1rem; margin: 4px 0; color: #1a0dab; }
.gp-desc { font-size: .78rem; color: #4d5156; line-height: 1.6; }

.faq-item { border: 1px solid var(--nm-line); border-radius: 12px; padding: 14px; margin-bottom: 12px; }
.faq-head { display: flex; justify-content: space-between; align-items: center; font-size: .8rem; opacity: .7; margin-bottom: 10px; }

.cover-preview { width: 100%; border-radius: 10px; margin-bottom: 10px; }
.search-dropdown { position: absolute; inset-inline: 0; top: 100%; z-index: 20; background: var(--nm-surface-solid); border: 1px solid var(--nm-line-strong); border-radius: 10px; overflow: hidden; }
.search-dropdown button { display: flex; justify-content: space-between; width: 100%; padding: 10px 14px; background: transparent; border: none; color: var(--nm-text); font: inherit; font-size: .82rem; cursor: pointer; text-align: start; }
.search-dropdown button:hover { background: color-mix(in srgb, var(--nm-gold) 12%, transparent); }
.related-item { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 12px; border: 1px solid var(--nm-line); border-radius: 10px; font-size: .8rem; margin-bottom: 6px; }

.revisions-list { max-height: 300px; overflow-y: auto; }
.rev-item { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 4px; border-bottom: 1px solid var(--nm-line-soft); }
.rev-info { display: flex; flex-direction: column; gap: 2px; font-size: .78rem; }
.rev-info span { opacity: .6; font-size: .72rem; }
.rev-info small { opacity: .45; }

.modal-backdrop { position: fixed; inset: 0; z-index: 2000; background: var(--nm-overlay); display: flex; align-items: center; justify-content: center; padding: 24px; }
.modal { background: var(--nm-admin-panel-solid); border: 1px solid var(--nm-line-strong); border-radius: 16px; padding: 20px; width: min(880px, 94vw); max-height: 88vh; overflow-y: auto; }
.modal-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.bot-frame iframe { width: 100%; height: 60vh; border: 1px solid var(--nm-line); border-radius: 10px; background: #fff; }
.bot-loading { text-align: center; padding: 60px; opacity: .6; }
.url-modal { width: min(560px, 94vw); }
.url-tab-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
.url-check { display: inline-flex; align-items: center; gap: 8px; font-size: .85rem; cursor: pointer; }
.url-check input { width: 16px; height: 16px; accent-color: var(--nm-gold); cursor: pointer; }
.url-hint { margin: 0 0 10px; font-size: .76rem; line-height: 1.8; opacity: .55; }
.url-error { display: block; margin-bottom: 10px; font-size: .8rem; color: var(--nm-danger); }
.url-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }

.link-results { display: flex; flex-direction: column; gap: 6px; max-height: 320px; overflow-y: auto; }
.link-item { padding: 10px 14px; border: 1px solid var(--nm-line); border-radius: 10px; background: transparent; color: var(--nm-text); font: inherit; font-size: .84rem; cursor: pointer; text-align: start; }
.link-item:hover { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); }
.type-chip { font-size: .68rem; padding: 2px 10px; border-radius: 999px; margin-inline-end: 8px; }
.type-chip.product { background: color-mix(in srgb, var(--nm-blue) 15%, transparent); color: var(--nm-blue); }
.type-chip.article { background: color-mix(in srgb, var(--nm-gold) 15%, transparent); color: var(--nm-gold-light); }
</style>
