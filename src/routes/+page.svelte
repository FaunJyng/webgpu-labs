<script lang="ts">
	import A from '$lib/common/A.svelte';
	import Slider from '$lib/components/DataEntry/Slider.svelte';
	import Icon from '@iconify/svelte';
</script>

<div class="wrapper">
	<h1>WebGPU Labs</h1>
	<p class="intro">
		A collection of small hands-on exercises for learning WebGPU. Each lab is an example that runs
		directly in the browser.
	</p>

	<h2>Resources</h2>

	<ul>
		<li>
			<A href="https://github.com/FaunJyng/webgpu-labs">Source code</A>
		</li>
		<li>
			<A href="https://gpuweb.github.io/gpuweb">WebGPU reference</A>
		</li>
	</ul>

	<Slider label="Rộng" unit="px" numberType="integer" min={0} max={100} shiftStep={5} />
	<Slider label="Value" unit="m" min={0} max={1} shiftStep={0.1} />
	<!-- float là mặc định -->

	<p class="note"><i>Browser is required support WebGPU to run the labs.</i></p>
</div>

<style>
	@reference "tailwindcss";

	.wrapper {
		@apply h-full w-full p-6;
	}

	h1 {
		@apply font-serif text-2xl font-bold;
	}

	h2 {
		@apply mt-4 font-serif text-xl font-bold;
	}

	p,
	li {
		@apply mt-2;
	}

	a {
		@apply inline-flex cursor-pointer items-center justify-center gap-2 text-blue-700 underline;
	}

	.note {
		@apply mt-8 text-sm text-zinc-400;
	}
</style>
