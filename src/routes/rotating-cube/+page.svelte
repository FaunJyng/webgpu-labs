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

	let translatedX: number = $state(0);
	let translatedY: number = $state(0);
	let translatedZ: number = $state(0);
	let rotationX: number = $state(30); // nghiêng sẵn để thấy mặt trên
	let rotationY: number = $state(0);
	let rotationZ: number = $state(0);
	let scaleX: number = $state(1);
	let scaleY: number = $state(1);
	let scaleZ: number = $state(1);

	// ========== DỮ LIỆU HÌNH HỌC ==========
	// prettier-ignore
	const vertices = new Float32Array([
		// x,    y,    z,    r, g, b
		// Mặt trước (z = +0.5)
		-0.5, -0.5,  0.5,    1, 0, 0, // 0
		 0.5, -0.5,  0.5,    0, 1, 0, // 1
		 0.5,  0.5,  0.5,    0, 0, 1, // 2
		-0.5,  0.5,  0.5,    1, 1, 0, // 3
		// Mặt sau (z = -0.5)
		-0.5, -0.5, -0.5,    1, 0, 1, // 4
		 0.5, -0.5, -0.5,    0, 1, 1, // 5
		 0.5,  0.5, -0.5,    1, 1, 1, // 6
		-0.5,  0.5, -0.5,    0, 0, 0, // 7
	]);

	// Mỗi mặt 2 tam giác, ngược chiều kim đồng hồ khi nhìn từ ngoài
	// prettier-ignore
	const indices = new Uint16Array([
		0, 1, 2,  2, 3, 0, // trước
		1, 5, 6,  6, 2, 1, // phải
		5, 4, 7,  7, 6, 5, // sau
		4, 0, 3,  3, 7, 4, // trái
		3, 2, 6,  6, 7, 3, // trên
		4, 5, 1,  1, 0, 4, // dưới
	]);
	/* Cách dựng indices
	Bước 1: Đánh số 8 góc
		  7 ──────── 6
		 ╱│         ╱│
		3 ──────── 2 │
		│ 4 ───────│ 5
		│╱         │╱
		0 ──────── 1      (0,1,2,3 là mặt trước; 4,5,6,7 là mặt sau)
	Bước 2: với mỗi mặt, đứng bên ngoài nhìn thẳng vào nó, rồi đọc 4 góc ngược chiều kim đồng hồ, bắt đầu từ góc dưới trái:
		d ─── c
		│   ╱ │
		│ ╱   │
		a ─── b
	Bước 3: chia hình vuông thành 2 tam giác theo mẫu a b c và c d a. Ví dụ:
		Mặc trước: (a,b,c,d) = (0,1,2,3) -> Có `0,1,2, 2,3,0`
	Chú ý: Cách này là khi dùng cài mặc định WebGPU ccw là mặt trước, cw là mặt sau.
	*/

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

		// ========== BUFFER ==========
		const createBuffer = (
			data: Float32Array | Uint16Array,
			usage: GPUBufferUsageFlags,
		): GPUBuffer => {
			const buffer = device.createBuffer({
				size: data.byteLength,
				usage: usage | GPUBufferUsage.COPY_DST,
			});
			device.queue.writeBuffer(buffer, 0, data);
			return buffer;
		};
		const vertexBuffer: GPUBuffer = createBuffer(vertices, GPUBufferUsage.VERTEX);
		const indexBuffer: GPUBuffer = createBuffer(indices, GPUBufferUsage.INDEX);
		const mvpUniformBuffer: GPUBuffer = device.createBuffer({
			size: 16 * 4,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
		});

		// ========== PIPELINE ==========
		const shaderModule: GPUShaderModule = device.createShaderModule({ code: shaderCode });
		const renderPipeline: GPURenderPipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: {
				module: shaderModule,
				entryPoint: 'vs',
				buffers: [
					{
						arrayStride: 6 * 4,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: 'float32x3' }, // position
							{ shaderLocation: 1, offset: 3 * 4, format: 'float32x3' }, // color
						],
					},
				],
			},
			fragment: { module: shaderModule, entryPoint: 'fs', targets: [{ format }] },
			primitive: { topology: 'triangle-list', cullMode: 'back' },
			// cấu hình depth test
			depthStencil: {
				format: 'depth24plus', // định dạng của depth buffer, có độ chính xác ít nhất 24 bit cho mỗi pixel.
				// tức là mỗi pixel lưu độ sâu bằng kiểu số gì.
				// 24: chính xác ít nhất 24 bit.
				// plus: trình duyệt hoặc GPU được chọn cách lưu thật, có thể là 24 bit hoặc 32 bit float.
				/*
					Định dạng				Khi nào dùng
					-----------------------------------------------------------------------
					depth16unorm			Cần tiết kiệm bộ nhớ, cảnh đơn giản
					depth24plus				Lựa chọn phổ thông
					depth24plus-stencil8	Cần thêm stencil (mặt nạ, viền)
					depth32float			Cần độ chính xác cao hoặc muốn copy độ sâu ra
				*/
				// phải khớp với depth texture ở dưới

				depthCompare: 'less', // fragment mới chỉ được giữ lại nếu độ sâu của nó nhỏ hơn (gần hơn) giá trị đang lưu.
				depthWriteEnabled: true, // khi fragment qua được bài test, độ sâu của nó được ghi vào buffer.
			},
		});

		// ========== BIND GROUP ==========
		const bindGroup = device.createBindGroup({
			layout: renderPipeline.getBindGroupLayout(0),
			entries: [{ binding: 0, resource: { buffer: mvpUniformBuffer } }],
		});

		// ========== MA TRẬN ==========
		const model = mat4.identity();
		const view = mat4.lookAt(
			[0, 0, 2], // eye   : camera ĐỨNG ở đâu
			[0, 0, 0], // target: NHÌN vào đâu
			[0, 1, 0], // up    : hướng nào là "trên"
		);
		const projection = mat4.identity();
		const mvp = mat4.identity();

		// ========== RESIZE ==========
		let depthTexture: GPUTexture | undefined;

		const resize = () => {
			const max = device.limits.maxTextureDimension2D;
			const width = clamp(Math.round(target.clientWidth * devicePixelRatio), 1, max);
			const height = clamp(Math.round(target.clientHeight * devicePixelRatio), 1, max);
			if (target.width !== width || target.height !== height) {
				target.width = width;
				target.height = height;
			}

			// Quy tắc dễ nhớ: mỗi góc nhìn một depth texture.
			// Vấn đề nó giải quyết: GPU vẽ tam giác theo thứ tự trong index buffer. Không có depth, cái vẽ sau đè lên cái vẽ trước, dù nó nằm xa hơn.
			// Cách hoạt động, xét một pixel (0 = gần, 1 = xa):
			/*  Bắt đầu:                 depth = 1.0   màu = nền     (depthClearValue: 1)
				Vẽ mặt trước, z = 0.3:   0.3 < 1.0 (OK)  depth = 0.3   màu = mặt trước
				Vẽ mặt sau,  z = 0.7:    0.7 < 0.3 (NAH)  bỏ, giữ nguyên */
			// Depth texture phải cùng kích thước với canvas
			if (depthTexture?.width !== width || depthTexture.height !== height) {
				depthTexture?.destroy();
				depthTexture = device.createTexture({
					size: [width, height],
					format: 'depth24plus', // phải khớp với pipeline ở trên
					usage: GPUTextureUsage.RENDER_ATTACHMENT,
				});
			}
			return depthTexture;
		};

		// ========== CẬP NHẬT ==========
		const update = (time: number) => {
			// Model
			mat4.translation([translatedX, translatedY, translatedZ], model);
			mat4.rotateX(model, utils.degToRad(rotationX), model);
			mat4.rotateY(model, utils.degToRad(rotationY) + time / 1000, model); // tự xoay
			mat4.rotateZ(model, utils.degToRad(rotationZ), model);
			mat4.scale(model, [scaleX, scaleY, scaleZ], model);

			// Projection
			mat4.perspective(utils.degToRad(80), target.width / target.height, 0.1, 100, projection);

			// mvp = projection * view * model
			mat4.multiply(projection, view, mvp);
			mat4.multiply(mvp, model, mvp);
			device.queue.writeBuffer(mvpUniformBuffer, 0, mvp);
		};

		// ========== VÒNG LẶP VẼ ==========
		const render = (time: number) => {
			const depth = resize();
			update(time);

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
					// gắn depth texture vào render pass
					view: depth.createView(),
					depthClearValue: 1,
					depthLoadOp: 'clear',
					depthStoreOp: 'store',
				},
			});
			pass.setPipeline(renderPipeline);
			pass.setVertexBuffer(0, vertexBuffer);
			pass.setIndexBuffer(indexBuffer, 'uint16');
			pass.setBindGroup(0, bindGroup);
			pass.drawIndexed(indices.length);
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

<!-- ========== UI ========== -->
<View bind:canvas>
	{#snippet controls()}
		<FloatSection title="Translation">
			<Slider label="X" min={-1} max={1} shiftStep={0.01} bind:value={translatedX} />
			<Slider label="Y" min={-1} max={1} shiftStep={0.01} bind:value={translatedY} />
			<Slider label="Z" min={-1} max={1} shiftStep={0.01} bind:value={translatedZ} />
		</FloatSection>
		<FloatSection title="Rotation">
			<Slider label="X" min={0} max={360} bind:value={rotationX} unit="deg" />
			<Slider label="Y" min={0} max={360} bind:value={rotationY} unit="deg" />
			<Slider label="Z" min={0} max={360} bind:value={rotationZ} unit="deg" />
		</FloatSection>
		<FloatSection title="Scale">
			<Slider label="X" min={0} max={2} shiftStep={0.01} bind:value={scaleX} />
			<Slider label="Y" min={0} max={2} shiftStep={0.01} bind:value={scaleY} />
			<Slider label="Z" min={0} max={2} shiftStep={0.01} bind:value={scaleZ} />
		</FloatSection>
	{/snippet}
</View>
