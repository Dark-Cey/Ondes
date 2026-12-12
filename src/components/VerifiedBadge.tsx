import React from 'react';

interface VerifiedBadgeProps {
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  label?: string;
}

export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  size = 'sm',
  className = '',
  label = 'Compte certifié Ondes Premium',
}) => {
  const dim =
    size === 'xs'
      ? 'h-3.5 w-3.5'
      : size === 'md'
      ? 'h-5 w-5'
      : 'h-4 w-4';

  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={dim}
        aria-hidden="true"
      >
        <path
          d="M12 2.25l2.38 1.62 2.86-.21 1.24 2.58 2.58 1.24-.21 2.86L22.47 12l-1.62 2.38.21 2.86-2.58 1.24-1.24 2.58-2.86-.21L12 22.47l-2.38-1.62-2.86.21-1.24-2.58-2.58-1.24.21-2.86L1.53 12l1.62-2.38-.21-2.86 2.58-1.24 1.24-2.58 2.86.21L12 2.25Z"
          fill="#0284C7"
        />
        <path
          d="M8.75 12.25l2.15 2.15 4.45-4.65"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
};
