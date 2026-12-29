import { expect, it } from 'vitest';
import { createArticleBlockRegex } from '@/lib/article-blocks';
import { getPost } from '@/lib/posts';
import { blockNames } from './data';

const post = getPost('2026-12-26');

it('includes the explanatory figures and measured animation in reading order', async () => {
  const { contentHtml } = await post;
  const names = [...contentHtml.matchAll(createArticleBlockRegex())].map(match => match[1]);
  expect(blockNames).toEqual(['search', 'read', 'factors', 'reflection',
    'curves', 'reuse', 'transfer', 'readout', 'compression', 'fraction']);
  expect(names).toEqual(blockNames);
});

it('numbers explanatory and measured figures consecutively', async () => {
  const { contentHtml } = await post;
  const captions = [...contentHtml.matchAll(/<p class="article-caption">図 (\d+)\./g)];
  expect(captions.map(match => match[1])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  expect(contentHtml).not.toMatch(/仮データ|TBD/);
});

it('keeps the two-level header aligned with the five accuracy table columns', async () => {
  const { contentHtml } = await post;
  const table = contentHtml.split('表 7.')[1]!.split('</table>')[0]!;
  expect(table).toMatch(/<th rowspan="2"[^>]*>手法<\/th>/);
  expect([...table.matchAll(/<th colspan="2"[^>]*>([^<]+)<\/th>/g)].map(m => m[1])).toEqual([
    'modular subtraction', 'modular multiplication',
  ]);
});

it('numbers tables consecutively through the appendix', async () => {
  const { contentHtml } = await post;
  const captions = [...contentHtml.matchAll(/<p class="article-caption">表 ([^.]+)\./g)];
  expect(captions.map(match => match[1])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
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

it('keeps the transfer protocol separate from the LoRA paper', async () => {
  const { contentHtml } = await post;
  const paper = contentHtml.indexOf('>LoRA 原論文の実験結果</h2>');
  const setup = contentHtml.indexOf('>実験設定</h3>');
  const results = contentHtml.indexOf('>転移実験の結果</h2>');
  expect(paper).toBeGreaterThan(0);
  expect(setup).toBeGreaterThan(paper);
  expect(results).toBeGreaterThan(setup);
  expect(contentHtml.slice(paper, setup)).toContain('WikiSQL');
  expect(contentHtml.slice(0, setup)).not.toMatch(/Kaiming uniform|AdamW/);
  expect(contentHtml.slice(setup, results)).toContain('Kaiming uniform');
});

it('separates observed geometry, compression, and transfer', async () => {
  const { contentHtml } = await post;
  const start = contentHtml.indexOf('>転移実験の結果</h2>');
  const end = contentHtml.indexOf('>考察</h2>');
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const results = contentHtml.slice(start, end);
  const headings = [...results.matchAll(/<h[23]\b[^>]*>(.*?)<\/h[23]>/g)].map(m => m[1]);
  expect(headings).toEqual([
    '事前学習の結果と入力変換による引き算',
    'Full FT、Dense、LoRA の転移先での accuracy',
    '事前学習で獲得した表現の再利用',
    'LoRA による modular subtraction の学習に伴う内部表現の変化',
    '内部表現の広がりと差ごとのばらつき',
    '事前学習で獲得した Fourier 成分と modular subtraction の予測',
    'LoRA と学習後の SVD 圧縮の比較',
  ]);
  const limitations = contentHtml.indexOf('>Limitation</h2>');
  expect(limitations).toBeGreaterThan(end);
  const tail = contentHtml.slice(limitations);
  expect([...tail.matchAll(/<h2\b[^>]*>(.*?)<\/h2>/g)].map(m => m[1])).toEqual(['Appendix']);
  expect(tail.indexOf('data-block="fraction"')).toBeGreaterThan(tail.indexOf('>Appendix</h2>'));
  expect(results).toContain('data-block="compression"');
});

it('omits the authors’ notebook', async () => {
  const { contentHtml } = await post;
  expect(contentHtml).not.toMatch(/notebook|\.ipynb/i);
});
