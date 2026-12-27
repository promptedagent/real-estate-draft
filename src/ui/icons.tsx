import type { ReactNode } from 'react';

const icon = (children: ReactNode) =>
  function Icon() {
    return (
      <svg className="icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" aria-hidden="true">
        {children}
      </svg>
    );
  };

export const IconBack = icon(<path d="M16 10H4.5M9 5l-5 5 5 5" />);
export const IconUp = icon(<path d="M10 16V4.5M5 9l5-5 5 5" />);
export const IconDown = icon(<path d="M10 4v11.5M5 11l5 5 5-5" />);
export const IconPlus = icon(<path d="M10 4v12M4 10h12" />);
export const IconMinus = icon(<path d="M4 10h12" />);
export const IconClose = icon(<path d="m5 5 10 10M15 5 5 15" />);
export const IconReset = icon(<path d="M4.4 11.5A5.8 5.8 0 1 0 6 6.2M6.2 2.8v3.6h3.6" />);
export const IconFull = icon(<path d="M3.5 7.5v-4h4M12.500 3.500h4v4M16.500 12.500v4h-4M7.500 16.500h-4v-4" />);
export const IconShrink = icon(<path d="M7.500 3.500v4h-4M16.500 7.500h-4v-4M12.500 16.500v-4h4M3.500 12.500h4v4" />);
export const IconMoon = icon(<path d="M15.800 12.200A6.600 6.600 0 0 1 7.800 4.200a6.600 6.600 0 1 0 8 8Z" />);
export const IconSun = icon(
  <>
    <circle cx="10" cy="10" r="3.300" />
    <path d="M10 2.500v1.600M10 15.900v1.600M2.500 10h1.600M15.900 10h1.600M4.700 4.700l1.100 1.100M14.200 14.200l1.100 1.100M15.300 4.700l-1.100 1.100M5.800 14.200l-1.100 1.100" />
  </>,
);
