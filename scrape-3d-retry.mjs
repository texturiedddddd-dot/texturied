/**
 * Retry scraping 3D models for items that failed on first pass.
 * Longer delays and more retries to handle rate limiting.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const COOKIE = fs.readFileSync(path.join(__dirname, '.env'), 'utf-8').split('ROBLOX_COOKIE=')[1].trim()
const CDN_SHARDS = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']
const MODELS_DIR = path.join(__dirname, 'public', 'models')

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function fetchWithRetry(url, opts = {}, retries = 6) {
  for (let i = 1; i <= retries; i++) {
    try {
      const res = await fetch(url, opts)
      if (res.status === 429) {
        const wait = 10000 * i
        console.log(`    429 - waiting ${wait/1000}s (${i}/${retries})`)
        await sleep(wait)
        continue
      }
      return res
    } catch (e) {
      if (i === retries) throw e
      await sleep(3000 * i)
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

  if (fs.existsSync(path.join(outDir, 'model.obj'))) return true

  const metaRes = await fetchWithRetry(
    `https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${assetId}`,
    { headers: { 'Cookie': '.ROBLOSECURITY=' + COOKIE } }
  )
  if (!metaRes || !metaRes.ok) return false
  const meta = await metaRes.json()
  if (meta.state !== 'Completed' || !meta.imageUrl) return false

  const imageHash = meta.imageUrl.split('.rbxcdn.com/')[1]
  if (!imageHash) return false

  await sleep(300)
  const infoRes = await fetchFromCDN(imageHash)
  if (!infoRes) return false
  const info = await infoRes.json()
  if (!info.obj) return false

  await sleep(300)
  const [objRes, texRes] = await Promise.all([
    fetchFromCDN(info.obj),
    info.textures?.[0] ? fetchFromCDN(info.textures[0]) : null,
  ])
  if (!objRes) return false

  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'model.obj'), await objRes.text())
  if (texRes) fs.writeFileSync(path.join(outDir, 'texture.png'), Buffer.from(await texRes.arrayBuffer()))

  return true
}

async function main() {
  const itemsPath = path.join(__dirname, 'src', 'data', 'store-items.json')
  const items = JSON.parse(fs.readFileSync(itemsPath, 'utf-8'))
  const failed = items.filter(i => i.has3d === false && i.itemType === 'Asset')

  console.log(`\nRetrying ${failed.length} failed assets (skipping ${items.filter(i => i.has3d === false && i.itemType === 'Bundle').length} bundles)...\n`)

  let done = 0, fixed = 0, stillFailed = 0

  for (const item of failed) {
    done++
    process.stdout.write(`\r[${done}/${failed.length}] ${item.name}                              `)

    const ok = await scrapeItem3D(item)
    if (ok) {
      item.has3d = true
      fixed++
    } else {
      stillFailed++
    }

    if (done % 20 === 0) fs.writeFileSync(itemsPath, JSON.stringify(items, null, 2))
    await sleep(2000)
  }

  fs.writeFileSync(itemsPath, JSON.stringify(items, null, 2))

  console.log(`\n\nDone!`)
  console.log(`  Fixed: ${fixed}`)
  console.log(`  Still failed: ${stillFailed}`)
  console.log(`  Total with 3D now: ${items.filter(i => i.has3d).length}/${items.length}`)
}

main().catch(e => { console.error(e); process.exit(1) })
