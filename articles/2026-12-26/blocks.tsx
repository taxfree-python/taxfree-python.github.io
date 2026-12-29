import Image from 'next/image';
import type { ArticleBlocks } from '@/lib/article-blocks';
import type { blockNames } from './data';
import { LoRAFactors, WeightUpdates } from './Geometry';
import { Plot } from './Plot';
import { Reflection } from './Reflection';
import { TransferMovie } from './TransferMovie';
import { SubspaceComparison } from './Subspaces';

export const blocks: Record<typeof blockNames[number], ArticleBlocks[string]> = {
  read: () => <WeightUpdates />,
  factors: () => <LoRAFactors />,
  search: () => <SubspaceComparison />,
  reflection: () => <Reflection />,
  reuse: () => <Plot><Image src="/images/2026-12-26/measured/reuse.svg"
    alt="事前学習で選んだ 8 次元の成分を除くと、modular subtraction の validation accuracy は 3 seed の平均で Full FT が 24.5 ポイント、Dense が 96.2 ポイント低下"
    width={900} height={530} style={{ width: '100%', height: 'auto' }} /></Plot>,
  transfer: () => <TransferMovie />,
  readout: () => <Plot><Image src="/images/2026-12-26/measured/readout.svg"
    alt="事前学習後に選んだ 4 平面の成分を残すと modular subtraction の正解率は 97.4〜99.8%、取り除くと 1.0〜3.2%"
    width={900} height={380} style={{ width: '100%', height: 'auto' }} /></Plot>,
  compression: () => <Plot><Image src="/images/2026-12-26/measured/dense_rank.svg"
    alt="modular subtraction の rank 16 で LoRA の正解率は 99.7%、Dense の更新を SVD で圧縮すると 10.6%"
    width={900} height={354} style={{ width: '100%', height: 'auto' }} /></Plot>,
  curves: () => <Plot><Image src="/images/2026-12-26/measured/transfer_curves.svg"
    alt="各手法で 10,000 step までの validation accuracy を比較。線は 3 seed の平均、帯は最小値と最大値の範囲"
    width={900} height={740} style={{ width: '100%', height: 'auto' }} /></Plot>,
  fraction: () => <Plot><Image src="/images/2026-12-26/measured/fraction10k.svg"
      alt="modular addition の train の割合ごとの train loss と validation loss"
      width={900} height={620} style={{ width: '100%', height: 'auto' }} /></Plot>,
} satisfies ArticleBlocks;
