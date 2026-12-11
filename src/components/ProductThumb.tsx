import { Package } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getStationeryImage } from '../utils/stationeryAssets';

interface ProductThumbProps {
  name: string;
  category?: string;
  icon?: string;
  imageUrl?: string;
  imageDataUrl?: string;
  sizeClassName?: string;
  imgClassName?: string;
}

export function ProductThumb({
  name,
  category = '',
  icon,
  imageUrl,
  imageDataUrl,
  sizeClassName = 'w-10 h-10',
  imgClassName = 'w-8 h-8',
}: ProductThumbProps) {
  const [customFailed, setCustomFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  const { src: fallbackSrc, alt } = getStationeryImage(name, category, icon);
  const customSrc = (imageDataUrl || imageUrl || '').trim();
  const useCustom = Boolean(customSrc) && !customFailed;
  const activeSrc = useCustom ? customSrc : fallbackSrc;

  useEffect(() => {
    setCustomFailed(false);
    setFallbackFailed(false);
  }, [imageUrl, imageDataUrl, fallbackSrc]);

  return (
    <span
      className={`${sizeClassName} rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 inline-flex items-center justify-center shrink-0 overflow-hidden`}
    >
      {fallbackFailed && !useCustom ? (
        <Package className="w-4 h-4 text-[#1976F3] dark:text-blue-400" />
      ) : (
        <img
          src={activeSrc}
          alt={useCustom ? name || alt : alt}
          className={
            useCustom
              ? 'w-full h-full object-cover select-none'
              : `${imgClassName} object-contain select-none`
          }
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => {
            if (useCustom) {
              setCustomFailed(true);
            } else {
              setFallbackFailed(true);
            }
          }}
        />
      )}
    </span>
  );
}
