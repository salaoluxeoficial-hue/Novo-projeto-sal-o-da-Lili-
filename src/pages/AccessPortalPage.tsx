import React from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Scissors, ShieldCheck, ArrowRight, ArrowLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../components/ui/LuxuryArtwork';

export const AccessPortalPage: React.FC = () => {
  const navigate = useNavigate();
  const { settings, currentPro, currentAdmin } = useApp();

  const portals = [
    {
      id: 'client',
      title: 'Cliente',
      subtitle: 'Vitrine, perfil, agendamentos, loja, sacola, pagamentos e favoritos.',
      icon: User,
      cta: 'Acessar Área do Cliente',
      route: '/perfil',
      note: 'Conta pessoal',
    },
    {
      id: 'pro',
      title: 'Profissional',
      subtitle: 'Perfil profissional, agenda diária/semanal/mensal, clientes, atendimentos e comissões.',
      icon: Scissors,
      cta: currentPro ? `Continuar como ${currentPro.name.split(' ')[0]}` : 'Entrar como Profissional',
      route: currentPro ? '/profissional' : '/profissional/login',
      note: 'Ambiente exclusivo da equipe',
    },
    {
      id: 'admin',
      title: 'Administrativo (ADM)',
      subtitle: 'Dashboard, agenda geral, estoque, financeiro, equipe, banners e configurações.',
      icon: ShieldCheck,
      cta: currentAdmin ? 'Continuar no Painel ADM' : 'Entrar no Painel ADM',
      route: currentAdmin ? '/admin' : '/admin/login',
      note: 'Acesso restrito por perfil',
    },
  ];

  return (
    <div className="min-h-dvh w-full relative overflow-x-clip bg-[#080A0C] flex flex-col justify-between px-4 sm:px-6 py-8 sm:py-12 pb-[calc(32px+env(safe-area-inset-bottom,0px))]">
      {/* Subtle luxury backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <img
          src="/src/assets/images/hero_salon_luxury_1798230984250.jpg"
          alt="Salão Beleza & Estilo"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-16"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#080A0C]/92 via-[#080A0C]/86 to-[#080A0C]/98" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[560px] max-w-[95vw] aspect-square rounded-full bg-[#C9A449]/10 blur-[130px]" />
      </div>

      <div className="relative z-10 w-full max-w-5xl mx-auto">
        <button
          onClick={() => navigate('/inicio')}
          className="text-xs text-[#A7ABB2] hover:text-[#E2C675] inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" /> Voltar à tela inicial
        </button>
      </div>

      <div className="relative z-10 w-full max-w-5xl mx-auto my-auto py-6 sm:py-8 space-y-8 sm:space-y-10">
        <div className="flex flex-col items-center text-center space-y-4">
          <BrandLogo
            size="lg"
            logoDataUrl={settings.logoDataUrl}
            name={settings.name}
            tagline={settings.tagline}
          />
          <div className="space-y-2 max-w-xl">
            <h1 className="text-2xl sm:text-4xl font-serif font-semibold text-[#FAF8F5] tracking-tight">
              Escolha seu ambiente de acesso
            </h1>
            <p className="text-xs sm:text-sm text-[#A7ABB2] leading-relaxed">
              Cada área funciona de forma independente, com menu, rotas e permissões próprias.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
          {portals.map((portal) => {
            const Icon = portal.icon;
            return (
              <button
                key={portal.id}
                onClick={() => navigate(portal.route)}
                className="group surface-3d rounded-3xl p-6 min-w-0 w-full h-full flex flex-col justify-between gap-6 text-left hover:border-[#C9A449]/80 hover:-translate-y-0.5 transition-all cursor-pointer"
              >
                <div className="space-y-4 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <span className="w-12 h-12 rounded-2xl gold-icon-3d flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                      <Icon className="w-6 h-6 text-[#080A0C]" />
                    </span>
                    <span className="text-[11px] font-medium text-[#C9A449]/90 text-right leading-snug max-w-[140px]">
                      {portal.note}
                    </span>
                  </div>
                  <div className="space-y-2 min-w-0">
                    <h2 className="text-xl sm:text-2xl font-serif font-semibold text-[#FAF8F5] group-hover:text-[#E2C675] transition-colors">
                      {portal.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#A7ABB2] leading-relaxed break-words">
                      {portal.subtitle}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#FAF8F5]/10 flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-[#E2C675]">
                  <span className="min-w-0 break-words">{portal.cta}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-1" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-2" />
    </div>
  );
};
