<script module lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';

	export type CheckboxProps = HTMLAttributes<HTMLButtonElement> & {
		activeness?: 'active' | 'disabled';
		checked?: boolean;
	};
</script>

<script lang="ts">
	import Icon from '@iconify/svelte';

	let {
		activeness = 'active',
		checked = $bindable(false),
		class: className,
		onclick: parentOnClick,
		...forwardProps
	}: CheckboxProps = $props();

	const isDisabled = $derived(activeness === 'disabled');

	const resolveCheckboxOnClick = (e: MouseEvent & { currentTarget: HTMLButtonElement }) => {
		parentOnClick?.(e);
		if (e.defaultPrevented) return; // Cha có thể huỷ việc đảo trạng thái
		checked = !checked;
	};
</script>

<button
	{...forwardProps}
	type="button"
	role="checkbox"
	aria-checked={checked}
	disabled={isDisabled}
	class={['checkbox', checked && 'checked', activeness, className]}
	onclick={resolveCheckboxOnClick}
>
	<Icon class="check-icon" icon="bi:check-lg" width="1.2rem" color="white" />
</button>

<style>
	@reference "tailwindcss";

	.checkbox {
		@apply inline-flex h-5.5 w-5.5 items-center justify-center rounded-lg bg-zinc-200 pr-px transition-colors duration-100 ease-out;
	}

	/* Icon ẩn khi chưa tích, hiện khi checked */
	.checkbox :global(.check-icon) {
		@apply scale-50 opacity-0 transition duration-100 ease-out;
		stroke: currentColor;
		stroke-width: 0.6; /* đơn vị viewBox, tăng lên nếu muốn dấu tích đậm hơn */
	}

	/* Checked */
	.checked {
		@apply bg-blue-600;
	}

	.checked :global(.check-icon) {
		@apply scale-90 opacity-100;
	}

	/* Activeness */
	.active {
		@apply cursor-pointer;
	}

	.disabled {
		@apply cursor-not-allowed contrast-60 grayscale select-none;
	}

	.checked.disabled {
		@apply bg-zinc-700;
	}
</style>
