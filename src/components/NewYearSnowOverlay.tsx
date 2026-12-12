import type { CSSProperties } from 'react';

interface NewYearSnowOverlayProps {
  enabled: boolean;
}

interface SnowFlakeSpec {
  id: number;
  left: string;
  size: number;
  duration: string;
  delay: string;
  drift: string;
  rot: string;
  opacity: number;
  kind: 'crystal' | 'mote';
}

const SNOWFLAKES: SnowFlakeSpec[] = [
  { id: 1, left: '4%', size: 12, duration: '12.5s', delay: '-2s', drift: '22px', rot: '180deg', opacity: 0.7, kind: 'crystal' },
  { id: 2, left: '8%', size: 5, duration: '10.2s', delay: '-7s', drift: '-16px', rot: '90deg', opacity: 0.55, kind: 'mote' },
  { id: 3, left: '13%', size: 14, duration: '14.5s', delay: '-4s', drift: '28px', rot: '240deg', opacity: 0.65, kind: 'crystal' },
  { id: 4, left: '18%', size: 6, duration: '11.4s', delay: '-9s', drift: '-20px', rot: '120deg', opacity: 0.5, kind: 'mote' },
  { id: 5, left: '23%', size: 11, duration: '13.2s', delay: '-1s', drift: '18px', rot: '-190deg', opacity: 0.6, kind: 'crystal' },
  { id: 6, left: '28%', size: 4.5, duration: '9.6s', delay: '-5.5s', drift: '14px', rot: '90deg', opacity: 0.45, kind: 'mote' },
  { id: 7, left: '33%', size: 15, duration: '15.2s', delay: '-11s', drift: '-26px', rot: '260deg', opacity: 0.68, kind: 'crystal' },
  { id: 8, left: '38%', size: 5.5, duration: '10.8s', delay: '-3.5s', drift: '16px', rot: '110deg', opacity: 0.52, kind: 'mote' },
  { id: 9, left: '43%', size: 12, duration: '13.8s', delay: '-8.2s', drift: '-18px', rot: '-210deg', opacity: 0.62, kind: 'crystal' },
  { id: 10, left: '48%', size: 5, duration: '9.9s', delay: '-6s', drift: '20px', rot: '140deg', opacity: 0.48, kind: 'mote' },
  { id: 11, left: '53%', size: 13, duration: '14s', delay: '-0.8s', drift: '-22px', rot: '220deg', opacity: 0.66, kind: 'crystal' },
  { id: 12, left: '58%', size: 6, duration: '11.8s', delay: '-10s', drift: '15px', rot: '95deg', opacity: 0.52, kind: 'mote' },
  { id: 13, left: '63%', size: 11, duration: '12.2s', delay: '-4.8s', drift: '-24px', rot: '-180deg', opacity: 0.64, kind: 'crystal' },
  { id: 14, left: '68%', size: 4.5, duration: '9.4s', delay: '-7.6s', drift: '12px', rot: '80deg', opacity: 0.45, kind: 'mote' },
  { id: 15, left: '73%', size: 14, duration: '14.8s', delay: '-12s', drift: '25px', rot: '250deg', opacity: 0.66, kind: 'crystal' },
  { id: 16, left: '78%', size: 5.5, duration: '10.6s', delay: '-2.6s', drift: '-15px', rot: '120deg', opacity: 0.54, kind: 'mote' },
  { id: 17, left: '83%', size: 12, duration: '13.4s', delay: '-6.5s', drift: '20px', rot: '-200deg', opacity: 0.62, kind: 'crystal' },
  { id: 18, left: '88%', size: 5, duration: '11s', delay: '-9.4s', drift: '-18px', rot: '100deg', opacity: 0.48, kind: 'mote' },
  { id: 19, left: '93%', size: 13, duration: '14.2s', delay: '-3.1s', drift: '-20px', rot: '210deg', opacity: 0.68, kind: 'crystal' },
  { id: 20, left: '97%', size: 4.5, duration: '9.8s', delay: '-5s', drift: '-14px', rot: '90deg', opacity: 0.46, kind: 'mote' },
  { id: 21, left: '16%', size: 10, duration: '15.6s', delay: '-13s', drift: '16px', rot: '160deg', opacity: 0.56, kind: 'crystal' },
  { id: 22, left: '36%', size: 10, duration: '14.6s', delay: '-14s', drift: '-16px', rot: '-160deg', opacity: 0.58, kind: 'crystal' },
  { id: 23, left: '61%', size: 10, duration: '15s', delay: '-11.5s', drift: '18px', rot: '175deg', opacity: 0.58, kind: 'crystal' },
  { id: 24, left: '81%', size: 10, duration: '13.6s', delay: '-8.8s', drift: '-14px', rot: '-175deg', opacity: 0.56, kind: 'crystal' },
];

export function NewYearSnowOverlay({ enabled }: NewYearSnowOverlayProps) {
  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none motion-reduce:hidden"
    >
      {SNOWFLAKES.map((flake) => {
        const style = {
          left: flake.left,
          top: '-24px',
          '--snow-duration': flake.duration,
          '--snow-delay': flake.delay,
          '--snow-drift': flake.drift,
          '--snow-rot': flake.rot,
          '--snow-opacity': flake.opacity,
        } as CSSProperties;

        if (flake.kind === 'mote') {
          return (
            <span
              key={flake.id}
              style={{
                ...style,
                width: `${flake.size}px`,
                height: `${flake.size}px`,
              }}
              className="absolute rounded-full bg-[#60A5FA]/50 dark:bg-white/60 animate-snowfall"
            />
          );
        }

        return (
          <svg
            key={flake.id}
            viewBox="0 0 24 24"
            fill="none"
            width={flake.size}
            height={flake.size}
            style={style}
            className="absolute text-[#4B8BF5]/60 dark:text-sky-100/65 animate-snowfall"
          >
            <path
              d="M12 2V22M3.34 7L20.66 17M20.66 7L3.34 17"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinecap="round"
            />
            <path
              d="M9.6 4.4L12 6.6L14.4 4.4M9.6 19.6L12 17.4L14.4 19.6M4.8 10.2L7.4 9.3L6.6 6.7M19.2 13.8L16.6 14.7L17.4 17.3M17.4 6.7L16.6 9.3L19.2 10.2M6.6 17.3L7.4 14.7L4.8 13.8"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
    </div>
  );
}
