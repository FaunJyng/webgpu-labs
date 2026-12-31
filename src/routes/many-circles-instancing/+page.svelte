<script lang="ts">
	import View from '$lib/common/View.svelte';
	import { clamp } from '$lib/utils/math';
	import { onMount } from 'svelte';
	import { mat4 } from 'wgpu-matrix';

	// ╭────────╮
	// │ STATES │
	// ╰────────╯
	let canvas = $state.raw<HTMLCanvasElement>();
	let device: GPUDevice | null = null;
	let disposed = false;
	let frame = 0;

	const CIRCLES = 41 * 33;
	const CIRCLE_POINTS = 16;
	const COLS = 41;
	const ROWS = Math.ceil(CIRCLES / COLS);
	const SPACING_X = 1.1;
	const SPACING_Y = 1;
	const RADIUS = 0.4;

	const YELLOW = [1.0, 1.0, 0.0];
	const FLUSH_ORANGE = [1, 0.12, 0.22];

	// ╭─────────╮
	// │ CLASSES │
	// ╰─────────╯
	class Circle {
		// Hình mẫu bán kính 1, chỉ có x, y
		static createVertices(n: number) {
			const v: number[] = [];
			for (let i = 0; i < n; i++) {
				const a = (i / n) * Math.PI * 2;
				v.push(Math.cos(a), Math.sin(a));
			}
			return new Float32Array(v);
		}

		// Zigzag cho triangle-strip
		static createIndices(n: number) {
			const out = new Uint16Array(n + (n % 2));
			for (let k = 1; k < n; k++) out[k] = k % 2 ? (k + 1) / 2 : n - k / 2;
			return out;
		}

		position = [0, 0];
		color = [0, 0, 0];
		radius = RADIUS;
	}

	class Camera {
		view = mat4.identity();
		projection = mat4.identity();
		vp = mat4.identity();
	}

	// ╭────────╮
	// │ SHADER │
	// ╰────────╯
	const shaderCode = /* wgsl */ `
		struct SceneUniforms {
			viewProj: mat4x4f,
			time: f32,
		}
		@group(0) @binding(0) var<uniform> scene: SceneUniforms;

		struct VertexOutput {
			@builtin(position) position: vec4f,
			@location(0) color: vec3f,
		}

		@vertex
		fn vs(
			@location(0) position: vec2f, // slot 0: theo đỉnh
			@location(1) offset: vec2f,   // slot 1: theo hình
			@location(2) radius: f32,
			@location(3) color: vec3f
		) -> VertexOutput {
			// Sóng từ trái sang phải, scale trong khoảng [0.3, 1.0]
			let dist = length(offset); // khoảng cách từ hình tròn tới tâm (0, 0)
			let scale = 0.55 /* mức giữa */
				+ 0.45 /* biên độ */
				* sin(
					scene.time * 3.0 /* tốc độ */
					- dist * 0.678 /* độ lệch pha theo khoảng cách */
				);
			let world = position * radius * scale + offset;
			return VertexOutput(scene.viewProj * vec4f(world, 0.0, 1.0), color);
		}

		@fragment
		fn fs(input: VertexOutput) -> @location(0) vec4f {
			return vec4f(input.color, 1.0);
		}
	`;

	// ╭───────────────────╮
	// │ INITIALIZE DEVICE │
	// ╰───────────────────╯
	const init = async () => {
		if (!navigator.gpu) {
			console.error("User agent doesn't support WebGPU.");
			return;
		}

		const adapter = await navigator.gpu.requestAdapter();
		if (!adapter) {
			console.error('No WebGPU adapters found.');
			return;
		}

		const d = await adapter.requestDevice();
		if (disposed) {
			d.destroy();
			return;
		}

		device = d;
		d.lost.then((info) => onLost(d, info));
		start(d);
	};

	const onLost = (lost: GPUDevice, info: GPUDeviceLostInfo) => {
		console.error(`WebGPU device was lost: ${info.message}`);
		if (device !== lost) return;
		cancelAnimationFrame(frame);
		device = null;
		if (!disposed && info.reason !== 'destroyed') init();
	};

	const start = (device: GPUDevice) => {
		// ╭────────╮
		// │ CANVAS │
		// ╰────────╯
		const target = canvas;
		const context = target?.getContext('webgpu');
		if (!target || !context) {
			console.error('Failed to get WebGPU canvas context.');
			return;
		}
		const format = navigator.gpu.getPreferredCanvasFormat();
		context.configure({ device, format });

		// ╭──────╮
		// │ DATA │
		// ╰──────╯
		const camera = new Camera();

		const circles = Array.from({ length: CIRCLES }, (_, i) => {
			const circle = new Circle();

			const ci = i % COLS;
			const ri = Math.floor(i / COLS);
			circle.position = [
				/* x = */ (ci - (COLS - 1) / 2) * SPACING_X,
				/* y = */ (ri - (ROWS - 1) / 2) * SPACING_Y,
			];

			const t = ci / (COLS - 1); // 0 → 1 từ trái sang phải
			circle.color = FLUSH_ORANGE.map((from, k) => from + (YELLOW[k] - from) * t);

			return circle;
		});

		// Mỗi hình 6 số: x, y, radius, r, g, b
		const instances = new Float32Array(
			circles.flatMap((c) => [...c.position, c.radius, ...c.color]),
		);

		// ╭─────────╮
		// │ BUFFERS │
		// ╰─────────╯
		const createBuffer = (data: Float32Array | Uint16Array, usage: GPUBufferUsageFlags) => {
			const buffer = device.createBuffer({
				size: data.byteLength,
				usage: usage | GPUBufferUsage.COPY_DST,
			});
			device.queue.writeBuffer(buffer, 0, data);
			return buffer;
		};

		const vertexBuffer = createBuffer(Circle.createVertices(CIRCLE_POINTS), GPUBufferUsage.VERTEX);
		const indexBuffer = createBuffer(Circle.createIndices(CIRCLE_POINTS), GPUBufferUsage.INDEX);
		const instanceBuffer = createBuffer(instances, GPUBufferUsage.VERTEX);
		const sceneUniformBuffer = device.createBuffer({
			size: 80, // 64 (ma trận) + 4 (time) + 12 đệm
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
		});
		/*	╭────────────────┬────────────────┬───────────────╮
			│     Kiểu       │  Kích thước    │    Căn lề     │
			├────────────────┴────────────────┴───────────────┤
			│	f32, u32, i32         4                 4     │
			├─────────────────────────────────────────────────┤
			│	vec2f                 8                 8     │
			├─────────────────────────────────────────────────┤
			│	vec3f                12                16     │
			├─────────────────────────────────────────────────┤
			│	vec4f                16                16     │
			├─────────────────────────────────────────────────┤
			│	mat4x4f              64                16     │
			╰─────────────────────────────────────────────────╯
			WGSL có quy tắc: kích thước struct được làm tròn lên bội số của căn lề lớn nhất bên trong nó. 
			Ở đây lớn nhất là mat4x4f -> căn lề 16. 
			Có 64 + 4 = 68 -> Bội số gần nhất tiếp theo của 16 gần với 68 nhất là 80
			╭─────────────────────────────────────────────────────╮
			│ byte 0                    64     68              80 │
			│ [      viewProj      ][time][     12 byte đệm     ] │
			╰─────────────────────────────────────────────────────╯
		*/

		// ╭──────────╮
		// │ PIPELINE │
		// ╰──────────╯
		const module = device.createShaderModule({ code: shaderCode });
		const pipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: {
				module,
				entryPoint: 'vs',
				buffers: [
					{
						// slot 0: hình dạng
						arrayStride: 2 * 4,
						stepMode: 'vertex',
						attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }],
					},
					{
						// slot 1: mỗi hình một bộ
						arrayStride: 6 * 4,
						stepMode: 'instance',
						attributes: [
							{ shaderLocation: 1, offset: 0, format: 'float32x2' }, // offset
							{ shaderLocation: 2, offset: 2 * 4, format: 'float32' }, // radius
							{ shaderLocation: 3, offset: 3 * 4, format: 'float32x3' }, // color
						],
					},
				],
			},
			fragment: { module, entryPoint: 'fs', targets: [{ format }] },
			primitive: { topology: 'triangle-strip', stripIndexFormat: 'uint16' },
		});

		const sceneBindGroup = device.createBindGroup({
			layout: pipeline.getBindGroupLayout(0),
			entries: [{ binding: 0, resource: { buffer: sceneUniformBuffer } }],
		});

		// ╭─────────────╮
		// │ RENDER LOOP │
		// ╰─────────────╯
		// Nửa kích thước của cả lưới, chừa thêm chút lề
		const halfW = ((COLS - 1) / 2) * SPACING_X + RADIUS + 0.3;
		const halfH = ((ROWS - 1) / 2) * SPACING_Y + RADIUS + 0.3;
		const timeData = new Float32Array(1);

		const render = (time: number) => {
			// Resize
			const max = device.limits.maxTextureDimension2D;
			const width = clamp(Math.round(target.clientWidth * devicePixelRatio), 1, max);
			const height = clamp(Math.round(target.clientHeight * devicePixelRatio), 1, max);
			if (target.width !== width || target.height !== height) {
				target.width = width;
				target.height = height;
			}

			// Vừa khít cả lưới, không méo
			const aspect = width / height;
			const h = Math.max(halfH, halfW / aspect);
			mat4.ortho(-h * aspect, h * aspect, -h, h, -1, 1, camera.projection);
			mat4.multiply(camera.projection, camera.view, camera.vp);
			device.queue.writeBuffer(sceneUniformBuffer, 0, camera.vp);

			timeData[0] /* giây */ = time / 1000;
			device.queue.writeBuffer(sceneUniformBuffer, 64, timeData);

			const encoder = device.createCommandEncoder();
			const pass = encoder.beginRenderPass({
				colorAttachments: [
					{
						view: context.getCurrentTexture().createView(),
						clearValue: [0.08, 0.1, 0.18, 1],
						loadOp: 'clear',
						storeOp: 'store',
					},
				],
			});
			pass.setPipeline(pipeline);
			pass.setBindGroup(0, sceneBindGroup);
			pass.setVertexBuffer(0, vertexBuffer); // slot 0
			pass.setVertexBuffer(1, instanceBuffer); // slot 1
			pass.setIndexBuffer(indexBuffer, 'uint16');
			pass.drawIndexed(CIRCLE_POINTS, CIRCLES);
			pass.end();
			device.queue.submit([encoder.finish()]);

			frame = requestAnimationFrame(render);
		};

		frame = requestAnimationFrame(render);
	};

	// ╭──────────╮
	// │ LIFETIME │
	// ╰──────────╯
	const dispose = () => {
		disposed = true;
		cancelAnimationFrame(frame);
		device?.destroy();
		device = null;
	};

	onMount(() => {
		init();
		return dispose;
	});
</script>

<!--
╭────╮
│ UI │
╰────╯
-->
<View bind:canvas></View>
