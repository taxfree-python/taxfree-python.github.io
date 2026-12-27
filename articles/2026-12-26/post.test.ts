import { expect, it } from 'vitest';
import { createArticleBlockRegex } from '@/lib/article-blocks';
import { getPost } from '@/lib/posts';
import { blockNames } from './data';

const post = getPost('2026-12-26');

it('includes only the five explanatory figures in reading order', async () => {
  const { contentHtml } = await post;
  const names = [...contentHtml.matchAll(createArticleBlockRegex())].map(match => match[1]);
  expect(blockNames).toEqual(['read', 'spectrum', 'search', 'overlap', 'reflection']);
  expect(names).toEqual(blockNames);
});

it('numbers the captions from 1 to 5', async () => {
  const { contentHtml } = await post;
  const captions = [...contentHtml.matchAll(/<p class="article-caption">図 (\d+)\./g)];
  expect(captions.map(match => match[1])).toEqual(['1', '2', '3', '4', '5']);
});

it('renders the derivations as display math without KaTeX errors', async () => {
  const { contentHtml } = await post;
  expect(contentHtml).toContain('class="katex-display"');
  expect(contentHtml).not.toContain('katex-error');
});

it('omits the archived experiment downloads', async () => {
  const { contentHtml } = await post;
  expect(contentHtml).not.toContain('/lora/');
});

it('marks the experiment results as TBD', async () => {
  const { contentHtml } = await post;
  expect(contentHtml).toMatch(/<h[23]\b[^>]*>実験結果<\/h[23]>\s*<p>TBD<\/p>/);
});

it('omits the authors’ notebook', async () => {
  const { contentHtml } = await post;
  expect(contentHtml).not.toMatch(/notebook|\.ipynb/i);
});
