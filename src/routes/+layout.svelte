<script module>
	export type WebGPULab = { path: RouteId; title: string };

	export const labs: WebGPULab[] = [
		{
			path: '/clear-screen',
			title: 'Clear Screen',
		},
		{
			path: '/simple-triangle',
			title: 'Simple Triangle',
		},
		{
			path: '/rgb-triangle',
			title: 'RGB Triangle',
		},
		{
			path: '/rectangle',
			title: 'Rectangle',
		},
		{
			path: '/triangle-transformation',
			title: 'Triangle Transformation',
		},
		{
			path: '/rotating-cube',
			title: 'Rotating Cube',
		},
		{
			path: '/many-cubes',
			title: 'Many Cubes',
		},
		{
			path: '/many-cubes-instancing',
			title: 'Many Cubes (Instancing)',
		},
		{
			path: '/simple-circle',
			title: 'Simple Circle',
		},
		{
			path: '/many-circles-instancing',
			title: 'Many Circles (Instancing)',
		},
	];
</script>

<script lang="ts">
	import '../app.css';
	import type { RouteId } from '$app/types';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	let { children } = $props();
</script>

<div class="flex h-screen overflow-hidden">
	<nav>
		<a class="web-name" href={resolve('/')}>WebGPU Labs</a>
		<ul>
			{#each labs as lab (lab.path)}
				<!-- {@const isCurrent = page.url.pathname === lab.path} -->
				<!-- 
					page.url.pathname === lab.path thành page.route.id === lab.path: 
					trên bản deploy, pathname là /webgpu-labs/clear-screen trong khi 
					lab.path là /clear-screen, nên so sánh luôn sai và mục đang chọn 
					không bao giờ được tô xanh. page.route.id là id route 
					(/clear-screen), không chứa base và không phụ thuộc cấu hình 
					trailingSlash. Nó cũng cùng kiểu RouteId với lab.path, nên so 
					sánh được type-check luôn.
				-->
				{@const isCurrent = page.route.id === lab.path}
				<li class={['lab', isCurrent && 'current']}>
					<a
						class="lab-link"
						href={resolve(lab.path)}
						aria-current={isCurrent ? 'page' : undefined}
					>
						{lab.title}
					</a>
				</li>
			{/each}
		</ul>
	</nav>

	<main>
		{@render children()}
	</main>
</div>

<style>
	@reference "tailwindcss";

	nav {
		@apply sticky top-0 h-screen w-80 shrink-0 overflow-y-auto py-3 pr-6 pl-2;
	}

	main {
		@apply h-full min-h-0 min-w-0 flex-1 overflow-auto pt-3 pl-2;
	}

	ul {
		@apply flex flex-col gap-1;
	}

	.lab {
		@apply rounded-xl transition-colors duration-100 ease-out;
	}

	.lab.current {
		@apply bg-blue-600 text-white;
	}

	.lab-link {
		@apply block h-full w-full py-px pr-2 pl-4;
	}

	.web-name {
		@apply font-serif text-lg font-bold;
	}
</style>
