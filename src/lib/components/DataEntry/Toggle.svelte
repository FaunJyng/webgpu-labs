<script module lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';

	export type ToggleProps = HTMLAttributes<HTMLButtonElement> & {
		compactness?: 'compact' | 'normal';
		activeness?: 'active' | 'disabled';
		state?: 'on' | 'off';
	};
</script>

<script lang="ts">
	let {
		state = $bindable('off'),
		compactness = 'compact',
		activeness = 'active',
		class: className,
		onclick: parentOnClick,
		...forwardProps
	}: ToggleProps = $props();

	const resolveOnClick = (e: MouseEvent & { currentTarget: HTMLButtonElement }) => {
		state = state === 'on' ? 'off' : 'on'; // Tự đảo trạng thái
		parentOnClick?.(e); // Báo ra cho component cha (nếu có)
	};
</script>

<div class="wrapper">
	<button
		type="button"
		role="switch"
		aria-checked={state === 'on'}
		aria-label="toggle-button"
		class={['toggler', compactness, state, activeness, className]}
		onclick={resolveOnClick}
		{...forwardProps}
	>
		<span class="toggle-thumb"></span>
	</button>
</div>

<style>
	@reference "tailwindcss";

	.wrapper {
		@apply flex h-fit w-fit;
	}

	.toggler {
		@apply inline-flex items-center rounded-full transition-colors duration-250 ease-out;
		padding: var(--track-padding);
		/* Chiều rộng = 2 lần nút tròn + 2 bên padding */
		width: calc(var(--thumb-size) * 2 + var(--track-padding) * 2);
	}

	.toggle-thumb {
		@apply block rounded-full bg-white shadow-sm transition-all duration-200 ease-out;
		height: calc(var(--thumb-size) * 0.789);
		width: var(--thumb-size);
	}

	/* Compactness */
	.compact {
		--thumb-size: 1rem;
		--track-padding: 0.225rem;
		--thumb-expanded-width: 1.3rem;
	}

	.normal {
		--thumb-size: 1.3rem;
		--track-padding: 0.35rem;
		--thumb-expanded-width: 1.7rem;
	}

	/* States */
	.toggler.off {
		@apply bg-zinc-200;
	}

	.toggler.on {
		@apply bg-blue-600;
	}

	/* Hiệu ứng giãn nhẹ nút tròn khi nhấn giữ (active) */
	.toggler:active .toggle-thumb {
		width: var(--thumb-expanded-width);
	}

	.toggler.on:active .toggle-thumb {
		transform: translateX(
			calc(var(--thumb-size) - (var(--thumb-expanded-width) - var(--thumb-size)))
		);
	}

	.toggler.on .toggle-thumb {
		transform: translateX(var(--thumb-size));
	}

	/* State */
	.active {
		@apply cursor-pointer;
	}

	.disabled {
		@apply pointer-events-none contrast-80 grayscale select-none;
	}

	.on.disabled {
		@apply bg-zinc-700;
	}

	.wrapper:has(.disabled) {
		cursor: not-allowed;
	}
</style>
