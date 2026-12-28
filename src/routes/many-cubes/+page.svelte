<script lang="ts">
	import View from '$lib/common/View.svelte';
	import Slider from '$lib/components/DataEntry/Slider.svelte';
	import FloatSection from '$lib/components/FloatPanel/FloatSection.svelte';
	import { clamp } from '$lib/utils/math';
	import { onMount } from 'svelte';
	import { mat4, utils } from 'wgpu-matrix';

	// ========== STATE ==========
	let canvas = $state.raw<HTMLCanvasElement>();
	let device: GPUDevice | null = null;
	let disposed: boolean = false;
	let frame: number = 0;
	let scaleFactor: number = $state(0.5);

	// ========== LỚP TIỆN ÍCH ==========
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

		mv = mat4.identity();
	}

	class Camera {
		projection = mat4.identity();
	}

	// ========== SHADER ==========
	const shaderCode: string = /* wgsl */ `
		@group(0) @binding(0) var<uniform> mvp: mat4x4f;

		struct VertexOutput {
			@builtin(position) position: vec4f,
			@location(0) @interpolate(linear) color: vec3f,
		};
		
		@vertex
		fn vs(
			@location(0) position: vec3f, 
			@location(1) color: vec3f
		) -> VertexOutput {
			return VertexOutput(mvp * vec4f(position, 1.0), color);
		}

		@fragment
		fn fs(
			input: VertexOutput
		) -> @location(0) vec4f {
			return vec4f(input.color, 1.0);
		}
	`;

	// ========== KHỞI TẠO DEVICE ==========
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
		// ========== CANVAS ==========
		const target = canvas;
		const context = target?.getContext('webgpu');
		if (!target || !context) {
			console.error('Failed to get WebGPU canvas context.');
			return;
		}
		const format = navigator.gpu.getPreferredCanvasFormat();
		context.configure({ device, format });

		// ========== CAMERA ==========
		let camera = new Camera();

		// ========== BUFFER ==========
		const createVertexBuffer = (data: Float32Array | Uint16Array): GPUBuffer => {
			const buffer = device.createBuffer({
				size: data.byteLength,
				usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
			});
			device.queue.writeBuffer(buffer, 0, data);
			return buffer;
		};
		const createIndexBuffer = (data: Float32Array | Uint16Array): GPUBuffer => {
			const buffer = device.createBuffer({
				size: data.byteLength,
				usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
			});
			device.queue.writeBuffer(buffer, 0, data);
			return buffer;
		};
		const createUniformBuffer = (size: number) => {
			const buffer: GPUBuffer = device.createBuffer({
				size,
				usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
			});
			return buffer;
		};
		/* Vertex buffer chỉ mô tả hình dạng, mà hai khối có hình dạng và màu giống hệt nhau. 
		   Cái khác nhau là vị trí và góc xoay, và thứ đó nằm trong ma trận. */
		const vertexBuffer = createVertexBuffer(Cube.vertices);
		const indexBuffer = createIndexBuffer(Cube.indices);

		// ========== PIPELINE ==========
		const module = device.createShaderModule({ code: shaderCode });
		const pipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: {
				module,
				buffers: [
					{
						arrayStride: 6 * 4,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: 'float32x3' },
							{ shaderLocation: 1, offset: 3 * 4, format: 'float32x3' },
						],
					},
				],
			},
			fragment: { module, targets: [{ format }] },
			primitive: { cullMode: 'back' },
			depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
		});

		// =========== BIND GROUP ===========
		const createBindGroup = (buffer: GPUBuffer) =>
			device.createBindGroup({
				layout: pipeline.getBindGroupLayout(0), // ứng với @group(0)
				entries: [{ binding: 0, resource: { buffer } }],
			});
		const objects = Array.from({ length: 100 }, (_, i) => {
			const buffer = createUniformBuffer(16 * 4);
			return {
				cube: new Cube(),
				buffer,
				bindGroup: createBindGroup(buffer),
				x: ((i % 10) - 4.5) * 2.3, // cột 0..9
				y: (Math.floor(i / 10) - 4.5) * 2, // hàng 0..9
				/* 	Bước 1: Tìm cột và hàng
					   i % 10 -> phần dư = cột (0..9)
					   Math.floor(i / 10) -> phần nguyên = hàng (0..9)
					Bước 2: Cột chạy từ 0 đến 9, nên điểm giữa là 4.5. Trừ đi thì tâm lưới về đúng 0:
						cột:        0     1     2   ...    7     8     9
		  						  -4.5  -3.5  -2.5  ...   2.5   3.5   4.5
						Không trừ thì cả lưới nằm lệch sang phải và lên trên.
					Bước 3: nhân để giãn khoảng cách
						2.3 là khoảng cách giữa hai cột, 2 là khoảng cách giữa hai hàng (tính từ tâm khối này đến tâm khối kia).
						Ví dụ i = 57 (cột 7, hàng 5):
							-> x = (7 - 4.5) * 2.3 = 5.75, y = (5 - 4.5) * 2   = 1
				    ┌─ Công thức tổng quát: ────────────────────────────────────────┐
					│	const COLS = 20;                                            │
					│	const ROWS = Math.ceil(COUNT / COLS);                       │
					│	x: ((i % COLS) - (COLS - 1) / 2) * COLS_DISTANCE,           │
					│	y: (Math.floor(i / COLS) - (ROWS - 1) / 2) * ROW_DISTANCE,  │
					└───────────────────────────────────────────────────────────────┘
				 */
				speed: 0.5 + Math.random(), // mỗi khối quay một tốc độ (rad/s)
			};
		});

		// ========== VÒNG LẶP VẼ ==========
		let depthTexture: GPUTexture | undefined;
		const mvp = mat4.identity();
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

			mat4.perspective(
				utils.degToRad(60), // fov
				width / height, // aspect
				0.1, // near
				100, // far
				camera.projection,
			);

			// Ghi ma trận cho từng khối
			for (const { cube, buffer, x, y, speed } of objects) {
				const angle = (time / 1000) * speed;
				mat4.translation([x, y, -20], cube.mv); // lùi xa để thấy đủ 100 khối
				mat4.scale(cube.mv, [scaleFactor, scaleFactor, scaleFactor], cube.mv);
				mat4.rotateX(cube.mv, angle, cube.mv);
				mat4.rotateY(cube.mv, angle, cube.mv);
				mat4.rotateZ(cube.mv, angle, cube.mv);
				mat4.multiply(camera.projection, cube.mv, mvp);
				device.queue.writeBuffer(buffer, 0, mvp);
			}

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

			// Đổi bind group rồi vẽ: mỗi khối một lần
			// Mỗi frame bây giờ có 100 lần writeBuffer, 100 lần setBindGroup và 100 lần drawIndexed
			for (const { bindGroup } of objects) {
				pass.setBindGroup(0, bindGroup);
				pass.drawIndexed(Cube.indices.length);
			}

			pass.end();
			device.queue.submit([encoder.finish()]);
			frame = requestAnimationFrame(render);
		};

		frame = requestAnimationFrame(render);
	};

	// ========== VÒNG ĐỜI ==========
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

<View bind:canvas>
	{#snippet controls()}
		<FloatSection title="Scale">
			<Slider label="Uniform scale" min={0} bind:value={scaleFactor}></Slider>
		</FloatSection>
	{/snippet}
</View>
