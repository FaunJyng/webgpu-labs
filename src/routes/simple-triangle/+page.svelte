<script lang="ts">
	import View from '$lib/common/View.svelte';
	import { clamp } from '$lib/utils/math';
	import { onMount } from 'svelte';
	import shaderCode from './shader.wgsl?raw';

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

		const d = await adapter.requestDevice();

		// Component đã bị hủy trong lúc chờ -> bỏ device vừa tạo
		if (disposed) {
			d.destroy();
			return false;
		}

		device = d;
		// `lost` resolve một lần khi device mất hoặc bị destroy()
		d.lost.then((info) => onLost(d, info));

		setup(d);
		return true;
	};

	const onLost = (lost: GPUDevice, info: GPUDeviceLostInfo) => {
		console.error(`WebGPU device was lost: ${info.message}`);
		if (device !== lost) return;
		cancelAnimationFrame(frame);
		device = null;
		if (!disposed && info.reason !== 'destroyed') init();
	};

	const setup = (device: GPUDevice) => {
		const context = canvas.getContext('webgpu');
		if (!context) {
			console.error('Failed to get WebGPU canvas context.');
			return;
		}
		const format = navigator.gpu.getPreferredCanvasFormat();
		context.configure({ device, format });

		const shaders = device.createShaderModule({
			code: shaderCode,
		});

		const renderPipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: { module: shaders, entryPoint: 'vs' },
			fragment: { module: shaders, entryPoint: 'fs', targets: [{ format }] },
			primitive: { topology: 'triangle-list' },
		});

		const render = () => {
			const max = device.limits.maxTextureDimension2D;
			// devicePixelRatio = Pixel vật lý / Pixel CSS
			// Nếu devicePixelRatio = 2 thì tức là 1 x 1 CSS pixel tương đương với 2 x 2 = 4 pixel vật lý
			// devicePixelRatio * cssPixel -> Ra số pixel vật lý (device pixel) mà canvas đang chiếm trên màn hình.
			// Gán nó vào width/height thì mỗi pixel GPU vẽ ra khớp với đúng một pixel màn hình, nên hình nét nhất.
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
