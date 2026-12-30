import { syncBlogSlugs } from './scripts/sync-blog-slugs.mjs'

// Automatically synchronize blog slug translations between en and id from content/
syncBlogSlugs()

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
	modules: [
		'@nuxthub/core',
		'@pinia/nuxt',
		'motion-v/nuxt',
		'@nuxt/eslint',
		'@nuxt/fonts',
		'@unocss/nuxt',
		'@nuxtjs/color-mode',
		'@nuxtjs/i18n',
		'@nuxtjs/seo',
		'@nuxt/content',
		'@nuxt/image',
		'nuxt-studio',
		'nuxt-llms',
		'@nuxt/scripts',
		'@stefanobartoletti/nuxt-social-share',
		'@nuxt/a11y',
		'nuxt-vitalizer',
		'@sentry/nuxt/module',
	],
	$development: {
		modules: ['@nuxtjs/mcp-toolkit'],
		hub: {
			cache: { driver: 'fs-lite', base: '.data/cache' },
		},
	},
	vitalizer: {
		disableStylesheets: true,
		disablePrefetchLinks: true,
		disablePreloadLinks: false,
	},
	a11y: {
		defaultHighlight: false,
		logIssues: true,
		axe: {
			options: {},
			runOptions: {
				runOnly: ['wcag2a', 'wcag2aa'],
			},
		},
	},
	hub: {
		db: {
			dialect: 'sqlite',
			driver: 'd1',
			connection: {
				databaseId: process.env.NUXT_HUB_DATABASE_ID || 'ec2dcc68-5b36-4991-a8aa-ca9e1076956b',
			},
		},
		// Cache Nitro (swr galeri, API Cloudinary) di KV: cache memori hilang tiap isolate Worker baru,
		// jadi galeri tetap SSR + memanggil Cloudinary di setiap kunjungan
		cache: {
			driver: 'cloudflare-kv-binding',
			binding: 'CACHE',
			namespaceId: 'ec9a437898814c4ba25d4b34bcf60107',
		},
		dir: '.data',
	},
	// Wajib eksplisit sejak @nuxt/schema 4.6.4: tanpa env HOST, `devServer.host` ter-resolve jadi objek kosong `{}`
	// dan `nuxt dev` crash dengan "options.hostname.toLowerCase is not a function". 'localhost' = perilaku lama.
	devServer: {
		host: 'localhost',
	},
	colorMode: {
		classSuffix: '',
		preference: 'system',
		fallback: 'dark',
		storageKey: 'nuxt-color-mode',
	},
	features: {
		inlineStyles: true,
	},
	eslint: {
		config: {
			standalone: false,
		},
	},
	experimental: {
		payloadExtraction: 'client',
		clientNodePlaceholder: true,
		navigationRepaint: true,
		crossOriginPrefetch: true,
		viewTransition: true,
		defaults: {
			nuxtLink: {
				prefetch: false,
				prefetchOn: {
					interaction: true,
				},
			},
		},
	},
	site: {
		url: 'https://permadi.dev',
		name: 'Permadi',
		description: 'Web Developer & Designer portfolio and technical blog of Permadi.',
		defaultLocale: 'en',
		indexable: true,
		trailingSlash: false,
	},
	sitemap: {
		zeroRuntime: true,
	},
	linkChecker: {
		enabled: false,
	},
	robots: {
		groups: [
			{
				userAgent: ['*'],
				allow: ['/'],
			},
		],
		sitemap: ['https://permadi.dev/sitemap_index.xml'],
	},
	schemaOrg: {
		identity: {
			type: 'Person',
			name: 'Dinar Permadi Yusup',
			url: 'https://permadi.dev',
		},
	},
	socialShare: {
		baseUrl: 'https://permadi.dev',
	},
	mcp: {
		name: 'Permadi Dev MCP Server',
		route: '/mcp',
		dir: 'mcp',
	},
	llms: {
		domain: 'https://permadi.dev',
		title: 'Dinar Permadi Yusup | Permadi (Web Developer & Designer)',
		description: 'Dokumentasi, artikel blog teknis, dan portofolio karya frontend developer & desainer grafis (Dinar Permadi Yusup) dalam Bahasa Indonesia dan English.',
		notes: [
			'Website ini tersedia penuh dalam dua bahasa: Bahasa Indonesia (/id) dan English (/, tanpa prefix).',
			'This website is fully available in two languages: Indonesian (/id) and English (/, no prefix).',
			'Raw markdown format for all pages, blog posts, and projects is accessible directly via the /raw/<path>.md endpoint.',
		],
		sections: [
			{
				title: 'Artikel Blog (Bahasa Indonesia)',
				description: 'Kumpulan artikel teknis, opini desain, dan panduan seputar pengembangan web, tipografi, dan pendidikan.',
				contentCollection: 'blog_id',
			},
			{
				title: 'Blog Articles (English)',
				description: 'Collection of technical articles, design insights, and guides on web development, typography, and education.',
				contentCollection: 'blog_en',
			},
			{
				title: 'Portofolio & Studi Kasus Projek (Bahasa Indonesia)',
				description: 'Dokumentasi dan studi kasus aplikasi web, antarmuka, dan karya desain pilihan.',
				contentCollection: 'projek_id',
			},
			{
				title: 'Projects & Case Studies (English)',
				description: 'Documentation and case studies of selected web applications, interfaces, and design works.',
				contentCollection: 'projek_en',
			},
			{
				title: 'Halaman Utama & Profil (Bahasa Indonesia)',
				description: 'Informasi profil, biografi, filosofi desain, dan kontak Dinar Permadi Yusup dalam Bahasa Indonesia.',
				contentCollection: 'pages_id',
				// Tentang & Kontak berupa YAML di koleksi terpisah; isinya ditulis ke llms-full.txt oleh server/plugins/llms-profile.ts
				links: [
					{ title: 'Tentang Dinar Permadi Yusup', description: 'Profil, latar belakang, toolkit, dan prinsip kerja.', href: 'https://permadi.dev/id/tentang' },
					{ title: 'Kontak & Kolaborasi', description: 'Email, status ketersediaan, dan media sosial.', href: 'https://permadi.dev/id/kontak' },
				],
			},
			{
				title: 'Main Pages & Profile (English)',
				description: 'Profile information, biography, design philosophy, and contact details in English.',
				contentCollection: 'pages_en',
				links: [
					{ title: 'About Dinar Permadi Yusup', description: 'Profile, background, toolkit, and working principles.', href: 'https://permadi.dev/about' },
					{ title: 'Contact & Collaboration', description: 'Email, availability, and social profiles.', href: 'https://permadi.dev/contact' },
				],
			},
		],
		full: {
			title: 'Dinar Permadi Yusup | Permadi: isi lengkap',
			description: 'Isi lengkap artikel blog, studi kasus projek, serta profil dan kontak Dinar Permadi Yusup dalam Bahasa Indonesia dan English.',
		},
	},

	fonts: {
		priority: ['local'],
		families: [
			{
				name: 'Permadi Heading',
				provider: 'local',
				weights: [400, 700, 900],
				global: true,
			},
			{
				name: 'Permadi Body',
				provider: 'local',
				weights: [400, 700],
				global: true,
			},
			{
				name: 'Permadi Mono',
				provider: 'local',
				weights: [400],
				global: true,
			},
		],
		defaults: {
			preload: false,
			weights: [400, 700, 900],
			styles: ['normal'],
			subsets: ['latin'],
			fallbacks: {
				'sans-serif': ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
				'monospace': ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
			},
		},
	},

	ogImage: {
		zeroRuntime: true,
		// defaults: {

		// 	component: 'Bento',
		// },
	},
	// Bundled by @nuxtjs/seo v6. Off to keep pre-v6 behavior: nuxt-llms already serves /llms.txt,
	// and skew protection would add old-build asset storage + polling on Workers.
	aiReady: false,
	skewProtection: false,

	app: {
		head: {},
	},

	components: {
		dirs: [
			{
				path: '~/components/content',
				global: true,
			},
			'~/components',
		],
	},
	runtimeConfig: {
		sessionSalt: process.env.NUXT_SESSION_SALT || 'permadi-reactions-salt-key-2026',
		cloudinaryCloudName: process.env.NUXT_CLOUDINARY_CLOUD_NAME || 'daton7ry4',
		cloudinaryApiKey: process.env.NUXT_CLOUDINARY_API_KEY || '',
		cloudinaryApiSecret: process.env.NUXT_CLOUDINARY_API_SECRET || '',
		resendApiKey: process.env.RESEND_API_KEY || '',
		resendAudienceId: process.env.RESEND_AUDIENCE_ID || '',
		chatProxySecret: process.env.NUXT_CHAT_PROXY_SECRET || '',
		public: {
			// DSN Sentry project permadi.dev. Kosong berarti Sentry tidak mengirim apa pun (lokal, atau sebelum DSN diisi).
			sentry: {
				dsn: process.env.NUXT_PUBLIC_SENTRY_DSN || '',
			},
			googleAnalyticsId: process.env.NUXT_PUBLIC_GOOGLE_ANALYTICS_ID || '',
			fbAppId: process.env.NUXT_PUBLIC_FB_APP_ID || '',
		},
	},
	scripts: {
		defaultScriptOptions: {
			trigger: 'onNuxtReady',
			proxy: false,
		},
		registry: {
			...(process.env.NUXT_PUBLIC_GOOGLE_ANALYTICS_ID
				? {
						googleAnalytics: {
							id: process.env.NUXT_PUBLIC_GOOGLE_ANALYTICS_ID,
							// Load GA only after first interaction: keeps ~195 KiB of third-party JS off initial load (TBT).
							// Measured 2026-10-20 with onNuxtReady: mobile TBT 14 ms -> 427 ms, score 91 -> 87.
							// Trade-off: visitors who leave without any interaction are not tracked, and Google's tag
							// checker (which never interacts) reports the tag as missing.
							// Listeners sit on <html>; 'scroll' never reaches it (fires on document/window), so use bubbling events.
							trigger: { interaction: ['wheel', 'pointerdown', 'touchstart', 'keydown'] },
							proxy: false,
						},
					}
				: {}),
		},
	},
	sentry: {
		org: 'permadi',
		project: 'permadi-dev',
		authToken: process.env.SENTRY_AUTH_TOKEN,
		// Tanpa auth token, source map tidak dibuat; kalau dibuat tapi tidak diunggah, kode sumber ikut tersaji publik.
		sourcemaps: {
			disable: !process.env.SENTRY_AUTH_TOKEN,
		},
		telemetry: false,
	},
	image: {
		cloudinary: {
			baseURL: 'https://res.cloudinary.com/daton7ry4/image/upload/',
		},
		format: ['webp', 'avif'],
		quality: 85,
		domains: ['res.cloudinary.com'],
		screens: {
			xs: 320,
			sm: 640,
			md: 768,
			lg: 1024,
			xl: 1280,
			xxl: 1536,
		},
	},
	studio: {
		repository: {
			provider: 'github',
			owner: 'narr07',
			repo: 'permadi',
			branch: 'main',
		},
	},
	mdc: {
		headings: {
			anchorLinks: false,
		},
	},
	content: {
		renderer: {
			anchorLinks: false,
		},
		database: {
			type: 'd1',
			bindingName: 'DB',
		},
		build: {
			markdown: {
				highlight: {
					theme: {
						default: 'github-light',
						dark: 'vitesse-dark',
					},
					langs: [
						'ts',
						'tsx',
						'js',
						'jsx',
						'json',
						'vue',
						'html',
						'css',
						'bash',
						'sh',
						'yaml',
						'yml',
						'md',
						'mdc',
						'diff',
						'py',
						'python',
						'dart',
						'go',
						'kotlin',
						'sql',
						'rust',
						'graphql',
						'dockerfile',
					],
				},
			},
		},
	},
	i18n: {
		baseUrl: 'https://permadi.dev',
		defaultLocale: 'en',
		strategy: 'prefix_except_default',
		customRoutes: 'config',
		locales: [
			{
				code: 'en',
				language: 'en-US',
				name: 'English',
				file: 'en.json',
			},
			{
				code: 'id',
				language: 'id-ID',
				name: 'Bahasa Indonesia',
				file: 'id.json',
			},
		],
		pages: {
			'projek/index': {
				id: '/projek',
				en: '/projects',
			},
			'projek/[slug]': {
				id: '/projek/[slug]',
				en: '/projects/[slug]',
			},
			'tentang': {
				id: '/tentang',
				en: '/about',
			},
			'kontak': {
				id: '/kontak',
				en: '/contact',
			},
			'galeri': {
				id: '/galeri',
				en: '/gallery',
			},
		},
		detectBrowserLanguage: false,
	},
	hooks: {
		// Bawaan Nuxt Content: request pertama setelah deploy mengimpor ulang dump ke D1. Di Worker paket gratis
		// impor itu sering terhenti di tengah, dan impor yang berjalan bersamaan pernah meninggalkan tabel
		// _content_pages_en hilang padahal tercatat siap. Impor dipindah ke scripts/sync-content-d1.mjs
		// (GitHub Actions, setelah deploy); runtime cukup membaca D1.
		'nitro:config': function (nitroConfig) {
			if (nitroConfig.runtimeConfig?.content)
				nitroConfig.runtimeConfig.content.integrityCheck = false
		},
		'content:file:afterParse': function (ctx: any) {
			const fileId = ctx.file?.id || ''
			const parts = fileId.split('/')
			const filename = parts[parts.length - 1] || ''

			// Ekstrak ID numerik & slug bersih dari awalan file (contoh: "1.personal-portfolio-bento-redesign.md" -> id: 1, slug: "personal-portfolio-bento-redesign")
			const match = filename.match(/^(\d+)\.(.+)\.(md|json)$/)
			if (match) {
				const numId = Number.parseInt(match[1], 10)
				const cleanSlug = match[2]

				ctx.content.idItem = numId
				ctx.content.slug = cleanSlug

				if (fileId.includes('blog')) {
					ctx.content.idBlog = numId
				}
				if (fileId.includes('projek') || fileId.includes('projects')) {
					ctx.content.idProjek = numId
				}
			}

			// Ekstrak plain text isi konten untuk sistem pencarian komprehensif (Full-Text Search)
			const text = typeof ctx.file?.body === 'string' ? ctx.file.body : ''
			// "<" ikut dibuang: sisa "</script" di teks pencarian bisa memutus tag <script> payload
			const cleanPlainText = text.replace(/[#*`_[\]()<>$-]/g, ' ').replace(/\s+/g, ' ').trim()
			ctx.content.plainText = cleanPlainText

			// Hitung reading time berdasarkan jumlah kata
			const wordsPerMinute = 180
			const wordCount = text.split(/\s+/).filter(Boolean).length
			ctx.content.readingTime = Math.max(1, Math.ceil(wordCount / wordsPerMinute))
		},
		'build:manifest': function (manifest: Record<string, any>) {
			for (const entry of Object.values(manifest)) {
				// Keep preload for root entry script and fonts; suppress the 34 non-essential chunks
				if (entry.resourceType === 'script' && !entry.isEntry) {
					entry.preload = false
				}
			}
		},
	},
	routeRules: {
		// Plain text robots.txt (No HTML redirect)
		'/robots.txt': {
			headers: {
				'Content-Type': 'text/plain; charset=utf-8',
				'Cache-Control': 'public, max-age=0, s-maxage=3600, must-revalidate',
				'CDN-Cache-Control': 'max-age=3600',
			},
		},

		// Halaman Galeri: Hybrid SWR & Cloudflare CDN Edge Cache 1 jam + Early Preconnect Header
		'/id/galeri': {
			headers: {
				'Cache-Control': 'public, max-age=0, s-maxage=3600, must-revalidate',
				'CDN-Cache-Control': 'max-age=3600, stale-while-revalidate=86400',
				'Link': '<https://res.cloudinary.com>; rel=preconnect; crossorigin',
			},
			swr: 3600,
		},
		'/gallery': {
			headers: {
				'Cache-Control': 'public, max-age=0, s-maxage=3600, must-revalidate',
				'CDN-Cache-Control': 'max-age=3600, stale-while-revalidate=86400',
				'Link': '<https://res.cloudinary.com>; rel=preconnect; crossorigin',
			},
			swr: 3600,
		},

		// SIBOS berganti nama menjadi SiLajur: alihkan halaman projek lama.
		'/id/projek/sibos': { redirect: { to: '/id/projek/silajur', statusCode: 301 } },
		'/projects/sibos': { redirect: { to: '/projects/silajur', statusCode: 301 } },

		// Seluruh halaman HTML: sajikan instan dari Edge CDN Cloudflare + Security Headers
		'/**': {
			headers: {
				'Cache-Control': 'public, max-age=0, s-maxage=604800, must-revalidate',
				'CDN-Cache-Control': 'max-age=604800, stale-while-revalidate=86400',
				'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
				'X-Content-Type-Options': 'nosniff',
				'X-Frame-Options': 'SAMEORIGIN',
				'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
				'Referrer-Policy': 'strict-origin-when-cross-origin',
				'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
				'Content-Security-Policy': 'default-src \'self\'; script-src \'self\' \'unsafe-inline\' \'unsafe-eval\' https://www.googletagmanager.com https://static.cloudflareinsights.com https://scripts.simpleanalyticscdn.com https://browser.sentry-cdn.com; style-src \'self\' \'unsafe-inline\' https://fonts.googleapis.com; font-src \'self\' data: https://fonts.gstatic.com; img-src \'self\' data: blob: https://avatars.githubusercontent.com https://github.githubassets.com https://res.cloudinary.com https://images.unsplash.com https://*.google-analytics.com https://*.analytics.google.com https://analytics.google.com https://*.googletagmanager.com https://*.doubleclick.net https://*.google.com https://www.google.com https://queue.simpleanalyticscdn.com; connect-src \'self\' https://api.github.com https://github.com https://raw.githubusercontent.com https://nuxt.studio https://*.google-analytics.com https://*.analytics.google.com https://analytics.google.com https://*.googletagmanager.com https://*.doubleclick.net https://*.google.com https://www.google.com https://res.cloudinary.com https://api.cloudinary.com https://cloudflareinsights.com https://*.instabox.tech https://queue.simpleanalyticscdn.com https://*.ingest.us.sentry.io; worker-src \'self\' blob:; frame-ancestors \'self\'; upgrade-insecure-requests;',
			},
		},

		// Aset statis Nuxt JS/CSS (dengan hash unik di filename): Boleh di-cache secara permanen
		'/_nuxt/**': {
			headers: {
				'Cache-Control': 'public, max-age=31536000, immutable',
			},
		},

		// Font lokal hasil unduhan @nuxt/fonts (WOFF2): Cache permanen 1 tahun
		'/_fonts/**': {
			headers: {
				'Cache-Control': 'public, max-age=31536000, immutable',
			},
		},

		// Gambar artikel blog, projek, dan ilustrasi statis (WebP/SVG): Cache permanen di Browser & CDN
		'/article/**': {
			headers: {
				'Cache-Control': 'public, max-age=31536000, immutable',
				'CDN-Cache-Control': 'max-age=31536000',
			},
		},
		'/images/**': {
			headers: {
				'Cache-Control': 'public, max-age=31536000, immutable',
				'CDN-Cache-Control': 'max-age=31536000',
			},
		},
		// Hanya gambar: halaman HTML /projects/<slug> ada di folder yang sama dan tidak boleh di-cache permanen
		'/projects/*.webp': {
			headers: {
				'Cache-Control': 'public, max-age=31536000, immutable',
				'CDN-Cache-Control': 'max-age=31536000',
			},
		},
		'/icons/**': {
			headers: {
				'Cache-Control': 'public, max-age=31536000, immutable',
				'CDN-Cache-Control': 'max-age=31536000',
			},
		},
		'/logo/**': {
			headers: {
				'Cache-Control': 'public, max-age=31536000, immutable',
				'CDN-Cache-Control': 'max-age=31536000',
			},
		},
		'/*.svg': {
			headers: {
				'Cache-Control': 'public, max-age=31536000, immutable',
				'CDN-Cache-Control': 'max-age=31536000',
			},
		},

		// Nuxt Studio admin & auth session routes: tidak di-prerender dan bypass edge cache
		'/_studio/**': {
			prerender: false,
			headers: {
				'Cache-Control': 'no-store, no-cache, must-revalidate',
			},
		},
		'/__nuxt_studio/**': {
			prerender: false,
			headers: {
				'Cache-Control': 'no-store, no-cache, must-revalidate',
			},
		},
		// Media Studio: kalaupun file aktif (SVG) lolos, CSP sandbox mencegahnya menjalankan skrip di origin ini
		'/__nuxt_studio/ipx/**': {
			headers: {
				'Content-Security-Policy': 'default-src \'none\'; img-src \'self\' data:; style-src \'unsafe-inline\'; sandbox',
			},
		},

		// Salinan mentah untuk pembaca feed dan LLM: boleh dibuka, tidak perlu masuk indeks Google
		'/raw/**': { robots: false },
		'/feed.xml': { headers: { 'X-Robots-Tag': 'noindex' } },
		'/feed.atom': { headers: { 'X-Robots-Tag': 'noindex' } },
		'/feed.json': { headers: { 'X-Robots-Tag': 'noindex' } },

		// API routes tidak di-prerender
		'/api/**': {
			prerender: false,
			headers: {
				'Cache-Control': 'no-store, no-cache, must-revalidate',
			},
		},

		// Cache gambar OG di Cloudflare edge (12 jam = 43200 detik, tanpa cache browser lokal)
		'/_og/**': {
			headers: {
				'Cache-Control': 'public, max-age=0, s-maxage=43200, must-revalidate',
				'CDN-Cache-Control': 'max-age=43200',
			},
		},
		'/__og-image__/**': {
			headers: {
				'Cache-Control': 'public, max-age=0, s-maxage=43200, must-revalidate',
				'CDN-Cache-Control': 'max-age=43200',
			},
		},

		// Cache gambar IPX / proxy
		'/_ipx/**': {
			headers: {
				'Cache-Control': 'public, max-age=604800, s-maxage=86400, stale-while-revalidate=86400',
			},
		},
	},

	nitro: {
		// cloudflare_durable = cloudflare_module + satu Durable Object yang menampung semua WebSocket,
		// dipakai penghitung pengunjung online (server/routes/_presence.ts). Request HTTP biasa tetap di Worker.
		preset: 'cloudflare_durable',
		experimental: {
			websocket: true,
		},
		prerender: {
			concurrency: 1,
			interval: 50,
			routes: [
				'/',
				'/id',
				'/projects',
				'/id/projek',
				'/about',
				'/id/tentang',
				'/contact',
				'/id/kontak',
				'/blog',
				'/id/blog',
				'/feed.xml',
				'/feed.atom',
				'/feed.json',
				'/robots.txt',
			],
			ignore: ['/gallery', '/id/galeri'],
			crawlLinks: true,
			failOnError: false,
		},
		// Pesan i18n di-cache Nitro dengan key dari hash di URL, dan hash itu tidak divalidasi: tiap hash acak = tulis KV baru.
		// File pesan yang valid sudah di-prerender sebagai aset statis, jadi cache memori per isolate sudah cukup.
		storage: {
			'cache:nitro:handlers:i18n:messages': { driver: 'memory' },
			'cache:nitro:functions:i18n:messages-internal': { driver: 'memory' },
		},
		cloudflare: {
			nodeCompat: true,
			deployConfig: true,
			// Matikan alamat *.workers.dev: WAF zone permadi.dev tidak berlaku di sana, jadi bot bisa memicu SSR tanpa disaring
			wrangler: {
				// WeakRef baru aktif bawaan sejak compatibility date 2025-05-05; dipakai nuxt-site-config 5.2 di setiap SSR,
				// tanpa ini semua halaman yang tidak di-prerender (404, galeri) menjawab 500
				compatibility_flags: ['enable_weak_ref'],
				// Nama Worker yang sudah ada di Cloudflare; tanpa ini Nitro menebak dari remote git (narr07-permadi)
				name: 'permadi',
				workers_dev: false,
				preview_urls: false,
				routes: [{ pattern: 'permadi.dev', custom_domain: true }],
				// Kelas dan nama binding ditetapkan preset cloudflare_durable; SQLite agar jalan di paket Workers Free
				durable_objects: {
					bindings: [{ name: '$DurableObject', class_name: '$DurableObject' }],
				},
				migrations: [{ tag: 'v1', new_sqlite_classes: ['$DurableObject'] }],
			},
		},
		// Workaround Nuxt 4.6.0 on Windows: renderer stays external (backslash paths), SSR 500s.
		// Remove once https://github.com/nuxt/nuxt/issues/36467 ships in a release.
		externals: {
			inline: [
				/[\\/]node_modules[\\/]nuxt[\\/]dist[\\/]/,
				/[\\/]node_modules[\\/]@nuxt[\\/]nitro-server[\\/]dist[\\/]/,
			],
		},
	},
	vite: {
		optimizeDeps: {
			// Renderer chat dimuat lazy; tanpa pre-bundle, Vite dev me-reload halaman saat jawaban pertama
			include: ['@comark/vue', 'comark/plugins/rangi', 'comark/plugins/security'],
		},
	},
	devtools: { enabled: true },
	compatibilityDate: '2025-01-01',
})
