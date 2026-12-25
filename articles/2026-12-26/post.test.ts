import { expect, it } from 'vitest';
import { createArticleBlockRegex } from '@/lib/article-blocks';
import { getPost } from '@/lib/posts';
import { blockNames } from './data';

const post = getPost('2026-12-26');

it('pairs the six LoRA figures with their captions in reading order', async () => {
  const { contentHtml } = await post;
  const names = [...contentHtml.matchAll(createArticleBlockRegex())].map(match => match[1]);
  expect(names).toEqual(blockNames);
  const captions = [...contentHtml.matchAll(/<p class="article-caption">図 (\d+)\./g)];
  expect(captions.map(match => match[1])).toEqual(['1', '2', '3', '4', '5', '6']);
});

it('renders the derivations as display math without KaTeX errors', async () => {
  const { contentHtml } = await post;
  expect(contentHtml).toContain('class="katex-display"');
  expect(contentHtml).not.toContain('katex-error');
});
