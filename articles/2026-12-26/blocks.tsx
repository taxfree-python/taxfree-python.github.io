import type { ArticleBlocks } from '@/lib/article-blocks';
import type { blockNames } from './data';
import { LoRAFactors, WeightUpdates } from './Geometry';
import { SubspaceComparison } from './Subspaces';

export const blocks: Record<typeof blockNames[number], ArticleBlocks[string]> = {
  search: () => <SubspaceComparison />,
  read: () => <WeightUpdates />,
  factors: () => <LoRAFactors />,
} satisfies ArticleBlocks;
