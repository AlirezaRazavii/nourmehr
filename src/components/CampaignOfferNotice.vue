<script setup>
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CampaignCountdown from './CampaignCountdown.vue'

const props = defineProps({
  offers: { type: Object, required: true },
  productId: { type: String, default: '' },
  hasSizes: { type: Boolean, default: true },
})
const emit = defineEmits(['select-size', 'finished'])

const { locale } = useI18n()
const isFa = computed(() => locale.value === 'fa')
const fa = (n) => Number(n || 0).toLocaleString(isFa.value ? 'fa-IR' : 'en-US')
const loc = (v) => (!v ? '' : typeof v === 'string' ? v : (v[locale.value] || v.fa || v.en || ''))

/* بستن نوتیف — تا پایان session برای همین محصول بسته می‌ماند */
const dismissed = ref(false)
const ended = ref(false)
const storageKey = computed(() => `nourmehr_cmp_notice_${props.productId}`)

const readDismissed = () => {
  ended.value = false
  try { dismissed.value = sessionStorage.getItem(storageKey.value) === '1' }
  catch { dismissed.value = false }
}
watch(() => props.productId, readDismissed, { immediate: true })

const close = () => {
  dismissed.value = true
  try { sessionStorage.setItem(storageKey.value, '1') } catch { /* private mode */ }
}

const campaignName = computed(() => loc(props.offers?.campaign?.name))
const color = computed(() => props.offers?.campaign?.themeColor || 'var(--nm-gold)')

const message = computed(() => {
  const o = props.offers
  if (!o) return ''
  const name = campaignName.value
  const max = Number(o.maxPercent) || 0
  const uniform = (Number(o.minPercent) || max) === max
  const list = Array.isArray(o.sizes) ? o.sizes : []

  // ۱) محصول بدون سایز (یا سایزی گزارش نشده) → جملهٔ سطح محصول
  if (!props.hasSizes || !list.length) {
    if (isFa.value) return `این محصول ${fa(max)}٪ تخفیف دارد و جزو کمپین «${name}» است.`
    return `This product is ${max}% off — part of "${name}".`
  }

  // ۲) ⭐ فقط یک سایز هدف است (از جمله محصول تک‌سایز) → مفرد + نام دقیق سایز
  if (list.length === 1) {
    const n = loc(list[0].name)
    const p = Number(list[0].percent) || 0
    if (isFa.value) {
      const prefix = n.startsWith('سایز') ? '' : 'سایز '
      return `${prefix}«${n}» ${fa(p)}٪ تخفیف دارد و جزو کمپین «${name}» است.`
    }
    const label = /^size\b/i.test(n) ? n : `Size ${n}`
    return `${label} is ${p}% off — part of "${name}".`
  }

  // ۳) همهٔ سایزها هدف‌اند (بیش از یک سایز)
  if (o.allSizes) {
    const count = list.length
    if (isFa.value) {
      const pct = uniform ? `${fa(max)}٪` : `تا ${fa(max)}٪`
      return `همهٔ ${fa(count)} سایز این محصول ${pct} تخفیف دارند و جزو کمپین «${name}» هستند.`
    }
    const pct = uniform ? `${max}%` : `up to ${max}%`
    return `All ${count} sizes of this product are ${pct} off — part of "${name}".`
  }

  // ۴) چند سایز مشخص — گروه‌بندی بر اساس درصد
  const groups = new Map()
  for (const s of list) {
    const p = Number(s.percent) || 0
    if (!groups.has(p)) groups.set(p, [])
    groups.get(p).push(loc(s.name))
  }
  const entries = [...groups.entries()].sort((a, b) => b[0] - a[0])
  const total = entries.reduce((n, [, names]) => n + names.length, 0)

  if (isFa.value) {
    const parts = entries.map(([p, names]) => {
      const prefix = names.every((n) => n.startsWith('سایز')) ? '' : 'سایز '
      return `${prefix}${names.map((n) => `«${n}»`).join(' و ')} ${fa(p)}٪ تخفیف ${names.length > 1 ? 'دارند' : 'دارد'}`
    })
    return `${parts.join('؛ ')} و جزو کمپین «${name}» ${total > 1 ? 'هستند' : 'است'}.`
  }
  const parts = entries.map(([p, names]) => {
    const prefix = names.every((n) => /^size\b/i.test(n)) ? '' : 'Size '
    return `${prefix}${names.join(' & ')}: ${p}% off`
  })
  return `${parts.join('; ')} — part of "${name}".`
})

const chips = computed(() =>
  (props.offers?.sizes || []).map((s) => ({ label: loc(s.name), percent: s.percent }))
)

const onFinished = () => { ended.value = true; emit('finished') }
</script>

<template>
  <div v-if="!dismissed && !ended" class="cmp-offer" :style="{ '--cmp': color }" role="note">
    <span class="cmp-offer-icon">⚡</span>
    <div class="cmp-offer-body">
      <p class="cmp-offer-text">{{ message }}</p>
      <div v-if="chips.length && chips.length <= 12" class="cmp-offer-chips">
        <button
          v-for="c in chips"
          :key="c.label"
          type="button"
          class="cmp-offer-chip"
          @click="emit('select-size', c.label)"
        >{{ c.label }} · {{ fa(c.percent) }}{{ isFa ? '٪' : '%' }}</button>
      </div>
      <CampaignCountdown
        v-if="offers.campaign?.showCountdown && (offers.campaign?.endsAt || offers.campaign?.startsAt)"
        class="cmp-offer-timer"
        :ends-at="offers.campaign.endsAt"
        :starts-at="offers.campaign.startsAt"
        :server-time="offers.serverTime"
        :label="loc(offers.campaign.countdownLabel)"
        :color="color"
        @finished="onFinished"
      />
    </div>
    <button type="button" class="cmp-offer-close" :aria-label="isFa ? 'بستن' : 'Close'" @click="close">✕</button>
  </div>
</template>

<style scoped>
.cmp-offer {
  display: flex; align-items: flex-start; gap: 12px;
  padding: 14px 16px; margin-bottom: 18px; border-radius: 14px;
  background: var(--nm-bg-subtle);
  border: 1px solid var(--cmp);
  border-inline-start: 4px solid var(--cmp);
  animation: cmpOfferIn 0.5s cubic-bezier(0.16,1,0.3,1) both;
  --cmp-ink: var(--cmp);
}
html[data-theme='light'] .cmp-offer {
  --cmp-ink: color-mix(in srgb, var(--cmp) 35%, #2b1d08);
}
@keyframes cmpOfferIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.cmp-offer-icon { flex-shrink: 0; font-size: 1.05rem; margin-top: 1px; }
.cmp-offer-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.cmp-offer-text { margin: 0; font-size: 0.88rem; font-weight: 500; line-height: 1.9; color: var(--nm-text); }
.cmp-offer-chips { display: flex; gap: 8px; flex-wrap: wrap; }
.cmp-offer-chip {
  padding: 6px 13px; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--cmp); background: var(--nm-chip-bg);
  color: var(--cmp-ink); font-size: 0.78rem; font-weight: 600; font-family: inherit;
  transition: transform 0.15s ease;
}
.cmp-offer-chip:hover { transform: translateY(-1px); }
.cmp-offer-timer { align-self: flex-start; }
.cmp-offer-close {
  flex-shrink: 0; width: 28px; height: 28px; border-radius: 50%;
  border: none; background: transparent; color: var(--nm-text-dim);
  cursor: pointer; font-size: 0.8rem;
}
.cmp-offer-close:hover { background: var(--nm-bg-hover); color: var(--nm-text); }
@media (max-width: 768px) {
  .cmp-offer { padding: 12px 14px; }
  .cmp-offer-text { font-size: 0.82rem; }
}
@media (prefers-reduced-motion: reduce) { .cmp-offer { animation: none; } }
</style>