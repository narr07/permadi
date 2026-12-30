// Segmen pertama tanpa prefix bahasa -> alamat halaman per bahasa
const SECTIONS: Record<string, { en: string, id: string }> = {
	home: { en: '/', id: '/id' },
	about: { en: '/about', id: '/id/tentang' },
	tentang: { en: '/about', id: '/id/tentang' },
	contact: { en: '/contact', id: '/id/kontak' },
	kontak: { en: '/contact', id: '/id/kontak' },
	gallery: { en: '/gallery', id: '/id/galeri' },
	galeri: { en: '/gallery', id: '/id/galeri' },
	project: { en: '/projects', id: '/id/projek' },
	projects: { en: '/projects', id: '/id/projek' },
	projek: { en: '/projects', id: '/id/projek' },
	blog: { en: '/blog', id: '/id/blog' },
}
const INDONESIAN = new Set(['tentang', 'kontak', 'galeri', 'projek'])
const WITH_SLUG = new Set(['project', 'projects', 'projek', 'blog'])
// Proyek yang sudah ditutup: arahkan ke daftar proyek
const RETIRED_PROJECTS = new Set(['hadis'])

/** Alamat baru untuk path situs lama, atau undefined bila path tidak perlu dialihkan. */
export function legacyRedirect(pathname: string): string | undefined {
	const parts = pathname.split('/').filter(Boolean)
	const prefix = parts[0] === 'en' || parts[0] === 'id' ? parts.shift() : undefined
	const [first, slug] = parts

	if (!first)
		return prefix === 'en' ? '/' : undefined

	const section = Object.hasOwn(SECTIONS, first) ? SECTIONS[first] : undefined
	if (!section || parts.length > 2)
		return undefined

	// Tanpa prefix, kata Indonesia (/projek, /kontak) dulu adalah halaman berbahasa Indonesia
	const locale = prefix ?? (INDONESIAN.has(first) ? 'id' : 'en')
	const retired = first !== 'blog' && RETIRED_PROJECTS.has(slug ?? '')
	const target = slug && WITH_SLUG.has(first) && !retired ? `${section[locale as 'en' | 'id']}/${slug}` : section[locale as 'en' | 'id']
	return `/${parts.length ? [prefix, ...parts].filter(Boolean).join('/') : ''}` === target ? undefined : target
}
