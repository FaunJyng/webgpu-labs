<script module lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	export type InputTextProps = Omit<HTMLInputAttributes, 'value' | 'type' | 'size'> & {
		value?: string;
		type?: 'text' | 'password' | 'email' | 'search' | 'url' | 'tel';
		compactness?: 'compact' | 'normal';
		activeness?: 'active' | 'disabled';
	};
</script>

<script lang="ts">
	let {
		value = $bindable(''),
		type = 'text',
		compactness = 'compact',
		activeness = 'active',
		class: className,
		...forwardProps
	}: InputTextProps = $props();

	const isDisabled = $derived(activeness === 'disabled');
</script>

<input
	{...forwardProps}
	bind:value
	{type}
	disabled={isDisabled}
	class={['input', compactness, activeness, className]}
/>

<style>
	@reference "tailwindcss";

	.input {
		@apply h-fit w-fit rounded-md bg-zinc-100 text-black outline outline-transparent transition-colors duration-150 ease-out placeholder:text-zinc-400;
	}

	/* Compactness */
	.compact {
		@apply px-2 py-1;
	}

	.normal {
		@apply px-3 py-2;
	}

	/* Focus: viền xanh bao ngoài, không đổi kích thước */
	.input:focus {
		@apply bg-white outline-blue-600;
	}

	/* Activeness */
	.active {
		@apply cursor-text;
	}

	.disabled {
		@apply cursor-not-allowed text-zinc-500 contrast-80 grayscale select-none;
	}
</style>
