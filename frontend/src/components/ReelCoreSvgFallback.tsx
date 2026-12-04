import React from 'react';

/**
 * Plain SVG fallback displaying social media platform icons when WebGL is unavailable or loading.
 */
export const ReelCoreSvgFallback: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: 0.72,
      }}
    >
      <svg
        width="320"
        height="320"
        viewBox="0 0 320 320"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="ig-fb-grad" x1="115" y1="205" x2="205" y2="115" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F77737" />
            <stop offset="50%" stopColor="#E1306C" />
            <stop offset="100%" stopColor="#833AB4" />
          </linearGradient>
        </defs>

        {/* Center Instagram Badge */}
        <rect x="115" y="115" width="90" height="90" rx="22" fill="url(#ig-fb-grad)" />
        <rect x="132" y="132" width="56" height="56" rx="15" stroke="#FFFFFF" strokeWidth="5" />
        <circle cx="160" cy="160" r="14" stroke="#FFFFFF" strokeWidth="5" />
        <circle cx="177" cy="143" r="4" fill="#FFFFFF" />

        {/* Top-Left Facebook */}
        <circle cx="72" cy="88" r="28" fill="#1877F2" />
        <path
          d="M76 105V90h5l.8-6H76v-3.8c0-1.7.5-2.9 3-2.9h3v-5.2c-.5-.1-2.3-.2-4.4-.2-4.4 0-7.4 2.7-7.4 7.6V84h-5v6h5v15h5.8Z"
          fill="#FFFFFF"
        />

        {/* Top-Right YouTube */}
        <rect x="220" y="64" width="60" height="44" rx="12" fill="#FF0000" />
        <polygon points="244,77 262,86 244,95" fill="#FFFFFF" />

        {/* Bottom-Left X */}
        <circle cx="76" cy="236" r="26" fill="#1F2430" />
        <path d="M84 224h5l-11 12 12 16h-9.5l-6.8-9-7.8 9H61l11.5-13L61 224h9.6l6.2 8.2 7.2-8.2Z" fill="#FFFFFF" />

        {/* Bottom-Right WhatsApp */}
        <circle cx="246" cy="234" r="27" fill="#25D366" />
        <circle cx="246" cy="234" r="14" stroke="#FFFFFF" strokeWidth="4" />
      </svg>
    </div>
  );
};

export default ReelCoreSvgFallback;
