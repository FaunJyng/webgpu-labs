<script lang="ts">
	let { html }: { html: string } = $props();
</script>

<div class="wrapper">
	<!-- Code Tab -->
	<div class="code-file">
		{@html html}
	</div>

	<!-- Corresponding Content -->
	<div class="content">Lorem ipsum</div>
</div>

<style>
	@reference "tailwindcss";

	.wrapper {
		@apply flex h-full min-h-0 overflow-hidden;
	}

	.code-file {
		@apply min-h-0 min-w-0 flex-14/30 overflow-y-auto px-4 py-2;
	}

	.content {
		@apply ml-4 min-h-0 min-w-0 flex-16/30 overflow-y-auto;
	}
</style>
