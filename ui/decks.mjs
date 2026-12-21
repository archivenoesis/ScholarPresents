import * as pdfjs from '/vendor/pdf/pdf.mjs'
pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf/pdf.worker.mjs'

function blank(width) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = width * 9 / 16
  return canvas
}

async function pdfDeck(bytes) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes), cMapUrl: '/vendor/pdf/cmaps/', cMapPacked: true,
    standardFontDataUrl: '/vendor/pdf/standard_fonts/', wasmUrl: '/vendor/pdf/wasm/',
    iccUrl: '/vendor/pdf/iccs/', useWasm: true, isEvalSupported: false
  })
  let doc
  try {
    doc = await task.promise
    if (doc.numPages > 500) throw Error('Split this deck into files of 500 slides or fewer.')
  } catch (error) {
    await task.destroy()
    if (error.name === 'PasswordException') throw Error('Save a copy without a password to open this PDF.')
    if (error.message.startsWith('Split')) throw error
    throw Error('Could not read this PDF. Check that the file opens and try saving a new copy.')
  }
  return {
    count: doc.numPages,
    close: () => task.destroy(),
    async render(n, width) {
      const page = await doc.getPage(n)
      const canvas = blank(width)
      const viewport = page.getViewport({ scale: 1 })
      const scale = Math.min(width / viewport.width, canvas.height / viewport.height)
      const view = page.getViewport({ scale })
      const transform = [1,0,0,1,(width - view.width)/2,(canvas.height - view.height)/2]
      await page.render({ canvas, viewport: view, transform, background: 'white' }).promise
      page.cleanup()
      return canvas
    }
  }
}

// HTML is a text-only interchange format. Discard all attributes and styles before rendering.
function htmlDeck(html) {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['section','h1','h2','h3','p','ol','ul','li','em','b','strong','i','br','code'],
    ALLOWED_ATTR: [], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, RETURN_DOM_FRAGMENT: true
  })
  const pages = [...clean.querySelectorAll('section')].filter(s => s.textContent.trim())
  if (!pages.length || pages.length > 200) throw Error('HTML decks need 1 to 200 nonempty <section> slides.')
  return {
    count: pages.length, close() {},
    async render(n, width) {
      const box = document.createElement('div')
      box.className = 'htmlSlide'
      box.append(pages[n-1].cloneNode(true))
      document.body.append(box)
      try {
        for (let size = 36; box.scrollHeight > 720 && size >= 16; size -= 2) box.style.fontSize = size + 'px'
        if (box.scrollHeight > 720) throw Error('Too much text on slide ' + n + '. Split this section into smaller slides.')
        return await html2canvas(box, { scale: width / 1280, logging: false, width: 1280, height: 720 })
      } finally { box.remove() }
    }
  }
}

export async function openDeck(file) {
  const source = 'html' in file ? htmlDeck(file.html) : await pdfDeck(file.pdf)
  const cache = new Map()
  return {
    ...source, name: file.name,
    async slide(n, width=1280) {
      const key=n+":"+width
      if (!cache.has(key)) {
        if (cache.size >= 6) cache.delete(cache.keys().next().value)
        cache.set(key, source.render(n, width).catch(e => { cache.delete(key); throw e }))
      }
      return cache.get(key)
    },
    async thumbnail(n) {
      return cache.get(n+":1280") ?? source.render(n, 320)
    }
  }
}
