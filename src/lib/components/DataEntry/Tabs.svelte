<script module lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';

	export type TabProps = {
		label: string | number;
		value: string | number;
	};

	export type TabsProps = HTMLAttributes<HTMLDivElement> & {
		tabs: TabProps[];
		selected?: string | number;
		activeness?: 'active' | 'disabled';
		direction?: 'vertical' | 'horizontal';
	};
</script>

<script lang="ts">
	let {
		tabs,
		selected = $bindable(tabs[0]?.value),
		activeness = 'active',
		direction = 'horizontal',
		class: className,
		...forwardProps
	}: TabsProps = $props();

	let tabElements: HTMLButtonElement[] = $state([]);

	// Tâm của tab đang chọn dọc theo trục slider (px, tính từ mép wrapper). null = chưa đo / không có tab đang chọn
	let barCenter: number | null = $state(null);

	// Kích thước wrapper: chỉ để effect chạy lại khi layout đổi (resize, đổi font...)
	let wrapperWidth: number = $state(0);
	let wrapperHeight: number = $state(0);

	$effect(() => {
		// Khai báo phụ thuộc để effect chạy lại khi các giá trị này đổi
		void [tabs, wrapperWidth, wrapperHeight];

		const index = tabs.findIndex((tab) => tab.value === selected);
		const el = tabElements[index];
		if (!el) {
			barCenter = null;
			return;
		}
		barCenter = isVertical
			? el.offsetTop + el.offsetHeight / 2
			: el.offsetLeft + el.offsetWidth / 2;
	});

	const isDisabled = $derived(activeness === 'disabled');
	const isVertical = $derived(direction === 'vertical');

	const resolveTabOnClick = (value: TabProps['value']) => {
		selected = value;
	};

	// Điều hướng bằng phím theo chuẩn WAI-ARIA Tabs (tự chọn tab khi di chuyển focus)
	const resolveTabOnKeyDown = (e: KeyboardEvent, index: number) => {
		const prevKey = isVertical ? 'ArrowUp' : 'ArrowLeft';
		const nextKey = isVertical ? 'ArrowDown' : 'ArrowRight';

		let target = index;
		if (e.key === nextKey) target = (index + 1) % tabs.length;
		else if (e.key === prevKey) target = (index - 1 + tabs.length) % tabs.length;
		else if (e.key === 'Home') target = 0;
		else if (e.key === 'End') target = tabs.length - 1;
		else return;

		e.preventDefault();
		selected = tabs[target].value;
		tabElements[target]?.focus();
	};
</script>

<div
	{...forwardProps}
	role="tablist"
	bind:clientWidth={wrapperWidth}
	bind:clientHeight={wrapperHeight}
	aria-orientation={direction}
	aria-disabled={isDisabled}
	class={['wrapper', direction, activeness, className]}
>
	{#each tabs as tab, i (tab.value)}
		{@const isSelected = tab.value === selected}
		<button
			bind:this={tabElements[i]}
			type="button"
			role="tab"
			aria-selected={isSelected}
			tabindex={isSelected ? 0 : -1}
			disabled={isDisabled}
			class={['tab', isSelected && 'selected']}
			onclick={() => resolveTabOnClick(tab.value)}
			onkeydown={(e) => resolveTabOnKeyDown(e, i)}
		>
			{tab.label}
		</button>
	{/each}

	{#key direction}
		{#if barCenter !== null}
			<span
				aria-hidden="true"
				class="bar"
				style:left={isVertical ? undefined : `${barCenter}px`}
				style:top={isVertical ? `${barCenter}px` : undefined}
			></span>
		{/if}
	{/key}
</div>

<style>
	@reference "tailwindcss";

	.wrapper {
		--bar-thickness: 0.1rem;
		--bar-length: 2rem;
		--bar-gap: 0.125rem; /* khoảng cách từ tab đến thanh */
		--bar-edge: 0.125rem; /* khoảng cách từ thanh đến mép wrapper */

		@apply relative inline-flex min-w-10 gap-2 rounded-xl bg-zinc-200/65 p-1;
	}

	/* Chừa chỗ cho thanh: bên dưới (horizontal) hoặc bên phải (vertical) */
	.wrapper.horizontal {
		@apply flex-row;
		padding-bottom: calc(var(--bar-gap) + var(--bar-thickness) + var(--bar-edge));
	}

	.wrapper.vertical {
		@apply flex-col;
		padding-right: calc(var(--bar-gap) + var(--bar-thickness) + var(--bar-edge));
	}

	/* ---------- Bar ---------- */
	.bar {
		@apply pointer-events-none absolute rounded-full bg-blue-600;
	}

	.horizontal .bar {
		bottom: var(--bar-edge);
		width: var(--bar-length);
		height: var(--bar-thickness);
		transform: translateX(-50%);
		transition: left 200ms cubic-bezier(0.4, 0, 0.2, 1);
	}

	.vertical .bar {
		right: var(--bar-edge);
		width: var(--bar-thickness);
		height: var(--bar-length);
		transform: translateY(-50%);
		transition: top 200ms cubic-bezier(0.4, 0, 0.2, 1);
	}

	.disabled .bar {
		@apply bg-zinc-700;
	}

	.tab {
		@apply rounded-lg px-3 pt-0.75 pb-0.5 text-zinc-500 transition-colors duration-150 ease-out;
	}

	.vertical .tab {
		@apply text-left;
	}

	.selected {
		@apply bg-white text-black;
	}

	/* Activeness */
	.active .tab {
		@apply cursor-pointer;
	}

	.active .tab:not(.selected):hover {
		@apply bg-zinc-100/40 text-zinc-800;
	}

	.disabled {
		@apply cursor-not-allowed contrast-80 grayscale select-none;
	}

	.disabled .tab {
		@apply cursor-not-allowed;
	}
</style>
