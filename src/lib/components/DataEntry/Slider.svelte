<script module lang="ts">
	import { clamp, countDecimals } from '$lib/utils/math';
	import type { HTMLAttributes } from 'svelte/elements';

	export type SliderDirection = 'horizontal' | 'vertical';

	export type SliderNumberType = 'integer' | 'float';

	export type SliderProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
		label: string;
		value?: number;
		/** Kiểu số của value. 'integer' chỉ nhận số nguyên. */
		numberType?: SliderNumberType;
		/** Đơn vị, hiện trong ngoặc tròn bên phải giá trị. */
		unit?: string;
		/** Chặn dưới. Bỏ trống = không chặn dưới. */
		min?: number;
		/** Chặn trên. Bỏ trống = không chặn trên. */
		max?: number;
		/** Số chữ số thập phân của value, chỉ dùng cho 'float'. */
		precision?: number;
		/** Lượng value thay đổi trên mỗi pixel kéo, chỉ dùng khi không chặn đủ 2 bên. */
		dragStep?: number;
		/**
		 * Giữ Shift khi kéo: value nhảy theo bước shiftStep. Bỏ qua nếu không có hoặc <= 0.
		 * Với 'integer', bước lẻ được làm tròn đến số nguyên gần nhất (tối thiểu 1).
		 */
		shiftStep?: number;
		activeness?: 'active' | 'disabled';
		direction?: SliderDirection;
	};
</script>

<script lang="ts">
	let {
		label,
		min,
		max,
		value = $bindable(Number.isFinite(min) ? (min as number) : Math.min(0, max ?? 0)),
		numberType = 'float',
		unit,
		precision = 3,
		dragStep,
		shiftStep,
		activeness = 'active',
		direction = 'horizontal',
		class: className,
		onpointerdown,
		onpointermove,
		onlostpointercapture,
		ondblclick,
		onkeydown,
		...rest
	}: SliderProps = $props();

	const isInteger: boolean = $derived(numberType === 'integer');

	// Với 'integer', chặn lẻ được thu vào số nguyên nằm trong khoảng (0.5..10.5 => 1..10)
	const lower: number = $derived.by(() => {
		if (!Number.isFinite(min)) return -Infinity;
		return isInteger ? Math.ceil(min as number) : (min as number);
	});
	const upper: number = $derived.by(() => {
		if (!Number.isFinite(max)) return Infinity;
		return isInteger ? Math.max(Math.floor(max as number), lower) : (max as number);
	});
	const hasLower: boolean = $derived(Number.isFinite(lower));
	const hasUpper: boolean = $derived(Number.isFinite(upper));
	// Chỉ khi chặn đủ 2 bên mới có thanh interval
	const isBounded: boolean = $derived(hasLower && hasUpper);

	const isVertical: boolean = $derived(direction === 'vertical');
	const isDisabled: boolean = $derived(activeness === 'disabled');
	// Bước Shift thực tế, 0 = không dùng
	const snapStep: number = $derived.by(() => {
		if (typeof shiftStep !== 'number' || !Number.isFinite(shiftStep) || shiftStep <= 0) return 0;
		return isInteger ? Math.max(1, Math.round(shiftStep)) : shiftStep;
	});
	// Số nguyên cần kéo nhanh hơn: 10px mỗi đơn vị thay vì 100px
	const unboundedStep: number = $derived(dragStep ?? (isInteger ? 0.1 : 0.01));

	const roundValue = (v: number) => (isInteger ? Math.round(v) : Number(v.toFixed(precision)));

	const percent: number = $derived(
		isBounded && upper > lower ? clamp((value - lower) / (upper - lower), 0, 1) * 100 : 0,
	);
	const formatNumber = (v: number) => (isInteger ? Math.round(v).toFixed(0) : v.toFixed(precision));
	const displayText: string = $derived(
		unit ? `${formatNumber(value)} (${unit})` : formatNumber(value),
	);
	// Lớp chữ trắng chỉ lộ ra đúng phần nằm trên thanh interval
	const fillClip: string = $derived(
		isVertical ? `inset(${100 - percent}% 0 0 0)` : `inset(0 ${100 - percent}% 0 0)`,
	);

	/* ------Drag state ------*/
	// Di chuyển dưới ngưỡng này chưa tính là kéo, để double click không làm lệch value
	const DRAG_THRESHOLD = 3;
	let isDragging: boolean = $state(false);
	let hasMoved = false;
	let cursorStartPos = 0;
	let lastCursorPos = 0;
	let startValue = 0;
	let trackLength = 0;

	const getCursorPos = (e: PointerEvent) => (isVertical ? -e.clientY : e.clientX);

	// Snap theo shiftStep (tính từ chặn dưới, không có thì tính từ 0)
	const snapToShiftStep = (v: number) => {
		const step = snapStep;
		const base = hasLower ? lower : 0;
		const decimals = Math.max(countDecimals(step), countDecimals(base));
		const snapped = base + Math.round((v - base) / step) * step;
		return Number(snapped.toFixed(decimals));
	};

	// Kéo tương đối: tính value từ value lúc bắt đầu kéo + quãng đường con trỏ
	const applyCursor = (cursorPos: number, shiftKey: boolean) => {
		const perPixel = isBounded ? (upper - lower) / trackLength : unboundedStep;
		const rawValue = startValue + (cursorPos - cursorStartPos) * perPixel;
		const nextValue = shiftKey && snapStep ? snapToShiftStep(rawValue) : roundValue(rawValue);

		value = clamp(nextValue, lower, upper);
	};

	// 'integer' mà value truyền vào (hoặc mặc định) là số lẻ thì làm tròn luôn
	$effect(() => {
		if (isInteger && Number.isFinite(value) && !Number.isInteger(value)) {
			value = clamp(Math.round(value), lower, upper);
		}
	});

	// Chuyển sang disabled thì dừng kéo và huỷ nhập ngay
	$effect(() => {
		if (!isDisabled) return;
		isDragging = false;
		isEditing = false;
	});

	/* ------Nhập số ------*/
	let sliderElement: HTMLDivElement;
	let isEditing: boolean = $state(false);
	let draft: string = $state('');
	let initialDraft = '';

	// Bàn phím số trên điện thoại thường không có dấu trừ
	const inputMode = $derived(lower >= 0 ? (isInteger ? 'numeric' : 'decimal') : 'text');

	const startEditing = () => {
		if (isDisabled) return;
		isDragging = false;
		initialDraft = formatNumber(value);
		draft = initialDraft;
		isEditing = true;
	};

	// Nhận dấu thập phân là '.' hoặc ','. Không phải số hữu hạn thì trả về null
	const parseInput = (text: string) => {
		const normalized = text.trim().replace(',', '.');
		if (!/^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(normalized)) return null;
		const parsed = Number(normalized);
		return Number.isFinite(parsed) ? parsed : null;
	};

	const finishEditing = (shouldSave: boolean) => {
		if (!isEditing) return;
		isEditing = false;
		// Không sửa gì thì giữ nguyên value (tránh bị làm tròn theo precision)
		if (!shouldSave || draft === initialDraft) return;
		const parsed = parseInput(draft);
		if (parsed !== null) value = clamp(roundValue(parsed), lower, upper);
	};

	const focusAndSelect = (input: HTMLInputElement) => {
		input.focus();
		input.select();
	};

	const resolveDoubleClick = (e: MouseEvent & { currentTarget: HTMLDivElement }) => {
		ondblclick?.(e);
		startEditing();
	};

	const resolveKeyDown = (e: KeyboardEvent & { currentTarget: HTMLDivElement }) => {
		onkeydown?.(e);
		if (e.key !== 'Enter') return;
		e.preventDefault();
		startEditing();
	};

	const resolveInputKeyDown = (e: KeyboardEvent) => {
		if (e.key !== 'Enter' && e.key !== 'Escape') return;
		e.preventDefault();
		e.stopPropagation();
		finishEditing(e.key === 'Enter');
		sliderElement.focus({ preventScroll: true });
	};

	const resolvePointerDown = (e: PointerEvent & { currentTarget: HTMLDivElement }) => {
		onpointerdown?.(e);
		if (isDisabled || e.button !== 0) return;
		e.preventDefault();
		const el = e.currentTarget;
		el.focus({ preventScroll: true });
		el.setPointerCapture(e.pointerId);

		trackLength = (isVertical ? el.clientHeight : el.clientWidth) || 1;
		cursorStartPos = getCursorPos(e);
		lastCursorPos = cursorStartPos;
		startValue = clamp(value, lower, upper);
		hasMoved = false;
		isDragging = true;
	};

	const resolvePointerMove = (e: PointerEvent & { currentTarget: HTMLDivElement }) => {
		onpointermove?.(e);
		if (!isDragging) return;
		const cursorPos = getCursorPos(e);
		if (!hasMoved) {
			const delta = cursorPos - cursorStartPos;
			if (Math.abs(delta) < DRAG_THRESHOLD) return;
			hasMoved = true;
			// Bù ngưỡng để value không bị giật khi bắt đầu kéo
			cursorStartPos += Math.sign(delta) * DRAG_THRESHOLD;
		}
		lastCursorPos = cursorPos;
		applyCursor(lastCursorPos, e.shiftKey);
	};

	const resolveLostPointerCapture = (e: PointerEvent & { currentTarget: HTMLDivElement }) => {
		onlostpointercapture?.(e);
		isDragging = false;
	};

	// Nhấn / thả Shift giữa chừng khi đang kéo: áp dụng ngay, không cần di chuột
	const resolveModifierKey = (e: KeyboardEvent) => {
		if (!isDragging || e.key !== 'Shift') return;
		applyCursor(lastCursorPos, e.shiftKey);
	};
</script>

<svelte:window onkeydown={resolveModifierKey} onkeyup={resolveModifierKey} />

{#snippet content()}
	<span class="slider-text">
		<span class="slider-label">{label}</span>
		<span class="slider-value">{displayText}</span>
	</span>
{/snippet}

<div class="wrapper">
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (role luôn là slider hoặc spinbutton) -->
	<div
		bind:this={sliderElement}
		{...rest}
		class={['slider', 'select-none', activeness, className]}
		data-direction={direction}
		role={isBounded ? 'slider' : 'spinbutton'}
		aria-label={label}
		aria-orientation={isBounded ? direction : undefined}
		aria-disabled={isDisabled}
		aria-valuemin={hasLower ? lower : undefined}
		aria-valuemax={hasUpper ? upper : undefined}
		aria-valuenow={value}
		aria-valuetext={displayText}
		tabindex={isDisabled ? -1 : 0}
		onpointerdown={resolvePointerDown}
		onpointermove={resolvePointerMove}
		onlostpointercapture={resolveLostPointerCapture}
		oncontextmenu={(e) => isDragging && e.preventDefault()}
		ondblclick={resolveDoubleClick}
		onkeydown={resolveKeyDown}
	>
		{#if isBounded}
			<div
				class="slider-interval"
				style:width={isVertical ? undefined : `${percent}%`}
				style:height={isVertical ? `${percent}%` : undefined}
			></div>
		{/if}

		<div class="slider-content">
			{@render content()}
		</div>

		{#if isBounded}
			<div
				class="slider-content slider-content-on-fill"
				style:clip-path={fillClip}
				aria-hidden="true"
			>
				{@render content()}
			</div>
		{/if}
	</div>

	{#if isEditing}
		<input
			{@attach focusAndSelect}
			bind:value={draft}
			type="text"
			inputmode={inputMode}
			autocomplete="off"
			aria-label={label}
			class="slider-input"
			data-direction={direction}
			onkeydown={resolveInputKeyDown}
			onblur={() => finishEditing(true)}
		/>
	{/if}
</div>

<style>
	@reference "tailwindcss";

	/* Lớp ngoài cùng: chỉ để hiện cursor khi disabled */
	.wrapper {
		--slider-radius: 1.618rem;
		--slider-padding: 1rem;

		@apply relative flex h-fit w-fit;
	}

	.wrapper:has(.disabled) {
		cursor: not-allowed;
	}

	.slider {
		/* "length" = kích thước dọc theo trục slider, "thickness" = kích thước vuông góc */
		--slider-length: 16.18rem;
		--slider-thickness: 1.618rem;

		@apply relative overflow-hidden bg-zinc-200 text-sm text-zinc-700;
		border-radius: var(--slider-radius);
	}

	.slider:focus-visible {
		@apply outline-1 outline-offset-1 outline-blue-400;
	}

	.slider-interval {
		@apply absolute bottom-0 left-0 bg-blue-600;
	}

	.slider-content {
		@apply pointer-events-none absolute inset-0;
	}

	.slider-content-on-fill {
		@apply text-white;
	}

	.slider-text {
		@apply box-border flex h-full w-full items-center justify-between gap-2 whitespace-nowrap;
	}

	.slider-label {
		@apply min-h-0 min-w-0 truncate;
	}

	.slider-value {
		@apply shrink-0 tabular-nums;
	}

	/* Horizontal */
	.slider[data-direction='horizontal'] {
		@apply touch-pan-y;
		width: var(--slider-length);
		height: var(--slider-thickness);
	}

	.slider[data-direction='horizontal'] .slider-interval {
		@apply h-full;
	}

	.slider[data-direction='horizontal'] .slider-text {
		padding-inline: var(--slider-padding);
	}

	/* Vertical: label ở dưới, value ở trên, chữ đọc từ dưới lên */
	.slider[data-direction='vertical'] {
		@apply touch-pan-x;
		width: var(--slider-thickness);
		height: var(--slider-length);
	}

	.slider[data-direction='vertical'] .slider-interval {
		@apply w-full;
	}

	.slider[data-direction='vertical'] .slider-text {
		writing-mode: vertical-rl;
		rotate: 180deg;
		padding-inline: var(--slider-padding);
	}

	/* Ô nhập số: đè lên slider */
	.slider-input {
		@apply absolute inset-0 z-10 box-border h-full w-full border-0 bg-zinc-200 text-center text-sm text-zinc-700 tabular-nums outline-2 outline-blue-600;
		border-radius: var(--slider-radius);
		padding: 0 var(--slider-padding);
		font-family: inherit;
	}

	.slider-input::selection {
		@apply bg-blue-600 text-white;
	}

	/* Slider dọc quá hẹp: ô nhập nằm ngang ở đầu trên, chỗ hiện giá trị */
	.slider-input[data-direction='vertical'] {
		@apply right-auto bottom-auto left-1/2 h-6 w-20 -translate-x-1/2;
	}

	/* Activeness */
	.slider.active {
		cursor: ew-resize;
	}

	.slider.active[data-direction='vertical'] {
		cursor: ns-resize;
	}

	.disabled {
		@apply pointer-events-none contrast-80 grayscale select-none;
	}

	.disabled .slider-interval {
		@apply bg-zinc-700;
	}
</style>
