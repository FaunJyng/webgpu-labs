<script module lang="ts">
	/*
	 * FloatPanel là một panel nổi (position: absolute) có thể:
	 *   1. Được chọn (header chuyển xanh, nổi lên trên cùng)
	 *   2. Kéo đi bằng header
	 *   3. Resize từ 8 hướng (4 cạnh + 4 góc)
	 *   4. Thu nhỏ / mở rộng (minimize)
	 *   5. Luôn giữ header trong vùng nhìn thấy của thẻ cha
	 *
	 * Ý tưởng cốt lõi về vị trí:
	 *   - Vị trí gốc của panel do CSS quyết định (left, top... từ component cha).
	 *   - Component này KHÔNG sửa left/top, mà chỉ cộng thêm độ dời (x, y) bằng transform: translate(x, y).
	 *   - Vì vậy x = 0, y = 0 nghĩa là panel đang ở đúng vị trí gốc.
	 */

	import type { StrictChildren } from '$lib/types/StrictChildren';
	import { clamp } from '$lib/utils/math';

	export type FloatPanelProps = {
		title: string;
		activeness?: 'active' | 'disabled';
		minimizable?: boolean; // false thì không hiện nút minimize
		width?: string; // kích thước ban đầu, nhận mọi đơn vị CSS ("20rem", "50%"...)
		height?: string;
	} & StrictChildren;

	// 8 điểm có thể bắt chuột để resize:
	//     n = north (trên), s = south (dưới), e = east (phải), w = west (trái),
	// còn lại là các góc
	type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
	const RESIZE_EDGES: ResizeEdge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

	// Con trỏ tương ứng với từng handle. Dùng để "khóa" con trỏ lúc đang kéo
	// (xem $effect đổi document.body.style.cursor ở dưới)
	const RESIZE_CURSORS: Record<ResizeEdge, string> = {
		n: 'ns-resize',
		s: 'ns-resize',
		e: 'ew-resize',
		w: 'ew-resize',
		ne: 'nesw-resize',
		sw: 'nesw-resize',
		nw: 'nwse-resize',
		se: 'nwse-resize',
	};

	// Kích thước tối thiểu (px) khi resize
	const MIN_WIDTH = 120;
	const MIN_HEIGHT = 80;

	// Trạng thái DÙNG CHUNG cho mọi FloatPanel:
	// - selectedPanel: id (một Symbol) của panel đang được chọn (null = không panel nào)
	//   Vì là $state ở cấp module nên khi đổi, mọi panel đều tự cập nhật style.
	// - zCounter: bộ đếm tăng dần, panel nào được chọn sẽ lấy số mới => nằm trên cùng
	let selectedPanel: symbol | null = $state(null);
	let zCounter = 0;
</script>

<script lang="ts">
	import Icon from '@iconify/svelte';
	import { untrack } from 'svelte';

	let {
		title,
		activeness = 'active',
		minimizable = true,
		width,
		height,
		children,
	}: FloatPanelProps = $props();

	/* ---------------- Tham chiếu DOM ---------------- */
	// Dùng bind:this ở template. Cần để đo kích thước và vị trí thật.
	let wrapperEl: HTMLDivElement;
	let headerEl: HTMLDivElement;

	let minimized: boolean = $state(false);

	// Mỗi instance có một Symbol duy nhất làm "căn cước".
	// So sánh selectedPanel === id để biết panel này có đang được chọn không.
	const id = Symbol();
	const isDisabled = $derived(activeness === 'disabled');
	const isSelected = $derived(selectedPanel === id);

	// z-index riêng của panel. Được chọn thì lấy số lớn nhất => nổi lên trên cùng.
	let zIndex: number = $state(0);

	/* ---------------- Vị trí và kích thước ---------------- */

	// Độ dời (px) so với vị trí gốc. Áp bằng transform: translate(x, y).
	let x: number = $state(0);
	let y: number = $state(0);

	// Kích thước (px) sau khi người dùng resize.
	// undefined = chưa resize, dùng prop width / height ban đầu.
	let w: number | undefined = $state();
	let h: number | undefined = $state();

	/* ---------------- Trạng thái kéo / resize ---------------- */

	let headerOnMouseDown: boolean = $state(false); // đang kéo panel
	let resizeEdge: ResizeEdge | null = $state(null); // đang resize từ cạnh nào (null = không resize)

	// "Ảnh chụp" tại thời điểm nhấn chuột. Mỗi lần mousemove ta tính
	//     vị trí mới = giá trị lúc bắt đầu + quãng chuột đã đi
	// , thay vì cộng dồn từng bước (cách này không tích lũy sai số).
	let cursorStartX = 0; // vị trí chuột lúc nhấn
	let cursorStartY = 0;
	let offsetX = 0; // x, y của panel lúc nhấn
	let offsetY = 0;
	let startW = 0; // kích thước panel lúc bắt đầu resize
	let startH = 0;

	// Khi thu nhỏ, chiều cao do header quyết định nên chỉ còn kéo ngang (e, w)
	const visibleEdges: ResizeEdge[] = $derived(minimized ? ['e', 'w'] : RESIZE_EDGES);

	/* ---------------- Vùng nhìn thấy của thẻ cha ---------------- */

	// offsetParent = tổ tiên gần nhất có position khác static, chính là phần tử mà
	// panel (absolute) đang định vị theo. Hàm này trả về vùng nhìn thấy của nó,
	// trong hệ tọa độ CỦA offsetParent (cùng hệ với offsetLeft / offsetTop).
	const getView = () => {
		const parent = wrapperEl.offsetParent as HTMLElement | null;
		// Nếu cha là body / html (hoặc null) thì vùng nhìn thấy là cả cửa sổ trình duyệt,
		// cuộn trang được đo bằng window.scrollX/Y thay vì scrollLeft/Top của cha.
		const isRoot = !parent || parent === document.body || parent === document.documentElement;
		const left = isRoot ? window.scrollX : parent.scrollLeft;
		const top = isRoot ? window.scrollY : parent.scrollTop;
		const viewW = isRoot ? document.documentElement.clientWidth : parent.clientWidth;
		const viewH = isRoot ? document.documentElement.clientHeight : parent.clientHeight;
		return {
			left,
			top,
			right: left + viewW,
			bottom: top + viewH,
			// offsetLeft / offsetTop KHÔNG bị ảnh hưởng bởi transform,
			// nên đây chính là vị trí gốc (lúc x = 0, y = 0).
			baseLeft: wrapperEl.offsetLeft,
			baseTop: wrapperEl.offsetTop,
		};
	};

	// Khoảng cách từ mép trên ngoài cùng của panel đến mép dưới header
	// (= độ dày viền trên + chiều cao header)
	const getHeaderBottom = () => wrapperEl.clientTop + headerEl.offsetHeight;

	// Kéo x, y về lại trong vùng cho phép. Dùng khi cha đổi kích thước hoặc cuộn.
	// Công thức: vị trí thật của panel = baseLeft + x, nên
	//     trái >= left            =>         x >= left - baseLeft
	//     phải <= right           =>         x <= right - baseLeft - bề rộng panel
	// Chiều dọc chỉ yêu cầu HEADER nằm trong vùng, nên dùng getHeaderBottom()
	// thay cho chiều cao cả panel (body được phép tràn xuống dưới).
	const clampIntoView = () => {
		const v = getView();
		x = clamp(x, v.left - v.baseLeft, v.right - v.baseLeft - wrapperEl.offsetWidth);
		y = clamp(y, v.top - v.baseTop, v.bottom - v.baseTop - getHeaderBottom());
	};

	/* ---------------- Tương tác ---------------- */

	// Chọn panel này: đánh dấu là panel đang chọn và đưa lên trên cùng
	const select = () => {
		if (isDisabled) return;
		selectedPanel = id;
		zIndex = ++zCounter;
	};

	const toggleMinimize = () => {
		if (isDisabled) return;
		if (!minimized && w === undefined) w = wrapperEl.offsetWidth; // chốt bề rộng trước khi thu nhỏ
		minimized = !minimized;
	};

	// Nhấn chuột vào header => bắt đầu kéo panel
	const resolveHeaderOnMouseDown = (e: MouseEvent) => {
		if (isDisabled || e.button !== 0) return; // chỉ nhận chuột trái
		if ((e.target as HTMLElement).closest('button')) return; // bấm nút điều khiển thì không kéo
		e.preventDefault(); // tránh bôi đen chữ khi kéo
		select();
		headerOnMouseDown = true;
		// Chụp lại trạng thái lúc bắt đầu
		cursorStartX = e.clientX;
		cursorStartY = e.clientY;
		offsetX = x;
		offsetY = y;
	};

	// Nhấn chuột vào một handle => bắt đầu resize từ cạnh `edge`
	const resolveHandleOnMouseDown = (e: MouseEvent, edge: ResizeEdge) => {
		if (isDisabled || e.button !== 0) return;
		e.preventDefault();
		select();
		resizeEdge = edge;
		cursorStartX = e.clientX;
		cursorStartY = e.clientY;
		offsetX = x;
		offsetY = y;
		// Đo kích thước thật lúc bắt đầu, vì prop width / height có thể là rem, %, auto...
		// mà phép tính resize cần số px.
		startW = wrapperEl.offsetWidth;
		startH = wrapperEl.offsetHeight;
	};

	// Di chuyển chuột (nghe trên window) => cập nhật kéo hoặc resize
	const resolveWindowOnMouseMove = (e: MouseEvent) => {
		// Quãng chuột đã đi kể từ lúc nhấn
		const dx = e.clientX - cursorStartX;
		const dy = e.clientY - cursorStartY;

		// ---- Trường hợp 1: đang kéo panel ----
		if (headerOnMouseDown) {
			const v = getView();
			// Vị trí mới = vị trí lúc nhấn + quãng chuột đi, rồi kẹp trong vùng nhìn thấy
			x = clamp(offsetX + dx, v.left - v.baseLeft, v.right - v.baseLeft - wrapperEl.offsetWidth);
			y = clamp(offsetY + dy, v.top - v.baseTop, v.bottom - v.baseTop - getHeaderBottom());
			return;
		}

		// ---- Trường hợp 2: đang resize ----
		if (!resizeEdge) return; // không kéo, không resize => bỏ qua

		const v = getView();
		// Vị trí 4 cạnh của panel lúc bắt đầu resize (hệ tọa độ của offsetParent).
		// L = left, T = top, R = right, B = bottom; số 0 nghĩa là "lúc ban đầu".
		const L0 = v.baseLeft + offsetX;
		const T0 = v.baseTop + offsetY;
		const R0 = L0 + startW;
		const B0 = T0 + startH;

		// Cạnh PHẢI: cạnh trái đứng yên, chỉ đổi bề rộng.
		// Giới hạn: không nhỏ hơn MIN_WIDTH và mép phải không vượt vùng nhìn thấy.
		if (resizeEdge.includes('e')) {
			w = clamp(startW + dx, MIN_WIDTH, v.right - L0);
		}

		// Cạnh DƯỚI: cạnh trên đứng yên. Không ảnh hưởng header nên không cần giới hạn vùng nhìn.
		if (resizeEdge.includes('s')) {
			h = Math.max(MIN_HEIGHT, startH + dy);
		}

		// Cạnh TRÁI: cạnh phải phải đứng yên. Ta tính vị trí mới của cạnh trái (nextLeft)
		// rồi suy ra bề rộng = R0 - nextLeft, và dịch x đúng bằng quãng cạnh trái đã đi.
		// Tính theo nextLeft (đã kẹp) nên chạm giới hạn thì panel không bị "trôi".
		if (resizeEdge.includes('w')) {
			const nextLeft = clamp(L0 + dx, v.left, R0 - MIN_WIDTH);
			w = R0 - nextLeft;
			x = offsetX + (nextLeft - L0);
		}

		// Cạnh TRÊN: tương tự cạnh trái nhưng theo chiều dọc.
		// Cạnh trên cũng là header nên không được vượt mép trên vùng nhìn thấy (v.top).
		if (resizeEdge.includes('n')) {
			const nextTop = clamp(T0 + dy, v.top, B0 - MIN_HEIGHT);
			h = B0 - nextTop;
			y = offsetY + (nextTop - T0);
		}
	};

	// Thả chuột ở bất kỳ đâu => kết thúc kéo / resize
	const resolveWindowOnMouseUp = () => {
		headerOnMouseDown = false;
		resizeEdge = null;
	};

	// Nhấn chuột ở bất kỳ đâu trên trang: nếu panel này đang được chọn
	// mà điểm nhấn nằm ngoài nó thì bỏ chọn.
	// (Nhấn vào panel khác: handler select() của panel đó chạy trước và đã đổi selectedPanel,
	// nên isSelected của panel này đã là false => không làm gì.)
	const resolveWindowOnMouseDown = (e: MouseEvent) => {
		if (!isSelected) return;
		if (wrapperEl.contains(e.target as Node)) return;
		selectedPanel = null;
	};

	/* ---------------- Effects ---------------- */

	// Đang kéo / resize mà bị chuyển sang disabled thì dừng ngay
	$effect(() => {
		if (isDisabled) {
			headerOnMouseDown = false;
			resizeEdge = null;
		}
	});

	// Khi đang resize, khóa con trỏ ở toàn trang.
	// Nếu không, chuột trượt ra khỏi handle sẽ đổi về mũi tên giữa chừng.
	// Hàm return bên trong là "cleanup": chạy khi resizeEdge đổi (thả chuột) để trả con trỏ cũ.
	$effect(() => {
		if (!resizeEdge) return;
		const previous = document.body.style.cursor;
		document.body.style.cursor = RESIZE_CURSORS[resizeEdge];
		return () => {
			document.body.style.cursor = previous;
		};
	});

	// Giữ header trong vùng nhìn thấy khi thẻ cha (hoặc cửa sổ) đổi kích thước hoặc cuộn,
	// và một lần ngay lúc mount (phòng khi vị trí CSS ban đầu đã nằm ngoài vùng).
	$effect(() => {
		const parent = wrapperEl.offsetParent as HTMLElement | null;
		const isRoot = !parent || parent === document.body || parent === document.documentElement;
		// Quan sát kích thước: nếu cha là body thì quan sát cả trang (html)
		const resizeTarget = isRoot ? document.documentElement : parent;
		// Sự kiện cuộn: cha là body thì xảy ra trên window, ngược lại xảy ra trên chính cha
		const scrollTarget: HTMLElement | Window = isRoot ? window : parent;

		// untrack: đọc x, y trong clampIntoView mà KHÔNG đăng ký làm phụ thuộc của effect.
		// Nếu không, mỗi lần x, y đổi (khi kéo) effect sẽ chạy lại và tạo observer mới.
		untrack(clampIntoView);

		const observer = new ResizeObserver(() => clampIntoView());
		observer.observe(resizeTarget);

		const onScroll = () => clampIntoView();
		// passive: báo trình duyệt handler không gọi preventDefault(), giúp cuộn mượt hơn
		scrollTarget.addEventListener('scroll', onScroll, { passive: true });

		// Cleanup: gỡ observer và listener khi component bị huỷ (tránh rò bộ nhớ)
		return () => {
			observer.disconnect();
			scrollTarget.removeEventListener('scroll', onScroll);
		};
	});
</script>

<!--
	Nghe mousemove / mouseup / mousedown trên WINDOW chứ không phải trên panel, vì khi kéo
	nhanh con trỏ thường ra khỏi header trước khi panel kịp theo. Nếu nghe trên header,
	panel sẽ ngừng chạy, và nếu thả chuột bên ngoài thì mouseup không bao giờ tới header
	(panel "dính" theo chuột). svelte:window tự gỡ listener khi component bị huỷ.
-->
<svelte:window
	onmousemove={resolveWindowOnMouseMove}
	onmouseup={resolveWindowOnMouseUp}
	onmousedown={resolveWindowOnMouseDown}
/>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- Phần tử ngoài cùng. Nhấn vào bất kỳ đâu trong panel cũng chọn panel (onmousedown={select}) -->
<div
	role="group"
	bind:this={wrapperEl}
	aria-label={title}
	class={['wrapper', activeness, isSelected && 'selected']}
	style:transform={`translate(${x}px, ${y}px)`}
	style:z-index={zIndex}
	style:width={w !== undefined ? `${w}px` : width}
	style:height={minimized ? undefined : h !== undefined ? `${h}px` : height}
	onmousedown={select}
>
	<!--
		Khi minimized, bỏ height để wrapper chỉ cao bằng header.
		h và prop height không bị đụng tới nên mở lại là về đúng chiều cao cũ.
	-->

	<!-- Header: vùng để kéo panel -->
	<div
		bind:this={headerEl}
		class={['header', minimized && 'minimized', headerOnMouseDown && 'dragging']}
		onmousedown={resolveHeaderOnMouseDown}
		role="presentation"
	>
		<div class={['title select-none']}>{title}</div>
		<div class={['controls']}>
			{#if minimizable}
				<button
					type="button"
					class="control"
					aria-label={minimized ? 'Expand panel' : 'Minimize panel'}
					aria-expanded={!minimized}
					disabled={isDisabled}
					onclick={toggleMinimize}
				>
					<!-- Đổi icon theo trạng thái để người dùng biết bấm sẽ làm gì -->
					<Icon
						icon={minimized
							? 'material-symbols:expand-content'
							: 'material-symbols:collapse-content'}
						width="1.1rem"
					/>
				</button>
			{/if}
		</div>
	</div>

	<!-- Body: dùng class ẩn bằng CSS thay vì {#if} để giữ nguyên state của nội dung bên trong -->
	<div class={['body', minimized && 'minimized']}>
		{@render children()}
	</div>

	<!-- 8 handle trong suốt dùng để bắt chuột resize. Disabled thì không render. -->
	{#if !isDisabled}
		{#each visibleEdges as edge (edge)}
			<div
				class={['handle', `handle-${edge}`]}
				role="presentation"
				onmousedown={(e) => resolveHandleOnMouseDown(e, edge)}
			></div>
		{/each}
	{/if}
</div>

<style>
	@reference "tailwindcss";

	/* absolute: định vị theo offsetParent. overflow-hidden: cắt nội dung và handle theo góc bo tròn */
	.wrapper {
		@apply absolute flex w-fit flex-col overflow-hidden rounded-lg border border-zinc-300 bg-white;
	}

	.header {
		@apply flex w-full items-center justify-between rounded-tr-lg bg-zinc-100 px-2 py-2 text-zinc-900 transition-colors duration-100 ease-out select-none;
	}

	/* Minimized: bo tròn cả hai góc dưới của header */
	.header.minimized {
		@apply rounded-b-lg;
	}

	/* flex-1 + min-h-0 + overflow-auto: body chiếm phần còn lại của panel,
	   khi panel bị resize nhỏ thì nội dung cuộn thay vì tràn ra ngoài.
	   (min-h-0 cần thiết vì flex item mặc định không co nhỏ hơn nội dung của nó) */
	.body {
		@apply min-h-0 flex-1 overflow-auto rounded-br-lg rounded-bl-lg bg-white p-3;
	}

	/* Ẩn bằng CSS để giữ nguyên state của nội dung bên trong */
	.body.minimized {
		@apply hidden;
	}

	/* ---------- Controls ---------- */
	.controls {
		@apply flex items-center gap-1;
	}

	.control {
		@apply ml-4 inline-flex items-center justify-center rounded-md p-1 transition-colors duration-100 ease-out;
	}

	.active .control {
		@apply cursor-pointer hover:bg-zinc-200;
	}

	/* Header đang xanh nên hover dùng trắng mờ cho dễ nhìn */
	.selected.active .control {
		@apply hover:bg-white/20;
	}

	/* ---------- Selected ---------- */
	.selected {
		@apply border-blue-600;
	}

	.selected .header {
		@apply bg-blue-600 text-white;
	}

	/* ---------- Resize handles ---------- */
	/* Handle nằm BÊN TRONG wrapper (vì wrapper có overflow-hidden nên không thể lòi ra ngoài). */
	.handle {
		@apply absolute z-10;
		--edge: 6px; /* độ dày vùng bắt chuột ở cạnh */
		--corner: 12px; /* kích thước vùng bắt chuột ở góc */
	}

	/* Cạnh: chừa --corner ở hai đầu để không đè lên handle ở góc */
	.handle-n {
		top: 0;
		left: var(--corner);
		right: var(--corner);
		height: var(--edge);
		cursor: ns-resize;
	}

	.handle-s {
		bottom: 0;
		left: var(--corner);
		right: var(--corner);
		height: var(--edge);
		cursor: ns-resize;
	}

	.handle-e {
		right: 0;
		top: var(--corner);
		bottom: var(--corner);
		width: var(--edge);
		cursor: ew-resize;
	}

	.handle-w {
		left: 0;
		top: var(--corner);
		bottom: var(--corner);
		width: var(--edge);
		cursor: ew-resize;
	}

	/* Góc: ô vuông --corner x --corner */
	.handle-ne,
	.handle-nw,
	.handle-se,
	.handle-sw {
		width: var(--corner);
		height: var(--corner);
	}

	.handle-ne {
		top: 0;
		right: 0;
		cursor: nesw-resize;
	}

	.handle-sw {
		bottom: 0;
		left: 0;
		cursor: nesw-resize;
	}

	.handle-nw {
		top: 0;
		left: 0;
		cursor: nwse-resize;
	}

	.handle-se {
		bottom: 0;
		right: 0;
		cursor: nwse-resize;
	}

	/* ---------- Activeness ---------- */
	.disabled {
		@apply cursor-not-allowed contrast-80 grayscale select-none;
	}
</style>
