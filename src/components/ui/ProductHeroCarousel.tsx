import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useMiniStores } from '../../context/MiniStoreContext';
import { BannerSection } from '../../types';

export interface CarouselVisualSlide {
  id: string;
  imageUrl: string;
  alt: string;
}

interface ProductHeroCarouselProps {
  /** Visual section powered by ADM -> Banners */
  variant?: 'home' | 'store' | 'services';
  /** Explicit banner section override */
  section?: BannerSection;
  /** Optional custom slides (e.g. Achadinhos / Lojinhas banners) */
  customSlides?: CarouselVisualSlide[];
  ariaLabel?: string;
}

const AUTO_INTERVAL_MS = 4500;
const INTERACTION_PAUSE_MS = 7000;

export const ProductHeroCarousel: React.FC<ProductHeroCarouselProps> = ({
  variant = 'home',
  section,
  customSlides,
  ariaLabel = 'Vitrine visual de banners',
}) => {
  const { banners, products, services } = useApp();
  const { vitrineBanners, persistenceState } = useMiniStores();

  const resolvedSection: BannerSection =
    section || (variant === 'store' ? 'loja' : variant === 'services' ? 'servicos' : 'home');

  const sourceBanners = persistenceState === 'connected' ? vitrineBanners : banners;

  const slides = useMemo<CarouselVisualSlide[]>(() => {
    if (customSlides && customSlides.length > 0) return customSlides;

    const sectionBanners = [...sourceBanners]
      .filter((b) => b.active && Boolean(b.imageUrl) && (b.section || 'home') === resolvedSection)
      .sort((a, b) => a.order - b.order)
      .map((b) => ({
        id: b.id,
        imageUrl: b.imageUrl as string,
        alt: b.title || 'Vitrine Beleza & Estilo',
      }));

    if (sectionBanners.length > 0) return sectionBanners;

    // Graceful fallback if section has no dedicated banner configured yet
    if (resolvedSection === 'servicos') {
      return services
        .filter((s) => s.active !== false && Boolean(s.imageUrl))
        .slice(0, 6)
        .map((s) => ({
          id: s.id,
          imageUrl: s.imageUrl as string,
          alt: s.name,
        }));
    }

    const homeBanners = [...sourceBanners]
      .filter((b) => b.active && Boolean(b.imageUrl) && (b.section || 'home') === 'home')
      .sort((a, b) => a.order - b.order)
      .map((b) => ({
        id: b.id,
        imageUrl: b.imageUrl as string,
        alt: b.title || 'Vitrine Beleza & Estilo',
      }));

    if (homeBanners.length > 0) return homeBanners;

    return products
      .filter((p) => p.active !== false && Boolean(p.imageUrl))
      .slice(0, 6)
      .map((p) => ({
        id: p.id,
        imageUrl: p.imageUrl as string,
        alt: p.name,
      }));
  }, [sourceBanners, products, services, resolvedSection, customSlides]);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const pauseUntilRef = useRef(0);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    if (currentIdx >= slides.length) setCurrentIdx(0);
  }, [slides.length, currentIdx]);

  useEffect(() => {
    if (slides.length <= 1 || isPaused) return;
    const timer = window.setInterval(() => {
      if (Date.now() < pauseUntilRef.current) return;
      setCurrentIdx((prev) => (prev + 1) % slides.length);
    }, AUTO_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [slides.length, isPaused]);

  const pauseTemporarily = () => {
    pauseUntilRef.current = Date.now() + INTERACTION_PAUSE_MS;
  };

  const goTo = (idx: number) => {
    if (slides.length === 0) return;
    setCurrentIdx((idx + slides.length) % slides.length);
    pauseTemporarily();
  };

  const next = () => goTo(currentIdx + 1);
  const prev = () => goTo(currentIdx - 1);

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    setIsPaused(true);
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) {
      setIsPaused(false);
      return;
    }
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) next();
      else prev();
    } else {
      pauseTemporarily();
    }
    setIsPaused(false);
  };

  if (slides.length === 0) return null;

  return (
    <section
      aria-roledescription="carrossel"
      aria-label={ariaLabel}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className="relative surface-3d rounded-3xl overflow-hidden w-full select-none bg-[#0C0E12] h-[180px] sm:h-[225px] md:h-[260px] lg:h-[290px]"
    >
      {/* Pure Visual Sliding Track — no prices, no stock, no buttons, no commercial cards */}
      <div
        className="flex h-full transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
        style={{ transform: `translate3d(-${currentIdx * 100}%, 0, 0)` }}
      >
        {slides.map((slide, index) => (
          <div
            key={slide.id}
            aria-hidden={index !== currentIdx}
            className="relative w-full h-full shrink-0 overflow-hidden bg-[#0E1014]"
          >
            <img
              src={slide.imageUrl}
              alt={slide.alt}
              draggable={false}
              className={`w-full h-full object-cover object-center transition-transform duration-[1400ms] ease-out ${
                index === currentIdx ? 'scale-[1.03]' : 'scale-100'
              }`}
              referrerPolicy="no-referrer"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#080A0C]/60 via-[#080A0C]/15 to-transparent" />
            <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-[#C9A449]/20 rounded-3xl" />
          </div>
        ))}
      </div>

      {/* Subtle manual arrows on tablet/desktop + indicator dots */}
      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={prev}
            aria-label="Imagem anterior"
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#080A0C]/65 hover:bg-[#080A0C]/90 backdrop-blur-sm border border-[#C9A449]/40 hover:border-[#C9A449] items-center justify-center text-[#FAF8F5] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Próxima imagem"
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#080A0C]/65 hover:bg-[#080A0C]/90 backdrop-blur-sm border border-[#C9A449]/40 hover:border-[#C9A449] items-center justify-center text-[#FAF8F5] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#080A0C]/55 backdrop-blur-sm border border-[#FAF8F5]/10"
            role="tablist"
            aria-label="Selecionar banner"
          >
            {slides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={idx === currentIdx}
                aria-label={`Banner ${idx + 1}`}
                onClick={() => goTo(idx)}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  idx === currentIdx
                    ? 'w-6 bg-[#C9A449] shadow-[0_0_8px_rgba(201,164,73,0.6)]'
                    : 'w-2 bg-[#FAF8F5]/40 hover:bg-[#FAF8F5]/75'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
};
