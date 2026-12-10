import { Node } from '@tiptap/core'

const EmbedCard = Node.create({
  name: 'embedCard',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      kind: { default: 'product' },
      href: { default: null },
      label: { default: '' }
    }
  },

  parseHTML() {
    return [{
      tag: 'div.nm-embed',
      getAttrs: (el) => {
        const a = el.querySelector('a')
        if (!a) return false
        const href = a.getAttribute('href')
        if (!href) return false
        return {
          kind: el.classList.contains('nm-embed-category') ? 'category' : 'product',
          href,
          label: (a.textContent || '').trim()
        }
      }
    }]
  },

  renderHTML({ node }) {
    const kind = node.attrs.kind === 'category' ? 'category' : 'product'
    const href = node.attrs.href || '#'
    const label = node.attrs.label || (kind === 'category' ? 'مشاهده دسته‌بندی' : 'مشاهده محصول')
    return ['div', { class: 'nm-embed nm-embed-' + kind }, ['a', { href }, label]]
  },

  // نمایش داخل خودِ ادیتور (روی خروجی HTML اثری ندارد)
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div')
      dom.className = 'nm-embed-view nm-embed-' + (node.attrs.kind === 'category' ? 'category' : 'product')
      const badge = document.createElement('span')
      badge.className = 'nm-embed-badge'
      badge.textContent = node.attrs.kind === 'category' ? '🗂 کارت دسته‌بندی' : '🛍 کارت محصول'
      const title = document.createElement('b')
      title.textContent = node.attrs.label || ''
      const url = document.createElement('small')
      url.textContent = node.attrs.href || ''
      dom.append(badge, title, url)
      return { dom }
    }
  }
})

export default EmbedCard