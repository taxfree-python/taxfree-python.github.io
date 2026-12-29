'use client';

import { useState, type ReactNode } from 'react';
import styles from './Geometry.module.css';

export function Plot({ children }: { children: ReactNode }) {
  const [large, setLarge] = useState(false);
  return (
    <div className={`article-figure ${styles.plot}`}>
      <div className={styles.viewport}>
        <div className={large ? styles.large : undefined}>{children}</div>
      </div>
      <button type="button" aria-expanded={large} onClick={() => setLarge(!large)}>
        {large ? '全体を表示' : '拡大して横にスクロール'}
      </button>
    </div>
  );
}
