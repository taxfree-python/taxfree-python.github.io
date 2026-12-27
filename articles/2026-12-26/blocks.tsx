import type { ArticleBlocks } from '@/lib/article-blocks';
import type { blockNames } from './data';
import { ReadWrite, Spectrum } from './Geometry';
import { Reflection } from './Reflection';
import { Representation } from './Representation';
import { SearchLine, Overlap } from './Subspaces';
import { Transfer } from './Transfer';

export const blocks: Record<typeof blockNames[number], ArticleBlocks[string]> = {
  read: () => <ReadWrite />,
  spectrum: () => <Spectrum />,
  search: () => <SearchLine />,
  overlap: () => <Overlap />,
  reflection: () => <Reflection />,
  representation: () => <Representation />,
  transfer: () => <Transfer />,
} satisfies ArticleBlocks;
