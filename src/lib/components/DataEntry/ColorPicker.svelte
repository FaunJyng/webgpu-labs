<!--
@component
Bộ chọn màu HSV / RGB, có alpha, ô vuông chọn màu, nhập mã và hút màu.

```svelte
<ColorPicker label="Nền" bind:value />
<ColorPicker label="Viền" format="rgbaArray" normalized bind:value={rgba} />
```

Cần Slider.svelte cùng thư mục và clamp từ $lib/utils/math.
-->

<script module lang="ts">
	// ============================================================================
	// PHẦN 1: <script module>
	// Chạy một lần cho mọi instance. Chứa kiểu dữ liệu và các hàm thuần (không đụng
	// tới state): cùng đầu vào thì luôn cho cùng kết quả.
	// ============================================================================

	// QUY ƯỚC XẾP HẠNG HÀM
	// - Chính: xử lý trọn một việc của component (nhận thao tác, đồng bộ dữ liệu,
	//          dựng slider) hoặc là đường ghi dữ liệu trung tâm (commit).
	// - Phụ:   làm một bước tính toán hay cập nhật để hàm khác hoặc giao diện dùng.
	// - Khác:  nơi gọi không phải hàm có tên ($derived, giao diện).
	// Hàm ẩn danh trong giao diện (onclick...) và hàm dọn dẹp không xếp hạng.

	// CÁCH ĐỌC CHÚ THÍCH THUẬT TOÁN (trong thân mỗi hàm)
	//   DL: vào → ra      		  	luồng dữ liệu của cả hàm
	//   ① ② ③					  thứ tự bước, ghi ngay trên dòng code thực hiện nó
	//   a → b						dữ liệu a biến thành b
	//   điều kiện ⇒ hành động		nhân quả
	//   (vì ...)              		 chỉ ghi khi lý do không hiển nhiên

	import { clamp } from '$lib/utils/math';

	/**
	 * Bộ 4 số. Nội bộ component dùng nó làm [h, s, v, a], mỗi số trong [0, 1].
	 * Khi nhận / trả dữ liệu, nó cũng là dạng mảng [r, g, b, a] hoặc [h, s, v, a].
	 */
	type Quad = [number, number, number, number];

	/**
	 * Bảng tra "tên format -> kiểu dữ liệu". Đây là nguồn duy nhất cho 7 định dạng:
	 * thêm format mới thì khai báo ở đây và tạo giá trị trong toOutputs.
	 */
	export type ColorOutputs = {
		hex: string;
		rgba: string;
		hsva: string;
		rgbaArray: Quad;
		hsvaArray: Quad;
		rgbaObject: { red: number; green: number; blue: number; alpha: number };
		hsvaObject: { hue: number; saturation: number; value: number; alpha: number };
	};
	/**
	 * 'hex' | 'rgba' | 'hsva' | 'rgbaArray' | 'hsvaArray' | 'rgbaObject' | 'hsvaObject'
	 */
	export type ColorFormat = keyof ColorOutputs;
	/**
	 * Bộ slider đang hiện: HSV hay RGB. Không ảnh hưởng tới kiểu của value.
	 */
	export type ColorMode = 'hsv' | 'rgb';

	/**
	 * F là format người dùng chọn; kiểu của value và onchange đi theo F.
	 */
	export type ColorPickerProps<F extends ColorFormat = ColorFormat> = {
		/**
		 * Nhãn ở bên trái header.
		 */
		label: string;
		/**
		 * Màu theo đúng kiểu đã chọn ở format. Hỗ trợ bind:value.
		 */
		value?: ColorOutputs[F];
		/**
		 * Định dạng của value. Mặc định 'hex'.
		 */
		format?: F;
		/**
		 * Đưa mọi giá trị số về `[0, 1]`. Alpha luôn nằm trong `[0, 1]`.
		 * Lưu ý: chuỗi `rgba()` / `hsva()` khi normalized không dùng làm CSS được.
		 */
		normalized?: boolean;
		/**
		 * Chế độ slider đang hiện. Hỗ trợ `bind:mode`.
		 */
		mode?: ColorMode;
		/**
		 * Đang mở bảng màu hay thu gọn. Hỗ trợ `bind:open`.
		 */
		open?: boolean;
		/**
		 * 'disabled': không đổi được màu (vẫn mở / thu gọn được).
		 */
		activeness?: 'active' | 'disabled';
		/**
		 * Chỉ gọi khi NGƯỜI DÙNG đổi màu, không gọi khi value bị đổi từ bên ngoài.
		 * value theo format, all chứa tất cả các kiểu.
		 */
		onchange?: (value: ColorOutputs[F], all: ColorOutputs) => void;
	};

	// ------ Chuyển đổi màu ------
	/** (Mô tả) ~ Chuyển HSV -> RGB, mọi số trong `[0, 1]`.
	 *
	 * (Hạng): Phụ
	 *
	 * (Liên Quan):
	 * - Chính: `channels`
	 * - Phụ: `toOutputs`
	 * - Khác: $derived `cssColor`
	 */
	const hsvToRgb = (h: number, s: number, v: number) => {
		// DL: h,s,v → r,g,b (đều [0, 1])
		/** (Mô tả) ~  Công thức gọn cho một kênh: `n` là độ lệch pha của kênh đó trên vòng màu
		 * (R = 5, G = 3, B = 1). `k` là vị trí trên vòng, tính theo 6 cung 60 độ.
		 *
		 * (Hạng): Phụ
		 *
		 * (Liên Quan):
		 * - Phụ: `hsvToRgb`
		 */
		const channel = (n: number) => {
			// DL: n (độ lệch pha) → giá trị một kênh
			// ① k = vị trí của kênh trên vòng màu (6 cung)
			const k = (n + h * 6) % 6;
			// ② min(k, 4−k, 1) → hình thang 0..1; s = 0 ⇒ phần trừ = 0 ⇒ ba kênh bằng v (xám)
			return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
		};
		// R, G, B chỉ khác nhau độ lệch pha 5, 3, 1
		return [channel(5), channel(3), channel(1)] as const;
	};

	// (Mô tả) ~ RGB -> HSV, mọi số trong [0, 1].
	// Màu xám (r = g = b) không có hue; màu đen còn không có saturation.
	// `previous` giữ lại hai giá trị đó để thanh hue và chấm chọn không bị nhảy về 0.
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: `channels.set`
	// - Phụ: `fromNumbers`
	const rgbToHsv = (r: number, g: number, b: number, previous: Quad) => {
		// DL: r,g,b + previous → h,s,v (đều [0, 1])
		// ① max → Value; delta = max − min → độ đậm
		const max = Math.max(r, g, b);
		const delta = max - Math.min(r, g, b);
		let h = previous[0];
		// ② delta = 0 (xám) ⇒ hue vô định ⇒ giữ h cũ
		// ③ delta > 0 ⇒ kênh lớn nhất chọn cung (đỏ 0, lục 2, lam 4) → ÷6 → [0, 1]
		if (delta > 0) {
			if (max === r) h = ((g - b) / delta + 6) % 6;
			else if (max === g) h = (b - r) / delta + 2;
			else h = (r - g) / delta + 4;
			h /= 6;
		}
		// ④ s = delta / max; max = 0 (đen) ⇒ không chia được ⇒ giữ s cũ
		return [h, max === 0 ? previous[1] : delta / max, max] as const;
	};

	// (Mô tả) ~ Giá trị lớn nhất của 3 kênh đầu theo hệ màu và chế độ `normalized`.
	// Dùng chung cho đọc dữ liệu vào và dựng slider.
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: `channels`
	// - Phụ: `fromNumbers`, `parseString`
	const getScale = (isHsv: boolean, normalized: boolean) =>
		// DL: (hệ màu, normalized) → 3 giới hạn; normalized ⇒ đều là 1
		normalized ? [1, 1, 1] : isHsv ? [360, 100, 100] : [255, 255, 255];

	// (Mô tả) ~ Cửa vào chung: 3 hoặc 4 số ở thang bên ngoài -> [h, s, v, a] nội bộ.
	// Số vượt giới hạn bị cắt (clamp). Thiếu alpha thì coi là 1. Sai thì trả null.
	//
	// (Hạng): Phụ
	//
	// (Liên Quan):
	// - Phụ: `parseString`, `parseValue`
	const fromNumbers = (
		list: number[],
		isHsv: boolean,
		normalized: boolean,
		previous: Quad,
	): Quad | null => {
		// DL: list (thang ngoài) → [h,s,v,a] | null
		// ① thiếu số hoặc NaN ⇒ null
		if (list.length < 3 || !list.slice(0, 3).every(Number.isFinite)) return null;
		// ② 3 số ÷ thang → [0, 1]; vượt ⇒ cắt
		const scale = getScale(isHsv, normalized);
		const [x, y, z] = scale.map((max, i) => clamp(list[i] / max, 0, 1));
		// ③ không có alpha ⇒ 1
		const a = Number.isFinite(list[3]) ? clamp(list[3], 0, 1) : 1;
		// ④ RGB ⇒ đổi sang HSV (vì nội bộ chỉ lưu HSV)
		return isHsv ? [x, y, z, a] : [...rgbToHsv(x, y, z, previous), a];
	};

	// (Mô tả) ~ Đọc mã màu dạng chuỗi.
	// Nhận #rgb, #rgba, #rrggbb, #rrggbbaa (dấu # không bắt buộc), rgb(a)(...), hsv(a)(...).
	// Sai thì trả về null để nơi gọi giữ nguyên màu cũ.
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: resolveCodeChange
	// - Phụ: parseValue, applyPicked
	const parseString = (text: string, normalized: boolean, previous: Quad): Quad | null => {
		// DL: text → [h,s,v,a] | null
		// ① bỏ khoảng trắng, chữ thường
		const input = text.trim().toLowerCase();
		const hex = input.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/)?.[1];
		// ② khớp hex ⇒ nở dạng ngắn → tách cặp → 0..255 → fromNumbers, xong
		if (hex) {
			// Dạng ngắn thì nhân đôi từng ký tự (f0a -> ff00aa), rồi cắt thành từng cặp
			const full = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex;
			const [r, g, b, a = 255] = full.match(/../g)!.map((pair) => parseInt(pair, 16));
			return fromNumbers([r, g, b, a / 255], false, false, previous);
		}

		// ③ không phải rgb() / hsv() ⇒ null
		const match = input.match(/^(rgb|hsv)a?\(([^)]*)\)$/);
		if (!match) return null;
		const isHsv = match[1] === 'hsv';
		// ④ trong ngoặc → 3 hoặc 4 phần, khác ⇒ null
		const parts = match[2].split(/[\s,/]+/).filter(Boolean);
		if (parts.length < 3 || parts.length > 4) return null;

		// ⑤ phần → số; có % ⇒ lấy phần trăm của giới hạn
		const limits = [...getScale(isHsv, normalized), 1];
		const numbers = parts.map((part, i) =>
			part.endsWith('%') ? (Number(part.slice(0, -1)) / 100) * limits[i] : Number(part),
		);
		// ⑥ NaN hoặc vượt giới hạn ⇒ null (vì mã sai thì không tự sửa)
		if (!numbers.every((n, i) => n >= 0 && n <= limits[i])) return null;
		// ⑦ số hợp lệ → [h,s,v,a]
		return fromNumbers(numbers, isHsv, normalized, previous);
	};

	// (Mô tả) ~ Đọc prop value ở bất kỳ dạng nào:
	// - chuỗi: theo cú pháp mã màu;
	// - mảng: không tự phân biệt được RGB hay HSV nên dựa vào format;
	// - object: nhận ra HSV nhờ có khoá 'hue'.
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: effectValue
	// - Phụ: không
	// - Khác: khởi tạo $state hsva
	const parseValue = (
		value: unknown,
		format: ColorFormat,
		normalized: boolean,
		previous: Quad,
	): Quad | null => {
		// DL: value (dạng bất kỳ) → [h,s,v,a] | null
		// ① chuỗi ⇒ parseString
		if (typeof value === 'string') return parseString(value, normalized, previous);
		// ② trống hoặc không phải object ⇒ null
		if (!value || typeof value !== 'object') return null;
		// ③ mảng ⇒ format quyết định RGB / HSV (vì 4 số trông như nhau)
		if (Array.isArray(value)) {
			return fromNumbers(value, format === 'hsvaArray', normalized, previous);
		}
		// ④ object: có 'hue' ⇒ HSV; xếp các khoá thành mảng → fromNumbers
		const o = value as Record<string, number>;
		const isHsv = 'hue' in o;
		const list = isHsv
			? [o.hue, o.saturation, o.value, o.alpha]
			: [o.red, o.green, o.blue, o.alpha];
		return fromNumbers(list, isHsv, normalized, previous);
	};

	// (Mô tả) ~ Làm tròn 3 chữ số thập phân
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: không
	// - Phụ: toOutputs, scaled
	// - Khác: slider Alpha (get)
	// DL: n → n làm tròn 3 chữ số
	const round3 = (n: number) => Math.round(n * 1000) / 1000;

	// (Mô tả) ~ Chiều ngược lại: từ [h, s, v, a] tạo cùng lúc cả 7 định dạng.
	// Làm tròn chỉ xảy ra ở đây, nên hsva nội bộ không bị cộng dồn sai số.
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: commit
	// - Phụ: writeValue
	// - Khác: $derived all
	const toOutputs = ([h, s, v, a]: Quad, normalized: boolean): ColorOutputs => {
		// DL: [h,s,v,a] → 7 định dạng
		// ① HSV → RGB, đều [0, 1]
		const rgb = hsvToRgb(h, s, v);
		// (Mô tả) ~ normalized: giữ [0, 1] (3 chữ số). Ngược lại: số nguyên theo thang của kênh
		//
		// (Hạng): Phụ
		// (Liên Quan):
		// - Phụ: toOutputs
		// DL: n ∈ [0,1] → normalized ⇒ 3 chữ số; không ⇒ số nguyên n × max
		const scaled = (n: number, max: number) => (normalized ? round3(n) : Math.round(n * max));

		// ② đổi sang thang đầu ra và làm tròn
		const [red, green, blue] = rgb.map((n) => scaled(n, 255));
		const [hue, saturation, value] = [scaled(h, 360), scaled(s, 100), scaled(v, 100)];
		const alpha = round3(a);

		// (Mô tả) ~ Hex luôn tính từ số 0-255, không phụ thuộc normalized
		//
		// (Hạng): Phụ
		// (Liên Quan):
		// - Phụ: toOutputs
		const toHex = (n: number) =>
			// DL: n ∈ [0,1] → 0..255 → 2 ký tự hex
			Math.round(n * 255)
				.toString(16)
				.padStart(2, '0');
		// ③ chuẩn bị alpha hex và dấu %
		const hexAlpha = toHex(a);
		const percent = normalized ? '' : '%';

		// ④ ghép 7 định dạng; alpha = ff ⇒ bỏ khỏi hex
		return {
			hex: `#${rgb.map(toHex).join('')}${hexAlpha === 'ff' ? '' : hexAlpha}`,
			rgba: `rgba(${red}, ${green}, ${blue}, ${alpha})`,
			hsva: `hsva(${hue}, ${saturation}${percent}, ${value}${percent}, ${alpha})`,
			rgbaArray: [red, green, blue, alpha],
			hsvaArray: [hue, saturation, value, alpha],
			rgbaObject: { red, green, blue, alpha },
			hsvaObject: { hue, saturation, value, alpha },
		};
	};
</script>

<script lang="ts" generics="F extends ColorFormat = 'hex'">
	// ============================================================================
	// PHẦN 2: <script> của từng instance
	// Luồng dữ liệu một chiều:
	//   thao tác -> commit() -> hsva -> all / channels -> giao diện
	//                                -> value + onchange
	// ============================================================================
	import { untrack } from 'svelte';
	import Slider from './Slider.svelte';

	let {
		label,
		value = $bindable(),
		format = 'hex' as F,
		normalized = false,
		mode = $bindable('hsv'),
		open = $bindable(false),
		activeness = 'active',
		onchange,
	}: ColorPickerProps<F> = $props();

	// Màu khởi đầu khi không có value hoặc value sai
	const WHITE: Quad = [0, 0, 1, 1];

	// NGUỒN DỮ LIỆU DUY NHẤT. Lưu HSV (không lưu RGB) để không mất hue ở màu xám.
	// $state.raw: mảng luôn được thay mới chứ không sửa từng phần tử, nên không cần proxy.
	// untrack: chỉ lấy value ban đầu; các lần đổi sau do $effect bên dưới xử lý.
	let hsva: Quad = $state.raw(untrack(() => parseValue(value, format, normalized, WHITE) ?? WHITE));
	// Bản chụp dạng chuỗi của value gần nhất, để phân biệt value đổi từ bên ngoài
	// với value do chính component ghi ra. Biến thường vì giao diện không đọc nó.
	let lastKey = untrack(() => JSON.stringify(value));
	// Cặp format|normalized của lần ghi trước
	let lastOutputMode = '';

	// ------ Giá trị suy ra ($derived tự tính lại khi phụ thuộc thay đổi) ------
	const all: ColorOutputs = $derived(toOutputs(hsva, normalized));
	// Ô mã màu chỉ hiện chuỗi: format là mảng / object thì hiện hex
	const codeFormat = $derived(format === 'rgba' || format === 'hsva' ? format : 'hex');
	const codeText: string = $derived(all[codeFormat as 'hex' | 'rgba' | 'hsva']);
	// Hex không alpha, cho chấm chọn và input type="color"
	const solidHex: string = $derived(all.hex.slice(0, 7));
	// Màu có alpha, không làm tròn, cho ô xem trước
	const cssColor: string = $derived(
		`rgb(${hsvToRgb(hsva[0], hsva[1], hsva[2])
			.map((n) => n * 255)
			.join(' ')} / ${hsva[3]})`,
	);
	const isDisabled = $derived(activeness === 'disabled');

	// Ghi hsva ra prop value. Phải cập nhật lastKey TRƯỚC khi effect đồng bộ chạy,
	// nếu không component sẽ đọc lại số đã làm tròn của chính mình và màu bị lệch dần.
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: commit, effectFormat
	// - Phụ: không
	const writeValue = () => {
		// DL: hsva → lastKey, value
		// ① hsva → đúng format
		const next = toOutputs(hsva, normalized)[format] as ColorOutputs[F];
		// ② ghi lastKey trước ⇒ effectValue nhận ra value của chính mình
		lastKey = JSON.stringify(next);
		// ③ ghi value ⇒ component cha nhận được
		value = next;
		return next;
	};

	// Đường đi duy nhất cho mọi thay đổi do người dùng (square, hue, slider,
	// mã màu, hút màu). Disabled được chặn tại đây.
	//
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + channels.set (gọi commit)
	//     + resolveCodeChange (gọi commit)
	//     + effectValue (bỏ qua value do commit ghi, nhờ lastKey)
	//     + effectFormat (cùng dùng writeValue)
	// - Phụ:
	//     + writeValue, toOutputs (commit gọi)
	//     + setSquare, setHue, applyPicked (gọi commit)
	// - Khác: slider Alpha (set) gọi commit
	const commit = (next: Quad) => {
		// DL: next → hsva → value → onchange
		// ① disabled ⇒ dừng, không đổi gì
		if (isDisabled) return;
		// ② ghi nguồn ⇒ all, channels, giao diện tự tính lại
		hsva = next;
		// ③ đồng bộ value
		const output = writeValue();
		// ④ báo cha (chỉ thao tác người dùng đi qua đây)
		onchange?.(output, toOutputs(next, normalized));
	};

	// value đổi từ bên ngoài -> cập nhật hsva.
	// JSON.stringify đọc hết phần tử bên trong, nên sửa value.red cũng được theo dõi.
	// untrack: effect chỉ chạy lại khi value đổi, không chạy vì hsva / format.
	// Effect này phải đứng trước effect ghi value bên dưới.
	//
	// Tên gọi: effectValue - Effect đồng bộ value (hàm ẩn danh)
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + commit (so lastKey để bỏ qua value do commit ghi)
	//     + effectFormat (phải chạy trước effectFormat)
	// - Phụ:
	//     + parseValue (nó gọi)
	$effect(() => {
		// DL: value (cha) → hsva
		// ① đọc trọn value ⇒ Svelte theo dõi cả phần tử bên trong
		const key = JSON.stringify(value);
		untrack(() => {
			// ② giống lastKey ⇒ do mình ghi ⇒ bỏ qua
			if (key === lastKey) return;
			// ③ từ bên ngoài ⇒ parse → hsva; sai ⇒ giữ màu cũ
			lastKey = key;
			hsva = parseValue(value, format, normalized, hsva) ?? hsva;
		});
	});

	// Đổi format / normalized thì ghi lại value theo dạng mới.
	// Lần đầu chỉ ghi khi chưa có value, để không tự ý sửa giá trị cha truyền vào.
	//
	// Tên gọi: effectFormat - Effect ghi lại value (hàm ẩn danh)
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + effectValue (nhận ra value mới ghi nhờ lastKey)
	//     + commit (cùng dùng writeValue)
	// - Phụ:
	//     + writeValue (nó gọi)
	$effect(() => {
		// DL: format, normalized → value
		// ① đọc format, normalized ⇒ Svelte theo dõi
		const outputMode = `${format}|${normalized}`;
		untrack(() => {
			// ② có đổi, và không phải lần đầu hoặc value trống ⇒ ghi lại value
			// (vì lần đầu không được sửa giá trị cha truyền vào)
			if (outputMode !== lastOutputMode && (lastOutputMode || value === undefined)) writeValue();
			// ③ nhớ cho lần sau
			lastOutputMode = outputMode;
		});
	});

	// ------ Ô vuông và thanh hue ------
	// Ô vuông đổi s, v (giữ h, a). Thanh hue đổi h (giữ s, v, a).
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: keySquare
	// - Phụ: không
	// - Khác: kéo ô vuông (qua dragArea)
	const setSquare = (s: number, v: number) =>
		// DL: s,v mới + h,a cũ → cắt [0,1] → commit
		commit([hsva[0], clamp(s, 0, 1), clamp(v, 0, 1), hsva[3]]);
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: keyHue
	// - Phụ: không
	// - Khác: kéo thanh hue (qua dragArea)
	// DL: h mới + s,v,a cũ → cắt [0,1] → commit
	const setHue = (h: number) => commit([clamp(h, 0, 1), hsva[1], hsva[2], hsva[3]]);

	// Attachment dùng chung: biến vị trí con trỏ thành toạ độ (x, y) trong [0, 1].
	// Gọi dragArea(apply) trả về hàm nhận phần tử DOM, dùng với {@attach ...}.
	//
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + keySquare, keyHue (cùng điều khiển, bằng bàn phím)
	//     + commit (gián tiếp qua setSquare, setHue)
	// - Phụ:
	//     + move, down (nó đăng ký làm listener)
	//     + setSquare, setHue (nhận toạ độ qua apply)
	const dragArea = (apply: (x: number, y: number) => void) => (node: HTMLElement) => {
		// DL: apply → attachment(node) → hàm dọn dẹp
		// (Hạng): Phụ
		// (Liên Quan):
		// - Chính:
		//     + dragArea (đăng ký cho pointermove)
		// - Phụ: down
		const move = (e: PointerEvent) => {
			// DL: toạ độ con trỏ (px) → x,y ∈ [0,1] → apply
			// ① không giữ capture (chỉ rê chuột) ⇒ bỏ qua
			if (!node.hasPointerCapture(e.pointerId)) return;
			// ② (con trỏ − mép) ÷ kích thước → x, y; ra ngoài ⇒ cắt về [0, 1]
			const rect = node.getBoundingClientRect();
			apply(
				clamp((e.clientX - rect.left) / rect.width, 0, 1),
				clamp((e.clientY - rect.top) / rect.height, 0, 1),
			);
		};
		// (Hạng): Phụ
		// (Liên Quan):
		// - Chính:
		//     + dragArea (đăng ký cho pointerdown)
		// - Phụ: không
		const down = (e: PointerEvent) => {
			// DL: pointerdown → capture → move
			// ① không phải nút trái ⇒ bỏ qua
			if (e.button !== 0) return;
			// ② chặn bôi đen chữ; focus ⇒ dùng tiếp được phím mũi tên
			e.preventDefault();
			node.focus({ preventScroll: true });
			// ③ capture ⇒ kéo ra ngoài vẫn nhận sự kiện
			node.setPointerCapture(e.pointerId);
			// ④ áp dụng ngay ⇒ bấm là chọn
			move(e);
		};
		// ① gắn listener
		node.addEventListener('pointerdown', down);
		node.addEventListener('pointermove', move);
		// ② trả hàm gỡ ⇒ Svelte gọi khi phần tử bị huỷ
		return () => {
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointermove', move);
		};
	};

	// (Mô tả) ~ Bàn phím: mũi tên đổi 1%, giữ Shift đổi 10%.
	// Trả về [dx, dy], hoặc undefined nếu không phải phím mũi tên.
	// preventDefault để trang không cuộn theo.
	//
	// (Hạng): Phụ
	// (Liên Quan):
	// - Chính: keySquare, keyHue
	// - Phụ: không
	const getArrow = (e: KeyboardEvent) => {
		// DL: phím → [dx, dy] | undefined
		// ① Shift ⇒ bước 10%, không thì 1%
		const step = e.shiftKey ? 0.1 : 0.01;
		const arrows: Record<string, [number, number]> = {
			ArrowLeft: [-step, 0],
			ArrowRight: [step, 0],
			ArrowUp: [0, -step],
			ArrowDown: [0, step],
		};
		// ② là mũi tên ⇒ chặn cuộn trang
		if (arrows[e.key]) e.preventDefault();
		return arrows[e.key];
	};

	// (Mô tả) ~ Trên màn hình y hướng xuống còn Value hướng lên, nên phải đảo dấu dy
	//
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + dragArea (cùng điều khiển ô vuông)
	//     + keyHue (cùng dùng getArrow)
	//     + commit (gián tiếp qua setSquare)
	// - Phụ:
	//     + getArrow, setSquare (nó gọi)
	const keySquare = (e: KeyboardEvent) => {
		// DL: phím mũi tên → s,v mới
		// ① phím → [dx, dy]
		const arrow = getArrow(e);
		// ② dx → s; −dy → v (vì y màn hình hướng xuống)
		if (arrow) setSquare(hsva[1] + arrow[0], hsva[2] - arrow[1]);
	};
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + dragArea (cùng điều khiển thanh hue)
	//     + keySquare (cùng dùng getArrow)
	//     + commit (gián tiếp qua setHue)
	// - Phụ:
	//     + getArrow, setHue (nó gọi)
	const keyHue = (e: KeyboardEvent) => {
		// DL: phím mũi tên → h mới
		// ① phím → [dx, dy]
		const arrow = getArrow(e);
		// ② dy → h; ← → có dy = 0 ⇒ màu không đổi
		if (arrow) setHue(hsva[0] + arrow[1]);
	};

	// ------ Ba slider kênh màu ------
	// (Mô tả) ~ Cấu hình được tính lại mỗi khi hsva, mode hoặc normalized đổi.
	//
	// Tên gọi: channels - Hàm tính channels
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + channels.set (được tạo bên trong)
	//     + commit (hsva đổi thì channels tính lại)
	// - Phụ:
	//     + hsvToRgb, getScale (nó gọi)
	const channels = $derived.by(() => {
		// DL: hsva, mode, normalized → 3 cấu hình slider
		// ① mode + hsva → 3 kênh đang hiện [0, 1]
		const isHsv = mode === 'hsv';
		const [h, s, v, a] = hsva;
		// current: 3 kênh đang hiện, thang [0, 1], chưa làm tròn
		const current = isHsv ? [h, s, v] : hsvToRgb(h, s, v);
		// ② mỗi kênh: tên, thang, đơn vị, bước Shift
		const names = isHsv ? ['Hue', 'Saturation', 'Value'] : ['Red', 'Green', 'Blue'];
		const scale = getScale(isHsv, normalized);
		const units = isHsv && !normalized ? ['°', '%', '%'] : [];
		// Bước nhảy khi giữ Shift
		const steps = normalized ? [0.1, 0.1, 0.1] : isHsv ? [15, 10, 10] : [15, 15, 15];

		// ③ ghép thành {shown, set} cho từng Slider
		return names.map((name, i) => {
			// Số đưa cho slider. Chế độ nguyên phải làm tròn sẵn, nếu không Slider
			// sẽ tự làm tròn rồi ghi ngược lại và làm đổi màu.
			const shown = normalized ? current[i] : Math.round(current[i] * scale[i]);
			return {
				name,
				max: scale[i],
				unit: units[i],
				step: steps[i],
				shown,
				// Tên gọi: channels.set - Setter của từng kênh
				// (Hạng): Chính
				// (Liên Quan):
				// - Chính:
				//     + channels (nơi tạo ra nó)
				//     + commit (nó gọi)
				// - Phụ:
				//     + rgbToHsv (nó gọi)
				set: (input: number) => {
					// DL: input (thang slider) → hsva mới → commit
					// ① số hiển thị không đổi ⇒ bỏ qua (tránh làm tròn màu)
					if (input === shown) return;
					// ② chỉ thay kênh này: input ÷ thang → [0, 1]
					const next = [...current] as [number, number, number];
					// Chỉ thay kênh đang chỉnh, hai kênh còn lại giữ nguyên độ chính xác
					next[i] = input / scale[i];
					// ③ đang RGB ⇒ đổi về HSV → commit
					commit(isHsv ? [...next, a] : [...rgbToHsv(...next, hsva), a]);
				},
			};
		});
	});

	// ------ Ô mã màu ------
	// (Mô tả) ~ Sự kiện change chỉ phát khi nhập xong (Enter hoặc rời ô), không phát theo từng phím.
	//
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + resolveCodeKeyDown (blur làm sự kiện change phát ra)
	//     + commit (nó gọi)
	// - Phụ:
	//     + parseString (nó gọi)
	const resolveCodeChange = (e: Event & { currentTarget: HTMLInputElement }) => {
		// DL: chữ trong ô → commit → mã chuẩn trong ô
		const input = e.currentTarget;
		// ① khác mã đang hiện ⇒ parse; hợp lệ ⇒ commit
		if (input.value !== codeText) {
			const parsed = parseString(input.value, normalized, hsva);
			if (parsed) commit(parsed);
		}
		// ② gán lại ⇒ chuẩn hoá, hoặc trả mã cũ nếu nhập sai
		input.value = codeText;
	};

	/// (Mô tả) ~ Nhấn Enter: rời ô để lưu. Escape: trả lại mã cũ rồi mới rời ô, nên không lưu gì
	///
	/// (Hạng): Chính
	/// (Liên Quan):
	/// - Chính: resolveCodeChange (kích hoạt qua blur)
	const resolveCodeKeyDown = (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
		// DL: phím Enter / Esc → blur
		// ① không phải Enter / Esc ⇒ bỏ qua
		if (e.key !== 'Enter' && e.key !== 'Escape') return;
		e.preventDefault();
		// ② Esc ⇒ trả mã cũ trước, nên không lưu gì
		if (e.key === 'Escape') e.currentTarget.value = codeText;
		// ③ blur ⇒ sự kiện change ⇒ resolveCodeChange
		e.currentTarget.blur();
	};

	/// ------ Hút màu trên màn hình ------
	/// (Mô tả) ~ EyeDropper API không phải trình duyệt nào cũng có. Kiểm tra trong $effect
	/// vì window không tồn tại khi render phía server (effect không chạy ở đó).
	let hasEyeDropper: boolean = $state(false);

	// (Mô tả) ~ Effect dò EyeDropper (hàm ẩn danh)
	// (Hạng): Chính
	// (Liên Quan):
	// - Chính:
	//     + pickFromScreen (quyết định có hiện nút gọi nó không)
	// - Phụ: không
	$effect(() => {
		// DL: window → hasEyeDropper → chọn nút hiển thị
		hasEyeDropper = 'EyeDropper' in window;
	});

	/// (Mô tả) ~ Dùng chung cho EyeDropper và input type="color".
	/// Chỉ lấy RGB, giữ nguyên alpha đang chọn. normalized = false vì đầu vào là hex.
	///
	/// (Hạng): Phụ
	/// (Liên Quan):
	/// - Chính: pickFromScreen
	/// - Phụ: không
	/// - Khác: input type="color" (oninput)
	const applyPicked = (hex: string) => {
		// DL: hex → RGB mới + alpha cũ → commit
		// ① hex → HSV (normalized = false vì hex luôn 0..255)
		const parsed = parseString(hex, false, hsva);
		// ② màu mới + alpha cũ → commit
		if (parsed) commit([parsed[0], parsed[1], parsed[2], hsva[3]]);
	};

	/// (Mô tả) ~ open() trả Promise; nó reject khi người dùng huỷ
	///
	/// (Hạng): Chính
	/// (Liên Quan):
	/// - Chính:
	///     + effectEyeDropper (quyết định nút hút màu có hiện không)
	///     + commit (gián tiếp qua applyPicked)
	/// - Phụ:
	///     + applyPicked (nó gọi)
	const pickFromScreen = async () => {
		// DL: điểm ảnh trên màn hình → hex → applyPicked
		try {
			// ① mở công cụ hút màu
			const EyeDropper = (window as any).EyeDropper;
			// ② chờ người dùng bấm → hex
			const { sRGBHex } = await new EyeDropper().open();
			// ③ hex → applyPicked
			applyPicked(sRGBHex);
			// Esc ⇒ open() reject ⇒ rơi vào catch ⇒ không làm gì
		} catch {
			// Người dùng nhấn Esc để huỷ
		}
	};
</script>

<!-- ================= PHẦN 3: Giao diện ================= -->
<div class={['picker', activeness]}>
	<!-- Header luôn hiện: label | ô màu | mã hex. Bấm để mở / thu gọn. -->
	<button type="button" class="picker-header" aria-expanded={open} onclick={() => (open = !open)}>
		<span class="picker-label">{label}</span>
		<!-- Lớp ngoài vẽ nền ca-rô, lớp trong tô màu (có alpha) đè lên -->
		<span class="picker-swatch"><span style:background={cssColor}></span></span>
		<span class="picker-hex">{all.hex}</span>
	</button>

	{#if open}
		<!-- inert: chặn cả chuột lẫn bàn phím cho toàn bộ bảng khi disabled -->
		<div class="picker-panel" inert={isDisabled}>
			<!-- Ô vuông (Saturation ngang, Value dọc) và thanh hue bên phải -->
			<div class="picker-area">
				<!-- Nền gồm 2 gradient chồng nhau: dưới là trắng -> màu hue (Saturation),
				     trên là đen -> trong suốt từ dưới lên (Value).
				     role và aria-* để trình đọc màn hình hiểu đây là một control. -->
				<div
					class="picker-square"
					role="slider"
					tabindex="0"
					aria-label="Saturation và Value"
					aria-valuenow={Math.round(hsva[1] * 100)}
					aria-valuetext={`Saturation ${Math.round(hsva[1] * 100)}%, Value ${Math.round(hsva[2] * 100)}%`}
					style:background={`linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsva[0] * 360} 100% 50%))`}
					{@attach dragArea((x, y) => setSquare(x, 1 - y))}
					onkeydown={keySquare}
				>
					<!-- Chấm chọn: left = s, top = 1 - v -->
					<span
						class="picker-dot"
						style:left={`${hsva[1] * 100}%`}
						style:top={`${(1 - hsva[2]) * 100}%`}
						style:background={solidHex}
					></span>
				</div>
				<!-- Thanh hue: trên cùng = 0 độ, dưới cùng = 360 độ (đều là đỏ) -->
				<div
					class="picker-hue"
					role="slider"
					tabindex="0"
					aria-label="Hue"
					aria-orientation="vertical"
					aria-valuemin={0}
					aria-valuemax={360}
					aria-valuenow={Math.round(hsva[0] * 360)}
					{@attach dragArea((_, y) => setHue(y))}
					onkeydown={keyHue}
				>
					<span class="picker-line" style:top={`${hsva[0] * 100}%`}></span>
				</div>
			</div>

			<!-- Ô nhập mã màu và nút lấy màu -->
			<div class="picker-row">
				<input
					class="picker-code"
					type="text"
					aria-label="Mã màu"
					spellcheck="false"
					autocomplete="off"
					value={codeText}
					onchange={resolveCodeChange}
					onkeydown={resolveCodeKeyDown}
				/>
				<!-- Có EyeDropper thì dùng nút hút màu -->
				{#if hasEyeDropper}
					<button type="button" class="picker-tool" aria-label="Lấy màu" onclick={pickFromScreen}>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
							<path d="m12 9-8 8v3h3l8-8M11 6l7 7M14 9l4-5a2 2 0 0 1 3 3l-5 4" />
						</svg>
					</button>
				{:else}
					<!-- Trình duyệt không có EyeDropper: dùng hộp chọn màu của hệ điều hành -->
					<input
						class="picker-tool"
						type="color"
						aria-label="Chọn màu"
						value={solidHex}
						oninput={(e) => applyPicked(e.currentTarget.value)}
					/>
				{/if}
			</div>

			<!-- Nút chuyển HSV / RGB. aria-pressed vừa cho trợ năng vừa để CSS tô nút đang chọn -->
			<div class="picker-modes">
				{#each ['hsv', 'rgb'] as const as item (item)}
					<button type="button" aria-pressed={mode === item} onclick={() => (mode = item)}>
						{item.toUpperCase()}
					</button>
				{/each}
			</div>

			<!-- Ba slider kênh màu, key theo tên: đổi HSV <-> RGB thì tạo slider mới.
			     bind dạng hàm (get, set) vì giá trị được suy ra từ hsva. Phải viết hàm mũi tên
			     để luôn đọc channel mới nhất; truyền thẳng hàm cũ thì slider không cập nhật.
			     --slider-length ghi đè biến CSS trong Slider để slider rộng bằng bảng màu. -->
			<div class="picker-channels">
				{#each channels as channel (channel.name)}
					<Slider
						label={channel.name}
						min={0}
						max={channel.max}
						numberType={normalized ? 'float' : 'integer'}
						unit={channel.unit}
						shiftStep={channel.step}
						{activeness}
						bind:value={() => channel.shown, (input) => channel.set(input)}
						style="--slider-length: var(--picker-width)"
					/>
				{/each}
			</div>

			<!-- Alpha tách riêng, luôn 0-1, hiện ở cả hai chế độ -->
			<Slider
				label="Alpha"
				min={0}
				max={1}
				shiftStep={0.1}
				{activeness}
				bind:value={() => round3(hsva[3]), (a) => commit([hsva[0], hsva[1], hsva[2], a])}
				style="--slider-length: var(--picker-width)"
			/>
		</div>
	{/if}
</div>

<style>
	/* PHẦN 4: Style.
	   Màu giao diện chỉ dùng blue-600, white, zinc-200, zinc-700 (giống Slider).
	   Màu #f00, #000... trong dải hue / ô vuông là dữ liệu màu, không phải màu brand.
	   @reference cho phép dùng @apply mà không nhúng lại CSS của Tailwind. */
	@reference "tailwindcss";

	/* Biến dùng chung: đổi --picker-width là đổi bề rộng cả component */
	.picker {
		--picker-width: 16rem;
		--picker-radius: 0.3rem;

		@apply flex w-fit flex-col gap-2 text-sm text-zinc-700;
	}

	/* Reset kiểu mặc định của trình duyệt, không phụ thuộc Tailwind preflight */
	.picker button,
	.picker input {
		@apply m-0 box-border border-0 bg-zinc-200 p-0;
		border-radius: var(--picker-radius);
		font: inherit;
		color: inherit;
	}

	.picker button {
		@apply cursor-pointer;
	}

	/* Viền focus khi điều hướng bằng bàn phím */
	.picker :is(button, input, .picker-square, .picker-hue):focus-visible {
		@apply outline-2 outline-offset-1 outline-blue-600;
	}

	/* Header 3 cột: hai cột 1fr bằng nhau nên ô màu luôn nằm chính giữa */
	.picker .picker-header {
		@apply grid h-6 items-center gap-2 px-2.5;
		grid-template-columns: 1fr auto 1fr;
		width: var(--picker-width);
	}

	/* Label dài thì cắt bằng dấu ... */
	.picker-label {
		@apply truncate text-left;
	}

	/* tabular-nums: chữ số rộng bằng nhau, mã không bị rung khi đổi */
	.picker-hex {
		@apply justify-self-end tabular-nums;
	}

	/* Nền ca-rô để thấy độ trong suốt */
	.picker-swatch {
		@apply block h-4 w-12 overflow-hidden rounded-sm bg-zinc-200 outline-1 outline-white;
		background-image: conic-gradient(white 25%, transparent 0 50%, white 0 75%, transparent 0);
		background-size: 0.5rem 0.5rem;
	}

	.picker-swatch > span {
		@apply block h-full w-full;
	}

	.picker-panel {
		@apply flex flex-col gap-2;
		width: var(--picker-width);
	}

	.picker-area {
		@apply flex gap-2;
	}

	/* touch-none: kéo trên điện thoại không làm cuộn trang */
	.picker-square {
		@apply relative aspect-square flex-1 cursor-crosshair touch-none;
		border-radius: var(--picker-radius);
	}

	.picker-hue {
		@apply relative w-6 cursor-ns-resize touch-none;
		border-radius: var(--picker-radius);
		background: linear-gradient(to bottom, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
	}

	/* Con trỏ chọn: viền trắng + viền tối để thấy được trên mọi màu nền.
	   pointer-events-none để nó không chặn thao tác kéo. */
	.picker-dot,
	.picker-line {
		@apply pointer-events-none absolute box-border border-2 border-solid border-white outline-1 outline-zinc-700;
	}

	/* translate -50% để tâm chấm nằm đúng toạ độ */
	.picker-dot {
		@apply h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full;
	}

	.picker-line {
		@apply left-0 h-1.5 w-full -translate-y-1/2 rounded-full;
	}

	.picker-row {
		@apply flex gap-2;
	}

	/* min-w-0 cho phép ô co lại, nhường chỗ cho nút lấy màu */
	.picker .picker-code {
		@apply h-6 min-w-0 flex-1 px-2.5 tabular-nums;
	}

	.picker-code::selection {
		@apply bg-blue-600 text-white;
	}

	.picker .picker-tool {
		@apply flex h-6 w-8 shrink-0 cursor-pointer items-center justify-center;
	}

	.picker-tool svg {
		@apply h-4 w-4;
	}

	/* Nhóm nút HSV / RGB: nút đang chọn nền blue-600 chữ trắng */
	.picker-modes {
		@apply flex rounded-[0.3rem] bg-zinc-200;
	}

	.picker .picker-modes button {
		@apply h-6 flex-1;
	}

	.picker .picker-modes button[aria-pressed='true'] {
		@apply bg-blue-600 text-white;
	}

	/* Ba slider xếp sát nhau thành một nhóm, giống Blender */
	.picker-channels {
		@apply flex flex-col gap-1;
	}

	/* Disabled: slider tự xử lý, các phần còn lại dùng cùng kiểu (grayscale, contrast-80).
	   Ô xem trước ở header giữ màu thật. */
	.disabled .picker-panel {
		@apply cursor-not-allowed;
	}

	.disabled :is(.picker-area, .picker-row, .picker-modes) {
		@apply contrast-80 grayscale;
	}

	.picker.disabled .picker-modes button[aria-pressed='true'] {
		@apply bg-zinc-700;
	}
</style>
