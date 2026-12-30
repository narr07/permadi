<script setup lang="ts">
const { locale, t } = useI18n()
const { getCategoryLabel } = useCategoryLabel()
const { formatDate } = useFormatDate()

const pageCollection = computed(() => (locale.value === 'id' ? 'pages_id' : 'pages_en'))
const blogCollection = computed(() => (locale.value === 'id' ? 'blog_id' : 'blog_en'))
const currentPath = computed(() => (locale.value === 'id' ? '/id/blog' : '/blog'))

// Page metadata
const { data: page } = await useAsyncData(
	() => `blog-index-${locale.value}`,
	() => queryCollection(pageCollection.value).path(currentPath.value).select('title', 'description').first(),
	{ watch: [locale] },
)

// All blog articles (SSR); kartu cukup metadata, body dan plainText jangan ikut ke payload
const { data: posts } = await useAsyncData(
	() => `blog-posts-list-${locale.value}`,
	() => queryCollection(blogCollection.value)
		.select('path', 'slug', 'title', 'description', 'date', 'category', 'tags', 'readingTime')
		.order('date', 'DESC')
		.all(),
	{ watch: [locale] },
)

function cleanSlug(pathStr: string): string {
	const parts = pathStr.split('/')
	const lastPart = parts[parts.length - 1] || ''
	return lastPart.replace(/^\d+\./, '')
}

// Active filter category ('ALL' | 'edu' | 'tech' | 'art')
const selectedTag = ref<string>('ALL')

// Fixed 3 categories as defined in content.config.ts schema
const blogCategories = ['ALL', 'edu', 'tech', 'art'] as const

function getFilterLabel(key: string): string {
	if (key === 'ALL') {
		return t('blog.filter_all')
	}
	return getCategoryLabel(key)
}

const route = useRoute()
const router = useRouter()

const filterOptions = computed(() => blogCategories.map(key => ({ value: key, label: getFilterLabel(key) })))

const currentPage = computed(() => {
	const p = Number(route.query.page)
	return p > 0 && !isNaN(p) ? Math.floor(p) : 1
})

watch(currentPage, () => {
	if (import.meta.client) {
		window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })
	}
})

function selectTag(tag: string) {
	selectedTag.value = tag
	if (route.query.page) {
		const q = { ...route.query }
		delete q.page
		router.push({ path: currentPath.value, query: q })
	}
}

// Filtered articles list strictly by category
const filteredPosts = computed(() => {
	if (!posts.value)
		return []
	return posts.value
		.filter((item: any) => {
			if (selectedTag.value === 'ALL')
				return true
			return String(item.category || '').toLowerCase().trim() === selectedTag.value.toLowerCase().trim()
		})
		.map((item: any) => {
			const postSlug = item.slug || cleanSlug(item.path || '')
			const basePath = locale.value === 'id' ? `/id/blog/${postSlug}` : `/blog/${postSlug}`
			return {
				...item,
				url: basePath,
			}
		})
})

// Halaman 1 tanpa filter: 1 artikel unggulan + 12 kartu; halaman lain: 12 kartu
const showLead = computed(() => selectedTag.value === 'ALL')
const { totalPages, lead: leadPost, grid: gridPosts } = useLeadPagination(filteredPosts, currentPage, showLead, 12)

function getPaginationUrl(pageNumber: number) {
	const query: Record<string, any> = { ...route.query }
	if (pageNumber <= 1) {
		delete query.page
	}
	else {
		query.page = pageNumber
	}
	return {
		path: currentPath.value,
		query,
	}
}

const site = useSiteConfig()

useSeoMeta({
	title: computed(() => locale.value === 'id' ? 'Blog Desain, Teknologi Web & Pendidikan' : 'Blog on Design, Web Tech & Education'),
	description: computed(() => page.value?.description || (locale.value === 'id' ? 'Kumpulan tulisan seputar pemrograman web, sistem antarmuka, dan teknologi pendidikan.' : 'Articles and notes on web engineering, UI systems, and education.')),
	ogTitle: computed(() => page.value?.title || 'Blog & Catatan Teknis'),
	ogDescription: computed(() => page.value?.description || 'Arsip catatan teknis Dinar Permadi Yusup.'),
})

defineOgImage('Bento', {
	title: page.value?.title || 'Blog & Catatan Teknis',
	description: page.value?.description || 'Arsip artikel karya Dinar Permadi Yusup.',
})

useSchemaOrg(computed(() => [
	defineWebPage({
		'@type': 'CollectionPage',
	}),
	defineItemList({
		numberOfItems: filteredPosts.value.length,
		itemListElement: filteredPosts.value.slice(0, 13).map((item: any, index: number) => ({
			'@type': 'ListItem',
			'position': index + 1,
			'name': item.title,
			'url': `${site.url}${item.url}`,
		})),
	}),
]))
</script>

<template>
	<div class="relative w-full bg-white dark:bg-[#001e1c]">
		<header class="w-full border-b border-slate-200/80 p-6 dark:border-[#134e43] lg:p-12 sm:p-10">
			<h1 class="mb-6 text-balance text-3xl text-slate-900 font-900 leading-[0.95] tracking-[-0.035em] font-heading lg:text-6xl sm:text-5xl dark:text-slate-50">
				{{ page?.title || $t('blog.default_title') }}
			</h1>

			<p class="max-w-[56ch] text-base text-slate-800 leading-relaxed font-sans sm:text-lg dark:text-slate-200">
				{{ page?.description || $t('blog.default_description') }}
			</p>
		</header>

		<AppFilterTabs
			:options="filterOptions"
			:model-value="selectedTag"
			:label="locale === 'id' ? 'Filter kategori artikel' : 'Filter article category'"
			@update:model-value="selectTag"
		>
			{{ $t('blog.showing_count', { count: filteredPosts.length, total: posts?.length || 0 }) }}
		</AppFilterTabs>

		<!-- Lead Article (first page, all categories) -->
		<article
			v-if="leadPost"
			class="w-full border-b border-slate-200/80 dark:border-[#134e43]"
		>
			<div class="grid grid-cols-1 lg:grid-cols-12">
				<div class="flex flex-col justify-between p-6 lg:col-span-12 lg:p-10 sm:p-8">
					<div>
						<div class="mb-4 text-[11px] text-slate-600 font-bold tracking-widest font-mono uppercase tabular-nums dark:text-slate-400">
							{{ getCategoryLabel(leadPost.category) }} · {{ formatDate(leadPost.date) }}
						</div>

						<h2 class="mb-4 text-2xl text-slate-900 font-700 leading-tight font-heading sm:text-4xl dark:text-slate-50">
							<NuxtLink
								:to="leadPost.url"
								class="transition-colors hover:text-brand-600"
							>
								{{ leadPost.title }}
							</NuxtLink>
						</h2>

						<p class="mb-6 max-w-[62ch] text-xs text-slate-800 leading-relaxed font-sans sm:text-sm dark:text-slate-200">
							{{ leadPost.description }}
						</p>

						<!-- Tags Strip -->
						<div class="mb-6 flex flex-wrap gap-1.5">
							<span
								v-for="tag in (leadPost.tags || []).slice(0, 5)"
								:key="tag"
								class="border border-slate-300 px-2 py-1 text-[10px] text-slate-800 font-mono uppercase dark:border-[#134e43] dark:text-slate-200"
							>
								#{{ tag }}
							</span>
						</div>
					</div>

					<div class="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/80 pt-6 dark:border-[#134e43]">
						<span
							v-if="leadPost.readingTime"
							class="text-xs text-slate-700 font-mono dark:text-slate-300"
						>
							{{ leadPost.readingTime }} {{ $t('blog.min_read') }}
						</span>

						<NuxtLink
							:to="leadPost.url"
							class="group ml-auto flex cursor-pointer items-center gap-2 bg-brand-500 px-5 py-2.5 text-xs text-slate-950 font-bold tracking-wider font-mono uppercase shadow-xs transition-all duration-150 active:scale-95 hover:bg-brand-400"
						>
							<span>{{ $t('blog.read_full') }}</span>
							<span class="i-carbon-arrow-up-right text-sm transition-transform duration-150 group-hover:(translate-x-0.5 -translate-y-0.5)" />
						</NuxtLink>
					</div>
				</div>

			</div>
		</article>

		<!-- Article Grid -->
		<div
			v-if="gridPosts.length > 0"
			class="w-full border-b border-slate-200/80 dark:border-[#134e43]"
		>
			<!-- Garis grid dari gap-px di atas latar garis; kartu di baris terakhir melebar agar tidak ada slot kosong -->
			<div class="grid grid-cols-1 gap-px bg-slate-200/80 lg:grid-cols-6 md:grid-cols-4 dark:bg-[#134e43]">
				<article
					v-for="(item, idx) in gridPosts"
					:key="item.url"
					class="group flex flex-col justify-between bg-white p-6 transition-colors duration-200 dark:bg-[#001e1c] hover:(bg-[#e2f4f0] dark:bg-[#003832]) sm:p-8"
					:class="[gridCardSpan(idx, gridPosts.length).md, gridCardSpan(idx, gridPosts.length).lg]"
				>
					<div>
						<!-- Item Meta -->
						<div class="mb-3 flex items-center justify-between text-[11px] font-mono">
							<span class="text-brand-600 font-bold uppercase dark:text-brand-400">
								{{ getCategoryLabel(item.category) }}
							</span>
							<span class="text-slate-600 tabular-nums dark:text-slate-400">
								{{ formatDate(item.date) }}
							</span>
						</div>

						<h3 class="mb-3 text-xl text-slate-900 font-700 leading-snug font-heading transition-colors dark:text-slate-50 group-hover:text-brand-700 dark:group-hover:text-brand-300">
							<NuxtLink :to="item.url">
								{{ item.title }}
							</NuxtLink>
						</h3>

						<p class="line-clamp-3 mb-6 max-w-[62ch] text-xs text-slate-700 leading-relaxed font-sans sm:text-sm dark:text-slate-300">
							{{ item.description }}
						</p>
					</div>

					<div class="flex items-center justify-between border-t border-slate-200/80 pt-4 dark:border-[#134e43]">
						<span
							v-if="item.readingTime"
							class="text-[11px] text-slate-600 font-mono tabular-nums dark:text-slate-400"
						>
							{{ item.readingTime }} {{ $t('blog.min_read') }}
						</span>

						<NuxtLink
							:to="item.url"
							class="ml-auto inline-flex items-center gap-1.5 text-xs text-slate-900 font-bold tracking-wider font-mono uppercase transition-all duration-150 active:scale-95 dark:text-slate-50 group-hover:text-brand-600 dark:group-hover:text-brand-400"
						>
							<span>{{ $t('blog.read_note') }}</span>
							<span class="i-carbon-arrow-up-right text-sm transition-transform group-hover:(translate-x-0.5 -translate-y-0.5)" />
						</NuxtLink>
					</div>
				</article>
			</div>
		</div>

		<!-- Empty State -->
		<div
			v-else-if="!leadPost"
			class="border-b border-slate-200/80 p-12 text-center dark:border-[#134e43]"
		>
			<span class="mb-2 block text-sm text-slate-600 tracking-widest font-mono uppercase dark:text-slate-400">
				{{ $t('blog.empty_title') }}
			</span>
			<p class="mb-4 text-xs text-slate-700 font-sans dark:text-slate-300">
				{{ $t('blog.empty_desc', { tag: getFilterLabel(selectedTag) }) }}
			</p>
			<button
				type="button"
				class="border border-slate-900 px-4 py-2 text-xs font-bold tracking-wider font-mono uppercase dark:border-slate-50"
				@click="selectTag('ALL')"
			>
				{{ $t('blog.reset_filter') }}
			</button>
		</div>

		<!-- Pagination -->
		<nav
			v-if="totalPages > 1"
			:aria-label="locale === 'id' ? 'Navigasi Halaman Blog' : 'Blog Page Navigation'"
			class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 bg-slate-50/50 px-6 py-6 text-xs font-mono dark:border-[#134e43] dark:bg-[#002420]/30 sm:px-8"
		>
			<div class="flex items-center gap-2">
				<NuxtLink
					v-for="pageNum in totalPages"
					:key="pageNum"
					:to="getPaginationUrl(pageNum)"
					class="h-8 w-8 flex items-center justify-center font-bold transition-colors"
					:class="pageNum === currentPage
						? 'swiss-filter-active'
						: 'border border-slate-300 dark:border-[#134e43] text-slate-900 dark:text-slate-50 hover:border-brand-500'"
				>
					{{ pageNum }}
				</NuxtLink>
			</div>

			<div class="flex items-center gap-3">
				<NuxtLink
					v-if="currentPage > 1"
					:to="getPaginationUrl(currentPage - 1)"
					class="border border-slate-300 px-3 py-1.5 font-bold uppercase transition-colors dark:border-[#134e43] hover:border-brand-500"
				>
					{{ $t('blog.prev') }}
				</NuxtLink>
				<NuxtLink
					v-if="currentPage < totalPages"
					:to="getPaginationUrl(currentPage + 1)"
					class="border border-slate-300 px-3 py-1.5 font-bold uppercase transition-colors dark:border-[#134e43] hover:border-brand-500"
				>
					{{ $t('blog.next') }}
				</NuxtLink>
			</div>
		</nav>
	</div>
</template>

<style scoped>
.swiss-filter-active {
	background-color: #001e1c !important;
	color: #ffffff !important;
	border-color: #001e1c !important;
}

.dark .swiss-filter-active {
	background-color: #f8fafa !important;
	color: #001e1c !important;
	border-color: #f8fafa !important;
}
</style>
