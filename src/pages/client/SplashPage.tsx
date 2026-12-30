import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { BrandLogo } from '../../components/ui/LuxuryArtwork';
import { GoldButton } from '../../components/ui/Common';

export const SplashPage: React.FC = () => {
  const navigate = useNavigate();
  const { settings } = useApp();

  return (
    <div className="min-h-dvh w-full relative overflow-hidden bg-[#080A0C] flex flex-col items-center justify-center px-6 py-12">
      {/* Luxury Salon Backdrop & Ambient Golden Light */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src="/src/assets/images/hero_salon_luxury_1798230984250.jpg"
          alt="Salão Beleza & Estilo"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-28"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#080A0C]/88 via-[#080A0C]/72 to-[#080A0C]/95" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] max-w-[90vw] aspect-square rounded-full bg-[#C9A449]/12 blur-[120px]" />
      </div>

      <div className="relative z-10 w-full max-w-md flex flex-col items-center text-center">
        <BrandLogo
          size="xl"
          logoDataUrl={settings.logoDataUrl}
          name={settings.name}
          tagline={settings.tagline}
        />

        <div className="w-16 h-px bg-gradient-to-r from-transparent via-[#C9A449]/80 to-transparent my-7" />

        <p className="text-sm sm:text-base text-[#DEDAD2] leading-relaxed max-w-sm">
          Mais que um salão, uma experiência de beleza, sofisticação e bem-estar em um só lugar.
        </p>

        <div className="mt-9 w-full max-w-xs">
          <GoldButton
            size="lg"
            fullWidth
            onClick={() => navigate('/inicio')}
            className="uppercase tracking-[0.12em] text-xs sm:text-sm"
          >
            Entrar no aplicativo
            <ArrowRight className="w-4 h-4 shrink-0" />
          </GoldButton>
        </div>
      </div>

      <p className="absolute bottom-6 inset-x-0 text-center text-[11px] tracking-[0.18em] text-[#8E939C]/80 uppercase px-4">
        Seu salão, na palma da sua mão
      </p>
    </div>
  );
};
