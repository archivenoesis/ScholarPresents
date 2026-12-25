const fs = require('node:fs')
const path = require('node:path')
const { loadImage, createCanvas } = require('@napi-rs/canvas')

function copy(from, to) {
  fs.cpSync(path.join('node_modules', from), path.join('vendor', to), { recursive: true })
}

for (const dir of ['cmaps','standard_fonts','wasm','iccs']) copy('pdfjs-dist/' + dir, 'pdf/' + dir)
for (const name of ['pdf','pdf.worker']) copy('pdfjs-dist/build/' + name + '.min.mjs', 'pdf/' + name + '.mjs')
for(const ext of ['md','docx','pdf','txt']) fs.copyFileSync('examples/Slide script.'+ext,'vendor/Slide script.'+ext)
copy('fflate/esm/browser.js','fflate.mjs')
copy('fflate/LICENSE','licenses/fflate.txt')
copy('mediabunny/dist/bundles/mediabunny.min.mjs', 'media.mjs')
for(const file of ['transformers.min.js','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'])
  copy('@huggingface/transformers/dist/'+file,'speech/'+file)
copy('@huggingface/transformers/LICENSE','licenses/transformers.txt')
copy('lucide/dist/umd/lucide.min.js', 'lucide.js')
copy('html2canvas/dist/html2canvas.min.js', 'html2canvas.js')
copy('dompurify/dist/purify.min.js', 'purify.js')
copy('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter.woff2')
for (const pkg of ['lucide','html2canvas','dompurify','@fontsource-variable/inter','pdfjs-dist','mediabunny']) {
  copy(pkg + '/LICENSE', 'licenses/' + pkg.split('/').pop() + '.txt')
}
copy('dompurify/LICENSE-MPL', 'licenses/dompurify-mpl.txt')
fs.writeFileSync('vendor/sample.pdf', require('./sample.cjs')())
loadImage('ui/brand.svg').then(image => {
  const canvas = createCanvas(512, 512)
  canvas.getContext('2d').drawImage(image, 0, 0, 512, 512)
  fs.writeFileSync('vendor/icon.png', canvas.toBuffer('image/png'))
})
