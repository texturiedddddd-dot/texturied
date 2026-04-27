/**
 * Test script: scrape 3D data for ONE item to validate the pipeline.
 * Downloads OBJ + texture to public/models/{assetId}/
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const COOKIE = fs.readFileSync(path.join(__dirname, '.env'), 'utf-8').split('ROBLOX_COOKIE=')[1].trim()
const CDN_SHARDS = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function fetchFromCDN(hash) {
  for (const shard of CDN_SHARDS) {
    try {
      const r = await fetch(`https://${shard}.rbxcdn.com/${hash}`)
      if (r.ok) return r
    } catch {}
  }
  return null
}

async function scrapeItem3D(assetId) {
  console.log(`\n--- Scraping 3D for asset ${assetId} ---`)

  // Step 1: Get 3D thumbnail metadata (needs cookie)
  console.log('1. Fetching 3D thumbnail metadata...')
  const metaRes = await fetch(
    `https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${assetId}`,
    { headers: { 'Cookie': '.ROBLOSECURITY=' + COOKIE } }
  )
  if (!metaRes.ok) { console.log('   FAILED:', metaRes.status); return null }
  const meta = await metaRes.json()
  console.log('   State:', meta.state)
  if (meta.state !== 'Completed') return null

  // Step 2: Fetch 3D info JSON from CDN
  console.log('2. Fetching 3D info from:', meta.imageUrl)
  const infoRes = await fetchFromCDN(meta.imageUrl.split('.rbxcdn.com/')[1])
  if (!infoRes) { console.log('   FAILED to find info on CDN'); return null }
  const info = await infoRes.json()
  console.log('   OBJ hash:', info.obj)
  console.log('   MTL hash:', info.mtl)
  console.log('   Textures:', info.textures)

  // Step 3: Download OBJ
  console.log('3. Downloading OBJ...')
  const objRes = await fetchFromCDN(info.obj)
  if (!objRes) { console.log('   FAILED'); return null }
  const objText = await objRes.text()
  console.log('   OBJ size:', objText.length, 'chars')

  // Step 4: Download texture
  let textureBuf = null
  if (info.textures?.[0]) {
    console.log('4. Downloading texture...')
    const texRes = await fetchFromCDN(info.textures[0])
    if (texRes) {
      textureBuf = Buffer.from(await texRes.arrayBuffer())
      console.log('   Texture size:', textureBuf.length, 'bytes')
    }
  }

  // Step 5: Save to public/models/{assetId}/
  const outDir = path.join(__dirname, 'public', 'models', String(assetId))
  fs.mkdirSync(outDir, { recursive: true })

  fs.writeFileSync(path.join(outDir, 'model.obj'), objText)
  console.log('   Saved model.obj')

  if (textureBuf) {
    fs.writeFileSync(path.join(outDir, 'texture.png'), textureBuf)
    console.log('   Saved texture.png')
  }

  console.log(`\nDone! Files at public/models/${assetId}/`)
  return { obj: `models/${assetId}/model.obj`, texture: textureBuf ? `models/${assetId}/texture.png` : null }
}

// Test with first item from our scraped data
const items = JSON.parse(fs.readFileSync(path.join(__dirname, 'src', 'data', 'store-items.json'), 'utf-8'))
const testItem = items[0]
console.log(`Testing with: "${testItem.name}" (ID: ${testItem.id})`)

scrapeItem3D(testItem.id).then(result => {
  if (result) {
    console.log('\nSuccess! Result:', result)
  } else {
    console.log('\nFailed to get 3D data for this item.')
  }
})
