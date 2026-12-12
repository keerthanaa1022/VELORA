import React, { useState } from 'react';

const FALLBACK_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <rect width="800" height="500" fill="#183D35"/>
      <rect x="40" y="40" width="720" height="420" fill="none" stroke="#B99B72" stroke-width="1.5" opacity="0.6"/>
      <text x="400" y="240" text-anchor="middle" fill="#F5F1E8" font-family="Georgia, serif" font-size="42" letter-spacing="8">VELORA</text>
      <text x="400" y="280" text-anchor="middle" fill="#D8DCCB" font-family="sans-serif" font-size="14" letter-spacing="3">HOTELS &amp; RESORTS</text>
    </svg>`
  );

export default function ImageWithFallback({ src, alt, className = '', ...props }) {
  const [imgSrc, setImgSrc] = useState(src || FALLBACK_SVG);

  return (
    <img
      src={imgSrc}
      alt={alt}
      loading="lazy"
      onError={() => {
        if (imgSrc !== FALLBACK_SVG) setImgSrc(FALLBACK_SVG);
      }}
      className={className}
      {...props}
    />
  );
}
