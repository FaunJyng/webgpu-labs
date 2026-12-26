<script module>
	import type { StrictChildren } from '$lib/types/StrictChildren';

	export type FloatSectionProps = {
		title: string;
	} & StrictChildren;
</script>

<script lang="ts">
	let { title, children }: FloatSectionProps = $props();
</script>

<div class="wrapper">
	<div class="flex items-center">
		<div class="title">
			{title}
		</div>
	</div>
	{@render children()}
</div>

<style>
	@reference "tailwindcss";

	.wrapper {
		@apply mb-2 flex flex-col gap-1;
	}

	.title {
		@apply mb-1 flex items-center justify-center pl-3 leading-none text-zinc-600 italic;
	}
</style>
