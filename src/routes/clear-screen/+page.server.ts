import { highlight } from '$lib/server/highlight';
import code from './clear-screen.ts?raw';

export async function load() {
	return { html: await highlight(code, 'typescript') };
}
