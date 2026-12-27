<script lang="ts">
	import View from '$lib/common/View.svelte';
	import { clamp } from '$lib/utils/math';
	import { onMount } from 'svelte';

	let canvas: HTMLCanvasElement;
	let device: GPUDevice | null = null;
	let disposed = false;
	let frame = 0;

	const init = async (): Promise<boolean> => {
		const gpu: GPU = navigator.gpu;
		if (!gpu) {
			console.error("User agent doesn't support WebGPU.");
			return false;
		}

		const adapter: GPUAdapter | null = await gpu.requestAdapter();
		if (!adapter) {
			console.error('No WebGPU adapters found.');
			return false;
		}

		const requestedDevice: GPUDevice = await adapter.requestDevice();

		if (disposed) {
			requestedDevice.destroy();
			return false;
		}

		device = requestedDevice;
		requestedDevice.lost.then((info) => onLost(requestedDevice, info));

		setup(requestedDevice);
		return true;
	};

	const onLost = (lost: GPUDevice, info: GPUDeviceLostInfo) => {
		console.error(`WebGPU device was lost: ${info.message}`);
		if (device !== lost) return;
		cancelAnimationFrame(frame);
		device = null;
		if (!disposed && info.reason !== 'destroyed') init();
	};

	// Chuẩn bị MỘT lần
	const setup = (device: GPUDevice) => {
		const context = canvas.getContext('webgpu');
		if (!context) {
			console.error('Failed to get WebGPU canvas context.');
			return;
		}
		const format = navigator.gpu.getPreferredCanvasFormat();
		context.configure({ device, format });

		// prettier-ignore
		const vertices = new Float32Array([
			// x,     y,    r,   g,   b
			 0.0,   0.5,  1.0, 0.0, 0.0, // Đỉnh trên - đỏ
			-0.5,  -0.5,  0.0, 1.0, 0.0, // Đỉnh trái - xanh lá
			 0.5,  -0.5,  0.0, 0.0, 1.0, // Đỉnh phải - xanh dương
		]);

		const vertexBuffer = device.createBuffer({
			label: 'Triangle Vertex Buffer',
			size: vertices.byteLength,
			usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
		});
		device.queue.writeBuffer(vertexBuffer, 0, vertices);

		const vertexBufferLayout: GPUVertexBufferLayout = {
			arrayStride: 5 * 4, // 20 byte mỗi đỉnh
			stepMode: 'vertex',
			attributes: [
				{ shaderLocation: 0, offset: 0, format: 'float32x2' }, // position
				{ shaderLocation: 1, offset: 2 * 4, format: 'float32x3' }, // color
			],
		};

		const shaders = device.createShaderModule({
			code: /* wgsl */ `
				struct VertexInput {
					@location(0) position: vec2f,
					@location(1) color: vec3f,
				};

				struct VertexOutput {
					@builtin(position) position: vec4f,
					@location(0) color: vec3f,
				};

				@vertex
				fn vs(input: VertexInput) -> VertexOutput {
					var out: VertexOutput;
					out.position = vec4f(input.position, 0.0, 1.0);
					out.color = input.color;
					return out;
				}

				@fragment
				fn fs(input: VertexOutput) -> @location(0) vec4f {
					return vec4f(input.color, 1.0);
				}
			`,
		});

		const renderPipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: { module: shaders, entryPoint: 'vs', buffers: [vertexBufferLayout] },
			fragment: { module: shaders, entryPoint: 'fs', targets: [{ format }] },
			primitive: { topology: 'triangle-list' },
		});

		const render = () => {
			const max = device.limits.maxTextureDimension2D;
			const width = clamp(Math.round(canvas.clientWidth * devicePixelRatio), 1, max);
			const height = clamp(Math.round(canvas.clientHeight * devicePixelRatio), 1, max);
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}

			const commandEncoder = device.createCommandEncoder();
			const renderPass = commandEncoder.beginRenderPass({
				colorAttachments: [
					{
						view: context.getCurrentTexture().createView(),
						clearValue: [0.2, 0.4, 0.9, 1],
						loadOp: 'clear',
						storeOp: 'store',
					},
				],
			});
			renderPass.setPipeline(renderPipeline);
			renderPass.setVertexBuffer(0, vertexBuffer);
			renderPass.draw(3);
			renderPass.end();
			device.queue.submit([commandEncoder.finish()]);

			frame = requestAnimationFrame(render);
		};

		render();
	};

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

<View bind:canvas></View>
