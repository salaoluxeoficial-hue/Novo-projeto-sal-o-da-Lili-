import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Clock, Star, Phone, Heart } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBRL } from '../../data/seedData';
import { PortraitAvatar, ServiceArtwork } from '../../components/ui/LuxuryArtwork';
import { EmptyState, GoldButton, SectionHeader } from '../../components/ui/Common';

export const ProfessionalsPage: React.FC = () => {
  const { professionals, favoriteProIds, toggleFavoritePro } = useApp();
  const navigate = useNavigate();
  const activePros = professionals.filter((p) => p.active);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Nossa Equipe"
        subtitle="Profissionais especializados em beleza, estética e bem-estar"
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {activePros.map((pro) => (
          <div
            key={pro.id}
            onClick={() => navigate(`/profissionais/${pro.id}`)}
            className="surface-3d rounded-3xl p-5 min-w-0 w-full h-full flex flex-col justify-between gap-4 hover:border-[#C9A449]/65 transition-all cursor-pointer"
          >
            <div className="flex items-start gap-3.5 min-w-0">
              <PortraitAvatar name={pro.name} imageUrl={pro.imageUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-serif font-semibold text-[#FAF8F5] break-words leading-snug">{pro.name}</h3>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavoritePro(pro.id);
                    }}
                    aria-label="Favoritar profissional"
                    className="w-8 h-8 rounded-full bg-[#0B0E12] border border-[#C9A449]/35 flex items-center justify-center shrink-0 cursor-pointer hover:border-[#C9A449]"
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${
                        favoriteProIds.includes(pro.id) ? 'fill-[#E2C675] text-[#E2C675]' : 'text-[#FAF8F5]'
                      }`}
                    />
                  </button>
                </div>
                <p className="text-xs text-[#C9A449] mt-0.5 break-words">{pro.roleTitle}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-2 text-xs text-[#A7ABB2] tabular-nums">
                  <Star className="w-3.5 h-3.5 fill-[#C9A449] text-[#C9A449] shrink-0" />
                  <span className="text-[#FAF8F5] font-semibold">{pro.rating.toFixed(1)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{pro.completedCount} atendimentos</span>
                </div>
              </div>
            </div>
            <p className="text-xs text-[#A7ABB2] leading-relaxed line-clamp-3 break-words">{pro.bio}</p>
            <div className="mt-auto pt-3 border-t border-[#FAF8F5]/8 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#A7ABB2] min-w-0 break-words">{pro.workDays.join(', ')} · {pro.workHours}</span>
              <span className="text-[#E2C675] font-semibold whitespace-nowrap shrink-0">Ver perfil</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ProfessionalDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { professionals, services } = useApp();
  const pro = professionals.find((p) => p.id === id);

  if (!pro) {
    return (
      <EmptyState
        title="Profissional não encontrado"
        description="Escolha outro especialista em nossa vitrine."
        icon={Calendar}
        action={<GoldButton onClick={() => navigate('/profissionais')}>Ver equipe</GoldButton>}
      />
    );
  }

  const proServices = services.filter(
    (s) => s.active !== false && (pro.serviceIds.includes(s.id) || pro.specialties.includes(s.category))
  );

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <button
        onClick={() => navigate('/profissionais')}
        className="text-xs font-medium text-[#A7ABB2] hover:text-[#E2C675] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" /> Voltar para profissionais
      </button>

      <div className="surface-3d rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row gap-6 items-start sm:items-center">
        <PortraitAvatar name={pro.name} imageUrl={pro.imageUrl} size="xl" />
        <div className="flex-1 space-y-2.5 min-w-0">
          <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-[#FAF8F5]">{pro.name}</h2>
          <p className="text-sm text-[#C9A449] font-medium">
            {pro.roleTitle} · {pro.specialties.join(' / ')}
          </p>
          <p className="text-sm text-[#C8CBD1] leading-relaxed">{pro.bio}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 pt-2 text-xs text-[#A7ABB2]">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Star className="w-4 h-4 fill-[#C9A449] text-[#C9A449]" /> {pro.rating.toFixed(1)} avaliação
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#C9A449]" /> {pro.workDays.join(', ')} · {pro.workHours}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Phone className="w-4 h-4 text-[#C9A449]" /> {pro.phone}
            </span>
          </div>
        </div>
        <div className="shrink-0 w-full sm:w-auto">
          <GoldButton fullWidth onClick={() => navigate(`/agendamento?profissional=${pro.id}`)}>
            <Calendar className="w-4 h-4" /> Agendar
          </GoldButton>
        </div>
      </div>

      <section>
        <h3 className="text-xl font-serif text-[#FAF8F5] mb-4">Serviços realizados por {pro.name.split(' ')[0]}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {proServices.map((srv) => (
            <div key={srv.id} className="surface-3d-subtle rounded-2xl p-3 flex items-center gap-3.5 min-w-0">
              <div className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-[#141414]">
                <ServiceArtwork service={srv} />
              </div>
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                <h4 className="text-sm font-serif text-[#FAF8F5] leading-snug break-words">{srv.name}</h4>
                <p className="text-xs text-[#A7ABB2]">{srv.durationMin} min</p>
                <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                  <span className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums">
                    {formatBRL(srv.isPromo && srv.promoPrice ? srv.promoPrice : srv.price)}
                  </span>
                  <button
                    onClick={() => navigate(`/agendamento?servico=${srv.id}&profissional=${pro.id}`)}
                    className="text-xs font-semibold text-[#E2C675] hover:underline cursor-pointer shrink-0"
                  >
                    Reservar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
