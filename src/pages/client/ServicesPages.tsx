import React, { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Search, Clock, Calendar, ArrowLeft, CheckCircle2, Star, Heart } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBRL } from '../../data/seedData';
import { ServiceCategory } from '../../types';
import { PortraitAvatar, ServiceArtwork } from '../../components/ui/LuxuryArtwork';
import { ProductHeroCarousel } from '../../components/ui/ProductHeroCarousel';
import { EmptyState, GoldButton, SectionHeader, inputClass } from '../../components/ui/Common';

const ALL_CATS: ('Todos' | ServiceCategory)[] = [
  'Todos',
  'Cabelos',
  'Unhas',
  'Estética',
  'Sobrancelhas',
  'Maquiagem',
  'Spa',
];

export const ServicesPage: React.FC = () => {
  const { services, favoriteServiceIds, toggleFavoriteService } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialCat = (params.get('categoria') as ServiceCategory) || 'Todos';
  const [category, setCategory] = useState<'Todos' | ServiceCategory>(
    ALL_CATS.includes(initialCat) ? initialCat : 'Todos'
  );
  const [search, setSearch] = useState('');
  const [onlyPromo, setOnlyPromo] = useState(false);

  const filtered = useMemo(() => {
    return services.filter((s) => {
      if (s.active === false) return false;
      if (category !== 'Todos' && s.category !== category) return false;
      if (onlyPromo && !s.isPromo) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q);
      }
      return true;
    });
  }, [services, category, onlyPromo, search]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Catálogo de Serviços"
        subtitle="Explore nossos tratamentos exclusivos e agende em poucos toques"
        action={
          <GoldButton size="sm" onClick={() => navigate('/agendamento')}>
            <Calendar className="w-4 h-4" /> Agendar agora
          </GoldButton>
        }
      />

      <ProductHeroCarousel variant="services" ariaLabel="Vitrine visual de serviços" />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8E939C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar serviço ou procedimento..."
            className={`${inputClass} pl-10`}
          />
        </div>
        <button
          onClick={() => setOnlyPromo((p) => !p)}
          className={`px-4 rounded-xl border text-xs font-medium min-h-[44px] whitespace-nowrap cursor-pointer transition-colors ${
            onlyPromo
              ? 'border-[#C9A449] bg-[#C9A449]/20 text-[#E2C675]'
              : 'border-[#FAF8F5]/12 bg-[#12151B] text-[#B5B8BF] hover:text-[#FAF8F5]'
          }`}
        >
          Em promoção
        </button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {ALL_CATS.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer min-h-[40px] ${
              category === cat
                ? 'gold-btn-3d'
                : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#B5B8BF] hover:text-[#FAF8F5]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nenhum serviço encontrado"
          description="Ajuste a busca ou selecione outra categoria para visualizar nossos tratamentos."
          icon={Search}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((srv) => (
            <div
              key={srv.id}
              onClick={() => navigate(`/servicos/${srv.id}`)}
              className="group surface-3d rounded-3xl overflow-hidden min-w-0 w-full h-full flex flex-col hover:border-[#C9A449]/75 transition-all cursor-pointer"
            >
              <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414]">
                <ServiceArtwork service={srv} />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavoriteService(srv.id);
                  }}
                  aria-label="Favoritar serviço"
                  className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-[#080A0C]/75 backdrop-blur-sm border border-[#C9A449]/40 flex items-center justify-center cursor-pointer hover:border-[#C9A449] transition-colors"
                >
                  <Heart
                    className={`w-4 h-4 ${
                      favoriteServiceIds.includes(srv.id) ? 'fill-[#E2C675] text-[#E2C675]' : 'text-[#FAF8F5]'
                    }`}
                  />
                </button>
              </div>
              <div className="p-4 sm:p-5 flex-1 min-w-0 flex flex-col gap-3">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-[11px] text-[#C9A449] font-medium leading-snug">
                    {srv.category} · {srv.durationMin} min
                    {srv.isPromo ? ' · Preço promocional' : ''}
                  </p>
                  <h3 className="text-lg font-serif font-semibold text-[#FAF8F5] leading-snug break-words group-hover:text-[#E2C675] transition-colors">
                    {srv.name}
                  </h3>
                  <p className="text-xs text-[#A7ABB2] line-clamp-2 leading-relaxed break-words">{srv.description}</p>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#FAF8F5]/8">
                  <div className="font-mono tabular-nums flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                    <span className="text-base font-semibold text-[#E2C675]">
                      {formatBRL(srv.isPromo && srv.promoPrice ? srv.promoPrice : srv.price)}
                    </span>
                    {srv.isPromo && srv.promoPrice && (
                      <span className="text-xs text-[#7D828C] line-through">{formatBRL(srv.price)}</span>
                    )}
                  </div>
                  <GoldButton
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/agendamento?servico=${srv.id}`);
                    }}
                  >
                    Agendar
                  </GoldButton>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const ServiceDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { services, professionals, favoriteServiceIds, toggleFavoriteService } = useApp();
  const service = services.find((s) => s.id === id);

  if (!service) {
    return (
      <EmptyState
        title="Serviço não encontrado"
        description="O tratamento selecionado não está disponível no momento."
        icon={Search}
        action={<GoldButton onClick={() => navigate('/servicos')}>Voltar aos serviços</GoldButton>}
      />
    );
  }

  const capablePros = professionals.filter(
    (p) => p.active && (p.serviceIds.includes(service.id) || p.specialties.includes(service.category))
  );
  const price = service.isPromo && service.promoPrice ? service.promoPrice : service.price;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <button
        onClick={() => navigate('/servicos')}
        className="text-xs font-medium text-[#A7ABB2] hover:text-[#E2C675] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" /> Voltar para serviços
      </button>

      <div className="surface-3d rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-2 min-w-0">
        <div className="relative w-full aspect-[4/3] md:aspect-auto md:min-h-[320px] shrink-0 overflow-hidden bg-[#141414]">
          <ServiceArtwork service={service} />
        </div>
        <div className="p-5 sm:p-8 flex flex-col justify-between gap-6 min-w-0">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs text-[#C9A449] font-medium">
                {service.category} · {service.durationMin} minutos
                {service.isPromo ? ' · Preço promocional' : ''}
              </p>
              <button
                type="button"
                onClick={() => toggleFavoriteService(service.id)}
                aria-label="Favoritar serviço"
                className="w-9 h-9 rounded-full bg-[#0B0E12] border border-[#C9A449]/35 flex items-center justify-center shrink-0 cursor-pointer hover:border-[#C9A449]"
              >
                <Heart
                  className={`w-4 h-4 ${
                    favoriteServiceIds.includes(service.id) ? 'fill-[#E2C675] text-[#E2C675]' : 'text-[#FAF8F5]'
                  }`}
                />
              </button>
            </div>
            <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-[#FAF8F5]">{service.name}</h2>
            <p className="text-sm text-[#C8CBD1] leading-relaxed">{service.description}</p>

            <div className="pt-2 space-y-2 text-xs text-[#A7ABB2]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#C9A449]" />
                <span>Produtos de linha profissional inclusos</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#C9A449]" />
                <span>Duração média de {service.durationMin} minutos</span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#FAF8F5]/10 flex flex-wrap items-center justify-between gap-4">
            <div className="font-mono tabular-nums">
              <p className="text-[11px] text-[#8E939C]">Valor do serviço</p>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold text-[#E2C675]">{formatBRL(price)}</span>
                {service.isPromo && service.promoPrice && (
                  <span className="text-sm text-[#7D828C] line-through">{formatBRL(service.price)}</span>
                )}
              </div>
            </div>
            <GoldButton size="lg" onClick={() => navigate(`/agendamento?servico=${service.id}`)}>
              <Calendar className="w-4 h-4" /> Agendar horário
            </GoldButton>
          </div>
        </div>
      </div>

      {capablePros.length > 0 && (
        <section>
          <h3 className="text-xl font-serif text-[#FAF8F5] mb-4">Profissionais que realizam este serviço</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {capablePros.map((pro) => (
              <div
                key={pro.id}
                className="surface-3d-subtle rounded-2xl p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 min-w-0"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <PortraitAvatar name={pro.name} imageUrl={pro.imageUrl} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-serif text-[#FAF8F5] truncate">{pro.name}</p>
                    <p className="text-xs text-[#A7ABB2] truncate">{pro.roleTitle}</p>
                    <p className="text-[11px] text-[#E2C675] flex items-center gap-1 mt-0.5 tabular-nums">
                      <Star className="w-3 h-3 fill-[#C9A449] text-[#C9A449] shrink-0" /> {pro.rating.toFixed(1)}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => navigate(`/agendamento?servico=${service.id}&profissional=${pro.id}`)}
                  className="text-xs font-semibold text-[#E2C675] hover:underline whitespace-nowrap cursor-pointer shrink-0 ml-auto"
                >
                  Escolher
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
