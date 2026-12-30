import { legacyRedirect } from '../utils/legacy-redirects'

// Alamat situs versi lama masih di-crawl Google dan menjawab 404 (atau kembar, misalnya /projek/x).
export default defineEventHandler((event) => {
	const { pathname, search } = getRequestURL(event)
	const target = legacyRedirect(pathname)
	if (target)
		return sendRedirect(event, target + search, 301)
})
