import { expect, it } from 'vitest';
import { createArticleBlockRegex } from '@/lib/article-blocks';
import { getPost } from '@/lib/posts';
import depth from '@/public/lora/depth.json';
import results from '@/public/lora/results.json';
import { blockNames } from './data';
import runs from './pca.json';

const post = getPost('2026-12-26');

it('starts each comparison from six perfect addition evaluations', () => {
  expect(depth.map(run => run.seed)).toEqual([42, 43, 44]);
  for (const { seed, architectures } of depth) {
    expect(Object.keys(architectures)).toEqual(['L2_D64', 'L4_D64', 'L2_D92']);
    for (const { pretrain } of Object.values(architectures)) {
      expect(pretrain.history.slice(-6).map(row => [row.step, row.add_train_acc, row.add_test_acc]))
        .toEqual([4500, 4600, 4700, 4800, 4900, 5000].map(step => [step, 1, 1]));
    }
    const run = results.find(r => r.seed === seed)!;
    expect(run.pretrain.history).toEqual(architectures.L2_D64.pretrain.history);
  }
});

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

it('keeps the number embeddings fixed under LoRA for each experimental seed', () => {
  expect(runs.map(run => run.seed)).toEqual([42, 43, 44]);
  for (const { layers } of runs) {
    const { panels } = layers[0]!;
    expect(panels.sub_lora_r4).toEqual(panels.before);
    expect(panels.mul_lora_r4).toEqual(panels.before);
  }
});
