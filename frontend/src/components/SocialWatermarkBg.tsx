import React from 'react';

type PlatformKey =
  | 'instagram'
  | 'youtube'
  | 'facebook'
  | 'x'
  | 'tiktok'
  | 'whatsapp'
  | 'snapchat'
  | 'linkedin'
  | 'pinterest'
  | 'telegram';

interface WatermarkItem {
  platform: PlatformKey;
  left: string;
  top: string;
  size: number;
  rotate: number;
  opacity: number;
  blur: number;
  duration: number;
  delay: number;
  dx: number;
  dy: number;
  hideMobile?: boolean;
}

const WATERMARKS: WatermarkItem[] = [
  { platform: 'instagram', left: '5%', top: '7%', size: 84, rotate: -14, opacity: 0.085, blur: 0, duration: 14, delay: 0, dx: 12, dy: -10 },
  { platform: 'youtube', left: '28%', top: '12%', size: 68, rotate: 11, opacity: 0.07, blur: 1.1, duration: 17, delay: -4, dx: -10, dy: 12, hideMobile: true },
  { platform: 'tiktok', left: '56%', top: '6%', size: 76, rotate: -9, opacity: 0.08, blur: 0.5, duration: 15, delay: -2, dx: 14, dy: 8 },
  { platform: 'x', left: '82%', top: '10%', size: 52, rotate: 16, opacity: 0.07, blur: 0.8, duration: 18, delay: -7, dx: -12, dy: -8 },

  { platform: 'facebook', left: '14%', top: '31%', size: 58, rotate: 14, opacity: 0.065, blur: 1.4, duration: 19, delay: -5, dx: 10, dy: 14, hideMobile: true },
  { platform: 'whatsapp', left: '42%', top: '28%', size: 46, rotate: -17, opacity: 0.075, blur: 0.6, duration: 13, delay: -3, dx: -14, dy: -10 },
  { platform: 'snapchat', left: '70%', top: '32%', size: 88, rotate: 8, opacity: 0.085, blur: 0.4, duration: 16, delay: -8, dx: 10, dy: -14, hideMobile: true },
  { platform: 'linkedin', left: '90%', top: '36%', size: 48, rotate: -12, opacity: 0.065, blur: 1.3, duration: 20, delay: -1, dx: -8, dy: 10 },

  { platform: 'pinterest', left: '6%', top: '56%', size: 72, rotate: -18, opacity: 0.08, blur: 0.6, duration: 15, delay: -6, dx: 12, dy: -12 },
  { platform: 'telegram', left: '33%', top: '52%', size: 62, rotate: 12, opacity: 0.07, blur: 1.2, duration: 18, delay: -9, dx: -10, dy: 10, hideMobile: true },
  { platform: 'instagram', left: '62%', top: '57%', size: 40, rotate: 19, opacity: 0.065, blur: 1.6, duration: 12, delay: -2, dx: 8, dy: -12, hideMobile: true },
  { platform: 'youtube', left: '84%', top: '61%', size: 92, rotate: -11, opacity: 0.08, blur: 0.5, duration: 17, delay: -5, dx: -14, dy: 10 },

  { platform: 'tiktok', left: '18%', top: '81%', size: 54, rotate: 15, opacity: 0.075, blur: 0.7, duration: 14, delay: -4, dx: 10, dy: 12 },
  { platform: 'x', left: '46%', top: '79%', size: 66, rotate: -15, opacity: 0.065, blur: 1.5, duration: 19, delay: -7, dx: -12, dy: -10, hideMobile: true },
  { platform: 'whatsapp', left: '73%', top: '84%', size: 78, rotate: 9, opacity: 0.08, blur: 0.4, duration: 16, delay: -3, dx: 12, dy: -8 },
  { platform: 'telegram', left: '92%', top: '86%', size: 38, rotate: -19, opacity: 0.07, blur: 1.2, duration: 11, delay: -6, dx: -8, dy: 10, hideMobile: true },
];

const PlatformIcon: React.FC<{ platform: PlatformKey; size: number }> = ({ platform, size }) => {
  switch (platform) {
    case 'instagram':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <defs>
            <linearGradient id="ig-wm-grad" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F77737" />
              <stop offset="50%" stopColor="#E1306C" />
              <stop offset="100%" stopColor="#833AB4" />
            </linearGradient>
          </defs>
          <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke="url(#ig-wm-grad)" strokeWidth="2.1" />
          <circle cx="12" cy="12" r="4.2" stroke="url(#ig-wm-grad)" strokeWidth="2.1" />
          <circle cx="17.4" cy="6.6" r="1.3" fill="url(#ig-wm-grad)" />
        </svg>
      );
    case 'youtube':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <rect x="2" y="5" width="20" height="14" rx="4.2" fill="#FF0000" />
          <polygon points="10,8.7 16,12 10,15.3" fill="#FFFFFF" />
        </svg>
      );
    case 'facebook':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" fill="#1877F2" />
          <path
            d="M13.6 19.5v-6.7h2.2l.35-2.6H13.6V8.6c0-.76.22-1.28 1.32-1.28h1.36V5.02c-.24-.03-1.05-.1-1.99-.1-1.98 0-3.33 1.2-3.33 3.42v1.86H8.75v2.6h2.21v6.7h2.64Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'x':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z"
            fill="#1F2430"
          />
        </svg>
      );
    case 'tiktok':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M14.8 3c.32 2.24 1.65 3.68 3.9 3.95v2.68a6.4 6.4 0 0 1-3.85-1.27v6.18a5.45 5.45 0 1 1-4.7-5.4v2.77a2.72 2.72 0 1 0 1.95 2.61V3h2.7Z"
            fill="#EE1D52"
          />
          <path
            d="M14.1 3c.32 2.24 1.65 3.68 3.9 3.95v2.1a6.4 6.4 0 0 1-3.85-1.27v6.18a5.45 5.45 0 0 1-5.45 5.45 5.4 5.4 0 0 1-2.5-.61 5.45 5.45 0 0 0 7.15-5.17V3h.75Z"
            fill="#25F4EE"
          />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2.2a9.7 9.7 0 0 0-8.35 14.66L2.4 21.6l4.88-1.24A9.72 9.72 0 1 0 12 2.2Z"
            fill="#25D366"
          />
          <path
            d="M9.4 7.7c-.24-.53-.49-.54-.72-.55h-.62c-.21 0-.56.08-.85.4-.3.32-1.12 1.09-1.12 2.66 0 1.56 1.14 3.07 1.3 3.29.16.21 2.2 3.53 5.44 4.8 2.69 1.06 3.24.85 3.83.8.58-.05 1.88-.77 2.15-1.51.26-.74.26-1.38.18-1.51-.08-.13-.29-.21-.61-.37-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.72.16-.21.32-.82 1.03-1.01 1.24-.19.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.58-.95-.85-1.59-1.89-1.78-2.21-.18-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.18.21-.32.32-.53.1-.21.05-.4-.03-.56-.08-.16-.7-1.72-.98-2.34Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'snapchat':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3.2c-2.75 0-4.7 2.02-4.7 4.95v1.45c-.45.18-.94.15-1.28-.08a.85.85 0 0 0-1.12 1.24c.38.37 1.04.64 1.85.72-.22 1.33-1.22 2.48-2.6 3.05-.56.23-.6.98-.06 1.25.86.42 1.83.57 2.68.78.32.08.48.47.61.82.13.34.47.55.84.46.78-.18 1.56-.08 2.27.32.45.25.95.38 1.45.38s1-.13 1.45-.38c.71-.4 1.49-.5 2.27-.32.37.09.71-.12.84-.46.13-.35.29-.74.61-.82.85-.21 1.82-.36 2.68-.78.54-.27.5-1.02-.06-1.25-1.38-.57-2.38-1.72-2.6-3.05.81-.08 1.47-.35 1.85-.72a.85.85 0 0 0-1.12-1.24c-.34.23-.83.26-1.28.08V8.15C16.7 5.22 14.75 3.2 12 3.2Z"
            fill="#F5C800"
            stroke="#1F2430"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 'linkedin':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <rect x="2.5" y="2.5" width="19" height="19" rx="4" fill="#0A66C2" />
          <circle cx="7.4" cy="8.1" r="1.3" fill="#FFFFFF" />
          <rect x="6.2" y="10.4" width="2.4" height="7.4" rx="0.4" fill="#FFFFFF" />
          <path
            d="M11.1 10.4h2.3v1.05h.03c.32-.6 1.1-1.24 2.27-1.24 2.43 0 2.88 1.6 2.88 3.68v3.91h-2.4v-3.47c0-.83-.02-1.9-1.16-1.9-1.16 0-1.34.91-1.34 1.84v3.53h-2.4v-7.4h-.18Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'pinterest':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" fill="#E60023" />
          <path
            d="M12.2 6.3c-3.1 0-4.9 2.15-4.9 4.34 0 1.07.56 2.39 1.46 2.81.14.07.22.04.26-.1.03-.11.16-.62.22-.86.02-.08.01-.15-.05-.22-.3-.36-.53-1.02-.53-1.64 0-1.59 1.21-3.12 3.27-3.12 1.78 0 3.01 1.19 3.01 2.9 0 1.93-.97 3.27-2.23 3.27-.7 0-1.22-.58-1.05-1.29.2-.84.59-1.75.59-2.36 0-.54-.29-1-.9-1-.71 0-1.29.74-1.29 1.73 0 .63.21 1.06.21 1.06l-.86 3.64c-.25 1.08-.04 2.4-.02 2.53.02.08.11.1.16.04.07-.09.94-1.16 1.24-2.24.09-.32.49-1.91.49-1.91.24.46.96.87 1.72.87 2.26 0 3.89-2.08 3.89-4.66 0-2.46-2.12-4.76-5.2-4.76Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'telegram':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" fill="#229ED9" />
          <path
            d="M16.95 7.45 6.4 11.52c-.72.29-.71.69-.13.87l2.7.84 6.26-3.95c.3-.18.57-.08.34.12l-5.07 4.58-.19 2.86c.28 0 .4-.13.56-.28l1.35-1.31 2.81 2.07c.52.29.89.14 1.02-.48l1.84-8.68c.19-.76-.29-1.1-.94-.71Z"
            fill="#FFFFFF"
          />
        </svg>
      );
  }
};

export const SocialWatermarkBg: React.FC = () => {
  return (
    <div className="social-watermark-bg" aria-hidden="true">
      {WATERMARKS.map((item, idx) => (
        <div
          key={`${item.platform}-${idx}`}
          className={`social-watermark-item ${item.hideMobile ? 'watermark-hide-mobile' : ''}`}
          style={
            {
              left: item.left,
              top: item.top,
              opacity: item.opacity,
              filter: item.blur > 0 ? `blur(${item.blur}px)` : undefined,
              '--wm-rot': `${item.rotate}deg`,
              '--wm-dx': `${item.dx}px`,
              '--wm-dy': `${item.dy}px`,
              '--wm-dur': `${item.duration}s`,
              '--wm-delay': `${item.delay}s`,
            } as React.CSSProperties
          }
        >
          <PlatformIcon platform={item.platform} size={item.size} />
        </div>
      ))}
    </div>
  );
};

export default SocialWatermarkBg;
