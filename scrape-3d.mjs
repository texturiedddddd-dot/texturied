/**
 * Full 3D model scraper for all store items.
 * - Fetches 3D thumbnail metadata (needs cookie)
 * - Downloads OBJ + texture from CDN
 * - Saves to public/models/{assetId}/
 * - Updates store-items.json with accessoryType and has3d flag
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const COOKIE = fs.readFileSync(path.join(__dirname, '.env'), 'utf-8').split('ROBLOX_COOKIE=')[1].trim()
const CDN_SHARDS = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']
const MODELS_DIR = path.join(__dirname, 'public', 'models')

// Roblox asset type ID -> human readable name
const ASSET_TYPE_MAP = {
  8:  'Hat',
  41: 'Hair',
  42: 'Face',
  43: 'Neck',
  44: 'Shoulder',
  45: 'Front',
  46: 'Back',
  47: 'Waist',
  61: 'Jacket',
  64: 'Pants',
  66: 'Shorts',
  67: 'Skirt',
  88: 'DynamicHead',
}

const THUMB3D_DELAY = 1200   // ms between 3D thumbnail API calls
const CDN_DELAY = 200        // ms between CDN fetches
const RETRY_DELAY = 8000     // ms on rate limit

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function fetchWithRetry(url, opts = {}, retries = 4) {
  for (let i = 1; i <= retries; i++) {
    try {
      const res = await fetch(url, opts)
      if (res.status === 429) {
        const wait = RETRY_DELAY * i
        console.log(`    429 rate limited, waiting ${wait/1000}s (attempt ${i}/${retries})`)
        await sleep(wait)
        continue
      }
      return res
    } catch (e) {
      if (i === retries) throw e
      await sleep(2000 * i)
    }
  }
  return null
}

async function fetchFromCDN(hash) {
  for (const shard of CDN_SHARDS) {
    try {
      const r = await fetch(`https://${shard}.rbxcdn.com/${hash}`)
      if (r.ok) return r
    } catch {}
  }
  return null
}

async function scrapeItem3D(item) {
  const assetId = item.id
  const outDir = path.join(MODELS_DIR, String(assetId))

  // Skip if already downloaded
  if (fs.existsSync(path.join(outDir, 'model.obj'))) {
    return true
  }

  // Step 1: 3D thumbnail metadata
  const metaRes = await fetchWithRetry(
    `https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${assetId}`,
    { headers: { 'Cookie': '.ROBLOSECURITY=' + COOKIE } }
  )
  if (!metaRes || !metaRes.ok) return false

  const meta = await metaRes.json()
  if (meta.state !== 'Completed' || !meta.imageUrl) return false

  // Step 2: 3D info JSON
  const imageHash = meta.imageUrl.split('.rbxcdn.com/')[1]
  if (!imageHash) return false

  await sleep(CDN_DELAY)
  const infoRes = await fetchFromCDN(imageHash)
  if (!infoRes) return false

  const info = await infoRes.json()
  if (!info.obj) return false

  // Step 3: Download OBJ + texture in parallel
  await sleep(CDN_DELAY)
  const [objRes, texRes] = await Promise.all([
    fetchFromCDN(info.obj),
    info.textures?.[0] ? fetchFromCDN(info.textures[0]) : null,
  ])

  if (!objRes) return false

  const objText = await objRes.text()
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'model.obj'), objText)

  if (texRes) {
    const texBuf = Buffer.from(await texRes.arrayBuffer())
    fs.writeFileSync(path.join(outDir, 'texture.png'), texBuf)
  }

  return true
}

async function main() {
  const itemsPath = path.join(__dirname, 'src', 'data', 'store-items.json')
  const items = JSON.parse(fs.readFileSync(itemsPath, 'utf-8'))

  console.log(`\nScraping 3D models for ${items.length} items...\n`)

  // Add accessory type to all items first
  for (const item of items) {
    item.accessoryType = ASSET_TYPE_MAP[item.assetType] || (item.itemType === 'Bundle' ? 'Bundle' : 'Other')
  }

  fs.mkdirSync(MODELS_DIR, { recursive: true })

  let done = 0
  let scraped = 0
  let skipped = 0
  let failed = 0
  const startTime = Date.now()

  for (const item of items) {
    done++
    const pct = ((done / items.length) * 100).toFixed(1)

    // Check if already exists
    const exists = fs.existsSync(path.join(MODELS_DIR, String(item.id), 'model.obj'))
    if (exists) {
      item.has3d = true
      skipped++
      process.stdout.write(`\r[${pct}%] ${done}/${items.length} - skipped (cached): ${item.name}                    `)
      continue
    }

    process.stdout.write(`\r[${pct}%] ${done}/${items.length} - scraping: ${item.name}                    `)

    const success = await scrapeItem3D(item)
    item.has3d = success

    if (success) {
      scraped++
    } else {
      failed++
    }

    // Save progress every 25 items
    if (done % 25 === 0) {
      fs.writeFileSync(itemsPath, JSON.stringify(items, null, 2))
    }

    await sleep(THUMB3D_DELAY)
  }

  // Final save
  fs.writeFileSync(itemsPath, JSON.stringify(items, null, 2))

  const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1)
  console.log(`\n\nDone in ${elapsed} minutes!`)
  console.log(`  Scraped: ${scraped}`)
  console.log(`  Skipped (cached): ${skipped}`)
  console.log(`  Failed: ${failed}`)
  console.log(`  Total with 3D: ${items.filter(i => i.has3d).length}/${items.length}`)
}

main().catch(e => { console.error('\nScraper error:', e); process.exit(1) })
