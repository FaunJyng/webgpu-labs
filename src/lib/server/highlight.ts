import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';

const highlighter = createHighlighterCore({
	langs: [
		import('@shikijs/langs/typescript'),
		import('@shikijs/langs/svelte'),
		import('@shikijs/langs/javascript'),
	],
	themes: [import('@shikijs/themes/github-light'), import('@shikijs/themes/github-dark')],
	engine: createJavaScriptRegexEngine(),
});

export const highlight = async (code: string, lang: 'javascript' | 'typescript' | 'svelte') => {
	return (await highlighter).codeToHtml(code, {
		lang,
		themes: { light: 'github-light', dark: 'github-dark' },
		transformers: [
			{
				pre(node) {
					if (typeof node.properties.style === 'string') {
						node.properties.style = node.properties.style.replace(
							/(^|;)\s*background-color\s*:[^;]+/g,
							'$1background-color:transparent',
						);
					}
				},
				line(node, n) {
					node.properties['data-line'] = n;
				},
			},
		],
	});
};
