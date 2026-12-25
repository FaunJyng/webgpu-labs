<script lang="ts">
	import A from '$lib/common/A.svelte';
	import ContentBlock from '$lib/common/ContentBlock.svelte';
	import H2 from '$lib/common/H2.svelte';
	import H3 from '$lib/common/H3.svelte';
	import InlineCode from '$lib/common/InlineCode.svelte';
	import Code from './Code.svelte';
</script>

{#snippet block()}{/snippet}

<div class={['wrapper']}>
	<ContentBlock><H2>WebGPU</H2></ContentBlock>
	<ContentBlock>
		<b>WebGPU</b> is a modern web API developed by the W3C that allows web applications to directly access
		the GPU's 3D graphics processing and parallel computing capabilities on users' devices.
	</ContentBlock>
	<ContentBlock>
		WebGPU is the successor to WebGL. While WebGL is based on the older OpenGL ES architecture,
		WebGPU was designed from the ground up to closely map to modern graphics APIs at the
		operating-system level: Vulkan (Windows, Linux, Android), Direct3D 12 (Windows), and Metal
		(macOS, iOS).
	</ContentBlock>
	<ContentBlock><H2>WebGPU Architecture</H2></ContentBlock>
	<ContentBlock><H3>Layered Architecture</H3></ContentBlock>
	<ContentBlock>
		<figure class="flex flex-col items-center">
			<img
				src="https://developer.chrome.com/static/docs/web-platform/webgpu/webgpu-ecosystem/image/diagram-the-webgpu-ecosy-384594168a61_1440.png"
				alt="WebGPU ecosystem in 2023"
			/>
			<figcaption class="flex flex-col items-center">
				<i> WebGPU layered architecture.</i>
				<A href="https://developer.chrome.com/docs/web-platform/webgpu/webgpu-ecosystem">
					Capturing the WebGPU ecosystem
				</A>
			</figcaption>
		</figure>
	</ContentBlock>
	<ContentBlock>
		<b>Web Layer</b>: Applications call the WebGPU JavaScript API (or compile from C++/Rust to
		WebAssembly through Emscripten / web-sys).
	</ContentBlock>
	<ContentBlock>
		<b>Native Layer</b> (Core Implementation): The browser translates WebGPU commands to platform-specific
		implementations, notably Dawn (used in Chrome, Edge, Node.js) and wgpu (used in Firefox, Deno, Rust),
		or connects directly to Metal on Safari.
	</ContentBlock>
	<ContentBlock>
		<b>Hardware Layer</b> (GPU Drivers): The Native Layer communicates directly with the operating system's
		GPU drivers (Vulkan, Direct3D 12, Metal) to execute commands.
	</ContentBlock>
	<ContentBlock><H3>Core Objects</H3></ContentBlock>
	<ContentBlock>
		<b>Adapter & Device</b>: <InlineCode>GPUAdapter</InlineCode> represents a WebGPU implementation available
		on the system (usually backed by a physical GPU). From the adapter, you request a
		<InlineCode>GPUDevice</InlineCode>, the logical connection used to create resources. Its
		<InlineCode>queue</InlineCode> is used to submit commands.
	</ContentBlock>
	<ContentBlock>
		<b>Resources</b>: Data lives on the GPU mainly in <InlineCode>GPUBuffer</InlineCode> (raw data such
		as vertices, matrices, and tensor values) or <InlineCode>GPUTexture</InlineCode> (images and render
		targets).
	</ContentBlock>
	<ContentBlock>
		<b>Shader & Pipeline</b>: GPU code is written in <b>WGSL</b> and loaded into a
		<InlineCode>GPUShaderModule</InlineCode>, which is used to build a
		<InlineCode>GPURenderPipeline</InlineCode> (graphics) or
		<InlineCode>GPUComputePipeline</InlineCode> (general-purpose computation).
	</ContentBlock>
	<ContentBlock>
		<b>Bind Group</b>: A "connection table" that attaches resources (buffers, texture views,
		samplers, external textures) to the binding slots declared by the shader.
	</ContentBlock>
	<ContentBlock>
		<b>Command Encoder & Queue</b>: You record commands with a
		<InlineCode>GPUCommandEncoder</InlineCode>, using render or compute passes for draw and dispatch
		calls. Calling <InlineCode>finish()</InlineCode> produces a
		<InlineCode>GPUCommandBuffer</InlineCode>, which you submit to the
		<InlineCode>GPUQueue</InlineCode> for asynchronous execution on the GPU.
	</ContentBlock>
</div>

<style>
	@reference "tailwindcss";
</style>
