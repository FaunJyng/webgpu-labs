<script module lang="ts">
	import { clamp, interpolate, countDecimals } from '$lib/utils/math';
	import type { HTMLAttributes } from 'svelte/elements';

	export type SliderDirection = 'horizontal' | 'vertical';

	export type SliderThumbProps = HTMLAttributes<HTMLDivElement>;

	export type SliderSubIndicatorProps = HTMLAttributes<HTMLDivElement> & {
		/** Số phần chia mỗi đoạn giữa 2 big indicator liên tiếp (>= 2 mới có small indicator). */
		quantity: number;
	};

	export type SliderIndicatorProps = HTMLAttributes<HTMLDivElement> & {
		/** Số phần chia đều cả track (n phần => n + 1 big indicator, tính cả hai đầu). */
		quantity: number;
		subIndicator?: SliderSubIndicatorProps;
	};

	export type SliderTrackProps = HTMLAttributes<HTMLDivElement> & {
		indicator?: SliderIndicatorProps;
	};

	export type SliderIntervalProps = HTMLAttributes<HTMLDivElement>;

	export type SliderRangeProps = {
		start: number;
		end: number;
	};

	export type SliderProps = {
		range: SliderRangeProps;
		value?: number;
		activeness?: 'active' | 'disabled';
		direction?: SliderDirection;
		/** Giữ Shift khi kéo: value nhảy theo bước shiftStep. Bỏ qua nếu không có hoặc <= 0. */
		shiftStep?: number;
		thumb?: SliderThumbProps;
		track?: SliderTrackProps;
		interval?: SliderIntervalProps;
	};
</script>

<script lang="ts">
	let {
		range,
		value = $bindable(range.start),
		direction = 'horizontal',
		shiftStep,
		activeness = 'active',
		thumb,
		track,
		interval
	}: SliderProps = $props();

	let sliderThumb: HTMLDivElement;
	let sliderTrack: HTMLDivElement;
	let sliderInterval: HTMLDivElement;

	// Kích thước thực của track, lấy qua bind:clientWidth / bind:clientHeight
	let trackWidth: number = $state(0);
	let trackHeight: number = $state(0);

	const isVertical: boolean = $derived(direction === 'vertical');
	const hasShiftStep: boolean = $derived(
		typeof shiftStep === 'number' && Number.isFinite(shiftStep) && shiftStep > 0
	);

	/* ------Indicators ------*/

	// Số phần chia track. Không hợp lệ (< 1) thì coi như không có indicator
	const bigQuantity: number = $derived.by(() => {
		const quantity = track?.indicator?.quantity;
		return quantity && Number.isFinite(quantity) && quantity >= 1 ? Math.floor(quantity) : 0;
	});
	const hasIndicator: boolean = $derived(bigQuantity > 0);

	// Số phần chia mỗi đoạn giữa 2 big indicator. m < 2 thì không có small indicator
	const subQuantity: number = $derived.by(() => {
		const quantity = track?.indicator?.subIndicator?.quantity;
		return hasIndicator && quantity && Number.isFinite(quantity) && quantity >= 2
			? Math.floor(quantity)
			: 0;
	});

	// Vị trí của các indicator dưới dạng tỉ lệ 0..1 dọc theo track
	const bigIndicators: number[] = $derived(
		Array.from({ length: bigQuantity > 0 ? bigQuantity + 1 : 0 }, (_, i) => i / bigQuantity)
	);

	const smallIndicators: number[] = $derived.by(() => {
		const result: number[] = [];
		if (!subQuantity) return result;
		for (let i = 0; i < bigQuantity; i++) {
			for (let j = 1; j < subQuantity; j++) {
				result.push((i + j / subQuantity) / bigQuantity);
			}
		}
		return result;
	});

	// Các thuộc tính HTML người dùng truyền vào (bỏ quantity / subIndicator)
	const bigProps = $derived.by((): HTMLAttributes<HTMLDivElement> => {
		const ind = track?.indicator;
		if (!ind) return {};
		const { quantity, subIndicator, ...rest } = ind;
		return rest;
	});

	const smallProps = $derived.by((): HTMLAttributes<HTMLDivElement> => {
		const sub = track?.indicator?.subIndicator;
		if (!sub) return {};
		const { quantity, ...rest } = sub;
		return rest;
	});

	/* ------Drag state ------*/
	let isThumbOnMouseDown: boolean = $state(false);
	let currentPos: number = $state(0);
	let cursorStartPos: number = 0;
	let cursorOffsetPos: number = 0;
	let lastCursorPos: number = 0;

	const getTrackLength = () => (isVertical ? sliderTrack.clientHeight : sliderTrack.clientWidth);

	const getCursorPos = (e: MouseEvent) => (isVertical ? -e.clientY : e.clientX);

	// Snap theo shiftStep (tính từ range.start)
	const snapToShiftStep = (v: number) => {
		const step = shiftStep as number;
		const decimals = Math.max(countDecimals(step), countDecimals(range.start));
		const snapped = range.start + Math.round((v - range.start) / step) * step;
		const fixed = Number(snapped.toFixed(decimals));
		return clamp(fixed, Math.min(range.start, range.end), Math.max(range.start, range.end));
	};

	// Snap vào big indicator gần nhất, hoặc big + small nếu includeSmall = true
	const snapToIndicator = (v: number, includeSmall: boolean) => {
		const total = range.end - range.start;
		if (total === 0) return v;
		const steps = bigQuantity * (includeSmall && subQuantity ? subQuantity : 1);
		const index = clamp(Math.round(((v - range.start) / total) * steps), 0, steps);
		return Number((range.start + (total * index) / steps).toPrecision(12));
	};

	// Tính lại value và vị trí thumb từ vị trí con trỏ + trạng thái phím
	const applyCursor = (cursorPos: number, shiftKey: boolean, ctrlKey: boolean) => {
		const length = getTrackLength();
		const delta = cursorPos - cursorStartPos;

		const rawPos = clamp(cursorOffsetPos + delta, 0, length);
		const rawValue = interpolate(rawPos, [0, length], [range.start, range.end]);

		let nextValue = rawValue;
		if (ctrlKey && hasIndicator) {
			// Ctrl: big indicators. Ctrl + Shift: big + small indicators
			nextValue = snapToIndicator(rawValue, shiftKey);
		} else if (shiftKey && hasShiftStep) {
			nextValue = snapToShiftStep(rawValue);
		}

		value = nextValue;
		currentPos =
			nextValue === rawValue
				? rawPos
				: interpolate(nextValue, [range.start, range.end], [0, length]);
	};

	const isDisabled = $derived(activeness === 'disabled');
	// Đang kéo mà chuyển sang disabled thì dừng kéo ngay
	$effect(() => {
		if (isDisabled && isThumbOnMouseDown) {
			isThumbOnMouseDown = false;
			cursorOffsetPos = currentPos;
		}
	});

	const resolveisThumbOnMouseDown = (e: MouseEvent & { currentTarget: HTMLDivElement }) => {
		if (isDisabled) return;
		e.preventDefault();
		thumb?.onmousedown?.(e);
		isThumbOnMouseDown = true;
		cursorStartPos = getCursorPos(e);
		lastCursorPos = cursorStartPos;
		cursorOffsetPos = currentPos;
	};

	const resolveThumbOnMouseMove = (e: MouseEvent) => {
		if (!isThumbOnMouseDown) return;
		lastCursorPos = getCursorPos(e);
		applyCursor(lastCursorPos, e.shiftKey, e.ctrlKey);
	};

	const resolveThumbOnMouseUp = () => {
		if (!isThumbOnMouseDown) return;
		isThumbOnMouseDown = false;
		cursorOffsetPos = currentPos;
	};

	// Nhấn / thả Shift, Ctrl giữa chừng khi đang kéo: áp dụng snap ngay, không cần di chuột
	const resolveModifierKey = (e: KeyboardEvent) => {
		if (!isThumbOnMouseDown) return;
		if (e.key !== 'Shift' && e.key !== 'Control') return;
		applyCursor(lastCursorPos, e.shiftKey, e.ctrlKey);
	};

	// Đồng bộ vị trí thumb theo value: chạy lần đầu (initial value), khi value đổi từ ngoài và khi track đổi kích thước
	$effect(() => {
		if (isThumbOnMouseDown) return; // đang kéo thì để applyCursor tự xử lý
		const total = range.end - range.start;
		const length = isVertical ? trackHeight : trackWidth;
		const ratio = total === 0 ? 0 : clamp((value - range.start) / total, 0, 1);
		currentPos = ratio * length;
		cursorOffsetPos = currentPos;
	});
</script>

<svelte:window
	onmousemove={resolveThumbOnMouseMove}
	onmouseup={resolveThumbOnMouseUp}
	onkeydown={resolveModifierKey}
	onkeyup={resolveModifierKey}
/>

<div class="wrapper">
	<div
		class={['slider', 'select-none', activeness]}
		data-direction={direction}
		data-has-indicator={hasIndicator}
	>
		<div
			bind:this={sliderThumb}
			role="slider"
			aria-label="slider"
			aria-orientation={direction}
			aria-disabled={isDisabled}
			aria-valuemin={range.start}
			aria-valuemax={range.end}
			aria-valuenow={value}
			tabindex={isDisabled ? -1 : 0}
			onmousedown={resolveisThumbOnMouseDown}
			oncontextmenu={(e) => isThumbOnMouseDown && e.preventDefault()}
			style:transform={isVertical ? `translateY(${-currentPos}px)` : `translateX(${currentPos}px)`}
			class={['slider-thumb']}
		>
			{#if hasIndicator}
				<span class="slider-thumb-pointer" aria-hidden="true"></span>
			{/if}
		</div>
		<div
			bind:this={sliderInterval}
			style:width={isVertical ? undefined : `${currentPos}px`}
			style:height={isVertical ? `${currentPos}px` : undefined}
			class={['slider-interval']}
		></div>
		<div
			bind:this={sliderTrack}
			bind:clientWidth={trackWidth}
			bind:clientHeight={trackHeight}
			class={['slider-track']}
		>
			{#if hasIndicator}
				{#each smallIndicators as pos}
					<div
						aria-hidden="true"
						{...smallProps}
						class={['slider-indicator', 'slider-indicator-small', smallProps.class]}
						style:--pos={pos}
					></div>
				{/each}
				{#each bigIndicators as pos}
					<div
						aria-hidden="true"
						{...bigProps}
						class={['slider-indicator', 'slider-indicator-big', bigProps.class]}
						style:--pos={pos}
					></div>
				{/each}
			{/if}
		</div>
	</div>
</div>

<style>
	@reference "tailwindcss";

	/* Lớp ngoài cùng: chỉ để hiện cursor khi disabled */
	.wrapper {
		@apply flex h-fit w-fit;
	}

	.wrapper:has(.disabled) {
		cursor: not-allowed;
	}

	.slider {
		/* "length" = kích thước dọc theo trục slider, "thickness" = kích thước vuông góc */
		--thumb-length: 1.8rem;
		--thumb-thickness: 1rem;

		--track-length: 16rem;
		--track-thickness: 0.314rem;

		--indicator-gap: 0.6rem;
		--indicator-thickness: 1.6px;
		--indicator-big-length: 0.5rem;
		--indicator-small-length: 0.25rem;
		--indicator-space: 0rem; /* chỗ chừa thêm cho indicator */

		--pointer-long: 0.6rem;
		--pointer-short: 0.4rem;

		@apply relative inline-flex h-fit w-fit items-center justify-center;
	}

	.slider[data-has-indicator='true'] {
		--indicator-space: calc(var(--indicator-gap) + var(--indicator-big-length));
	}

	/* Horizontal */
	.slider[data-direction='horizontal'] {
		min-width: calc(var(--thumb-length) + var(--track-length));
		min-height: calc(var(--thumb-thickness) + var(--track-thickness) + var(--indicator-space));
		padding-bottom: var(--indicator-space); /* indicators nằm dưới */
	}

	.slider[data-direction='horizontal'] .slider-thumb {
		@apply left-0;
		width: var(--thumb-length);
		height: var(--thumb-thickness);
	}

	.slider[data-direction='horizontal'] .slider-interval {
		min-height: var(--track-thickness);
		left: calc(var(--thumb-length) / 2);
	}

	.slider[data-direction='horizontal'] .slider-track {
		min-width: var(--track-length);
		min-height: var(--track-thickness);
	}

	.slider[data-direction='horizontal'] .slider-indicator {
		left: calc(var(--pos) * 100%);
		top: calc(100% + var(--indicator-gap));
		width: var(--indicator-thickness);
		height: var(--indicator-length);
		transform: translateX(-50%);
	}

	/* Tam giác chĩa xuống (về phía indicator) */
	.slider[data-direction='horizontal'] .slider-thumb-pointer {
		width: var(--pointer-long);
		height: var(--pointer-short);
		border-radius: 0 0 50% 50% / 0 0 100% 100%;
		corner-shape: bevel;
	}

	/* Vertical */
	.slider[data-direction='vertical'] {
		min-width: calc(var(--thumb-thickness) + var(--track-thickness) + var(--indicator-space));
		min-height: calc(var(--thumb-length) + var(--track-length));
		padding-left: var(--indicator-space); /* indicators nằm bên trái */
	}

	.slider[data-direction='vertical'] .slider-thumb {
		@apply bottom-0;
		width: var(--thumb-thickness);
		height: var(--thumb-length);
	}

	.slider[data-direction='vertical'] .slider-interval {
		min-width: var(--track-thickness);
		bottom: calc(var(--thumb-length) / 2);
	}

	.slider[data-direction='vertical'] .slider-track {
		min-width: var(--track-thickness);
		min-height: var(--track-length);
	}

	.slider[data-direction='vertical'] .slider-indicator {
		bottom: calc(var(--pos) * 100%);
		right: calc(100% + var(--indicator-gap));
		width: var(--indicator-length);
		height: var(--indicator-thickness);
		transform: translateY(50%);
	}

	/* Tam giác chĩa sang trái (về phía indicator) */
	.slider[data-direction='vertical'] .slider-thumb-pointer {
		width: var(--pointer-short);
		height: var(--pointer-long);
		border-radius: 100% 0 0 100% / 50% 0 0 50%;
		corner-shape: bevel;
	}

	/* Trình duyệt chưa hỗ trợ corner-shape: dùng clip-path thay thế */
	@supports not (corner-shape: bevel) {
		.slider[data-direction='horizontal'] .slider-thumb-pointer {
			border-radius: 0;
			clip-path: polygon(0 0, 100% 0, 50% 100%);
		}
		.slider[data-direction='vertical'] .slider-thumb-pointer {
			border-radius: 0;
			clip-path: polygon(100% 0, 100% 100%, 0 50%);
		}
	}

	/* Chung */
	.slider-thumb {
		@apply absolute z-2 inline-block rounded-full bg-blue-600 outline-1 outline-white;
	}

	.slider-thumb-pointer {
		@apply pointer-events-none absolute inset-0 m-auto bg-white;
	}

	.slider-interval {
		@apply absolute z-1 rounded-full bg-blue-600;
	}

	.slider-track {
		@apply relative rounded-full bg-zinc-200;
	}

	.slider-indicator {
		@apply absolute rounded-full bg-zinc-400;
	}

	.slider-indicator-big {
		@apply bg-blue-600;
		--indicator-length: var(--indicator-big-length);
	}

	.slider-indicator-small {
		--indicator-length: var(--indicator-small-length);
	}

	/* Activeness */
	.active .slider-thumb {
		@apply cursor-pointer;
	}

	.disabled {
		@apply pointer-events-none contrast-80 grayscale select-none;
	}

	.disabled .slider-thumb,
	.disabled .slider-interval {
		@apply bg-zinc-700;
	}
</style>
