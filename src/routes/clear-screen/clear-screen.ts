const main = async () => {
	let gpu: GPU | null = navigator.gpu;
	if (!gpu) throw new Error('WebGPU is not supported in this browser.');

	const adapter: GPUAdapter | null = await navigator.gpu.requestAdapter();
	if (!adapter) {
		throw new Error('No WebGPU adapters found.');
	}

	let device: GPUDevice | null = await adapter.requestDevice();
	device.lost.then((info) => {
		console.error(`WebGPU device was lost: ${info.message}`);
		device = null;
		if (info.reason !== 'destroyed') main();
	});

	const canvas: HTMLCanvasElement | null = document.querySelector('canvas');
	if (!canvas) throw new Error('Found no canvas.');

	const context: GPUCanvasContext | null = canvas.getContext('webgpu');
	if (!context) throw new Error('Failed to get WebGPU canvas context.');
	const format: GPUTextureFormat = navigator.gpu.getPreferredCanvasFormat();
	context.configure({ device, format });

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
	renderPass.end();

	device.queue.submit([commandEncoder.finish()]);
};
