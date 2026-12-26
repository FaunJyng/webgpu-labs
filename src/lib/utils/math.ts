export const clamp = (value: number, min: number, max: number) => {
	return Math.min(Math.max(value, min), max);
};

export const interpolate = (value: number, from: [number, number], to: [number, number]) => {
	if (value < from[0]) return to[0];
	if (value > from[1]) return to[1];

	const fromRange: number = from[1] - from[0];
	const toRange: number = to[1] - to[0];

	const fromValue: number = value - from[0];
	const toValue: number = (fromValue * toRange) / fromRange;
	return toValue;
};

/** (Mô tả) ~ Đếm số chữu số phần thập phân */
export const countDecimals = (n: number) => {
	if (Number.isInteger(n)) return 0;
	// 10   -> trả về 0.
	// 10.3 -> tiếp tục.

	// INPUT:
	//    - n: giá trị cần đếm độ chính xác số thập phân
	const [base, exp] = n.toString().split('e');
	// 1.23e-4
	//     .toString() -> "0.000123"
	//     .split('e') -> [base = "0.000123", exp = undefined]
	//
	// 1.23e-7
	//     .toString() -> "1.23e-7"
	//     .split('e') -> [base = "1.23", exp = "-7"]
	//
	// OUTPUT:
	//    - base: phần cơ số
	//    - exp : phần mũ | undefined

	// INPUT:
	//    - base: phần cơ số
	const decimals = (base.split('.')[1] ?? '').length;
	// "0.000123"
	//     .split('.') -> ["0", "000123"]
	//     [1]         -> "000123"
	//     .length     -> 6
	//
	// "1.23"
	//     .split('.') -> ["1", "23"]
	//     [1]         -> "23"
	//     .length     -> 2
	//
	// "10"
	//     .split('.') -> ["10"]
	//     [1]         -> undefined
	//     ?? ''       -> ""
	//     .length     -> 0
	//
	// OUTPUT:
	//    - decimals: số lượng chữ số phần thập của phần cơ số

	// INPUT:
	//    - decimals: số lượng chữ số phần thập của phần cơ số
	//    - exp: phần mũ | undefined
	return Math.max(0, decimals - (exp ? Number(exp) : 0));
	// exp = undefined -> Math.max(0, decimals - 0)
	// exp = "-7"      -> Math.max(0, 2 - (-7))       -> 9
	// exp = "+2"      -> Math.max(0, 2 - 2)          -> 0

	// Math.max(0, ...) đảm bảo kết quả không âm.
};

/// ------------ Góc ------------------

const DEG_PER_RAD = 180 / Math.PI;
const RAD_PER_DEG = Math.PI / 180;

export const PI = Math.PI;

/** (Mô tả) ~ Đổi từ radian sang độ */
export function rad2deg(radians: number): number {
	return radians * DEG_PER_RAD;
}

/** (Mô tả) ~ Đổi độ sang radian */
export function deg2rad(degrees: number): number {
	return degrees * RAD_PER_DEG;
}

/// -------------------------------------
