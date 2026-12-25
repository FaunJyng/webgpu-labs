<script module>
	import type { StrictChildren } from '$lib/types/StrictChildren';
	import type { HTMLAttributes } from 'svelte/elements';

	export type InlineCodeProps = HTMLAttributes<HTMLSpanElement> & StrictChildren;
</script>

<script lang="ts">
	let { children, ...forwardProps }: InlineCodeProps = $props();
</script>

<code {...forwardProps}>
	{@render children()}
</code>

<style>
	@reference "tailwindcss";
	code {
		@apply rounded-lg border border-zinc-200 bg-zinc-100 px-2 py-px font-mono;
	}
</style>
