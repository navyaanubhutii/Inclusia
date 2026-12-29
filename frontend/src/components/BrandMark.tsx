import React from 'react';

/** Complementary mark: visible brand names and button labels provide accessible names. */
export const BrandMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <img
    src="/favicon.svg"
    alt=""
    aria-hidden="true"
    width={64}
    height={64}
    draggable={false}
    className={`inclusia-mark shrink-0 ${className}`}
  />
);
