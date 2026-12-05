import type { ReactElement } from 'react';
import type { BlockName } from './data';
import type { ArticleBlocks } from '@/lib/article-blocks';

// The site is a static export with unoptimized images, so next/image adds nothing in this file.
/* eslint-disable @next/next/no-img-element */

/** Top image of https://openai.com/index/navier-stokes-solution/ (2026), quoted unmodified. */
function Blowup() {
  return (
    <img
      src="/images/posts/2026-12-05/openai-navier-stokes-hero.jpg"
      alt="内向きに渦を巻き、軸の方向に引き伸ばされる流れを描いた図"
      style={{ display: 'block', width: '100%', maxWidth: 480, height: 'auto', margin: '0 auto', borderRadius: 4 }}
    />
  );
}

/** Jan Cossiers, "Prometheus Carrying Fire" (public domain, Wikimedia Commons). */
function Prometheus() {
  return (
    <img
      src="/images/posts/2026-12-05/prometheus-cossiers.jpg"
      alt="火を持って逃げるプロメテウスの絵画"
      style={{ display: 'block', width: '100%', maxWidth: 420, height: 'auto', margin: '0 auto' }}
    />
  );
}

/** Blocks for content/posts/2026-12-05.md. */
export const blocks: Record<BlockName, () => ReactElement> = {
  blowup: Blowup,
  prometheus: Prometheus,
} satisfies ArticleBlocks;
