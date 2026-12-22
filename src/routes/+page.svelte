<script lang="ts">
</script>

<div class="wrapper">
	<h1>WebGPU Labs</h1>
	<p class="intro">
		A collection of small hands-on exercises for learning WebGPU. Each lab is an example that runs
		directly in the browser.
	</p>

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

	.intro {
		@apply mt-2 text-zinc-600;
	}

	.note {
		@apply mt-8 text-sm text-zinc-400;
	}
</style>
