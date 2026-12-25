<script module>
	import type { StrictChildren } from '$lib/types/StrictChildren';
	import type { HTMLAttributes } from 'svelte/elements';

	export type H3Props = HTMLAttributes<HTMLHeadingElement> & StrictChildren;
</script>

<script lang="ts">
	let { children, ...forwardProps }: H3Props = $props();
</script>

<h3 {...forwardProps}>
	{@render children()}
</h3>

<style>
	@reference "tailwindcss";

	h3 {
		@apply w-fit rounded-xl border border-zinc-700 px-2 py-px font-serif text-xl;
	}
</style>
