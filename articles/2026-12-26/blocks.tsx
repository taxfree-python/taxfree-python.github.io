import type { ArticleBlocks } from '@/lib/article-blocks';
import type { blockNames } from './data';
import { ReadWrite, Spectrum } from './Geometry';
import { Tangent, Trajectory } from './Optimization';
import { SearchLine, Overlap } from './Subspaces';

export const blocks: Record<typeof blockNames[number], ArticleBlocks[string]> = {
  read: () => <ReadWrite />,
  spectrum: () => <Spectrum />,
  search: () => <SearchLine />,
  overlap: () => <Overlap />,
  trajectory: () => <Trajectory />,
  tangent: () => <Tangent />,
} satisfies ArticleBlocks;
