<script module>
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	export type ContentBlockProps = {
		leftMargin?: Snippet;
		children: Snippet;
		rightMargin?: Snippet;
		leftMarginProps?: HTMLAttributes<HTMLDivElement>;
		contentProps?: HTMLAttributes<HTMLDivElement>;
		rightMarginProps?: HTMLAttributes<HTMLDivElement>;
	};
</script>

<script lang="ts">
	let {
		leftMargin,
		children,
		rightMargin,
		leftMarginProps,
		contentProps,
		rightMarginProps,
	}: ContentBlockProps = $props();
</script>

<div class={['wrapper']}>
	<div {...leftMarginProps} class={['left-margin-note flex-2']}>
		{#if leftMargin}
			{@render leftMargin()}
		{/if}
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div tabindex="0" {...contentProps} class={['content flex-5']}>
		{@render children()}
	</div>
	<div {...rightMarginProps} class={['right-margin-note flex-3']}>
		{#if rightMargin}
			{@render rightMargin()}
		{/if}
	</div>
</div>

<style>
	@reference "tailwindcss";

	.wrapper {
		@apply mb-4 flex items-center justify-center;
	}

	.content {
		@apply text-justify wrap-break-word hyphens-auto;
	}

	.content:focus {
		@apply outline-offset-4 outline-blue-600;
	}
</style>
