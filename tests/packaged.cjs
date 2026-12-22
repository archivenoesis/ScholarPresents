// Verify that PDF.js, the preload and assets resolve from the packaged ASAR.
const { _electron: electron } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

async function run() {
  const results = path.resolve('test-results')
  fs.mkdirSync(results,{recursive:true})
  const data = fs.mkdtempSync(path.join(results,'packaged-'))
  const executablePath = path.resolve(process.argv[2] || 'dist/win-unpacked/ScholarPresents.exe')
  const app = await electron.launch({ executablePath, args:['--user-data-dir='+data,'--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'] })
  try {
    const page = await app.firstWindow()
    await page.click('#trySample')
    await page.waitForSelector('#record:enabled',{timeout:15000})
    assert.equal(await page.locator('.thumb').count(),5)
    assert.equal(await page.evaluate(()=>typeof window.require),'undefined')
    assert.equal(await page.evaluate(()=>typeof window.studio.openDeck),'function')
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction(()=>document.querySelector('#position').textContent === 'Slide 2 of 5')
    await page.keyboard.press('Home')
    await page.waitForFunction(()=>document.querySelector('#position').textContent === 'Slide 1 of 5')
    await page.waitForTimeout(700)
    await page.screenshot({path:path.join(results,'packaged.png')})
    console.log('Packaged studio and PDF navigation passed.')
  } finally { await app.close() }
}
run().catch(error=>{console.error(error);process.exitCode=1})
