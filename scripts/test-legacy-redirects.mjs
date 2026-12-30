// Jalankan: node scripts/test-legacy-redirects.mjs
import assert from 'node:assert/strict'
import { legacyRedirect } from '../server/utils/legacy-redirects.ts'

const moved = {
	'/en': '/',
	'/en/': '/',
	'/en/home': '/',
	'/home/': '/',
	'/id/home': '/id',
	'/en/about': '/about',
	'/en/tentang': '/about',
	'/id/about': '/id/tentang',
	'/kontak': '/id/kontak',
	'/galeri/kota-malam/': '/id/galeri',
	'/projek': '/id/projek',
	'/projek/sdnteja2': '/id/projek/sdnteja2',
	'/en/project/budgetkuedu': '/projects/budgetkuedu',
	'/en/projects/niluji': '/projects/niluji',
	'/projects/hadis': '/projects',
	'/en/projects/hadis': '/projects',
	'/id/projek/hadis': '/id/projek',
	'/en/blog/what-is-swiss-style-design': '/blog/what-is-swiss-style-design',
}
for (const [from, to] of Object.entries(moved)) {
	assert.equal(legacyRedirect(from), to, from)
	assert.equal(legacyRedirect(to), undefined, `${to} tidak boleh dialihkan lagi`)
}
for (const path of ['/', '/id', '/id/', '/blog', '/id/blog/x', '/projects/niluji', '/projects/a/b.webp', '/api/chat', '/_nuxt/x.js', '/constructor', '/raw/blog/x.md'])
	assert.equal(legacyRedirect(path), undefined, path)
console.log('legacy redirects OK')
