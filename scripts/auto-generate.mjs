#!/usr/bin/env node

/**
 * Auto-Generate Blog Articles (Bilingual ID & EN)
 * Powered by Gemini API & Google Trends with artikelgen standards.
 *
 * FITUR KEAMANAN & KUALITAS:
 * 1. Targeted Trends: Hanya meriset Google Trends berdasarkan kata kunci pilar (edu, art, tech), BUKAN trending harian acak (bola/gosip).
 * 2. Strict Topic Guardrail: Memfilter kata-kata terlarang dan memvalidasi kesesuaian kategori.
 * 3. Human-Grade Editorial: Mengikuti standar artikelgen (BLUF, anti-slop, E-E-A-T, no intro klise).
 *
 * Usage:
 *   node scripts/auto-generate.mjs
 *   node scripts/auto-generate.mjs --dry-run
 *   node scripts/auto-generate.mjs --category tech
 *   node scripts/auto-generate.mjs --topic "Panduan Nuxt 4 Server Components"
 *   node scripts/auto-generate.mjs --topic-only   (hanya pilih topik: Search Console/Trends/GKP)
 *   node scripts/auto-generate.mjs --refresh 9    (tulis ulang artikel #9 atau --refresh <slug>)
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLibrary, searchLibrary } from './lib/book-library.mjs'
import { createLedger, generate, parseJson, VERTEX_CREDIT_UNTIL } from './lib/gemini.mjs'
import { loadServiceAccount } from './lib/google-auth.mjs'
import { fetchRisingTerms } from './lib/google-trends.mjs'
import { latexToText } from './lib/latex-to-text.mjs'
import { fetchSearchOpportunities } from './lib/search-console.mjs'
import { validateArticle } from './lib/validate-article.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')

// Auto-load .env for GEMINI_API_KEY, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, etc.
const envPath = path.join(rootDir, '.env')
if (fs.existsSync(envPath)) {
	try {
		if (typeof process.loadEnvFile === 'function') {
			process.loadEnvFile(envPath)
		}
	}
	catch {}
	try {
		const envContent = fs.readFileSync(envPath, 'utf8')
		for (const line of envContent.split(/\r?\n/)) {
			const trimmed = line.trim()
			if (!trimmed || trimmed.startsWith('#'))
				continue
			const [k, ...v] = trimmed.split('=')
			const key = k?.trim()
			if (key && !process.env[key]) {
				process.env[key] = v.join('=').trim()
			}
		}
	}
	catch {}
}

const CONTENT_ID_DIR = path.join(rootDir, 'content', 'id', 'blog')
const CONTENT_EN_DIR = path.join(rootDir, 'content', 'en', 'blog')
const PUBLIC_ARTICLE_DIR = path.join(rootDir, 'public', 'article')
const DATA_DIR = path.join(rootDir, 'data')
const AI_SPEND_FILE = path.join(DATA_DIR, 'ai-spend.json')
const SEO_REFRESH_FILE = path.join(DATA_DIR, 'seo-refresh.json')
// Tanggal terakhir tiap artikel ditulis/ditulis ulang, per nomor artikel
const REFRESH_LOG_FILE = path.join(DATA_DIR, 'refresh-log.json')
// Kata kunci sasaran pilihan dari Semrush/Ahrefs: "baru" per kategori, "perbarui" per slug ID
const KEYWORD_TARGETS_FILE = path.join(DATA_DIR, 'keyword-targets.json')
const REFRESH_COOLDOWN_DAYS = 30
// Buku hasil OCR (lokal, tidak di-commit) dan salinan terenkripsinya untuk GitHub Actions
const BOOKS_DIR = path.join(rootDir, 'books')
const BOOK_INDEX_FILE = path.join(DATA_DIR, 'book-index.enc')

const CATEGORIES = ['edu', 'art', 'tech']

// Parse CLI flags
const args = process.argv.slice(2)
const isDryRun = args.includes('--dry-run')
// Hanya jalankan pemilihan topik (Search Console/Trends/GKP), tanpa menulis artikel
const isTopicOnly = args.includes('--topic-only')
const categoryArgIdx = args.indexOf('--category')
const cliCategory = categoryArgIdx !== -1 ? args[categoryArgIdx + 1] : process.env.OVERRIDE_CATEGORY
const topicArgIdx = args.indexOf('--topic')
const cliTopic = topicArgIdx !== -1 ? args[topicArgIdx + 1] : process.env.OVERRIDE_TOPIC
// Tulis ulang artikel yang sudah terbit (nomor atau slug ID/EN); URL, nomor, dan tanggal tetap
const refreshArgIdx = args.indexOf('--refresh')
const cliRefresh = refreshArgIdx !== -1 ? args[refreshArgIdx + 1] : process.env.REFRESH_ARTICLE
// Sudut pandang wajib saat menulis ulang, mis. untuk membedakan dua artikel bertopik mirip
const angleArgIdx = args.indexOf('--angle')
const cliAngle = angleArgIdx !== -1 ? args[angleArgIdx + 1] : process.env.REFRESH_ANGLE

// Kata kunci jangkar pilar situs untuk pencarian tren terarah di Google
const CATEGORY_ANCHORS = {
	edu: [
		'administrasi guru kelas sd',
		'prota promes sd',
		'jurnal mengajar guru',
		'kktp sd',
		'kokurikuler sd',
		'pembelajaran mendalam sd',
		'model pembelajaran inovatif',
		'kurikulum merdeka sd',
		'teori belajar pedagogi',
		'pembelajaran berdiferensiasi',
		'deep learning kurikulum merdeka',
		'asesmen formatif dan sumatif',
		'metode accelerated learning',
		'sintaks problem based learning',
		'sintaks project based learning',
		'discovery learning inkuiri',
		'media pembelajaran interaktif',
		'manajemen kelas sekolah dasar',
		'taksonomi bloom revisi',
		'pembelajaran berbasis steam',
		'modul ajar kurikulum merdeka',
	],
	art: [
		'teori warna desain',
		'teori desain grafis',
		'design trend ui ux',
		'prinsip gestalt desain',
		'psikologi warna branding',
		'swiss style design',
		'tipografi web font',
		'desain antarmuka ui',
		'grid system modular',
		'hierarki visual website',
		'golden ratio desain',
		'desain aksesibilitas kontras',
		'bento grid design',
		'micro interaction ui',
	],
	tech: [
		'nuxt js',
		'unocss',
		'nextjs',
		'tailwind css',
		'nuxt content',
		'nuxt ui',
		'vue 3',
		'flutter dart',
		'python tutorial',
		'rust programming',
		'tauri app',
		'cloudflare workers',
		'modern web performance',
		'edge serverless',
		'core web vitals nuxt',
	],
}

// Kata-kata terlarang (Blacklist) untuk mencegah topik sampah/gosip/clickbait/unduhan
const BLACKLIST_WORDS = [
	'gaji',
	'lirik',
	'chord',
	'koleksi',
	'download',
	'crack',
	'bocor',
	'link',
	'viral',
	'skandal',
	'kasus',
	'artis',
	'pacar',
	'menikah',
	'polisi',
	'terbaru 2024',
	'login',
	'cara daftar',
	'daftar akun',
	'pendaftaran',
	'lowongan',
	'jadwal libur',
	'kartu prakerja',
	'pdf',
	'docx',
	'doc',
	'ppt',
	'soal',
	'kunci jawaban',
	'unduh',
	'loker',
	'jobdesk',
	'percetakan',
	'sablon',
	'spanduk',
	'banner',
	'offset',
	'kartu nama',
	// Intent komersial/lowongan: pencarinya mencari penyedia jasa atau pekerjaan, bukan artikel
	'jasa',
	'freelance',
	'jobstreet',
	'harga',
	'murah',
]

// Fallback seed topics terverifikasi sesuai pilar permadi.dev
// Jenjang di luar SD bukan pembaca situs ini
const NON_SD = /\b(?:paud|tk|smp|sma|smk|mts|kelas (?:[789x]|1[0-2]))\b/

const TOPIC_SEEDS = {
	edu: [
		'Penerapan Model Pembelajaran Berdiferensiasi di Kelas Sekolah Dasar',
		'Strategi Flipped Classroom Efektif untuk Meningkatkan Keaktifan Belajar',
		'Integrasi Asesmen Diagnostik Awal dalam Kurikulum Merdeka Belajar',
		'Metode Blended Learning Praktis untuk Pembelajaran Kolaboratif Abad 21',
		'Pengembangan Media Pembelajaran Interaktif Berbasis Gamifikasi di Kelas',
		'Teknik Refleksi Pembelajaran Bermakna Guru dan Murid di Sekolah Dasar',
		'Implementasi Sintaks Project Based Learning PjBL pada Fase Fondasi dan Lanjutan',
		'Sintaks Problem Based Learning PBL untuk Mengasah Keterampilan Berpikir Kritis',
		'Penerapan Teori Belajar Konstruktivisme Vygotsky dan Zone of Proximal Development',
		'Pendekatan Deep Learning dalam Kurikulum Merdeka untuk Penguasaan Konsep Mendalam',
		'Panduan Menyusun Asesmen Formatif yang Autentik Tanpa Beban Administrasi Berlebih',
		'Strategi Accelerated Learning untuk Mengoptimalkan Daya Ingat dan Retensi Siswa',
		'Penerapan Model Pembelajaran Inquiry dan Discovery Learning di Kelas Sains',
		'Optimalisasi Taksonomi Bloom Revisi dalam Perumusan Tujuan Pembelajaran TP dan ATP',
		'Strategi Cooperative Learning Tipe Jigsaw dan STAD untuk Kerjasama Tim Siswa',
		'Pembelajaran Berbasis STEAM Menggunakan Bahan Terbuka Loose Parts di Sekolah',
		'Manajemen Kelas Positif Disiplin Positif Restitusi untuk Mengatasi Konflik Murid',
		'Cara Menyusun Kegiatan Kokurikuler SD dari Perencanaan sampai Laporan',
		'Teknik Ice Breaking Edukatif Berbasis Gerak dan Lagu untuk Mengembalikan Fokus Siswa',
		'Penyusunan Modul Ajar Kurikulum Merdeka yang Efektif dan Berpusat pada Murid',
	],
	art: [
		'Penerapan Teori Warna HSL dan Palet Harmonik dalam Desain Antarmuka Web Modern',
		'Prinsip Desain Gestalt dan Pengaruhnya terhadap Pola Keputusan Pengguna UI',
		'Evolusi Design Trend dari Skeuomorphism Menuju Bento Grid dan Neo Brutalism',
		'Penerapan Rasio Emas Golden Ratio 1.618 dalam Tipografi dan Layout Modular',
		'Filosofi Swiss Style Desain Grafis Grid Sistem Asimetris dan Keterbacaan Visual',
		'Prinsip Hirarki Visual dan Penggunaan Whitespace untuk Memandu Alur Pandang Mata',
		'Psikologi Warna dalam Identitas Brand Personality dan Peningkatan Konversi Aplikasi',
		'Panduan Memilih Font Pairing Serif dan Sans Serif untuk Keterbacaan Layar Optimal',
		'Standar Aksesibilitas Desain Web WCAG 2.1 untuk Kontras Warna dan Ukuran Font',
		'Desain Sistem Berbasis Token Warna dan Tipografi Skalabel untuk Tim Desain',
		'Eksplorasi Tipografi Neo-Grotesque dan Karakteristik Font Helvetica Akzidenz Grotesk',
		'Anatomi Tipografi Digital dari Kerning Tracking Leading Hingga X-Height Huruf',
		'Penerapan Sistem Grid Modular 12 Kolom pada Desain Web Responsif Multi-Device',
		'Desain Antarmuka Minimalis Menghilangkan Elemen Dekoratif yang Membebani Kognitif',
		'Tren Desain Bento Grid Cara Mengorganisir Informasi Kompleks Menjadi Kartu Visual',
		'Teori Kontras Simultan dan Interaksi Warna dalam Desain Komponen UI Mode Gelap',
		'Peran Mikro Interaksi dan Feedback Visual dalam Membangun Rasa Kendali Pengguna',
		'Psikologi Bentuk Geometris Lingkaran Kotak Segitiga dalam Desain Ikon dan Logo',
		'Penerapan Komposisi Rule of Thirds dan Dinamika Visual pada Desain Poster Editorial',
		'Panduan Transisi Mode Gelap Dark Mode Menggunakan Nilai Saturation dan Lightness HSL',
	],
	tech: [
		'Arsitektur Aplikasi Desktop Modern Menggunakan Tauri 2.0 dan Frontend Vue 3',
		'Manajemen State dan Optimalisasi Kinerja Rendering pada Aplikasi Flutter dan Dart',
		'Pengembangan Alat CLI Otomasi dan Scripting Cepat Berbasis Python di Terminal',
		'Dasar Manajemen Memori Ownership dan Borrowing di Rust untuk Developer Web',
		'Optimalisasi Performa Core Web Vitals LCP INP CLS pada Framework Nuxt 4',
		'Arsitektur Edge Serverless Menggunakan Cloudflare D1 SQLite dan NuxtHub Core',
		'Panduan Migrasi TypeScript Strict Mode pada Basis Kode Vue 3 Composition API',
		'Manajemen State Reaktif Skalabel Menggunakan Pinia pada Skala Aplikasi Besar',
		'Strategi Caching dan Edge Routing Cepat untuk Website Statis dan SSG',
		'Integrasi Nuxt Content v3 untuk Pengelolaan Dokumentasi Berbasis Basis Data Lokal',
		'Mengoptimalkan Ukuran CSS Bundle Menggunakan UnoCSS Engine Dibanding Tailwind Bawaan',
		'Membangun Antarmuka Komponen Aksesibel Menggunakan Nuxt UI v3 dan Tailwind Variants',
		'Konfigurasi Cross-Platform Flutter untuk Android Desktop dan Web dalam Satu Basis Kode',
		'Pembuatan REST API Cepat dan Tervalidasi Menggunakan Python FastAPI dan Pydantic',
		'Ekosistem Cargo dan Kompilasi Multi-Platform Binary Ringan Menggunakan Rust',
		'Implementasi Server-Side Rendering SSR dan Hybrid Rendering Nitro di Lingkungan Cloudflare',
		'Panduan Penggunaan VueUse Composables Terbaik untuk Mempercepat Pengembangan Nuxt',
		'Strategi Optimasi Gambar Web Modern Menggunakan Format AVIF dan WebP Responsif',
		'Integrasi Database SQLite Drizzle ORM pada Lingkungan Edge Worker Tanpa Server',
		'Mengamankan Aplikasi Web Edge dari Bot dan Serangan DDoS dengan Cloudflare Turnstile',
	],
}

// Batasan isi per pilar, dipakai pemilih topik dan penulis artikel
const CATEGORY_GUIDELINES = {
	edu: 'Pilar Edukasi & Pedagogi untuk guru SD. UTAMAKAN administrasi guru kelas (prota, promes, ATP, KKTP, RPP/modul ajar, jurnal mengajar, buku nilai, rapor, administrasi kokurikuler) dan kurikulum SD yang berlaku (pembelajaran mendalam, dimensi profil lulusan, kokurikuler, koding dan kecerdasan artifisial), dengan contoh terisi yang bisa langsung ditiru dan rujukan aturan resmi Kemendikdasmen. Boleh juga model pembelajaran inovatif (PBL, PjBL, Discovery, Inquiry, Accelerated Learning, Flipped Classroom), teori belajar (Konstruktivisme, Kognitif, Vygotsky, Taksonomi Bloom), asesmen autentik (diagnostik, formatif, sumatif), pembelajaran berdiferensiasi (konten, proses, produk), manajemen kelas, dan media ajar interaktif. DILARANG membahas gosip dinas/sekolah, berita politik/gaji/tunjangan, atau lowongan kerja.',
	art: 'Pilar Desain & Seni: Teori warna (HSL, palet harmonik, kontras, psikologi warna), teori desain (Gestalt, Golden Ratio 1.618, hierarki visual, whitespace, keterbacaan), design trends terkini (Bento Grid, Swiss Style, Neo-brutalism, minimalis), tipografi web & font pairing, sistem grid modular, aksesibilitas WCAG, serta UI/UX design. DILARANG membahas karya seni abstrak non-aplikatif, gosip desainer, atau clickbait.',
	tech: 'Pilar Teknologi & Rekayasa Perangkat Lunak: Nuxt/Vue, Flutter & Dart, Python automation/scripting, Rust & Tauri (aplikasi desktop modern), Cloudflare Workers, Edge Computing, Core Web Vitals, atau TypeScript. DILARANG membahas berita kripto, gosip gadget konsumsi, atau berita clickbait.',
}

// Category fallback cover image mapping
const FALLBACK_COVERS = {
	edu: 'belajar.webp',
	art: 'swiss-style-design.webp',
	tech: 'backend-edge-serverless.webp',
	default: 'depan-laptop.webp',
}

/**
 * 1. Find next article number and auto-rotate category
 */
function getNextArticleInfo(targetCategory) {
	if (!fs.existsSync(CONTENT_ID_DIR)) {
		throw new Error(`Directory not found: ${CONTENT_ID_DIR}`)
	}

	const files = fs.readdirSync(CONTENT_ID_DIR).filter(f => f.endsWith('.md'))

	let maxNumber = 0
	let lastCategory = 'tech'

	for (const file of files) {
		const match = file.match(/^(\d+)\.(.+)\.md$/)
		if (match) {
			const num = parseInt(match[1], 10)
			if (num > maxNumber) {
				maxNumber = num
				// Read category from the latest file
				try {
					const content = fs.readFileSync(path.join(CONTENT_ID_DIR, file), 'utf8')
					const catMatch = content.match(/category:\s*([a-zA-Z]+)/)
					if (catMatch) {
						lastCategory = catMatch[1].toLowerCase()
					}
				}
				catch {
					// ignore
				}
			}
		}
	}

	const nextNumber = maxNumber + 1

	let category = targetCategory
	if (!category || category === 'auto' || !CATEGORIES.includes(category)) {
		// Delapan dari sepuluh artikel untuk edu: pembaca yang benar-benar mengeklik adalah guru SD, sedangkan
		// tech bersaing dengan dokumentasi resmi (Search Console, Jan 2027). Kelipatan 5 art, kelipatan 10 tech.
		category = nextNumber % 5 ? 'edu' : nextNumber % 10 ? 'art' : 'tech'
	}

	return { nextNumber, category, lastCategory }
}

// Kata yang tidak membedakan topik: kata tanya, kata sambung, dan pembungkus judul SEO
const TOPIC_STOPWORDS = new Set([
	'adalah',
	'apa',
	'itu',
	'yang',
	'yg',
	'dan',
	'di',
	'ke',
	'dari',
	'untuk',
	'dengan',
	'dalam',
	'pada',
	'atau',
	'serta',
	'cara',
	'panduan',
	'lengkap',
	'pengertian',
	'contoh',
	'mengenal',
	'memahami',
	'pahami',
	'kuasai',
	'tips',
])

/**
 * Kata inti sebuah frasa: huruf kecil, tanda hubung jadi spasi (slug dan kueri jadi setara),
 * tanpa stopword, dan akhiran -s dibuang agar "sintak"/"sintaks" dianggap sama.
 */
function topicTokens(text) {
	return new Set(text.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.split(' ')
		.filter(w => w.length > 1 && !TOPIC_STOPWORDS.has(w))
		.map(w => (w.length > 4 ? w.replace(/s$/, '') : w)))
}

/**
 * 2. Ambil Riwayat Artikel yang Sudah Terbit
 * Kata inti judul + slug tiap artikel ID, untuk mencegah topik yang sudah pernah dibahas
 */
function getExistingArticleTopics() {
	if (!fs.existsSync(CONTENT_ID_DIR))
		return []
	return fs.readdirSync(CONTENT_ID_DIR).filter(f => /^\d+\..+\.md$/.test(f)).map((file) => {
		const slug = file.replace(/^\d+\./, '').replace(/\.md$/, '')
		const title = fs.readFileSync(path.join(CONTENT_ID_DIR, file), 'utf8').match(/^title:(.*)$/m)?.[1] || ''
		return topicTokens(`${slug} ${title}`)
	})
}

/**
 * Kata kunci dianggap sudah dibahas bila ≥75% kata intinya ada di satu artikel yang sama
 * ("prinsip desain" ⊂ "Prinsip Dasar Desain", tetapi "game based learning" ≠ "project based learning").
 */
function isTopicCovered(keyword, existingTopics) {
	const tokens = [...topicTokens(keyword)]
	if (!tokens.length)
		return true
	return existingTopics.some(article => tokens.filter(t => article.has(t)).length / tokens.length >= 0.75)
}

/**
 * 3. Matriks Penilaian Peluang Keyword GKP
 * Mengutamakan persaingan Rendah/Sedang dan volume pencarian 'sweet spot' (100 - 50.000)
 */
function getKeywordOpportunityScore(item) {
	let score = 0
	const compLower = (item.competition || '').toLowerCase()

	// Prioritas persaingan rendah
	if (compLower.includes('rendah') || item.competitionValue <= 20) {
		score += 50
	}
	else if (compLower.includes('sedang') || item.competitionValue <= 50) {
		score += 25
	}

	// Volume pencarian sweet spot untuk blog personal
	if (item.searches >= 500 && item.searches <= 10000) {
		score += 40
	}
	else if (item.searches >= 100 && item.searches < 500) {
		score += 30
	}
	else if (item.searches > 10000 && item.searches <= 50000) {
		score += 20
	}
	else if (item.searches > 50000) {
		score += 10
	}

	// Istilah yang pencariannya anjlok setahun terakhir (mis. "contoh modul ajar sd" -90%) kalah dari yang stabil
	if (item.yearChange <= -50)
		score -= 40

	// Pekerjaan harian guru kelas SD, pembaca utama situs
	if (/\b(?:sd|administrasi|prota|promes|atp|kktp|rpp|modul ajar|jurnal|rapor|kokurikuler)\b/.test(item.keyword))
		score += 20

	// Panjang 3-5 kata ideal untuk long-tail dengan intent jelas
	const words = item.keyword.split(' ').length
	if (words >= 3 && words <= 5) {
		score += 15
	}

	return score
}

/**
 * 4. Baca Seluruh File CSV GKP dari Folder data/<category>/
 * Pengguna cukup menaruh file CSV unduhan GKP tanggal berapa pun ke dalam folder kategori terkait
 */
function loadGkpKeywordsForCategory(category) {
	const catDir = path.join(DATA_DIR, category)
	if (!fs.existsSync(catDir))
		return []

	const csvFiles = fs.readdirSync(catDir).filter(f => f.toLowerCase().endsWith('.csv'))
	if (csvFiles.length === 0)
		return []

	const keywords = []
	const seenKw = new Set()
	const existingTopics = getExistingArticleTopics()

	for (const file of csvFiles) {
		const filePath = path.join(catDir, file)
		let raw = ''
		try {
			// Unduhan GKP biasanya berformat UTF-16LE dengan BOM
			raw = fs.readFileSync(filePath, 'utf16le')
			if (!raw.includes('\t') && !raw.includes('Keyword')) {
				raw = fs.readFileSync(filePath, 'utf8')
			}
		}
		catch {
			continue
		}

		const lines = raw.split(/\r?\n/)
		let headerIdx = -1
		for (let i = 0; i < Math.min(10, lines.length); i++) {
			if (lines[i].includes('Keyword') && (lines[i].includes('Avg. monthly searches') || lines[i].includes('\t'))) {
				headerIdx = i
				break
			}
		}

		if (headerIdx === -1)
			continue

		const headers = lines[headerIdx].split('\t').map(h => h.trim().toLowerCase())
		const kwCol = headers.indexOf('keyword')
		const searchCol = headers.findIndex(h => h.includes('avg. monthly searches'))
		const compCol = headers.findIndex(h => h === 'competition' || h.startsWith('competition'))
		const compValCol = headers.findIndex(h => h.includes('competition (indexed value)'))
		const yearCol = headers.findIndex(h => h === 'perubahan tahun ke tahun' || h === 'yoy change')

		for (let i = headerIdx + 1; i < lines.length; i++) {
			const line = lines[i].trim()
			if (!line)
				continue
			const cols = line.split('\t')
			let kw = cols[kwCol]?.trim()?.toLowerCase()
			if (!kw || kw.length < 3)
				continue

			// Normalisasi salah ketik umum dari Google Keyword Planner
			const TYPO_MAP = {
				'un ux': 'ui ux',
				'uinux': 'ui ux',
				'ui/ux': 'ui ux',
				'photoshp': 'photoshop',
				'ilustrator': 'illustrator',
				'corel draw': 'coreldraw',
				'downlod': 'download',
			}
			for (const [typo, fixed] of Object.entries(TYPO_MAP)) {
				if (kw.includes(typo)) {
					kw = kw.replaceAll(typo, fixed)
				}
			}

			if (seenKw.has(kw))
				continue

			// Filter kata terlarang (blacklist)
			if (BLACKLIST_WORDS.some(bw => kw.includes(bw)))
				continue

			if (NON_SD.test(kw))
				continue

			// Lewati jika sudah pernah dibahas di artikel sebelumnya
			if (isTopicCovered(kw, existingTopics))
				continue

			const searches = searchCol !== -1 ? parseInt(cols[searchCol]?.replace(/\D/g, '') || '0', 10) : 0
			const comp = compCol !== -1 ? cols[compCol]?.trim() : ''
			const compVal = compValCol !== -1 ? parseInt(cols[compValCol]?.replace(/\D/g, '') || '999', 10) : 999

			const words = kw.split(' ').length
			if (words < 2)
				continue

			seenKw.add(kw)
			keywords.push({
				keyword: kw,
				searches,
				competition: comp,
				competitionValue: Number.isNaN(compVal) ? 999 : compVal,
				yearChange: Number.parseInt(cols[yearCol], 10) || 0,
				file,
			})
		}
	}

	// GKP membulatkan volume (50/500/5000) sehingga banyak skor seri; volume dipakai sebagai pemecah seri
	keywords.sort((a, b) => getKeywordOpportunityScore(b) - getKeywordOpportunityScore(a) || b.searches - a.searches)
	return keywords
}

/**
 * 5. Variasi long-tail dari saran pencarian Google, YouTube, dan DuckDuckGo (gratis, tanpa kunci).
 * Kueri yang muncul di lebih banyak sumber didahulukan; sumber yang gagal dilewati.
 */
async function getSuggestVariations(anchorKeyword) {
	const q = encodeURIComponent(anchorKeyword)
	const results = await Promise.allSettled([
		`https://suggestqueries.google.com/complete/search?client=chrome&hl=id&gl=ID&q=${q}`,
		`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=id&gl=ID&q=${q}`,
		`https://duckduckgo.com/ac/?type=list&kl=id-id&q=${q}`,
	].map(async (url) => {
		const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) })
		return response.ok ? (await response.json())?.[1] || [] : []
	}))
	const counts = new Map()
	for (const query of results.flatMap(r => r.value || []).map(x => x.toLowerCase()))
		counts.set(query, (counts.get(query) || 0) + 1)
	return [...counts.keys()]
		.filter(x => x !== anchorKeyword.toLowerCase() && !BLACKLIST_WORDS.some(bw => x.includes(bw)) && !NON_SD.test(x))
		.sort((x, y) => counts.get(y) - counts.get(x))
}

/**
 * 6. Fetch Targeted Google Search Trends for Specific Category (Anchor Fallback)
 */
async function fetchTargetedTrends(category) {
	const anchors = CATEGORY_ANCHORS[category] || CATEGORY_ANCHORS.tech
	const randomAnchor = anchors[Math.floor(Math.random() * anchors.length)]

	try {
		console.log(`[Trends] Querying Google Suggest trends for anchor: "${randomAnchor}"...`)
		const suggestions = await getSuggestVariations(randomAnchor)
		const existingTopics = getExistingArticleTopics()
		const validQueries = suggestions.filter(q => q.split(' ').length >= 3 && !isTopicCovered(q, existingTopics))

		if (validQueries.length > 0) {
			const selectedQuery = validQueries[Math.floor(Math.random() * validQueries.length)]
			return {
				topic: selectedQuery,
				primaryKeyword: randomAnchor,
				secondaryKeywords: validQueries.slice(0, 3),
				source: `suggest (${randomAnchor})`,
			}
		}
	}
	catch (err) {
		console.warn(`[Trends] Notice: Could not fetch Google Suggest (${err.message}). Using curated pool.`)
	}

	return null
}

function readJson(file) {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'))
	}
	catch {
		return {}
	}
}

/**
 * Sisipkan baris (gambar) di bagian H2 ke-n: setelah paragraf pertamanya bila berupa teks biasa,
 * atau tepat di bawah heading bila bagian itu dibuka tabel, daftar, kode, atau komponen MDC.
 */
function insertIntoSection(body, h2Index, line) {
	const lines = body.split('\n')
	let count = 0
	for (let i = 0; i < lines.length; i++) {
		if (!lines[i].startsWith('## ') || ++count !== h2Index)
			continue
		let j = i + 1
		while (j < lines.length && lines[j].trim() === '')
			j++
		const plainParagraph = j < lines.length && !/^(?:::|\||```|[-*] |\d+\. |#|!\[)/.test(lines[j].trim())
		if (plainParagraph) {
			while (j < lines.length && lines[j].trim() !== '')
				j++
			lines.splice(j, 0, '', line)
		}
		else {
			lines.splice(i + 1, 0, '', line)
		}
		return lines.join('\n')
	}
	return body
}

/** Hapus sasaran yang sudah menjadi artikel supaya tidak dipilih dua kali. */
function consumeKeywordTarget({ keyword, slug }) {
	const targets = readJson(KEYWORD_TARGETS_FILE)
	if (!targets.baru && !targets.perbarui)
		return
	for (const category of Object.keys(targets.baru || {}))
		targets.baru[category] = targets.baru[category].filter(t => t.keyword !== keyword)
	if (slug)
		delete targets.perbarui?.[slug]
	fs.writeFileSync(KEYWORD_TARGETS_FILE, `${JSON.stringify(targets, null, '\t')}\n`)
}

/**
 * --refresh auto: artikel dengan tayangan Search Console terbanyak di posisi 4–30 yang belum
 * ditulis ulang dalam REFRESH_COOLDOWN_DAYS hari. Mengembalikan nomor artikel atau null.
 */
async function pickRefreshCandidate() {
	const log = readJson(REFRESH_LOG_FILE)
	const cutoff = Date.now() - REFRESH_COOLDOWN_DAYS * 864e5

	// Sasaran Semrush/Ahrefs didahulukan: volumenya terukur, sedangkan Search Console masih tipis
	for (const slug of Object.keys(readJson(KEYWORD_TARGETS_FILE).perbarui || {})) {
		try {
			const { number } = loadArticleForRefresh(slug)
			if (!log[number] || new Date(log[number]).getTime() <= cutoff) {
				console.log(`[Refresh] Picked #${number} (${slug}) from keyword-targets.json`)
				return number
			}
		}
		catch (err) {
			console.warn(`[Refresh] ${err.message}`)
		}
	}

	const account = loadServiceAccount()
	if (!account) {
		console.warn('[Refresh] GOOGLE_SERVICE_ACCOUNT_JSON missing; cannot read Search Console.')
		return null
	}
	const { opportunities } = await fetchSearchOpportunities(account, { minImpressions: 2, minPosition: 4, maxPosition: 30, hostname: 'permadi.dev' })

	const byPage = new Map()
	for (const o of opportunities) {
		const slug = new URL(o.page).pathname.match(/^\/(?:id\/)?blog\/([^/]+)\/?$/)?.[1]
		if (!slug)
			continue
		const entry = byPage.get(slug) || { slug, impressions: 0, rows: [] }
		entry.impressions += o.impressions
		entry.rows.push(o)
		byPage.set(slug, entry)
	}

	const candidates = [...byPage.values()].flatMap((candidate) => {
		try {
			return [{ ...candidate, target: loadArticleForRefresh(candidate.slug) }]
		}
		catch {
			return []
		}
	})
	// Artikel edu dulu: tayangan tech banyak berasal dari kueri buatan mesin yang tidak pernah mengeklik
	const isEdu = c => Number(c.target.category === 'edu')
	for (const { target, ...candidate } of candidates.sort((a, b) => isEdu(b) - isEdu(a) || b.impressions - a.impressions)) {
		const last = log[target.number]
		if (last && new Date(last).getTime() > cutoff) {
			console.log(`[Refresh] Skip #${target.number}: refreshed on ${last}`)
			continue
		}
		saveRefreshCandidates(candidate.rows.map(r => ({ page: r.page, query: r.query })), opportunities)
		console.log(`[Refresh] Picked #${target.number} (${candidate.slug}): ${candidate.impressions} impressions in positions 4–30`)
		return target.number
	}
	return null
}

/**
 * Artikel lama yang kata kuncinya hampir masuk halaman 1, dikumpulkan per halaman di
 * data/seo-refresh.json (di-commit bersama artikel) sebagai daftar kerja pembaruan artikel.
 */
function saveRefreshCandidates(refresh, opportunities) {
	let data = {}
	try {
		data = JSON.parse(fs.readFileSync(SEO_REFRESH_FILE, 'utf8'))
	}
	catch {}
	const today = new Date().toISOString().slice(0, 10)
	for (const { page, query } of refresh) {
		const stats = opportunities.find(o => o.query === query && o.page === page)
		if (!page || !query)
			continue
		data[page] ||= { queries: {} }
		data[page].queries[query] = { position: stats?.position ?? null, impressions: stats?.impressions ?? null, seen: today }
		data[page].updated = today
	}
	fs.writeFileSync(SEO_REFRESH_FILE, `${JSON.stringify(data, null, '\t')}\n`)
}

/**
 * 7a. Topik berbasis data: kueri Search Console di halaman 2 Google (posisi 8–20) dan istilah yang
 * sedang naik di Google Trends Indonesia (BigQuery). Flash memilih satu yang cocok dengan pilar dan
 * belum punya artikel sendiri, supaya artikel baru tidak berebut kata kunci dengan artikel lama.
 */
async function pickDataDrivenTopic(apiKey, category, { ledger, profile }) {
	const account = loadServiceAccount()
	if (!account || !apiKey)
		return null

	// Situs masih muda (data Search Console tipis): ambang longgar, posisi 5–40 dengan ≥2 tayangan.
	// Perketat ke posisi 8–20 / ≥10 tayangan setelah trafik bertambah.
	const [sc, trends] = await Promise.allSettled([
		fetchSearchOpportunities(account, { minImpressions: 2, minPosition: 5, maxPosition: 40, hostname: 'permadi.dev' }),
		fetchRisingTerms(account, { country: 'ID' }),
	])
	if (sc.status === 'rejected')
		console.warn(`[SearchConsole] ${sc.reason.message}`)
	if (trends.status === 'rejected')
		console.warn(`[Trends] ${trends.reason.message}`)
	const opportunities = sc.status === 'fulfilled' ? sc.value.opportunities.slice(0, 60) : []
	const rising = trends.status === 'fulfilled' ? trends.value : []
	console.log(`[Data] ${opportunities.length} Search Console opportunities, ${rising.length} rising terms`)
	if (!opportunities.length && !rising.length)
		return null

	const articles = getInternalLinkCatalog().map(a => `- ${a.title} (${a.url})`).join('\n')
	const pick = await generate(profile.models.utility, {
		apiKey,
		ledger,
		stage: 'topic-pick',
		json: true,
		prompt: `Anda redaktur permadi.dev. Pilih SATU topik artikel baru untuk pilar "${category}": ${CATEGORY_GUIDELINES[category]}

DATA A, Search Console permadi.dev (kueri yang sudah memberi tayangan; posisi rata-rata 5–40, makin kecil makin dekat halaman 1):
${opportunities.map(o => `- "${o.query}" | posisi ${o.position} | ${o.impressions} tayangan | halaman: ${o.page}`).join('\n') || '(kosong)'}

DATA B, Google Trends Indonesia (istilah yang sedang naik minggu ini):
${rising.map(t => `- ${t.term}`).join('\n') || '(kosong)'}

ARTIKEL YANG SUDAH ADA:
${articles}

Aturan:
1. Prioritaskan DATA A: kueri yang relevan dengan pilar dan BELUM dibahas khusus oleh artikel yang ada.
2. Jika halaman yang tampil untuk sebuah kueri memang artikel yang membahas kueri itu, JANGAN jadikan topik baru (kanibalisasi); masukkan ke "refresh".
3. DATA B hanya dipakai bila istilahnya jelas relevan dengan pilar. Abaikan berita, selebritas, olahraga, politik, dan produk konsumen.
4. Bila tidak ada yang layak, isi "topic" dengan null.

Kembalikan JSON:
{"topic": "topik artikel dalam Bahasa Indonesia, atau null", "primary_keyword": "kata kunci utama dalam bentuk wajar", "secondary_keywords": ["2-4 kata kunci pendukung"], "source": "search-console atau google-trends", "reason": "alasan singkat", "refresh": [{"query": "kueri", "page": "url halaman", "position": 0}]}`,
	})

	const choice = parseJson(pick.text)
	if (choice.refresh?.length) {
		console.log(`[SearchConsole] Existing articles worth refreshing:\n${choice.refresh.map(r => `  - ${r.page} for "${r.query}" (position ${r.position})`).join('\n')}`)
		saveRefreshCandidates(choice.refresh, opportunities)
	}
	if (!choice.topic) {
		console.log(`[Data] No data-driven topic for ${category}: ${choice.reason}`)
		return null
	}
	return {
		topic: choice.topic,
		primaryKeyword: choice.primary_keyword || choice.topic,
		secondaryKeywords: choice.secondary_keywords || [],
		source: `${choice.source}: ${choice.reason}`,
	}
}

/**
 * 7b. Saring kandidat GKP dengan redaktur Flash: buang yang melenceng dari pilar, ber-intent komersial,
 * atau sinonim artikel yang sudah ada (pemeriksaan kata saja tidak menangkap "cara belajar yg baik" ≈
 * "cara belajar efektif"). Mengembalikan { keyword, topic } atau null bila tidak ada yang layak.
 */
async function pickGkpKeyword(candidates, category, { apiKey, ledger, profile }) {
	const articles = getInternalLinkCatalog().map(a => `- ${a.title}`).join('\n')
	const pick = await generate(profile.models.utility, {
		apiKey,
		ledger,
		stage: 'gkp-pick',
		json: true,
		prompt: `Anda redaktur permadi.dev. Pilih SATU kata kunci Google Keyword Planner untuk artikel baru pilar "${category}": ${CATEGORY_GUIDELINES[category]}

KANDIDAT (nomor | kata kunci | pencarian/bulan | persaingan):
${candidates.map((c, i) => `${i} | ${c.keyword} | ${c.searches} | ${c.competition}`).join('\n')}

ARTIKEL YANG SUDAH ADA:
${articles}

Aturan:
1. Kata kunci harus jelas masuk pilar di atas. Tolak yang ambigu, terlalu umum, atau tidak bermakna (mis. "end css", "grafis desain").
2. Intent harus informasional: orang ingin belajar atau memahami. Tolak intent komersial (mencari jasa, membeli, harga), lowongan kerja, dan navigasi ke situs tertentu.
3. Tolak kata kunci yang maknanya sudah dijawab artikel yang ada, termasuk sinonim dan variasi frasa ("cara belajar yg baik" sama dengan artikel cara belajar efektif).
4. Dari yang lolos, utamakan yang paling berguna bagi guru, desainer, atau developer Indonesia.
5. Bila tidak ada yang lolos, isi "index" dengan null.

Kembalikan JSON:
{"index": nomor kandidat atau null, "topic": "topik artikel dalam Bahasa Indonesia yang wajar, bukan salinan kueri mentah", "reason": "alasan singkat"}`,
	})
	const choice = parseJson(pick.text)
	const chosen = Number.isInteger(choice.index) ? candidates[choice.index] : null
	if (!chosen) {
		console.log(`[GKP] No candidate accepted for ${category}: ${choice.reason}`)
		return null
	}
	console.log(`[GKP] Editor picked "${chosen.keyword}": ${choice.reason}`)
	return { ...chosen, topic: choice.topic || chosen.keyword }
}

/**
 * 7. Resolve Final Verified Topic (Search Console/Trends → GKP → Suggest → curated)
 */
async function getTopicForCategory(category, customTopic, ai) {
	if (customTopic && customTopic.trim().length > 0) {
		return {
			topic: customTopic.trim(),
			primaryKeyword: customTopic.trim(),
			secondaryKeywords: [],
			source: 'custom',
		}
	}

	const target = readJson(KEYWORD_TARGETS_FILE).baru?.[category]?.[0]
	if (target) {
		return {
			topic: target.topic,
			primaryKeyword: target.keyword,
			secondaryKeywords: target.secondary || [],
			source: 'keyword-targets.json',
			stats: { searches: target.volume, competition: target.kd == null ? 'belum diukur' : `KD ${target.kd}` },
		}
	}

	// 0. Data milik situs sendiri (Search Console) dan tren Indonesia, bila service account tersedia
	if (ai) {
		try {
			const dataTopic = await pickDataDrivenTopic(ai.apiKey, category, ai)
			if (dataTopic)
				return dataTopic
		}
		catch (err) {
			console.warn(`[Data] Data-driven topic failed, falling back to GKP: ${err.message}`)
		}
	}

	// 1. Prioritas Utama: Cari dari Bank Data Google Keyword Planner (data/<category>/*.csv)
	const gkpKeywords = loadGkpKeywordsForCategory(category)
	let chosen = null
	if (gkpKeywords.length > 0 && ai) {
		try {
			chosen = await pickGkpKeyword(gkpKeywords.slice(0, 25), category, ai)
		}
		catch (err) {
			console.warn(`[GKP] Editor pick failed (${err.message}); using random top-10 pick.`)
			chosen = gkpKeywords[Math.floor(Math.random() * Math.min(10, gkpKeywords.length))]
		}
	}
	else if (gkpKeywords.length > 0) {
		// Tanpa API (dry run): ambil acak dari 10 kata kunci terbaik
		chosen = gkpKeywords[Math.floor(Math.random() * Math.min(10, gkpKeywords.length))]
	}

	if (chosen) {
		console.log(`[GKP] Selected seed keyword: "${chosen.keyword}" (Vol: ${chosen.searches}/mo, Comp: ${chosen.competition}, File: ${chosen.file})`)

		// 2. Sandingkan dengan Google Suggest untuk menangkap intent long-tail aktif
		const suggestions = await getSuggestVariations(chosen.keyword)
		let finalTopic = chosen.topic || chosen.keyword

		if (!chosen.topic && suggestions.length > 0) {
			const longTail = suggestions.find(s => s.split(' ').length >= 3 && s.includes(chosen.keyword))
			if (longTail) {
				finalTopic = longTail
			}
		}

		return {
			topic: finalTopic,
			primaryKeyword: chosen.keyword,
			secondaryKeywords: suggestions.slice(0, 4),
			source: `gkp-csv (${chosen.file}) + suggest`,
			stats: { searches: chosen.searches, competition: chosen.competition },
		}
	}

	// 2. Fallback: Google Suggest Anchor
	const trendResult = await fetchTargetedTrends(category)
	if (trendResult && trendResult.topic) {
		return trendResult
	}

	// 3. Fallback: Curated Pillar Bank
	const pool = TOPIC_SEEDS[category] || TOPIC_SEEDS.tech
	const randomTopic = pool[Math.floor(Math.random() * pool.length)]
	return {
		topic: randomTopic,
		primaryKeyword: randomTopic,
		secondaryKeywords: [],
		source: 'curated-pillar-bank',
	}
}

/**
 * 4. Pipeline artikel bertahap: riset (Google Search) → draf ID → penyuntingan → versi EN → metadata.
 * Model termahal hanya dipakai di tahap yang menentukan mutu (draf & penyuntingan).
 * Belanja dicatat di data/ai-spend.json; bila mendekati anggaran bulanan, otomatis pindah ke profil hemat.
 */
// Kredit Developer Program yang menumpuk ($77 per 30 Des 2026) ditambah $10/bulan: cukup sekitar 9 bulan.
// Turunkan ke 9 sebelum September 2027, dan samakan dengan batas belanja proyek di AI Studio.
const AI_MONTHLY_BUDGET_USD = Number(process.env.AI_MONTHLY_BUDGET_USD || 18)
// Perkiraan biaya satu artikel profil premium (teks + cover), dipakai untuk keputusan anggaran
const PREMIUM_ARTICLE_USD = 1.05
// Perkiraan biaya satu artikel profil hemat; bila sisa anggaran di bawah ini, generator tidak berjalan
const ECONOMY_ARTICLE_USD = 0.55

const MODEL_PROFILES = {
	premium: {
		research: ['gemini-3.8-flash', 'gemini-flash-latest'],
		writer: [process.env.GEMINI_WRITER_MODEL || 'gemini-4-argon', 'gemini-3.1-pro-preview', 'gemini-pro-latest'],
		translator: ['gemini-3.1-pro-preview', 'gemini-pro-latest', 'gemini-3.8-flash'],
		utility: ['gemini-3.8-flash', 'gemini-flash-latest'],
		image: ['gemini-3-pro-image', 'gemini-nano-banana-2.1'],
	},
	economy: {
		research: ['gemini-3.8-flash', 'gemini-flash-latest'],
		writer: ['gemini-3.8-flash', 'gemini-flash-latest'],
		translator: ['gemini-3.8-flash', 'gemini-flash-latest'],
		utility: ['gemini-3.8-flash', 'gemini-flash-latest'],
		image: ['gemini-nano-banana-2.1'],
	},
}

/**
 * Alasan run ini dilewati, atau null. Setelah kredit trial Vertex habis, jadwal otomatis hanya menerbitkan
 * artikel Senin, Rabu, dan Jumat serta menyegarkan satu artikel lama tiap Senin; tombol manual tidak dibatasi jadwal.
 * Anggaran bulanan berlaku untuk semua run.
 */
function skipReason({ spent, now, scheduled, refresh }) {
	if (spent + ECONOMY_ARTICLE_USD > AI_MONTHLY_BUDGET_USD)
		return `monthly budget reached ($${spent.toFixed(2)} of $${AI_MONTHLY_BUDGET_USD})`
	if (!scheduled || now.toISOString().slice(0, 10) <= VERTEX_CREDIT_UNTIL)
		return null
	const day = now.getUTCDay()
	const allowed = refresh ? day === 1 : [1, 3, 5].includes(day)
	return allowed ? null : 'not a publishing day'
}

function chooseProfile(ledger) {
	const name = ledger.spent + PREMIUM_ARTICLE_USD <= AI_MONTHLY_BUDGET_USD ? 'premium' : 'economy'
	console.log(`[Budget] ${ledger.month}: $${ledger.spent.toFixed(2)} of $${AI_MONTHLY_BUDGET_USD} spent → profile "${name}"`)
	return { name, models: MODEL_PROFILES[name] }
}

const AUTHOR = `Anda adalah Dinar Permadi Yusup: guru SD di Majalengka, desainer visual, dan web developer Indonesia. Anda menulis untuk blog pribadi permadi.dev (Nuxt Content). Pembaca Anda guru, desainer, dan developer yang ingin jawaban praktis dari praktisi, bukan rangkuman generik.`

const STYLE_ID = `GAYA BAHASA INDONESIA (santai luwes, tetap baku):
- Tulis seperti praktisi yang menjelaskan ke rekan sendiri: akrab, ringan, langsung ke inti, tetapi tetap rapi dan berbobot.
- Sapa pembaca dengan "kamu", bukan "Anda". Pakai "saya" hanya bila sudut pandang praktisi memang membantu.
- Semua kata tetap baku: "tidak" (bukan "nggak"), "saja" (bukan "aja"), "sangat" (bukan "banget"), "sudah" (bukan "udah").
- Boleh kalimat tanya ringan di tengah tulisan dan kalimat pendek yang tegas untuk memberi ritme. Hindari kalimat panjang berlapis.
- Buka langsung dengan inti jawaban (BLUF). DILARANG pembuka klise: "Dalam era digital saat ini", "Di zaman modern yang serba cepat", "Perkembangan teknologi telah membawa", "Pernahkah Anda membayangkan", "Mari kita bahas".
- DILARANG meta-talk: "Perlu diingat bahwa", "Tidak dapat dipungkiri", "Patut dicatat", "Bukan rahasia lagi".
- DILARANG jargon proposal: "dalam rangka", "guna mendukung", "optimalisasi", "sinergi", "akselerasi", "solusi tepat guna". Ubah nominalisasi pe-an/ke-an menjadi kata kerja aktif.
- DILARANG slang dan partikel lisan: "banget", "nggak", "aja", "beneran", "sat-set", "gaspol", "cuan", "doang", "nih", "dong", "sih", "deh", "lo-gue".
- Kalimat aktif dengan pelaku jelas. Variasikan panjang kalimat: pendek penegas, sedang, dan panjang penjelas.
- DILARANG em dash (—). Gunakan koma, titik dua, kurung, atau titik.
- Tanpa emoji di judul dan heading.`

// Panduan humanizer-id (MIT, onesoira/humanizer-bahasa-indonesia). Disimpan di repo karena generator jalan di
// GitHub Actions, sedangkan .agents/ tidak ikut di-commit. Komentar lisensi dan frontmatter dibuang dari prompt.
const HUMANIZER_ID = fs.readFileSync(path.join(__dirname, 'lib/prompts/humanizer-id.md'), 'utf8')
	.replace(/<!--[\s\S]*?-->/g, '')
	.replace(/^\s*---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
	.trim()

const STYLE_EN = `ENGLISH STYLE:
- Natural native-speaker phrasing; never a stiff word-for-word translation.
- BANNED: "fast-paced digital world", "delve into", "dive deep", "game-changer", "tapestry", "beacon", "crucial role", "harness the power", "paradigm shift", "seamless synergy".
- Do not open consecutive paragraphs with "Furthermore", "Moreover", "Additionally".
- Prefer plain verbs: use (not utilize), help (not facilitate), speed up (not expedite), complete (not comprehensive).
- No em dashes (—). No emoji in headings.`

const STRUCTURE_RULES = `STRUKTUR & FORMAT (Nuxt Content MDC):
- Body TANPA frontmatter dan TANPA H1 (#). Subjudul memakai H2 (##) lalu H3 (###).
- Paragraf pertama: jawaban inti 40–60 kata (target featured snippet).
- Paragraf pendek: 1–4 kalimat. Tidak ada dinding teks.
- Panjang body 1500–2000 kata, batas keras 2200 kata. Lebih baik padat daripada mengulang poin.
- Minimal 1 tabel perbandingan memakai SINTAKS TABEL MARKDOWN (| kolom | kolom |). DILARANG tabel atau diagram ASCII (+---+, |---|) di dalam blok kode.
- Blok kode (\`\`\`) HANYA untuk kode sungguhan, dengan nama bahasa (\`\`\`ts, \`\`\`python, dst.).
- DILARANG notasi LaTeX ($...$, \\frac, \\times). Tulis matematika sebagai teks biasa dengan simbol Unicode (×, ÷, ², ≤, →, π), karena situs tidak merender LaTeX.
- Penekanan **tebal** atau *miring* secukupnya (1–3 kali per bagian).
- Komponen MDC yang tersedia (pakai yang relevan, sintaks persis):
  ::tip / ::note / ::warning untuk catatan praktis atau jebakan umum:
  ::tip
  Isi catatan.
  ::
  ::steps untuk panduan bertahap, setiap langkah berupa H3 di dalamnya:
  ::steps
  ### Langkah pertama
  Penjelasan.
  ::
  ::faq berisi 3–4 pertanyaan yang benar-benar dicari orang (komponen ini sudah punya judul sendiri, JANGAN tulis heading tepat di atasnya):
  ::faq
    :::faq-item
    ---
    question: Pertanyaan?
    ---
    Jawaban singkat.
    :::
  ::
  ::conclusion di akhir sebagai panduan keputusan aksi:
  ::conclusion
  Ringkasan dan langkah berikutnya.
  ::

SEO & KATA KUNCI:
- Kata kunci dari Google Keyword Planner sering berupa frasa pencarian mentah (contoh: "logo grafis png", "logo grafis adalah", salah ketik "un ux"). Pakai bentuk wajar dan baku di dalam kalimat; jangan memaksakan frasa mentah, jangan sebut asal-usul salah ketik.
- Primary keyword muncul di paragraf pertama, satu H2, dan 3–6 kali alami di body. Kerapatan 1–2,5%, tanpa keyword stuffing.

KEJUJURAN (E-E-A-T):
- Fakta, angka, nama, dan tahun hanya dari catatan riset atau pengetahuan umum yang pasti. Jika ragu, tulis secara umum tanpa angka.
- Hasil penelitian (nama peneliti, persentase, kenaikan nilai) hanya boleh ditulis bila catatan riset memuat judul penelitian DAN tautannya; tautkan judul itu di kalimatnya. Tanpa tautan, hapus klaimnya, jangan sekadar menyebut nama dan tahun.
- Boleh memakai sudut pandang praktisi (guru/desainer/developer), tetapi DILARANG mengarang anekdot pribadi spesifik, kutipan, testimoni, atau statistik.`

// Jumlah kata prosa, tanpa blok kode, sintaks MDC, dan URL tautan
function countWords(markdown) {
	return markdown
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/\]\([^)]*\)/g, ']')
		.replace(/^\s*::.*$/gm, ' ')
		.split(/\s+/)
		.filter(w => /\p{L}/u.test(w))
		.length
}

// Kerangka artikel yang tidak boleh berubah saat tahap humanize: heading, komponen MDC, kode, tabel, dan tautan
function structureOf(markdown) {
	const lines = markdown.split('\n')
	const count = re => lines.filter(l => re.test(l)).length
	return {
		headings: count(/^#{2,3} /),
		components: count(/^\s*:{2,3}[a-z]/),
		closers: count(/^\s*:{2,3}\s*$/),
		fences: count(/^\s*```/),
		tableRows: count(/^\s*\|.*\|\s*$/),
		links: (markdown.match(/\]\([^)\s]+\)/g) || []).length,
	}
}

// Hasil humanize dipakai hanya bila kerangkanya utuh dan panjangnya tidak bergeser lebih dari 15%
function keepsStructure(before, after) {
	const a = structureOf(before)
	const b = structureOf(after)
	const changed = Object.keys(a).filter(k => a[k] !== b[k])
	const ratio = countWords(after) / Math.max(1, countWords(before))
	if (changed.length || ratio < 0.85 || ratio > 1.15) {
		console.warn(`[Pipeline] Humanize output rejected (changed: ${changed.join(', ') || 'none'}; words x${ratio.toFixed(2)}), keeping edited draft`)
		return false
	}
	return true
}

function getInternalLinkCatalog() {
	const read = (dir, prefix) => {
		const map = new Map()
		if (!fs.existsSync(dir))
			return map
		for (const file of fs.readdirSync(dir).filter(f => /^\d+\..+\.md$/.test(f))) {
			const [num] = file.split('.')
			const slug = file.replace(/^\d+\./, '').replace(/\.md$/, '')
			const rawTitle = fs.readFileSync(path.join(dir, file), 'utf8').match(/^title:(.*)$/m)?.[1] || ''
			const title = rawTitle.trim().replace(/^["']|["']$/g, '') || slug
			map.set(num, { title, url: `${prefix}/${slug}` })
		}
		return map
	}
	const id = read(CONTENT_ID_DIR, '/id/blog')
	const en = read(CONTENT_EN_DIR, '/blog')
	return [...id.entries()].map(([num, a]) => ({ title: a.title, url: a.url, en: en.get(num) }))
}

/** Halaman guru.permadi.dev (contoh terisi + format kosong) untuk ditautkan dari artikel edu; gagal ambil = tanpa tautan. */
async function getGuruLinks() {
	try {
		const response = await fetch('https://guru.permadi.dev/llms.txt', { signal: AbortSignal.timeout(15000) })
		if (!response.ok)
			throw new Error(`HTTP ${response.status}`)
		return [...(await response.text()).matchAll(/^- \[([^\]]+)\]\((https:\/\/guru\.permadi\.dev)\/raw(\/[^)]+)\.md\)/gm)]
			.map(([, title, host, page]) => `- ${title}: ${host}${page}/`)
	}
	catch (err) {
		console.warn(`[Guru] Links unavailable: ${err.message}`)
		return []
	}
}

/**
 * Artikel yang sudah terbit untuk ditulis ulang (--refresh <nomor|slug>): pasangan file ID & EN
 * bernomor sama, isi lama, dan kueri Search Console yang diincar (dari data/seo-refresh.json).
 */
function loadArticleForRefresh(ref) {
	const listMd = dir => fs.readdirSync(dir).filter(f => /^\d+\..+\.md$/.test(f))
	const slugOf = file => file.replace(/^\d+\./, '').replace(/\.md$/, '')
	const match = file => file.split('.')[0] === String(ref) || slugOf(file) === ref
	const number = (listMd(CONTENT_ID_DIR).find(match) || listMd(CONTENT_EN_DIR).find(match))?.split('.')[0]
	const idFile = number && listMd(CONTENT_ID_DIR).find(f => f.startsWith(`${number}.`))
	const enFile = number && listMd(CONTENT_EN_DIR).find(f => f.startsWith(`${number}.`))
	if (!idFile || !enFile)
		throw new Error(`Article "${ref}" not found in both content/id/blog and content/en/blog`)

	const raw = fs.readFileSync(path.join(CONTENT_ID_DIR, idFile), 'utf8')
	const readField = (text, name) => {
		const frontmatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] || ''
		return (frontmatter.split(/\r?\n/).find(l => l.startsWith(`${name}:`)) || '').slice(name.length + 1).trim().replace(/^["']|["']$/g, '')
	}
	const field = name => readField(raw, name)
	const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim()
	const cover = body.match(/^!\[[^\]]*\]\(\/article\/([^)]+)\.webp\)/)?.[1]

	const slugId = slugOf(idFile)
	const slugEn = slugOf(enFile)
	const queries = []
	try {
		const refresh = JSON.parse(fs.readFileSync(SEO_REFRESH_FILE, 'utf8'))
		// Termasuk alamat lama dengan slug bahasa lain yang masih terindeks Google
		const urls = new Set([`/id/blog/${slugId}`, `/blog/${slugEn}`, `/blog/${slugId}`, `/id/blog/${slugEn}`].map(p => `https://permadi.dev${p}`))
		for (const url of urls) {
			for (const [query, stats] of Object.entries(refresh[url]?.queries || {}))
				queries.push({ query, ...stats })
		}
	}
	catch {}
	queries.sort((a, b) => (b.impressions || 0) - (a.impressions || 0))
	const targets = readJson(KEYWORD_TARGETS_FILE).perbarui?.[slugId] || []
	queries.unshift(...targets)

	return {
		number,
		idFile,
		enFile,
		slugId,
		slugEn,
		// Judul lama dipertahankan: judul itulah yang sudah membawa tayangan di Google
		title: field('title'),
		titleEn: readField(fs.readFileSync(path.join(CONTENT_EN_DIR, enFile), 'utf8'), 'title'),
		category: field('category'),
		date: field('date'),
		// Gambar lama dibuang agar tidak terbawa ke artikel baru (cover baru dibuat terpisah)
		body: body.replace(/!\[[^\]]*\]\([^)]+\)\s*/g, ''),
		// Nama file cover baru (bukan menimpa) agar cache CDN tidak menahan gambar lama
		imageSlug: `${cover || `${field('category')}-${slugId}`}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
		queries,
	}
}

/**
 * Ambil potongan buku dari perpustakaan pribadi yang relevan dengan topik, sebagai blok prompt
 * untuk tahap riset. Kosong bila perpustakaan tidak tersedia atau tidak ada yang cocok.
 */
async function findBookReferences(apiKey, { category, topic, primaryKeyword, secondaryKeywords, ledger, profile }) {
	const { library, source } = loadLibrary({ booksDir: BOOKS_DIR, indexFile: BOOK_INDEX_FILE, key: process.env.BOOK_INDEX_KEY })
	if (!library) {
		console.warn(`[Books] Library unavailable (${source}); continuing without book references.`)
		return ''
	}

	// Banyak buku berbahasa Inggris, jadi kueri dibuat dwibahasa agar istilah ID tetap menemukan buku EN
	let queries = [topic, primaryKeyword, ...secondaryKeywords]
	try {
		const res = await generate(profile.models.utility, {
			apiKey,
			ledger,
			stage: 'book-query',
			json: true,
			prompt: `Topik artikel: "${topic}". Primary keyword: "${primaryKeyword}".
Buat istilah pencarian untuk menemukan bagian buku yang membahas topik ini. Pakai istilah spesifik (nama konsep, teori, metode, tokoh), bukan kata umum seperti "panduan" atau "cara".
Kembalikan JSON: {"id": ["4-6 istilah Bahasa Indonesia"], "en": ["4-6 padanan atau istilah Bahasa Inggris"]}`,
		})
		const parsed = parseJson(res.text)
		queries = [...queries, ...(parsed.id || []), ...(parsed.en || [])].filter(q => typeof q === 'string' && q.trim())
	}
	catch (err) {
		console.warn(`[Books] Query expansion failed (${err.message}); using keywords only.`)
	}

	const hits = searchLibrary(library, queries, { category, keyword: primaryKeyword })
	if (!hits.length) {
		console.log(`[Books] No relevant passages in ${library.books.length} books (${source}).`)
		return ''
	}
	console.log(`[Books] ${hits.length} passages (${source}): ${[...new Set(hits.map(h => h.book))].join('; ')}`)
	const blocks = hits.map((h, i) => `[${i + 1}] ${h.book}${h.heading ? ` › ${h.heading}` : ''}\n${h.text}`).join('\n\n')
	return `

REFERENSI BUKU DARI PERPUSTAKAAN PENULIS (hasil OCR, bisa ada salah ketik; format nama: "Judul - Penulis"):
${blocks}

Pakai referensi buku di atas sebagai sumber konsep, prinsip, dan contoh bila relevan dengan topik; abaikan yang tidak relevan. Di catatan riset, tandai setiap poin dari buku dengan (Buku: Judul, Penulis). Rangkum dengan kata-kata sendiri, jangan salin paragraf.`
}

async function generateArticle(apiKey, { category, topicData, ledger, profile, rewrite }) {
	const today = new Date().toISOString().split('T')[0]
	const { topic, primaryKeyword } = topicData
	// Data GKP kadang memuat frasa tanpa huruf (mis. "= 1.61803399"); buang sebelum masuk prompt
	const secondaryKeywords = (topicData.secondaryKeywords || []).filter(k => /\p{L}{3}/u.test(k))
	const { models } = profile
	// Saat menulis ulang, artikel itu sendiri tidak ikut ditawarkan sebagai tautan internal
	const links = getInternalLinkCatalog().filter(l => !rewrite || l.url !== `/id/blog/${rewrite.slugId}`)
	const linkListId = links.map(l => `- ${l.title}: ${l.url}`).join('\n')
	const guruLinks = category === 'edu' ? await getGuruLinks() : []
	const linkMapEn = links.filter(l => l.en).map(l => `- ${l.url} → ${l.en.url} (${l.en.title})`).join('\n')
	const targetQueries = rewrite?.queries?.length
		? `\nKueri Google yang sudah menampilkan artikel ini (posisi rata-rata dalam kurung), harus terjawab tuntas: ${rewrite.queries.map(q => `"${q.query}" (${q.position ?? 'belum tampil'})`).join(', ')}`
		: ''
	const brief = `Topik acuan: "${topic}"
Kategori: ${category} (${CATEGORY_GUIDELINES[category]})
Primary keyword: "${primaryKeyword}"
Secondary keywords: ${secondaryKeywords.join(', ') || 'sesuaikan dengan topik'}
Tanggal terbit: ${rewrite?.date || today}${rewrite ? `\nMODE TULIS ULANG: artikel ini sudah terbit dengan URL tetap; tujuannya naik ke halaman 1 Google.${targetQueries}` : ''}${rewrite?.angle ? `\nSUDUT PANDANG WAJIB (artikel lain di situs sudah membahas sisi lain topik ini, jangan tumpang tindih): ${rewrite.angle}` : ''}`

	const bookRefs = await findBookReferences(apiKey, { category, topic, primaryKeyword, secondaryKeywords, ledger, profile })

	// Tahap 1: riset berbasis Google Search agar fakta & data terkini, bukan dari ingatan model
	console.log('\n[Pipeline 1/6] Research with Google Search grounding...')
	const research = await generate(models.research, {
		apiKey,
		ledger,
		stage: 'research',
		search: true,
		prompt: `${brief}

Lakukan riset untuk artikel blog berbahasa Indonesia tentang topik di atas. Gunakan Google Search. Tulis catatan riset dalam markdown:
1. Jawaban inti / definisi yang akurat.
2. Fakta, data, versi, atau perkembangan terbaru (sebut nama sumber dan tahunnya). Untuk hasil penelitian, tulis judul dan URL halaman yang benar-benar kamu temukan; bila URL tidak ada, jangan cantumkan penelitiannya.
3. Langkah, contoh, atau penerapan konkret yang bisa langsung dipraktikkan.
4. Kesalahan umum dan cara menghindarinya.
5. Pertanyaan yang sering dicari orang tentang topik ini.
6. Sudut pandang yang jarang dibahas artikel lain.
Jangan mengarang. Tandai informasi yang tidak pasti dengan "(belum pasti)".${bookRefs}`,
	})

	// Tahap 2: draf ID dalam markdown biasa (bukan JSON) agar model fokus pada tulisan
	console.log('[Pipeline 2/6] Drafting Indonesian article...')
	const draft = await generate(models.writer, {
		apiKey,
		ledger,
		stage: 'draft-id',
		system: `${AUTHOR}\n\n${STYLE_ID}\n\n${STRUCTURE_RULES}`,
		prompt: `${brief}

CATATAN RISET:
${research.text}
${rewrite ? `\nARTIKEL LAMA (pertahankan informasi yang benar dan berguna, buang yang lemah atau keliru, perbaiki struktur dan gaya, isi celah yang ditemukan riset, dan jawab kueri target di paragraf awal serta subjudul):\n${rewrite.body}\n` : ''}
ARTIKEL LAIN DI SITUS (tautkan 2–3 yang benar-benar relevan dengan format [teks jangkar](url), di tempat yang wajar):
${linkListId}
${guruLinks.length ? `\nPORTAL DOKUMEN GURU milik penulis (tautkan 1 atau 2 halaman yang paling relevan, di bagian contoh atau format; jangan mengulang isinya, artikel ini menjelaskan cara dan alasannya):\n${guruLinks.join('\n')}\n` : ''}${bookRefs ? '\nBila catatan riset memuat bagian dari buku, sebut judul dan penulisnya secara wajar di dalam kalimat (misalnya "Jon Yablonski dalam Laws of UX menjelaskan ..."). Tulis dengan kata-kata sendiri; kutipan langsung paling banyak satu kalimat pendek per buku.\n' : ''}
Tulis body artikel lengkap dalam Bahasa Indonesia. Keluarkan HANYA markdown body artikel, tanpa pengantar atau penutup dari Anda.`,
	})

	// Tahap 3: penyuntingan oleh editor yang memeriksa daftar aturan dan fakta terhadap riset
	console.log('[Pipeline 3/6] Editing pass...')
	const edited = await generate(models.writer, {
		apiKey,
		ledger,
		stage: 'edit-id',
		system: `Anda editor senior permadi.dev. Tugas Anda menyunting draf agar layak terbit tanpa mengubah topik.\n\n${STYLE_ID}\n\n${STRUCTURE_RULES}`,
		prompt: `CATATAN RISET (acuan fakta):
${research.text}

DRAF:
${draft.text}

Sunting draf di atas. Periksa dan perbaiki:
1. Pembuka langsung menjawab inti (BLUF), tanpa klise.
2. Semua frasa terlarang, jargon, slang, dan em dash hilang.
3. Tabel memakai sintaks tabel markdown; tidak ada tabel/diagram ASCII di blok kode.
4. Kata kunci terdengar wajar, tidak dipaksakan.
5. Klaim yang tidak didukung riset dihapus atau dibuat umum. Hasil penelitian tanpa tautan sumber wajib dihapus.
6. Sintaks komponen MDC benar dan ditutup dengan ::.
7. Alur antarbagian mengalir, tidak ada pengulangan isi.
8. Panjang draf saat ini sekitar ${countWords(draft.text)} kata. Bila lebih dari 2200 kata, pangkas bagian yang mengulang atau bertele-tele sampai 1500–2000 kata tanpa membuang langkah praktis, tabel, atau FAQ.
Keluarkan HANYA markdown body artikel hasil suntingan lengkap.`,
	})
	const editedId = sanitizeArticleBody(edited.text)

	// Tahap 4: humanize, menyisir pola tulisan AI khas Bahasa Indonesia tanpa mengubah fakta atau struktur
	console.log('[Pipeline 4/6] Humanizing Indonesian article...')
	const humanized = await generate(models.writer, {
		apiKey,
		ledger,
		stage: 'humanize-id',
		system: `Anda editor bahasa permadi.dev. Tugas Anda menyisir pola tulisan AI dari artikel Bahasa Indonesia memakai panduan humanizer di bawah.

PRIORITAS: aturan GAYA BAHASA permadi.dev dan larangan mengarang mengalahkan contoh di panduan humanizer. Jangan menambah opini, perasaan, pengalaman pribadi, anekdot, angka, kutipan, atau sumber yang tidak ada di artikel.

${STYLE_ID}

${HUMANIZER_ID}`,
		prompt: `Sunting artikel berikut dengan panduan humanizer.
- Ubah hanya kalimat yang terasa kaku, generik, berulang, birokratis, atau promosi. Biarkan kalimat yang sudah baik.
- Pertahankan struktur persis: semua heading (## dan ###), tabel markdown, blok kode, tautan [teks](url), dan komponen MDC (::tip, ::note, ::warning, ::steps, ::faq, :::faq-item beserta "question:", ::conclusion) lengkap dengan penutup :: dan :::.
- Pertahankan primary keyword "${primaryKeyword}" di paragraf pertama dan di heading yang memuatnya.
- Panjang akhir kira-kira sama dengan artikel ini (${countWords(editedId)} kata).
Keluarkan HANYA markdown body artikel hasil suntingan lengkap, tanpa catatan perubahan.

ARTIKEL:
${editedId}`,
	})
	const humanizedId = sanitizeArticleBody(humanized.text)
	const bodyId = keepsStructure(editedId, humanizedId) ? humanizedId : editedId
	console.log(`[Pipeline] Words: draft ${countWords(draft.text)} → edited ${countWords(editedId)} → final ${countWords(bodyId)}`)

	// Tahap 5: versi EN ditulis ulang secara natural, tautan internal dipetakan ke versi EN
	console.log('[Pipeline 5/6] Writing English edition...')
	const english = await generate(models.translator, {
		apiKey,
		ledger,
		stage: 'english',
		system: `You are the English editor of permadi.dev. You adapt Indonesian articles for an international audience so they read as if written in English from the start.\n\n${STYLE_EN}`,
		prompt: `Adapt the Indonesian article below into English.
- Keep the same structure, headings depth, tables, code blocks, and MDC components (::tip, ::steps, ::faq with :::faq-item, ::conclusion). Keep component syntax exactly; translate only the human text, including faq "question:" values.
- Use the natural English search phrasing for the keywords.
- Replace internal links using this map (drop a link if it has no English version):
${linkMapEn}
- No H1, no frontmatter. Output ONLY the English markdown body.

INDONESIAN ARTICLE:
${bodyId}`,
	})
	const bodyEn = sanitizeArticleBody(english.text)

	// Tahap 6: metadata SEO + brief ilustrasi dari artikel final
	console.log('[Pipeline 6/6] SEO metadata and cover brief...')
	const meta = await generate(models.utility, {
		apiKey,
		ledger,
		stage: 'metadata',
		json: true,
		prompt: `Buat metadata untuk artikel berikut. Primary keyword: "${primaryKeyword}". Kategori: ${category}.

Kembalikan JSON:
{
  "slug_id": "slug Indonesia 17-40 karakter, huruf kecil, tanda hubung, tanpa nomor; dari topik inti artikel, bukan salinan kueri mentah (tanpa kata 'adalah', 'yg', 'diberikan', 'apa-itu')",
  "slug_en": "English slug 17-40 characters",
  "slug_image": "${category}-<2-4 kata topik>, huruf kecil, tanda hubung",
  "title_id": "50-58 karakter, memuat primary keyword dalam bentuk wajar, tanpa titik dua",
  "title_en": "50-58 characters, no colon",
  "description_id": "120-155 karakter",
  "description_en": "120-155 characters",
  "tags_id": ["3-5 tag huruf kecil berupa istilah wajar, bukan frasa pencarian mentah"],
  "tags_en": ["3-5 lowercase tags"],
  "image_alt_id": "alt text 10-125 karakter yang menggambarkan ilustrasi cover",
  "image_alt_en": "alt text 10-125 characters",
  "image_brief": "English, 2-3 sentences. Art direction for ONE concrete editorial illustration that shows the article's core idea through recognizable objects or a scene (e.g. a teacher's desk with a lesson plan, a designer constructing a logo on a grid, a browser and phone showing a responsive layout). Name the focal subject, 2-4 supporting objects, and the composition. No abstract-only shapes, no people's faces in close-up.",
  "inline_image": {
    "after_h2": "nomor urut bagian H2 (mulai 1) yang paling terbantu oleh ilustrasi penjelas: proses, perbandingan, struktur, atau alur",
    "brief": "English, 2-3 sentences. A second, explanatory illustration for that section, different from the cover: show the concept as a visual metaphor or simple process scene with icons, arrows, and objects. No text or labels at all (the article is bilingual).",
    "alt_id": "alt text 10-125 karakter",
    "alt_en": "alt text 10-125 characters"
  }
}

ARTIKEL (ID):
${bodyId.slice(0, 6000)}

JUDUL-JUDUL BAGIAN (EN):
${bodyEn.split('\n').filter(l => l.startsWith('## ')).join('\n')}`,
	})

	return { ...parseJson(meta.text), body_id: bodyId, body_en: bodyEn }
}

/**
 * 5. Ensure Cover Image exists (fallback if needed)
 */
function ensureCoverImage(imageSlug, category) {
	if (!fs.existsSync(PUBLIC_ARTICLE_DIR)) {
		fs.mkdirSync(PUBLIC_ARTICLE_DIR, { recursive: true })
	}

	const targetFile = path.join(PUBLIC_ARTICLE_DIR, `${imageSlug}.webp`)
	if (fs.existsSync(targetFile)) {
		return targetFile
	}

	// Copy from category fallback
	const fallbackName = FALLBACK_COVERS[category] || FALLBACK_COVERS.default
	const fallbackPath = path.join(PUBLIC_ARTICLE_DIR, fallbackName)

	if (fs.existsSync(fallbackPath)) {
		fs.copyFileSync(fallbackPath, targetFile)
		console.log(`[Image] Fallback cover assigned: '${fallbackName}' -> '${imageSlug}.webp'`)
	}
	else {
		console.warn(`[Image] Fallback cover not found at ${fallbackPath}.`)
	}

	return targetFile
}

/**
 * 6. Cover ilustrasi editorial: Nano Banana Pro (2K) dengan pemeriksaan otomatis oleh model vision,
 * lalu Nano Banana 2.1, lalu Cloudflare FLUX (gratis). Mengembalikan true bila cover tertulis;
 * pemanggil memakai ensureCoverImage() bila false.
 */
function coverPrompt(brief, feedback) {
	return `Editorial flat vector illustration for a blog article cover. Scene: ${brief}

Style: clean modern flat 2D vector illustration with confident dark forest green #134e43 outlines and solid fills, in the discipline of the International Typographic Style. One clear focal subject placed on a golden-ratio point, asymmetric but balanced layout, generous calm negative space. Palette only: pale mint background #f0fdfa, vivid teal #14b898 for the focal accents, soft mint #99f6e4 and emerald #0d947a as secondary colors, #134e43 for outlines and dark shapes, white highlights. No gradients, no drop shadows, no photorealism, no 3D render.
Screens, papers, cards and signs show simple placeholder bars, lines and icons only: absolutely no readable or fake text, no letters, no numbers, no logos, no watermark. Wide 16:9 composition.${feedback ? `\n\nFix these problems from the previous attempt: ${feedback}` : ''}`
}

async function reviewCover(apiKey, models, ledger, { imageData, imageMime }, brief) {
	try {
		const review = await generate(models.utility, {
			apiKey,
			ledger,
			stage: 'cover-review',
			json: true,
			parts: [
				{ inlineData: { mimeType: imageMime || 'image/png', data: imageData } },
				{ text: `You review blog cover illustrations. Intended scene: "${brief}".
Reject only for real problems: garbled or fake text/letters, distorted objects or anatomy, off-brand colors (not mint/teal/forest green), scene clearly unrelated to the brief, or cluttered composition.
Return JSON: {"ok": boolean, "issues": "short English list of problems, empty if ok"}` },
			],
		})
		return parseJson(review.text)
	}
	catch (err) {
		// Pemeriksa gagal bukan alasan membuang gambar yang sudah dibayar
		console.warn(`[Image] Review skipped: ${err.message}`)
		return { ok: true, issues: '' }
	}
}

async function generateCoverImage(apiKey, { brief, ledger, profile }, imageSlug) {
	const targetFile = path.join(PUBLIC_ARTICLE_DIR, `${imageSlug}.webp`)
	if (!brief || fs.existsSync(targetFile))
		return fs.existsSync(targetFile)

	let sharp
	try {
		sharp = (await import('sharp')).default
	}
	catch {
		console.warn('[Image] sharp not installed, skipping AI cover.')
		return false
	}

	const writeCover = async (b64) => {
		fs.mkdirSync(PUBLIC_ARTICLE_DIR, { recursive: true })
		await sharp(Buffer.from(b64, 'base64'))
			.resize(1600, 900, { fit: 'cover' })
			.webp({ quality: 86 })
			.toFile(targetFile)
		console.log(`[Image] AI cover written: ${targetFile}`)
		return true
	}

	// Gemini image: maks 2 percobaan; percobaan kedua membawa catatan perbaikan dari pemeriksa
	let feedback = ''
	let lastImage = null
	for (let attempt = 1; attempt <= 2; attempt++) {
		try {
			console.log(`[Image] Generating cover (attempt ${attempt})...`)
			const result = await generate(profile.models.image, {
				apiKey,
				ledger,
				stage: `cover-${attempt}`,
				prompt: coverPrompt(brief, feedback),
				image: { aspectRatio: '16:9', imageSize: '2K' },
				timeoutMs: 180000,
			})
			if (!result.imageData)
				throw new Error('No image in response')
			lastImage = result.imageData
			const review = await reviewCover(apiKey, profile.models, ledger, result, brief)
			if (review.ok)
				return writeCover(result.imageData)
			feedback = review.issues
			console.warn(`[Image] Review rejected cover: ${feedback}`)
		}
		catch (err) {
			console.warn(`[Image] Gemini image failed: ${err.message}`)
			break
		}
	}
	// Dua percobaan ditolak pemeriksa: pakai yang terakhir daripada membuang gambar berbayar
	if (lastImage)
		return writeCover(lastImage)

	// Cadangan gratis: Cloudflare Workers AI FLUX
	const { CLOUDFLARE_ACCOUNT_ID: cfAccount, CLOUDFLARE_API_TOKEN: cfToken } = process.env
	if (cfAccount && cfToken) {
		const model = process.env.CF_IMAGE_MODEL || '@cf/black-forest-labs/flux-2-klein-4b'
		try {
			console.log(`[Image] Requesting cover from ${model}...`)
			const form = new FormData()
			form.append('prompt', coverPrompt(brief))
			form.append('width', '1600')
			form.append('height', '896')
			const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/${model}`, {
				method: 'POST',
				headers: { Authorization: `Bearer ${cfToken}` },
				body: form,
				signal: AbortSignal.timeout(120000),
			})
			if (!response.ok)
				throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`)
			const b64 = (await response.json()).result?.image
			if (b64)
				return writeCover(b64)
		}
		catch (err) {
			console.warn(`[Image] ${model} failed: ${err.message}`)
		}
	}
	return false
}

/**
 * 6. Sanitize Article Body Markdown
 * Strictly enforces that no H1 heading (# ) is present in article body.
 * - Removes leading H1 if present at the start of the body
 * - Demotes any internal H1 (# ) to H2 (## )
 */
function sanitizeArticleBody(body) {
	if (!body || typeof body !== 'string') {
		return ''
	}

	const lines = body.trim().split('\n')
	const result = []
	let hasSeenContent = false

	for (const rawLine of lines) {
		const line = rawLine.trimEnd()
		// Cek apakah baris diawali dengan single '#' (Heading 1)
		if (/^#[ \t]/.test(line)) {
			// Jika H1 muncul tepat di awal dokumen sebelum ada konten lain, hapus agar tidak duplikat dengan H1 title
			if (!hasSeenContent) {
				continue
			}
			result.push(`## ${line.replace(/^#[ \t]+/, '')}`)
		}
		else {
			if (line.trim().length > 0) {
				hasSeenContent = true
			}
			result.push(line)
		}
	}

	return result.join('\n').trim()
}

// Ledger disimpan juga saat gagal, karena panggilan yang sudah terjadi tetap ditagih
let ledger = null

/**
 * Main execution
 */
async function main() {
	console.log('=== Automated Blog Article Generator (Strict Guardrail Edition) ===')

	const apiKey = process.env.GEMINI_API_KEY
	if (!apiKey && !isDryRun) {
		console.error('Error: GEMINI_API_KEY environment variable is required.')
		process.exit(1)
	}

	const skip = apiKey && skipReason({
		spent: createLedger(AI_SPEND_FILE).spent,
		now: new Date(),
		scheduled: process.env.GITHUB_EVENT_NAME === 'schedule',
		refresh: Boolean(cliRefresh),
	})
	if (skip) {
		console.log(`[Skip] No article this run: ${skip}.`)
		return
	}

	const refreshRef = cliRefresh === 'auto' ? await pickRefreshCandidate() : cliRefresh
	if (cliRefresh === 'auto' && !refreshRef) {
		console.log('[Refresh] No article needs a refresh right now.')
		return
	}
	const refreshTarget = refreshRef ? loadArticleForRefresh(refreshRef) : null
	const info = refreshTarget
		? { nextNumber: refreshTarget.number, category: refreshTarget.category, lastCategory: '-' }
		: getNextArticleInfo(cliCategory)
	console.log(refreshTarget ? `Refreshing Article: #${info.nextNumber} (${refreshTarget.idFile})` : `Next Article Number: #${info.nextNumber}`)
	console.log(`Selected Pillar Category: [${info.category.toUpperCase()}] (Previous: ${info.lastCategory})`)

	if (apiKey) {
		ledger = createLedger(AI_SPEND_FILE)
	}
	const profile = ledger ? chooseProfile(ledger) : null

	const topicData = refreshTarget
		? {
				topic: refreshTarget.title,
				primaryKeyword: refreshTarget.queries[0]?.query || refreshTarget.title,
				secondaryKeywords: refreshTarget.queries.slice(1, 5).map(q => q.query),
				source: `refresh (${refreshTarget.queries.length} Search Console queries)`,
			}
		: await getTopicForCategory(info.category, cliTopic, apiKey ? { apiKey, ledger, profile } : null)
	console.log(`Target Topic: "${topicData.topic}"`)
	console.log(`Primary Keyword: "${topicData.primaryKeyword}"`)
	if (topicData.secondaryKeywords && topicData.secondaryKeywords.length > 0) {
		console.log(`Secondary Keywords: ${topicData.secondaryKeywords.join(', ')}`)
	}
	if (topicData.stats) {
		console.log(`Monthly Searches: ${topicData.stats.searches} | Competition: ${topicData.stats.competition}`)
	}
	console.log(`Discovery Source: ${topicData.source}`)

	if (isTopicOnly)
		return

	if (isDryRun && !apiKey) {
		console.log('\n[Dry-Run Notice] No GEMINI_API_KEY detected. Calculation & guardrail verified successfully.')
		console.log(`Planned ID File: content/id/blog/${info.nextNumber}.<slug-id>.md`)
		console.log(`Planned EN File: content/en/blog/${info.nextNumber}.<slug-en>.md`)
		return
	}

	console.log('\nGenerating article content via Gemini API...')
	const generated = await generateArticle(apiKey, {
		category: info.category,
		topicData,
		ledger,
		profile,
		rewrite: refreshTarget && { ...refreshTarget, angle: cliAngle },
	})

	// Tulis ulang: slug, nomor file, dan tanggal terbit tetap supaya URL dan peringkat tidak berubah
	const today = refreshTarget?.date || new Date().toISOString().split('T')[0]
	const cleanSlugId = refreshTarget?.slugId || (generated.slug_id || 'artikel').replace(/^\d+\./, '').toLowerCase().trim()
	const cleanSlugEn = refreshTarget?.slugEn || (generated.slug_en || 'article').replace(/^\d+\./, '').toLowerCase().trim()
	const imageSlug = refreshTarget?.imageSlug || (generated.slug_image || cleanSlugId).replace(/\.webp$/, '').toLowerCase().trim()
	if (refreshTarget) {
		generated.title_id = refreshTarget.title || generated.title_id
		generated.title_en = refreshTarget.titleEn || generated.title_en
	}

	const idFileName = `${info.nextNumber}.${cleanSlugId}.md`
	const enFileName = `${info.nextNumber}.${cleanSlugEn}.md`

	// Ensure tags are arrays
	const tagsId = Array.isArray(generated.tags_id) ? generated.tags_id : [info.category]
	const tagsEn = Array.isArray(generated.tags_en) ? generated.tags_en : [info.category]

	const cleanBodyId = sanitizeArticleBody(generated.body_id)
	const cleanBodyEn = sanitizeArticleBody(generated.body_en)

	// Clean up any leading image markdown tags and normalize /images/ paths generated by the model.
	// Em dash dilarang gaya situs; sisa yang lolos dari editor diganti koma.
	// Komponen ::faq sudah menampilkan judulnya sendiri, jadi heading tepat di atasnya dibuang.
	// Situs tidak merender LaTeX: rumus $...$ diubah ke teks + simbol Unicode.
	const tidyBody = body => latexToText(body
		.replace(/^!\[[^\]]*\]\([^)]+\)\s*/, '')
		.replace(/\/images\//g, '/article/')
		.replace(/\s*—\s*/g, ', ')
		.replace(/^#{2,} [^\n]*\n+(?=::faq\b)/gm, ''))
	let sanitizedBodyId = tidyBody(cleanBodyId)
	let sanitizedBodyEn = tidyBody(cleanBodyEn)

	// Ilustrasi penjelas di dalam artikel (mode premium saja); disisipkan di bagian yang dipilih model
	const inline = generated.inline_image
	if (!isDryRun && profile?.name === 'premium' && inline?.brief && Number(inline.after_h2) > 0) {
		const inlineSlug = `${imageSlug}-ilustrasi`
		if (await generateCoverImage(apiKey, { brief: inline.brief, ledger, profile }, inlineSlug)) {
			sanitizedBodyId = insertIntoSection(sanitizedBodyId, Number(inline.after_h2), `![${inline.alt_id || generated.title_id}](/article/${inlineSlug}.webp)`)
			sanitizedBodyEn = insertIntoSection(sanitizedBodyEn, Number(inline.after_h2), `![${inline.alt_en || generated.title_en}](/article/${inlineSlug}.webp)`)
		}
	}

	// Format Indonesian Markdown
	const idMarkdown = `---
title: "${generated.title_id.replace(/"/g, '\\"')}"
category: ${info.category}
date: ${today}
description: "${generated.description_id.replace(/"/g, '\\"')}"
tags:
${tagsId.map(t => `  - ${t}`).join('\n')}
---

![${generated.image_alt_id || generated.title_id}](/article/${imageSlug}.webp)

${sanitizedBodyId}
`

	// Format English Markdown
	const enMarkdown = `---
title: "${generated.title_en.replace(/"/g, '\\"')}"
category: ${info.category}
date: ${today}
description: "${generated.description_en.replace(/"/g, '\\"')}"
tags:
${tagsEn.map(t => `  - ${t}`).join('\n')}
---

![${generated.image_alt_en || generated.title_en}](/article/${imageSlug}.webp)

${sanitizedBodyEn}
`

	// Struktur rusak (komponen MDC tak tertutup, H1, frontmatter kosong) tidak boleh sampai ke main
	const structureErrors = [
		...validateArticle(idMarkdown, { label: idFileName }),
		...validateArticle(enMarkdown, { label: enFileName }),
	]
	if (structureErrors.length)
		throw new Error(`Article failed validation:\n  ${structureErrors.join('\n  ')}`)

	if (isDryRun) {
		console.log('\n[Dry-Run] Target Files:')
		console.log(`- ${path.join('content/id/blog', idFileName)}`)
		console.log(`- ${path.join('content/en/blog', enFileName)}`)
		console.log('\n--- Indonesian Preview ---')
		console.log(`${idMarkdown.slice(0, 500)}\n...\n`)
		console.log('--- English Preview ---')
		console.log(`${enMarkdown.slice(0, 500)}\n...\n`)
		return
	}

	// Write files
	const idFilePath = path.join(CONTENT_ID_DIR, idFileName)
	const enFilePath = path.join(CONTENT_EN_DIR, enFileName)

	fs.writeFileSync(idFilePath, idMarkdown, 'utf8')
	fs.writeFileSync(enFilePath, enMarkdown, 'utf8')
	console.log(`[Success] Written: ${idFilePath}`)
	console.log(`[Success] Written: ${enFilePath}`)

	// Topic-specific AI cover; category fallback only if generation fails
	if (!await generateCoverImage(apiKey, { brief: generated.image_brief, ledger, profile }, imageSlug))
		ensureCoverImage(imageSlug, info.category)

	const publicDir = path.join(rootDir, 'public')
	const imageErrors = [
		...validateArticle(idMarkdown, { publicDir, label: idFileName }),
		...validateArticle(enMarkdown, { publicDir, label: enFileName }),
	]
	if (imageErrors.length)
		throw new Error(`Article failed validation:\n  ${imageErrors.join('\n  ')}`)

	// Catat tanggal tulis ulang/terbit agar refresh otomatis mingguan tidak mengulang artikel yang masih baru
	const refreshLog = readJson(REFRESH_LOG_FILE)
	refreshLog[info.nextNumber] = new Date().toISOString().slice(0, 10)
	fs.writeFileSync(REFRESH_LOG_FILE, `${JSON.stringify(refreshLog, null, '\t')}\n`)
	consumeKeywordTarget({ keyword: refreshTarget ? null : topicData.primaryKeyword, slug: refreshTarget?.slugId })

	console.log(`\n[Complete] Article generation finished. Cost this run: $${ledger.runUsd.toFixed(3)} (month: $${ledger.spent.toFixed(2)} of $${AI_MONTHLY_BUDGET_USD})`)
}

main()
	.catch((err) => {
		console.error('\n[Error] Auto-generation failed:', err.message)
		process.exitCode = 1
	})
	.finally(() => ledger?.save(cliRefresh ? `refresh:${cliRefresh}` : cliTopic || 'auto'))
