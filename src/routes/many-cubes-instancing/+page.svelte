<script lang="ts">
	/** Ý TƯỞNG: Ý tưởng là gom 100 ma trận vào một storage buffer,
	 * rồi để shader tự lấy ma trận theo số thứ tự khối. */
	import View from '$lib/common/View.svelte';
	import Slider from '$lib/components/DataEntry/Slider.svelte';
	import FloatSection from '$lib/components/FloatPanel/FloatSection.svelte';
	import { clamp } from '$lib/utils/math';
	import { onMount } from 'svelte';
	import { mat4, utils } from 'wgpu-matrix';

	//
	// ╭───────╮
	// │ STATE │
	// ╰───────╯
	let canvas = $state.raw<HTMLCanvasElement>();
	let device: GPUDevice | null = null;
	let disposed: boolean = false;
	let frame: number = 0;
	let scaleFactor: number = $state(0.25);

	// ╭──────────────╮
	// │ LỚP TIỆN ÍCH │
	// ╰──────────────╯
	class Cube {
		// prettier-ignore
		static vertices = new Float32Array([
			// x,    y,    z,    r, g, b
			// Mặt trước (z = +0.5)
			-1, -1,  1,    1, 0, 0, // 0
			 1, -1,  1,    0, 1, 0, // 1
			 1,  1,  1,    0, 0, 1, // 2
			-1,  1,  1,    1, 1, 0, // 3
			// Mặt sau (z = -1)
			-1, -1, -1,    1, 0, 1, // 4
			 1, -1, -1,    0, 1, 1, // 5
			 1,  1, -1,    1, 1, 1, // 6
			-1,  1, -1,    0, 0, 0, // 7
		]);

		// prettier-ignore
		static indices = new Uint16Array([
			0, 1, 2,  2, 3, 0, // trước
			1, 5, 6,  6, 2, 1, // phải
			5, 4, 7,  7, 6, 5, // sau
			4, 0, 3,  3, 7, 4, // trái
			3, 2, 6,  6, 7, 3, // trên
			4, 5, 1,  1, 0, 4, // dưới
		]);
	}

	class Camera {
		projection = mat4.identity();
	}

	// ╭────────╮
	// │ SHADER │
	// ╰────────╯
	const shaderCode: string = /* wgsl */ `
		@group(0) @binding(0) var<storage, read> mvps: array<mat4x4f>;

		struct VertexOutput {
			@builtin(position) position: vec4f,
			@location(0) @interpolate(linear) color: vec3f,
		};
		
		@vertex
		fn vs(
			@builtin(instance_index) i: u32,
			@location(0) position: vec3f,
			@location(1) color: vec3f
		) -> VertexOutput {
			return VertexOutput(mvps[i] * vec4f(position, 1.0), color);
		}

		@fragment
		fn fs(
			input: VertexOutput
		) -> @location(0) vec4f {
			return vec4f(input.color, 1.0);
		}
	`;

	// ╭─────────────────╮
	// │ KHỞI TẠO DEVICE │
	// ╰─────────────────╯
	const init = async () => {
		let gpu: GPU | null = navigator.gpu;
		if (!gpu) {
			console.error("User agent doesn't support WebGPU.");
			return;
		}

		const adapter: GPUAdapter | null = await gpu.requestAdapter();
		if (!adapter) {
			console.error('No WebGPU adapters found.');
			return;
		}

		const d: GPUDevice = await adapter.requestDevice();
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
		// │ CAMERA  │
		// ╰─────────╯
		let camera = new Camera();

		// ╭─────────╮
		// │ BUFFERS │
		// ╰─────────╯
		/* Vertex buffer chỉ mô tả hình dạng, mà hai khối có hình dạng và màu giống hệt nhau. 
		   Cái khác nhau là vị trí và góc xoay, và thứ đó nằm trong ma trận. */
		const vertexBuffer = device.createBuffer({
			size: Cube.vertices.byteLength,
			usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
		});
		device.queue.writeBuffer(vertexBuffer, 0, Cube.vertices);

		const indexBuffer = device.createBuffer({
			size: Cube.indices.byteLength,
			usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
		});
		device.queue.writeBuffer(indexBuffer, 0, Cube.indices);

		// ╭──────────╮
		// │ PIPELINE │
		// ╰──────────╯
		const module = device.createShaderModule({ code: shaderCode });
		const pipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: {
				module,
				// vị trí trong mảng = số slot
				buffers: [
					// Slot là tham số đầu trong setVertexBuffer().
					{
						// slot 0
						stepMode: 'vertex',
						/* Step mode = 'vertex'   <-> Dịch/Đọc dữ liệu theo từng vertex
						   Step mode = 'instance' <-> Dịch/Đọc theo từng instance
						   Cho `draw(3,3)` <-> Đọc từng đủ 3 vertex xong thì quay sang đọc instance tiếp theo, đủ 3 instance thì dừng
						   Hiểu đơn giản là:
								stepMode = 'vertex'   -> Áp stride mỗi vertex (từ 0 -> 2), dữ liệu vòng lại khi sang instance mới
								stepMode = 'instance' -> Áp stride mỗi instance (từ 0 -> 2), dừng khi dịch đủ 3 instance cùng 3 vertex của instance thứ 3
						*/
						arrayStride: 6 * 4,
						attributes: [
							{
								shaderLocation: 0, // Ứng với @location(0) của Vertex shader
								offset: 0,
								format: 'float32x3',
							},
							{
								shaderLocation: 1, // Ứng với @location(1) của Vertex shader
								offset: 3 * 4,
								format: 'float32x3',
							},
						],
					},
				],
			},
			// ╭──────────────────────────────────────────────────────────────────╮
			// │ Số slot có hạn: mặc định tối đa 8 vertex buffer và 16 attribute. │
			// ╰──────────────────────────────────────────────────────────────────╯
			// ╭──────────────────────────────────────────────────────────────────────────────────────────────╮
			// │ Con số đó nghe ít vì nó không phải số vật thể hay số đỉnh.                                   │
			// │ Nó là số buffer và attribute cho một lệnh vẽ, và giữa các lệnh vẽ được đổi buffer thoải mái. │
			// ╰──────────────────────────────────────────────────────────────────────────────────────────────╯
			// Ví dụ
			// ╭────────────────────────────────────────────────────────────╮
			// │ for (const mesh of meshes) {                               │
			// │     // hàng trăm loại hình cũng được                       │
			// │     pass.setVertexBuffer(0, mesh.vertexBuffer);            │
			// │     pass.setVertexBuffer(1, mesh.instanceBuffer);          │
			// │     pass.setIndexBuffer(mesh.indexBuffer, 'uint32');       │
			// │     pass.drawIndexed(mesh.indexCount, mesh.instanceCount); │
			// │ }                                                          │
			// ╰────────────────────────────────────────────────────────────╯
			fragment: { module, targets: [{ format }] },
			primitive: { cullMode: 'back' },
			depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
		});

		// ╭────────────╮
		// │ BIND GROUP │
		// ╰────────────╯
		const COUNT = 22 * 27;
		const COLS = 27;
		const ROWS = Math.ceil(COUNT / COLS);

		const matrices = new Float32Array(COUNT * 16);
		// Có thể dùng Uniform buffer ở đây do kích thước nhỏ hơn 64KB
		const storageBuffer = device.createBuffer({
			size: matrices.byteLength,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
		});
		const bindGroup = device.createBindGroup({
			layout: pipeline.getBindGroupLayout(0), // ứng với @group(0)
			entries: [
				{
					binding: 0, // ứng với @binding(0)
					resource: { buffer: storageBuffer },
				},
			],
		});

		// Chuẩn bị dữ liệu
		const objects = Array.from({ length: COUNT }, (_, i) => ({
			x: ((i % COLS) - (COLS - 1) / 2) * 1,
			y: (Math.floor(i / COLS) - (ROWS - 1) / 2) * 1,
			speed: 0.3 + Math.random(),
			matrix: matrices.subarray(i * 16, (i + 1) * 16), // [i * 16, (i + 1) * 16)
		}));
		const model = mat4.identity();

		// ╭─────────────╮
		// │ VÒNG LẶP VẼ │
		// ╰─────────────╯
		let depthTexture: GPUTexture | undefined;
		const render = (time: number) => {
			// Resize
			const max = device.limits.maxTextureDimension2D;
			const width = clamp(Math.round(target.clientWidth * devicePixelRatio), 1, max);
			const height = clamp(Math.round(target.clientHeight * devicePixelRatio), 1, max);
			if (!depthTexture || depthTexture.width !== width || depthTexture.height !== height) {
				target.width = width;
				target.height = height;
				depthTexture?.destroy();
				depthTexture = device.createTexture({
					size: [width, height],
					format: 'depth24plus',
					usage: GPUTextureUsage.RENDER_ATTACHMENT,
				});
			}

			// Cài đặt camera
			mat4.perspective(
				utils.degToRad(60), // fov
				width / height, // aspect
				0.1, // near
				100, // far
				camera.projection,
			);

			// Cập nhật ma trận mv của từng khối trong matrices, thông qua vùng nhìn matrix của nó
			for (const { x, y, speed, matrix } of objects) {
				const angle /*(rad)*/ = (time / 1000) /*(secs)*/ * speed; /*(rad/sec)*/
				mat4.translation([x, y, -20], model);
				mat4.rotateX(model, angle, model);
				mat4.rotateY(model, angle, model);
				mat4.uniformScale(model, scaleFactor, model);
				mat4.multiply(camera.projection, model, matrix); // ghi thẳng vào matrices
			}
			device.queue.writeBuffer(storageBuffer, 0, matrices); // MỘT LẦN GHI DUY NHẤT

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
				depthStencilAttachment: {
					view: depthTexture.createView(),
					depthClearValue: 1,
					depthLoadOp: 'clear',
					depthStoreOp: 'store',
				},
			});
			pass.setPipeline(pipeline);
			pass.setVertexBuffer(0, vertexBuffer);
			pass.setIndexBuffer(indexBuffer, 'uint16');
			pass.setBindGroup(0, bindGroup);
			pass.drawIndexed(Cube.indices.length, COUNT); // Vẽ 36 index, 100 bản sao
			/* Lệnh này bảo GPU vẽ 36 index, lặp lại COUNT lần. Ở mỗi lần lặp, GPU tự điền số thứ tự vào chỗ đánh dấu @builtin(instance_index):
				╭─────────────────────────────╮
				│ bản sao 0:  36 index, i = 0 │
				│ bản sao 1:  36 index, i = 1 │
				│ ...                         │
				╰─────────────────────────────╯
				mvps[i] dựa vào kiểu dữ liệu
				╭─ wgsl ───────────────────────────────────╮
				│ var<storage, read> mvps: array<mat4x4f>; │
				╰──────────────────────────────────────────╯
				Khai báo này nói rằng buffer là một dãy mat4x4f, mỗi cái 64 byte (16 số × 4 byte). Vì vậy:
				╭─────────────────────────────────────────────────╮
				│ mvps[i]  ->  đọc 64 byte bắt đầu từ byte i × 64 │
				│ byte:   0          64         128               │
				│         [ mvps[0] ][ mvps[1] ][ mvps[2] ] ...   │
				╰─────────────────────────────────────────────────╯
			 */
			pass.end();
			device.queue.submit([encoder.finish()]);
			frame = requestAnimationFrame(render);
		};

		frame = requestAnimationFrame(render);
	};

	// ╭──────────╮
	// │ VÒNG ĐỜI │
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
		<FloatSection title="Scale">
			<Slider label="Uniform scale" min={0} bind:value={scaleFactor} />
		</FloatSection>
	{/snippet}
</View>
