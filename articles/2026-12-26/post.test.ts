import { expect, it } from 'vitest';
import { createArticleBlockRegex } from '@/lib/article-blocks';
import { getPost } from '@/lib/posts';
import reference from '@/public/lora/reference.json';
import results from '@/public/lora/results.json';
import { blockNames } from './data';

type Row = { step: number; train: number; test: number };
type ReferenceRun = { seed: number; T_train: number; T_test: number; history: Row[] };
type Run = {
  seed: number;
  task: string;
  method: string;
  history: Row[];
  source: { seed: number; sha256: string } | null;
  trainable: number;
  checkpoint?: number;
};

const SEEDS = [0, 1, 2, 3, 4];
const THRESHOLD = 0.99;
const RANKS = new Map([['r1', 1], ['r4', 4], ['r16', 16]]);
const METHODS = ['scratch', 'full', ...RANKS.keys()];
const EXPECTED_RUNS = [
  'add/scratch',
  ...['sub', 'mul'].flatMap(task => METHODS.map(method => `${task}/${method}`)),
];
const TRANSFER_STEPS = Array.from({ length: 34 }, (_, i) => i * 2000);

const post = getPost('2026-12-26');

function firstCrossing(history: Row[], split: 'train' | 'test') {
  return history.find(row => row[split] >= THRESHOLD)?.step;
}

function checkReference(runs: ReferenceRun[]) {
  expect(runs.map(run => run.seed)).toEqual(SEEDS);
  for (const { T_train, T_test, history } of runs) {
    expect(firstCrossing(history, 'train')).toBe(T_train);
    expect(firstCrossing(history, 'test')).toBe(T_test);
    expect(history.at(-1)!.step).toBe(T_test);
  }
}

function checkRunSet(runs: Run[]) {
  const actual = runs.map(run => `${run.seed}/${run.task}/${run.method}`);
  const expected = SEEDS.flatMap(seed => EXPECTED_RUNS.map(name => `${seed}/${name}`));
  expect(actual.sort()).toEqual(expected.sort());
}

function checkAddition(runs: Run[]) {
  for (const { history, checkpoint } of runs.filter(run => run.task === 'add')) {
    const first = history.find(row => Math.min(row.train, row.test) >= THRESHOLD)!;
    expect(first.step).toBe(checkpoint);
    expect(history.at(-1)!.step).toBe(first.step + 10000);
  }
}

function checkSchedule(runs: Run[]) {
  for (const { history } of runs.filter(run => run.task !== 'add')) {
    expect(history.map(row => row.step)).toEqual(TRANSFER_STEPS);
  }
}

function checkSources(runs: Run[]) {
  for (const run of runs.filter(run => run.method === 'scratch')) {
    expect(run.source).toBeNull();
  }
  for (const seed of SEEDS) {
    const transfers = runs.filter(run => run.seed === seed && run.method !== 'scratch');
    for (const { source } of transfers) {
      expect(source).toEqual({ seed, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    }
    expect(new Set(transfers.map(run => run.source!.sha256)).size).toBe(1);
  }
}

function checkLoraParameters(runs: Run[]) {
  for (const { method, trainable } of runs) {
    const rank = RANKS.get(method);
    if (rank !== undefined) expect(trainable).toBe(9216 * rank);
  }
}

it('records the reference runs up to the first test accuracy of 99%', () => {
  checkReference(reference);
});

it('covers every task and method once per seed', () => {
  checkRunSet(results);
});

it('starts transfers from addition checkpoints with at least 99% accuracy', () => {
  checkAddition(results);
});

it('evaluates subtraction and multiplication every 2,000 steps up to 66,000', () => {
  checkSchedule(results);
});

it('shares one addition checkpoint across the transfers of each seed', () => {
  checkSources(results);
});

it('trains 9,216 LoRA parameters per rank', () => {
  checkLoraParameters(results);
});

it('pairs the seven LoRA figures with their captions in reading order', async () => {
  const { contentHtml } = await post;
  const names = [...contentHtml.matchAll(createArticleBlockRegex())].map(match => match[1]);
  expect(names).toHaveLength(7);
  expect(names).toEqual(blockNames);
  const captions = [...contentHtml.matchAll(/<p class="article-caption">図 (\d+)\./g)];
  expect(captions.map(match => match[1])).toEqual(['1', '2', '3', '4', '5', '6', '7']);
});

it('renders the derivations as display math without KaTeX errors', async () => {
  const { contentHtml } = await post;
  expect(contentHtml).toContain('class="katex-display"');
  expect(contentHtml).not.toContain('katex-error');
});
