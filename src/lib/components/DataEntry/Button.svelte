<script module lang="ts">
	import type { StrictChildren } from '$lib/types/StrictChildren';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	export type ButtonProps = StrictChildren &
		HTMLButtonAttributes & {
			href?: string;
			theme?: 'primary' | 'accent' | 'outlined' | 'ghost' | 'dashed';
			compactness?: 'compact' | 'normal';
			activeness?: 'active' | 'disabled';
		};
</script>

<script lang="ts">
	let {
		children,
		class: className,
		type = 'button',
		theme = 'outlined',
		compactness = 'compact',
		activeness = 'active',
		href,
		...forwardProps
	}: ButtonProps = $props();

	const isDisabled = $derived(activeness === 'disabled');
</script>

{#if href}
	<a
		{...forwardProps as HTMLAnchorAttributes}
		href={isDisabled ? undefined : href}
		class={['wrapper', theme, compactness, activeness, className]}
	>
		{@render children()}
	</a>
{:else}
	<button
		{...forwardProps}
		{type}
		disabled={isDisabled}
		class={['wrapper', theme, compactness, activeness, className]}
	>
		{@render children()}
	</button>
{/if}

<style>
	@reference "tailwindcss";

	.wrapper {
		@apply relative inline-flex h-fit w-fit flex-row items-center-safe justify-center rounded-full;
		transition: all ease-in-out 150ms;
	}

	/* Compactness */
	.compact {
		@apply gap-1.75 px-4 pt-0.75 pb-0.5;
	}

	.normal {
		@apply gap-2.75 px-5.5 pt-1.25 pb-1;
	}

	/* Themes (hover chỉ áp dụng khi active, vì button disabled không còn pointer-events-none) */
	.primary {
		@apply bg-zinc-950 text-white;
	}

	.primary.active:hover {
		@apply bg-zinc-800;
	}

	.accent {
		@apply bg-blue-600 text-white;
	}

	.accent.active:hover {
		@apply bg-blue-500;
	}

	.outlined {
		@apply border border-solid border-zinc-500;
	}

	.outlined.active:hover {
		@apply border-blue-600 text-blue-700;
	}

	.ghost {
		@apply border border-solid border-transparent;
	}

	.ghost.active:hover {
		@apply border border-solid border-zinc-100 bg-zinc-100;
	}

	.dashed {
		@apply border border-dashed border-zinc-600;
	}

	.dashed.active:hover {
		@apply border-blue-700 text-blue-700;
	}

	/* Activeness */
	.active {
		@apply cursor-pointer;
	}

	.disabled {
		@apply cursor-not-allowed contrast-80 grayscale select-none;
	}

	.primary.disabled {
		@apply bg-zinc-700;
	}

	.accent.disabled {
		@apply bg-zinc-400;
	}

	.outlined.disabled,
	.ghost.disabled,
	.dashed.disabled {
		@apply bg-zinc-200/50 text-zinc-800;
	}

	.dashed.disabled {
		@apply border-zinc-400;
	}

	.outlined.disabled {
		@apply border-zinc-300;
	}
</style>
