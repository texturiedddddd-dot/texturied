/**
 * Roblox Group Store Scraper
 * Scrapes all items from group 33948493 (texturized)
 * Collects: title, price, favoriteCount, thumbnail URL
 * Saves to src/data/store-items.json
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const GROUP_ID = 33948493
const CATALOG_BASE = 'https://catalog.roblox.com/v1/search/items/details'
const ASSET_THUMBS_BASE = 'https://thumbnails.roblox.com/v1/assets'
const BUNDLE_THUMBS_BASE = 'https://thumbnails.roblox.com/v1/bundles/thumbnails'
const ITEMS_PER_PAGE = 30
const DELAY_MS = 2500 // delay between catalog page requests to avoid rate limiting
const THUMB_DELAY_MS = 1500 // delay between thumbnail batch requests
const THUMB_BATCH_SIZE = 50 // max IDs per thumbnail request

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function fetchJSON(url, retries = 5) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url)
      if (res.status === 429) {
        const wait = Math.min(8000 * attempt, 60000)
        console.log(`  Rate limited (429). Waiting ${wait / 1000}s before retry ${attempt}/${retries}...`)
        await sleep(wait)
        continue
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`)
      }
      return await res.json()
    } catch (err) {
      if (attempt === retries) throw err
      console.log(`  Fetch error: ${err.message}. Retry ${attempt}/${retries}...`)
      await sleep(3000 * attempt)
    }
  }
  throw new Error('All retries exhausted (rate limited)')
}

async function scrapeAllItems() {
  console.log(`\nScraping all store items for group ${GROUP_ID}...\n`)

  const allItems = []
  let cursor = null
  let page = 0

  while (true) {
    page++
    let url = `${CATALOG_BASE}?category=All&creatorTargetId=${GROUP_ID}&creatorType=Group&limit=${ITEMS_PER_PAGE}&sortType=3`
    if (cursor) url += `&cursor=${cursor}`

    console.log(`Page ${page}: fetching...`)
    let data
    try {
      data = await fetchJSON(url)
    } catch (err) {
      console.log(`  Failed to fetch page ${page}: ${err.message}. Stopping catalog scrape with ${allItems.length} items.`)
      break
    }

    if (!data.data || data.data.length === 0) {
      console.log(`  No items on page ${page}. Done with catalog.`)
      break
    }

    for (const item of data.data) {
      allItems.push({
        id: item.id,
        itemType: item.itemType,
        name: item.name,
        description: item.description || '',
        price: item.price ?? item.lowestPrice ?? 0,
        favoriteCount: item.favoriteCount ?? 0,
        creatorName: item.creatorName,
        assetType: item.assetType,
        thumbnailUrl: null, // filled in next step
      })
    }

    console.log(`  Got ${data.data.length} items (total: ${allItems.length})`)

    if (!data.nextPageCursor) {
      console.log(`  No more pages. Finished catalog scrape.`)
      break
    }

    cursor = data.nextPageCursor
    await sleep(DELAY_MS)
  }

  console.log(`\nTotal items scraped: ${allItems.length}`)
  return allItems
}

async function fetchThumbnails(items) {
  console.log(`\nFetching thumbnails...\n`)

  const assets = items.filter(i => i.itemType === 'Asset')
  const bundles = items.filter(i => i.itemType === 'Bundle')

  // Fetch asset thumbnails in batches
  for (let i = 0; i < assets.length; i += THUMB_BATCH_SIZE) {
    const batch = assets.slice(i, i + THUMB_BATCH_SIZE)
    const ids = batch.map(item => item.id).join(',')
    const url = `${ASSET_THUMBS_BASE}?assetIds=${ids}&size=420x420&format=Png`

    console.log(`  Asset thumbnails batch ${Math.floor(i / THUMB_BATCH_SIZE) + 1} (${batch.length} items)...`)

    try {
      const data = await fetchJSON(url)
      if (data.data) {
        for (const thumb of data.data) {
          if (thumb.state === 'Completed' && thumb.imageUrl) {
            const item = items.find(it => it.id === thumb.targetId)
            if (item) item.thumbnailUrl = thumb.imageUrl
          }
        }
      }
    } catch (err) {
      console.log(`  Error fetching asset thumbs: ${err.message}`)
    }

    if (i + THUMB_BATCH_SIZE < assets.length) await sleep(THUMB_DELAY_MS)
  }

  // Fetch bundle thumbnails in batches
  for (let i = 0; i < bundles.length; i += THUMB_BATCH_SIZE) {
    const batch = bundles.slice(i, i + THUMB_BATCH_SIZE)
    const ids = batch.map(item => item.id).join(',')
    const url = `${BUNDLE_THUMBS_BASE}?bundleIds=${ids}&size=420x420&format=Png`

    console.log(`  Bundle thumbnails batch ${Math.floor(i / THUMB_BATCH_SIZE) + 1} (${batch.length} items)...`)

    try {
      const data = await fetchJSON(url)
      if (data.data) {
        for (const thumb of data.data) {
          if (thumb.state === 'Completed' && thumb.imageUrl) {
            const item = items.find(it => it.id === thumb.targetId)
            if (item) item.thumbnailUrl = thumb.imageUrl
          }
        }
      }
    } catch (err) {
      console.log(`  Error fetching bundle thumbs: ${err.message}`)
    }

    if (i + THUMB_BATCH_SIZE < bundles.length) await sleep(THUMB_DELAY_MS)
  }

  const withThumbs = items.filter(i => i.thumbnailUrl).length
  console.log(`\nThumbnails resolved: ${withThumbs}/${items.length}`)
}

async function main() {
  const startTime = Date.now()

  const items = await scrapeAllItems()
  await fetchThumbnails(items)

  // Save to JSON
  const outPath = path.join(__dirname, 'src', 'data', 'store-items.json')
  fs.writeFileSync(outPath, JSON.stringify(items, null, 2), 'utf-8')

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)
  console.log(`\nDone! ${items.length} items saved to src/data/store-items.json (${elapsed}s)`)
}

main().catch(err => {
  console.error('Scraper failed:', err)
  process.exit(1)
})
