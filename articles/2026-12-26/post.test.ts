import { expect, it } from 'vitest';
import { createArticleBlockRegex } from '@/lib/article-blocks';
import { getPost } from '@/lib/posts';
import { blockNames } from './data';

const post = getPost('2026-12-26');

it('presents the linear algebra behind LoRA and ends with a summary and references', async () => {
  const { title, contentHtml } = await post;
  expect(title).toBe('LoRA の整理');
  const headings = [...contentHtml.matchAll(/<h2\b[^>]*>(.*?)<\/h2>/g)];
  expect(headings.map(match => match[1])).toEqual([
    'あらためて LoRA とは',
    'Fine-tuning に必要な自由度と intrinsic dimension',
    'LoRA で表せる重みの差分',
    'LoRA の初期化と最適化',
    'LoRA 原論文の実験結果',
    'まとめ',
    'References',
  ]);
});

it('includes all three figures in reading order', async () => {
  const { contentHtml } = await post;
  const names = [...contentHtml.matchAll(createArticleBlockRegex())].map(match => match[1]);
  expect(blockNames).toEqual(['search', 'read', 'factors']);
  expect(names).toEqual(blockNames);
});

it('numbers the figures and the table from the LoRA paper', async () => {
  const { contentHtml } = await post;
  const captions = [...contentHtml.matchAll(/<p class="article-caption">([図表] \d+)\./g)];
  expect(captions.map(match => match[1])).toEqual(['図 1', '図 2', '図 3', '表 1']);
  expect(contentHtml).toContain('原論文 Table 6');
});

it('renders the derivations as display math without KaTeX errors', async () => {
  const { contentHtml } = await post;
  expect(contentHtml).toContain('class="katex-display"');
  expect(contentHtml).not.toContain('katex-error');
});

it('links author-year citations directly to papers', async () => {
  const { contentHtml } = await post;
  const referencesStart = contentHtml.indexOf('>References</h2>');
  expect(referencesStart).toBeGreaterThan(0);
  const body = contentHtml.slice(0, referencesStart);
  const citations = [...body.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+ et al\.[^<]*)<\/a>/g)];
  const hu = 'https://arxiv.org/abs/2106.09685v2';
  const li = 'https://arxiv.org/abs/1804.08838';
  const aghajanyan = 'https://aclanthology.org/2021.acl-long.568/';
  expect(citations.map(m => [m[2], m[1]])).toEqual([
    ['Hu et al., 2021', hu],
    ['Hu et al. (2021)', hu],
    ['Li et al. (2018)', li],
    ['Li et al. (2018)', li],
    ['Aghajanyan et al. (2021)', aghajanyan],
    ['Aghajanyan et al., 2021', aghajanyan],
    ['Hu et al. (2021)', hu],
    ['Hu et al. (2021)', hu],
  ]);
  expect(body).toContain('Aghajanyan et al., 2021</a>)。');
});

it('links paper titles in References', async () => {
  const { contentHtml } = await post;
  const [, references] = contentHtml.split('>References</h2>');
  const papers = [...references!.matchAll(/<a [^>]*href="([^"]+)"[^>]*><em>[^<]+<\/em><\/a>/g)];
  expect(papers.map(m => m[1])).toEqual([
    'https://aclanthology.org/2021.acl-long.568/',
    'https://arxiv.org/abs/2106.09685v2',
    'https://arxiv.org/abs/1804.08838',
  ]);
});
