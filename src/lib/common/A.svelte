<script module>
	import type { StrictChildren } from '$lib/types/StrictChildren';
	import Icon from '@iconify/svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';

	export type AProps = HTMLAnchorAttributes & StrictChildren;
</script>

<script lang="ts">
	let { children, ...forwardProps }: AProps = $props();
</script>

<a {...forwardProps}>
	<Icon icon="boxicons:link-filled" width="1.2rem" />
	{@render children()}
</a>

<style>
	@reference "tailwindcss";
	a {
		@apply inline-flex cursor-pointer items-center justify-center gap-2 text-blue-700 underline;
	}
</style>
