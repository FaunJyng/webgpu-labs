<script lang="ts">
	import View from '$lib/common/View.svelte';
	import Code from './Code.svelte';
	import Note from './Note.svelte';
	import WebGPU from './WebGPU.svelte';

	let { data } = $props();
	let canvas = $state<HTMLCanvasElement>()!;
</script>

<WebGPU {canvas} />
<View bind:canvas>
	{#snippet note()}
		<Note />
	{/snippet}
	{#snippet code()}
		<Code html={data.html} />
	{/snippet}
</View>
