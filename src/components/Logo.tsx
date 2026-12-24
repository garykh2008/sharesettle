import React from 'react';

// 品牌標誌：撕成兩半的收據 (與 public/favicon.svg 同圖案)，顏色隨主題變化
export const Logo: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="80 76 352 352" aria-hidden="true" style={{ flexShrink: 0 }}>
    <g strokeWidth="16" strokeLinejoin="round">
      <g transform="translate(-26 8) rotate(-5 200 250)">
        <path d="M150 96H256L236 136 268 176 236 216 268 256 236 296 268 336 246 384 220 408 185 380 150 408Z" fill="var(--accent-from)" stroke="var(--accent-from)" />
        <path d="M166 150h54M166 206h30M166 262h50M166 318h34" stroke="var(--bg-modal)" strokeWidth="24" strokeLinecap="round" />
      </g>
      <g transform="translate(30 8) rotate(5 312 250)">
        <path d="M362 96H256L236 136 268 176 236 216 268 256 236 296 268 336 246 384 292 408 327 380 362 408Z" fill="var(--accent-to)" stroke="var(--accent-to)" />
        <path d="M322 150h24M300 206h46M322 262h24M306 318h40" stroke="var(--bg-modal)" strokeWidth="24" strokeLinecap="round" />
      </g>
    </g>
  </svg>
);
