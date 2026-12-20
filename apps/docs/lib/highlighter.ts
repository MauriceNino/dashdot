import { createShikiHighlighter } from 'fumadocs-core/highlight/shiki';
import { createHighlighter } from 'shiki';

// Fumadocs 17 replaced Shiki with Highlights as the default highlighter.
// Shiki is kept for its TextMate grammars (e.g. YAML punctuation scopes).
export const highlighter = createShikiHighlighter(
  () => createHighlighter({ themes: [], langs: [] }),
  {
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: false,
  },
);
