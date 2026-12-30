import MarkdownIt from 'markdown-it';

// HTML in an article is shown as the characters it is made of. Pictures would load from elsewhere.
const markdown = new MarkdownIt({ html: false, linkify: true, typographer: true }).disable('image');

// The page already has a title above the text.
markdown.core.ruler.push('lower_headings', ({ tokens }) => {
  for (const token of tokens) if (token.tag === 'h1') token.tag = 'h2';
});

export const toHtml = (text: string): string => markdown.render(text);
