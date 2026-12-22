<script lang="ts">
	import View from '$lib/common/View.svelte';
	import { onMount } from 'svelte';

	let canvas: HTMLCanvasElement;
	let device: GPUDevice | null = null;
	let disposed = false;
	// let frame = 0;

	const init = async (): Promise<boolean> => {
		if (!('gpu' in navigator)) {
			console.error("User agent doesn't support WebGPU.");
			return false;
		}

		const adapter = await navigator.gpu.requestAdapter();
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
		// `lost` là một Promise (thuộc tính của GPUDevice).
		// - Nó ở trạng thái "đang chờ" suốt thời gian device còn sống.
		// - Chỉ resolve MỘT LẦN khi device mất (reason: 'unknown') hoặc bị destroy() (reason: 'destroyed').
		// - Không bao giờ reject.
		// `.then(callback)` đăng ký callback chạy lúc đó, callback nhận `info` (GPUDeviceLostInfo: reason + message).
		d.lost.then((info) => onLost(d, info));

		setup();

		return true;
	};

	const onLost = (lost: GPUDevice, info: GPUDeviceLostInfo) => {
		console.error(`WebGPU device was lost: ${info.message}`);
		// cancelAnimationFrame(frame);
		if (device === lost) device = null;
		if (!disposed && info.reason !== 'destroyed') init();
	};

	const setup = () => {
		if (!device) return;

		const context: GPUCanvasContext | null = canvas.getContext('webgpu');
		if (!context) {
			console.error('Failed to get WebGPU canvas context.');
			return;
		}
		const format: GPUTextureFormat = navigator.gpu.getPreferredCanvasFormat();
		context.configure({ device, format });

		const shaders = device.createShaderModule({
			code: /* wgsl */ `
				@vertex
				fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
					var pos = array(vec2f(0, 0.3), vec2f(-0.3, -0.3), vec2f(0.3, -0.3));
					return vec4f(pos[i], 0, 1);
				}
				
				@fragment
				fn fs() -> @location(0) vec4f {
					return vec4f(1, 0.2, 0.3, 1);
				}
			`,
		});

		const renderPipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: { module: shaders, entryPoint: 'vs' },
			fragment: { module: shaders, entryPoint: 'fs', targets: [{ format }] },
			primitive: { topology: 'triangle-list' },
		});

		const commandEncoder: GPUCommandEncoder = device.createCommandEncoder();
		const renderPass: GPURenderPassEncoder = commandEncoder.beginRenderPass({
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
		// loop();
	};

	const loop = () => {
		// if (!device) return;
		// ... encode + submit ...
		// frame = requestAnimationFrame(loop);
	};

	const dispose = () => {
		disposed = true;
		// cancelAnimationFrame(frame);
		device?.destroy();
		device = null;
	};

	onMount(() => {
		init();
		return dispose;
	});
</script>

<View bind:canvas></View>
