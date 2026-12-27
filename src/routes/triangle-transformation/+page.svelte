<script lang="ts">
	import View from '$lib/common/View.svelte';
	import Slider from '$lib/components/DataEntry/Slider.svelte';
	import FloatSection from '$lib/components/FloatPanel/FloatSection.svelte';
	import { clamp } from '$lib/utils/math';
	import { onMount } from 'svelte';
	import { mat4, utils } from 'wgpu-matrix';

	let canvas = $state.raw<HTMLCanvasElement>();
	let device: GPUDevice | null = null;
	let disposed = false;
	let frame = 0;

	let translatedX = $state(0);
	let translatedY = $state(0);
	let rotationX = $state(0);
	let rotationY = $state(0);
	let rotationZ = $state(0);
	let scaleX = $state(1);
	let scaleY = $state(1);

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
		if (disposed) {
			d.destroy();
			return false;
		}

		device = d;
		d.lost.then((info) => onLost(d, info));
		start(device);
		return true;
	};

	const onLost = (lost: GPUDevice, info: GPUDeviceLostInfo) => {
		console.error(`WebGPU device was lost: ${info.message}`);
		if (device !== lost) return;
		cancelAnimationFrame(frame); // dừng vòng lặp cũ
		device = null;
		if (!disposed && info.reason !== 'destroyed') init();
	};

	const start = (device: GPUDevice) => {
		const context = canvas?.getContext('webgpu');

		if (!canvas || !context) {
			console.error('Failed to get WebGPU canvas context.');
			return;
		}

		const target = canvas;

		const format = navigator.gpu.getPreferredCanvasFormat();
		context.configure({ device, format });

		const module = device.createShaderModule({
			code: /* wgsl */ `
				@group(0) @binding(0) var<uniform> mvp: mat4x4f;

				@vertex
				fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
					let pos = array(vec2f(0, 0.5), vec2f(-0.5, -0.5), vec2f(0.5, -0.5));
					return mvp * vec4f(pos[i], 0, 1);
				}

				@fragment
				fn fs() -> @location(0) vec4f {
					return vec4f(1, 0.2, 0.2, 1);
				}
			`,
		});

		const renderPipeline: GPURenderPipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: { module, entryPoint: 'vs' },
			fragment: { module, entryPoint: 'fs', targets: [{ format }] },
		});

		// Tạo MỘT lần, dùng lại mỗi frame
		const uniformBuffer: GPUBuffer = device.createBuffer({
			size: 16 * 4, // Ma trận 4x4, mỗi giá trị 4 bytes
			usage:
				GPUBufferUsage.UNIFORM | // shader đọc như uniform
				GPUBufferUsage.COPY_DST, // JS ghi vào được
		}); // -> Lúc này đã có ô nhớ 64 byte, nhưng shader chưa biết nó tồn tại.
		const bindGroup: GPUBindGroup = device.createBindGroup({
			layout: renderPipeline.getBindGroupLayout(0), // ứng với @group(0)
			entries: [
				{
					binding: 0, // ứng với @binding(0)
					resource: { buffer: uniformBuffer }, // nối ô nhớ này vào
				},
			],
		});

		const modelMatrix = mat4.identity();
		const viewMatrix = mat4.identity(); // chưa dùng camera thì giữ nguyên
		const projMatrix = mat4.identity();
		const mvpMatrix = mat4.identity(); // chỉ dùng để gửi sang GPU

		const render = () => {
			const max = device.limits.maxTextureDimension2D;
			const width = clamp(Math.round(canvas!.clientWidth * devicePixelRatio), 1, max);
			const height = clamp(Math.round(canvas!.clientHeight * devicePixelRatio), 1, max);
			if (target.width !== width || target.height !== height) {
				target.width = width;
				target.height = height;
			}

			// 1: Biến đổi chính tam giác (Model)
			mat4.identity(modelMatrix);
			mat4.translate(modelMatrix, [translatedX, translatedY, 0], modelMatrix);
			mat4.rotateX(modelMatrix, utils.degToRad(rotationX), modelMatrix);
			mat4.rotateY(modelMatrix, utils.degToRad(rotationY), modelMatrix);
			mat4.rotateZ(modelMatrix, utils.degToRad(rotationZ), modelMatrix);
			mat4.scale(modelMatrix, [scaleX, scaleY, 1], modelMatrix);

			// 2: Khung chiếu trực giao (Projection)
			const aspect = width / height;
			mat4.ortho(-aspect, aspect, -1, 1, -1, 1, projMatrix);

			// 3: Gộp lại theo đúng thứ tự: proj * view * model
			mat4.multiply(projMatrix, viewMatrix, mvpMatrix);
			mat4.multiply(mvpMatrix, modelMatrix, mvpMatrix);

			device.queue.writeBuffer(uniformBuffer, 0, mvpMatrix);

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
			pass.setPipeline(renderPipeline);
			pass.setBindGroup(0, bindGroup); // cắm dây cho lần vẽ này
			pass.draw(3); // shader đọc matrix (Vertex shader xử lý bằng index)
			pass.end();
			device.queue.submit([encoder.finish()]);

			frame = requestAnimationFrame(render);
		};

		frame = requestAnimationFrame(render);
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

<View bind:canvas>
	{#snippet controls()}
		<FloatSection title="Translation">
			<Slider label="X" min={-1} max={1} bind:value={translatedX} />
			<Slider label="Y" min={-1} max={1} bind:value={translatedY} />
		</FloatSection>
		<FloatSection title="Rotation">
			<Slider label="X" min={0} max={360} bind:value={rotationX} unit="deg" />
			<Slider label="Y" min={0} max={360} bind:value={rotationY} unit="deg" />
			<Slider label="Z" min={0} max={360} bind:value={rotationZ} unit="deg" />
		</FloatSection>
		<FloatSection title="Scale">
			<Slider label="X" min={0} bind:value={scaleX} />
			<Slider label="Y" min={0} bind:value={scaleY} />
		</FloatSection>
	{/snippet}
</View>
