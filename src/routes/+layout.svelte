<script module>
	export type WebGPULab = { path: RouteId; title: string; description: string };

	export const labs: WebGPULab[] = [
		{
			path: '/clear-screen',
			title: 'Clear Screen',
			description: 'Khởi tạo thiết bị WebGPU và xoá canvas bằng một màu.',
		},
		{
			path: '/simple-triangle',
			title: 'Simple Triangle',
			description: 'Vẽ tam giác đầu tiên bằng vertex shader và fragment shader.',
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

<div class="flex">
	<nav>
		<a class="web-name" href={resolve('/')}>WebGPU Labs</a>
		<ul>
			{#each labs as lab (lab.path)}
				{@const isCurrent = page.url.pathname === lab.path}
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
		@apply h-screen w-80 shrink-0 py-3 pr-6 pl-2;
	}

	main {
		@apply min-w-0 flex-1 overflow-x-auto pt-3 pl-2;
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
		@apply block h-full w-full py-1 pr-2 pl-4;
	}

	.web-name {
		@apply font-serif text-lg font-bold;
	}
</style>
