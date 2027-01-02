/**
 * Kabari mesin pencari IndexNow (Bing, dipakai juga oleh pencarian AI) tentang halaman yang baru berubah.
 * Pakai: node scripts/indexnow.mjs   Uji tanpa mengirim: DRY_RUN=1
 */

const KEY = '84822bc4a1cf3f21538faf7ef4e1ab5d' // publik, sama dengan berkas public/<key>.txt
const MAPS = ['https://permadi.dev/__sitemap__/en-US.xml', 'https://permadi.dev/__sitemap__/id-ID.xml']

// lastmod hanya berupa tanggal: ambil sejak kemarin supaya perbedaan zona waktu tidak melewatkan halaman
const since = new Date(Date.now() - 864e5).toISOString().slice(0, 10)
const urls = []
for (const map of MAPS) {
	const response = await fetch(map)
	if (!response.ok)
		throw new Error(`${map} HTTP ${response.status}`)
	for (const [, loc, lastmod] of (await response.text()).matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) {
		if (lastmod.slice(0, 10) >= since)
			urls.push(loc)
	}
}

console.log(`${urls.length} halaman berubah sejak ${since}`, urls)
if (urls.length && !process.env.DRY_RUN) {
	const response = await fetch('https://api.indexnow.org/indexnow', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
		body: JSON.stringify({ host: 'permadi.dev', key: KEY, urlList: urls }),
	})
	console.log('IndexNow HTTP', response.status)
	if (!response.ok)
		process.exitCode = 1
}
