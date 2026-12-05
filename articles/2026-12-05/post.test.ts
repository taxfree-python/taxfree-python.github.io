import { afterEach, describe, expect, it, vi } from 'vitest';
import { blockNames } from './data';
import { createArticleBlockRegex } from '@/lib/article-blocks';
import { getPost, getPosts, getPostSlugs } from '@/lib/posts';

afterEach(() => vi.unstubAllEnvs());
const slug = '2026-12-05';

describe('2026-12-05 article integration', () => {
  it('embeds every figure as a registered block, in order, each with its caption', async () => {
    const post = await getPost(slug);
    expect(post.draft).toBe(false);
    const used = [...post.contentHtml.matchAll(createArticleBlockRegex())].map((match) => match[1]!);
    expect(used).toEqual([...blockNames]);
    expect(post.contentHtml.match(/<p class="article-caption">図 \d\./g)).toHaveLength(2);
  });

  it('is routed and listed in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(getPostSlugs().some((post) => post.slug === slug)).toBe(true);
    expect(getPosts().some((post) => post.slug === slug)).toBe(true);
  });
});
