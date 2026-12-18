import { useId } from 'react';

interface StorefrontBrandLogoProps {
  storeName: string;
  size?: 'header' | 'footer';
  newYearMode?: boolean;
}

export function StorefrontBrandLogo({
  storeName,
  size = 'header',
  newYearMode = false,
}: StorefrontBrandLogoProps) {
  const isHeader = size === 'header';
  const showFestive = isHeader && newYearMode;
  const clipId = useId();

  return (
    <span className="group inline-flex items-center gap-2.5 sm:gap-3 whitespace-nowrap shrink-0 select-none">
      {/* Bespoke Stationery Emblem: Folded Page + Geometric M + Fountain Pen Nib */}
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`${
          isHeader
            ? 'w-9 h-9 sm:w-10 sm:h-10 animate-brand-frame'
            : 'w-8 h-8'
        } shrink-0 transition-transform duration-150 ease-out group-hover:-translate-y-0.5`}
      >
        {isHeader ? (
          <defs>
            <clipPath id={clipId}>
              <path d="M9 2H28L38 12V31C38 34.866 34.866 38 31 38H9C5.13401 38 2 34.866 2 31V9C2 5.13401 5.13401 2 9 2Z" />
            </clipPath>
          </defs>
        ) : null}

        {/* Architectural Notebook Frame with Cut Top-Right Corner */}
        <path
          d="M9 2H28L38 12V31C38 34.866 34.866 38 31 38H9C5.13401 38 2 34.866 2 31V9C2 5.13401 5.13401 2 9 2Z"
          className="fill-[#0B132B] dark:fill-[#1D4ED8]"
        />

        {/* Folded Page Dog-Ear Accent */}
        <path
          d="M28 2V9C28 10.6569 29.3431 12 31 12H38L28 2Z"
          className="fill-[#2563EB] dark:fill-[#60A5FA]"
        />

        {/* Refined New Year Golden-Icy 6-Point Snowflake Crest */}
        {showFestive ? (
          <g className="animate-snowflake-spin motion-reduce:animate-none">
            <path
              d="M9 5.5V12.5M5.97 7.25L12.03 10.75M12.03 7.25L5.97 10.75"
              stroke="#FCD34D"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
            <circle cx="9" cy="9" r="1.05" fill="#FEF3C7" />
          </g>
        ) : null}

        {/* Fountain Pen Nib Nested Above the Monogram */}
        <g className={isHeader ? 'animate-brand-nib' : ''}>
          <g className="transition-transform duration-150 ease-out group-hover:translate-y-0.5">
            <path
              d="M20 7.2L23.8 13L20 18.2L16.2 13L20 7.2Z"
              className="fill-[#38BDF8]"
            />
            <circle cx="20" cy="12.6" r="1.15" fill="white" />
            <path
              d="M20 13.7V18.2"
              stroke="white"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* Bold Architectural "M" / Open-Book Spine (draws itself on load) */}
        <path
          d="M9.5 28.5V15L20 23.8L30.5 15V28.5"
          pathLength={100}
          stroke="white"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={isHeader ? 'animate-brand-m' : ''}
        />

        {/* Subtle Drafting Ruler Scale along Bottom */}
        <path
          d="M8.5 33.8H31.5"
          stroke="white"
          strokeOpacity="0.25"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <path
          d="M11.5 32.1V33.8M15.75 32.6V33.8M20 32.1V33.8M24.25 32.6V33.8M28.5 32.1V33.8"
          stroke="white"
          strokeOpacity="0.38"
          strokeWidth="1.1"
          strokeLinecap="round"
        />

        {/* Crisp Light Sheen Sweep on Initial Entrance */}
        {isHeader ? (
          <g clipPath={`url(#${clipId})`} pointerEvents="none">
            <polygon
              points="0,0 11,0 -1,40 -12,40"
              fill="white"
              fillOpacity="0.28"
              className="animate-brand-sheen"
            />
          </g>
        ) : null}
      </svg>

      {/* Editorial Wordmark + Signature Pen-Stroke Underline */}
      <span
        className={`inline-flex flex-col justify-center ${
          isHeader ? 'animate-brand-wordmark' : ''
        }`}
      >
        <span className="inline-flex items-start gap-1">
          <span
            className={`font-display font-extrabold tracking-[-0.03em] leading-none text-[#0B132B] dark:text-white ${
              isHeader ? 'text-[19px] sm:text-[22px]' : 'text-lg'
            }`}
          >
            {storeName}
          </span>
          {showFestive ? (
            <svg
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="w-3 h-3 -mt-0.5 shrink-0 text-[#38BDF8] dark:text-amber-300"
            >
              <path
                d="M8 1.5V14.5M2.37 4.75L13.63 11.25M13.63 4.75L2.37 11.25"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="8" cy="8" r="1.25" fill="#F59E0B" />
            </svg>
          ) : null}
        </span>

        {/* Signature two-tone ink-stroke rule (sweeps on load + extends on hover) */}
        <span
          aria-hidden="true"
          className={`mt-1.5 relative block h-[2.5px] w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700/80 ${
            isHeader ? 'animate-brand-ink' : ''
          }`}
        >
          <span className="absolute inset-y-0 left-0 w-6 rounded-full bg-[#2563EB] dark:bg-[#38BDF8]" />
          <span
            className={`absolute inset-y-0 left-6 right-0 origin-left scale-x-50 transition-transform duration-200 ease-out group-hover:scale-x-100 ${
              showFestive
                ? 'bg-gradient-to-r from-[#0B132B] via-[#38BDF8] to-[#F59E0B] dark:from-blue-400 dark:via-sky-300 dark:to-amber-300'
                : 'bg-[#0B132B] dark:bg-blue-400'
            }`}
          />
        </span>
      </span>
    </span>
  );
}
