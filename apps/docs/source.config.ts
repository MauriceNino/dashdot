import { rehypeCodeFromHighlighter } from 'fumadocs-core/mdx-plugins/rehype-code.core';
import { defineConfig } from 'fumadocs-mdx/config';
import { highlighter } from './lib/highlighter';

export default defineConfig({
  mdxOptions: {
    // Disable the default (Highlights) plugin and use Shiki instead
    rehypeCodeOptions: false,
    rehypePlugins: (v) => [
      () =>
        rehypeCodeFromHighlighter(({ transformers }) =>
          highlighter.override({ transformers }),
        ),
      ...v,
    ],
  },
});
