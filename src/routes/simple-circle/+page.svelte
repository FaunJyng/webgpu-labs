<script lang="ts">
	import View from '$lib/common/View.svelte';
	import Slider from '$lib/components/DataEntry/Slider.svelte';
	import FloatSection from '$lib/components/FloatPanel/FloatSection.svelte';
	import { clamp } from '$lib/utils/math';
	import { onMount } from 'svelte';
	import { mat4 } from 'wgpu-matrix';

	// ╭────────╮
	// │ STATES │
	// ╰────────╯
	const MIN_POINTS = 3;
	const MAX_POINTS = 32;

	let canvas = $state.raw<HTMLCanvasElement>();
	let device: GPUDevice | null = null;
	let disposed = false;
	let frame = 0;
	let points = $state(12);
	let radius = $state(0.5);

	// ╭──────────╮
	// │ GEOMETRY │
	// ╰──────────╯
	const createVertices = (n: number) => {
		const v: number[] = [];
		// Các điểm trên viền, ngược chiều kim đồng hồ: x, y, z, r, g, b
		for (let i = 0; i < n; i++) {
			const a = (i / n) * Math.PI * 2;
			v.push(Math.cos(a), Math.sin(a), 0, 1, 1, 0.3);
		}
		return new Float32Array(v);
	};

	const createIndices = (n: number) => {
		// writeBuffer yêu cầu số byte ghi vào phải chia hết cho 4.
		const out = new Uint16Array(n + (n % 2)); // số phần tử chẵn → chia hết 4 byte
		// Thứ tự zigzag cho triangle-strip: 0, 1, n-1, 2, n-2, ...
		for (let k = 1; k < n; k++) out[k] = k % 2 ? (k + 1) / 2 : n - k / 2;
		return out;
	};

	// ╭────────╮
	// │ SHADER │
	// ╰────────╯
	const shaderCode = /* wgsl */ `
		@group(0) @binding(0) var<uniform> mvp: mat4x4f;

		struct VertexInput {
			@location(0) position: vec3f,
			@location(1) color: vec3f,
		}

		struct VertexOutput {
			@builtin(position) position: vec4f,
			@location(0) @interpolate(flat) color: vec3f,
		}

		@vertex
		fn vs(input: VertexInput) -> VertexOutput {
			var out: VertexOutput;
			out.position = mvp * vec4f(input.position, 1.0);
			out.color = input.color;
			return out;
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

		// ╭─────────╮
		// │ BUFFERS │
		// ╰─────────╯
		// Cấp sẵn cho số điểm lớn nhất, chỉ ghi lại nội dung khi slider đổi
		const vertexBuffer = device.createBuffer({
			label: 'Circle Vertex Buffer',
			size: MAX_POINTS * 6 * 4,
			usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
		});
		const indexBuffer = device.createBuffer({
			label: 'Circle Index Buffer',
			size: MAX_POINTS * 2,
			usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
		});
		const uniformBuffer = device.createBuffer({
			label: 'MVP Uniform Buffer',
			size: 16 * 4,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
		});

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
						arrayStride: 6 * 4,
						stepMode: 'vertex',
						attributes: [
							{ shaderLocation: 0, offset: 0, format: 'float32x3' }, // position
							{ shaderLocation: 1, offset: 3 * 4, format: 'float32x3' }, // color
						],
					},
				],
			},
			fragment: { module, entryPoint: 'fs', targets: [{ format }] },
			primitive: {
				topology: 'triangle-strip',
				stripIndexFormat: 'uint16',
				/* Bắt buộc có stripIndexFormat khi dùng triangle-strip hoặc line-strip và dùng drawIndexed */
			},
		});

		// ╭────────────╮
		// │ BIND GROUP │
		// ╰────────────╯
		const bindGroup = device.createBindGroup({
			layout: pipeline.getBindGroupLayout(0),
			entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
		});

		// ╭─────────────╮
		// │ RENDER LOOP │
		// ╰─────────────╯
		const model = mat4.identity(); // Local → World
		const view = mat4.identity(); // World → Camera
		const projection = mat4.identity(); // Camera → Clip
		const mvp = mat4.identity();
		let currentPoints = -1;

		const render = () => {
			// Resize
			const max = device.limits.maxTextureDimension2D;
			const width = clamp(Math.round(target.clientWidth * devicePixelRatio), 1, max);
			const height = clamp(Math.round(target.clientHeight * devicePixelRatio), 1, max);
			if (target.width !== width || target.height !== height) {
				target.width = width;
				target.height = height;
			}

			// Cập nhật hình khi số điểm đổi
			if (currentPoints !== points) {
				currentPoints = points;
				device.queue.writeBuffer(vertexBuffer, 0, createVertices(points));
				device.queue.writeBuffer(indexBuffer, 0, createIndices(points));
			}

			// Cập nhật ma trận
			const aspect = width / height;
			mat4.scaling([radius, radius, 1], model);
			mat4.ortho(-aspect, aspect, -1, 1, -1, 1, projection);
			mat4.multiply(projection, view, mvp);
			mat4.multiply(mvp, model, mvp);
			device.queue.writeBuffer(uniformBuffer, 0, mvp);

			// Ghi lệnh
			const encoder = device.createCommandEncoder();
			const pass = encoder.beginRenderPass({
				colorAttachments: [
					{
						view: context.getCurrentTexture().createView(),
						clearValue: [0.2, 0.4, 0.9, 1],
						loadOp: 'clear',
						storeOp: 'store',
					},
				],
			});
			pass.setPipeline(pipeline);
			pass.setBindGroup(0, bindGroup);
			pass.setVertexBuffer(0, vertexBuffer);
			pass.setIndexBuffer(indexBuffer, 'uint16');
			pass.drawIndexed(currentPoints);
			pass.end();
			device.queue.submit([encoder.finish()]);

			frame = requestAnimationFrame(render);
		};

		render();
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
<View bind:canvas>
	{#snippet controls()}
		<FloatSection title="Circle">
			<Slider
				label="Points"
				numberType="integer"
				min={MIN_POINTS}
				max={MAX_POINTS}
				bind:value={points}
			/>
			<Slider label="Radius" min={0.05} max={1} shiftStep={0.01} bind:value={radius} />
		</FloatSection>
	{/snippet}
</View>
