import React from 'react';
import { ServiceItem, ProductItem, BannerItem } from '../../types';
import { Scissors, Sparkles, Flower2, Eye, Palette, Droplets } from 'lucide-react';

export const BrandLogo: React.FC<{
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  logoDataUrl?: string;
  name?: string;
  tagline?: string;
}> = ({ size = 'md', showText = true, logoDataUrl, name = 'Beleza & Estilo', tagline = 'Salão de Beleza' }) => {
  const dim = { sm: 34, md: 48, lg: 84, xl: 120 }[size];

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      {logoDataUrl ? (
        <div
          className="rounded-full overflow-hidden border border-[#C9A449]/60 shadow-[0_8px_24px_-6px_rgba(201,164,73,0.45)]"
          style={{ width: dim, height: dim }}
        >
          <img src={logoDataUrl} alt={name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
        </div>
      ) : (
        <svg
          width={dim}
          height={dim}
          viewBox="0 0 120 120"
          fill="none"
          aria-label={name}
          className="drop-shadow-[0_6px_18px_rgba(201,164,73,0.35)] shrink-0"
        >
          <defs>
            <linearGradient id="goldEmblem" x1="15" y1="10" x2="105" y2="112" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F6E3A6" />
              <stop offset="48%" stopColor="#C9A449" />
              <stop offset="100%" stopColor="#8E6B1E" />
            </linearGradient>
            <radialGradient id="haloGlow" cx="50%" cy="46%" r="50%">
              <stop offset="0%" stopColor="#C9A449" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#C9A449" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="60" cy="60" r="54" fill="url(#haloGlow)" />
          <circle cx="60" cy="60" r="50" stroke="url(#goldEmblem)" strokeWidth="1.2" strokeOpacity="0.45" />
          {/* Crown */}
          <path
            d="M44 33 L49 21 L60 28 L71 21 L76 33 Z"
            fill="url(#goldEmblem)"
            stroke="#FFF1C2"
            strokeWidth="0.6"
          />
          <circle cx="49" cy="19.5" r="2" fill="#F6E3A6" />
          <circle cx="60" cy="17.5" r="2.3" fill="#F6E3A6" />
          <circle cx="71" cy="19.5" r="2" fill="#F6E3A6" />
          {/* Stylized Beauty Silhouette & Flowing Hair */}
          <path
            d="M62 39 C47 39 36 52 38 69 C39 78 44 86 50 92 C44 82 46 67 54 57 C57 53 62 50 67 50 C63 54 61 59 61 65 C61 69 65 73 63 77 C61 81 58 83 56 86 C65 86 73 80 76 70 C81 54 75 39 62 39 Z"
            fill="url(#goldEmblem)"
          />
          <path
            d="M45 48 C34 55 29 70 34 86 C36 93 43 99 52 101 C42 94 37 83 39 70 C40 61 44 53 50 47"
            stroke="url(#goldEmblem)"
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M72 45 C82 52 87 65 84 79 C81 91 72 99 59 102"
            stroke="url(#goldEmblem)"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeOpacity="0.85"
            fill="none"
          />
          <path
            d="M68 58 C72 62 72 68 68 72"
            stroke="#080A0C"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      )}
      {showText && (
        <div className="text-center leading-tight">
          <p
            className={`font-serif tracking-[0.14em] gold-text-gradient uppercase whitespace-nowrap ${
              size === 'xl'
                ? 'text-2xl sm:text-3xl font-semibold'
                : size === 'lg'
                ? 'text-xl font-semibold'
                : 'text-base font-semibold'
            }`}
          >
            {name}
          </p>
          <p className="text-[10px] tracking-[0.26em] text-[#A7ABB2] uppercase mt-1">{tagline}</p>
        </div>
      )}
    </div>
  );
};

export const ServiceArtwork: React.FC<{
  service: ServiceItem;
  className?: string;
}> = ({ service, className = 'w-full h-full' }) => {
  const [imgError, setImgError] = React.useState(false);

  if (service.imageUrl && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-[#101217] ${className}`}>
        <img
          src={service.imageUrl}
          alt={service.name}
          onError={() => setImgError(true)}
          className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
          referrerPolicy="no-referrer"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080A0C]/50 via-transparent to-transparent" />
      </div>
    );
  }

  const iconMap = {
    hair: Scissors,
    nails: Sparkles,
    facial: Droplets,
    brows: Eye,
    makeup: Palette,
    spa: Flower2,
  };
  const Icon = iconMap[service.artworkVariant] || Sparkles;

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#231C12] via-[#131210] to-[#080A0C] flex items-center justify-center ${className}`}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(201,164,73,0.22),transparent_62%)]" />
      <div className="relative z-10 flex flex-col items-center gap-1.5 text-center px-3">
        <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5 text-[#080A0C]" strokeWidth={1.8} />
        </span>
        <span className="text-[11px] font-serif text-[#E2C675]/90 leading-tight">{service.category}</span>
      </div>
    </div>
  );
};

export const ProductArtwork: React.FC<{
  product: ProductItem;
  className?: string;
}> = ({ product, className = 'w-full h-full' }) => {
  const [imgError, setImgError] = React.useState(false);

  if (product.imageUrl && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-[#141414] ${className}`}>
        <img
          src={product.imageUrl}
          alt={product.name}
          onError={() => setImgError(true)}
          className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
          referrerPolicy="no-referrer"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080A0C]/35 via-transparent to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-b from-[#231D14] via-[#151310] to-[#0B0D11] flex flex-col items-center justify-center p-4 text-center ${className}`}
    >
      <span className="font-serif text-sm text-[#E2C675]">{product.brand}</span>
      <span className="text-[11px] text-[#A7ABB2] mt-1">{product.category}</span>
    </div>
  );
};

export const PortraitAvatar: React.FC<{
  name: string;
  imageUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  ring?: boolean;
}> = ({ name, imageUrl, size = 'md', ring = true }) => {
  const [imgError, setImgError] = React.useState(false);
  const sizes = {
    sm: 'w-9 h-9 text-xs',
    md: 'w-12 h-12 text-sm',
    lg: 'w-16 h-16 text-lg',
    xl: 'w-24 h-24 text-2xl',
  }[size];
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();

  return (
    <div
      className={`${sizes} rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-gradient-to-br from-[#2B2212] via-[#17130E] to-[#080A0C] text-[#E6C979] font-serif font-semibold ${
        ring ? 'ring-2 ring-[#C9A449]/65 shadow-[0_8px_18px_-4px_rgba(201,164,73,0.4)]' : ''
      }`}
    >
      {imageUrl && !imgError ? (
        <img
          src={imageUrl}
          alt={name}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover object-top"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
};

export const BannerVisualBackground: React.FC<{
  banner: BannerItem;
}> = ({ banner }) => {
  const [imgError, setImgError] = React.useState(false);

  if (banner.imageUrl && !imgError) {
    return (
      <>
        <img
          src={banner.imageUrl}
          alt={banner.title}
          onError={() => setImgError(true)}
          className="absolute inset-0 w-full h-full object-cover object-center"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#080A0C]/92 via-[#080A0C]/62 to-[#080A0C]/18" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080A0C]/75 via-transparent to-transparent" />
      </>
    );
  }

  const themeBg = {
    'silk-gold': 'from-[#292011] via-[#12100E] to-[#080A0C]',
    'champagne-glow': 'from-[#312512] via-[#16130E] to-[#080A0C]',
    'velvet-dark': 'from-[#181B22] via-[#0E1015] to-[#080A0C]',
  }[banner.theme];

  return (
    <div className={`absolute inset-0 bg-gradient-to-br ${themeBg} overflow-hidden`}>
      <div className="absolute -right-10 -top-12 w-72 h-72 rounded-full bg-[#C9A449]/18 blur-3xl" />
      <div className="absolute right-12 bottom-0 w-48 h-48 rounded-full bg-[#E6C979]/10 blur-2xl" />
    </div>
  );
};
