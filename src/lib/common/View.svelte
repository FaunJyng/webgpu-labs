<script lang="ts" module>
	import type { Snippet } from 'svelte';

	export type ViewProps = {
		controls?: Snippet;
		note?: Snippet;
		code?: Snippet;
		canvas?: HTMLCanvasElement;
	};
</script>

<script lang="ts">
	import Tabs from '$lib/components/DataEntry/Tabs.svelte';

	let { canvas = $bindable(), controls, note, code }: ViewProps = $props();

	let selectedView: string = $state('preview');
</script>

<div class="wrapper">
	<div class="header">
		<Tabs
			bind:selected={selectedView}
			tabs={[
				{ label: 'Preview', value: 'preview' },
				{ label: 'Note', value: 'note' },
				{ label: 'Code', value: 'code' },
			]}
			class="mb-2"
		/>
	</div>
	<div class="body">
		<!-- Tab Preview: luôn tồn tại trong DOM, chỉ ẩn/hiện -->
		<div class="preview-view" class:hidden={selectedView !== 'preview'}>
			<div class="control-panel">
				<div class="text-sm text-zinc-500">Control Panel</div>
				{#if controls}
					{@render controls()}
				{:else}
					<div><i>No control available</i></div>
				{/if}
			</div>
			<canvas bind:this={canvas} class="canvas"></canvas>
		</div>

		<!-- Tab Note -->
		<div class="note-view" class:hidden={selectedView !== 'note'}>
			{#if note}
				{@render note()}
			{:else}
				<span><i>No note available</i></span>
			{/if}
		</div>

		<!-- Tab Code -->
		<div class="code-view" class:hidden={selectedView !== 'code'}>
			{#if code}
				{@render code()}
			{:else}
				<span><i>No code available</i></span>
			{/if}
		</div>
	</div>
</div>

<style>
	@reference "tailwindcss";

	.wrapper {
		@apply flex h-full w-full flex-col;
	}

	.header {
		@apply mb-2 shrink-0;
	}

	.body {
		@apply flex min-h-0 flex-1;
	}

	.preview-view {
		@apply flex h-full min-h-0 w-full flex-1;
	}

	.preview-view.hidden {
		display: none;
	}

	.note-view {
		@apply h-full w-full overflow-y-auto p-4;
	}

	.note-view.hidden {
		display: none;
	}

	.code-view {
		@apply h-full w-full overflow-y-auto p-4;
	}

	.code-view.hidden {
		display: none;
	}

	.control-panel {
		@apply flex min-w-100 shrink-0 flex-col items-center gap-3 overflow-y-auto rounded-xl p-4;
	}

	.canvas {
		@apply h-full min-w-0 flex-1;
	}
</style>
