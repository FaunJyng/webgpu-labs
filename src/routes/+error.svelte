<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Button from '$lib/components/DataEntry/Button.svelte';
</script>

<div class="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
	<h1 class="font-serif text-8xl font-bold text-black">{page.status}</h1>
	<span class="text-xl">
		{page.status === 404 ? 'Page not found' : page.error?.message}
	</span>
	<Button theme="primary" compactness="normal" href={resolve('/')}>Home</Button>
</div>
