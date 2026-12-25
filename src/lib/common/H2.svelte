<script module>
	import type { StrictChildren } from '$lib/types/StrictChildren';
	import type { HTMLAttributes } from 'svelte/elements';

	export type H2Props = HTMLAttributes<HTMLHeadingElement> & StrictChildren;
</script>

<script lang="ts">
	let { children, ...forwardProps }: H2Props = $props();
</script>

<h2 {...forwardProps}>
	{@render children()}
</h2>

<style>
	@reference "tailwindcss";

	h2 {
		@apply w-fit rounded-xl bg-blue-600 px-3 py-px font-serif text-xl text-white;
	}
</style>
