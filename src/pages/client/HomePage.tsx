import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Star, Clock, ShoppingBag, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBRL } from '../../data/seedData';
import { PortraitAvatar, ProductArtwork, ServiceArtwork } from '../../components/ui/LuxuryArtwork';
import { ProductHeroCarousel } from '../../components/ui/ProductHeroCarousel';
import { SalonChatWidget } from '../../components/ui/SalonChatWidget';
import { SectionHeader } from '../../components/ui/Common';
import { ServiceCategory } from '../../types';

const categoryCards: { label: ServiceCategory; image: string; subtitle: string }[] = [
  { label: 'Cabelos', image: '/src/assets/images/srv_corte.jpg', subtitle: 'Corte & Escova' },
  { label: 'Unhas', image: '/src/assets/images/srv_manicure.jpg', subtitle: 'Manicure & Gel' },
  { label: 'Estética', image: '/src/assets/images/srv_limpeza_pele.jpg', subtitle: 'Pele & Ouro' },
  { label: 'Sobrancelhas', image: '/src/assets/images/srv_sobrancelhas.jpg', subtitle: 'Design Áureo' },
  { label: 'Maquiagem', image: '/src/assets/images/srv_maquiagem.jpg', subtitle: 'Social & Noiva' },
  { label: 'Spa', image: '/src/assets/images/srv_spa_capilar.jpg', subtitle: 'Ritual Capilar' },
];

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { services, professionals, products, coupons, addToCart } = useApp();

  const featuredServices = services.filter((s) => s.active !== false && s.featured).slice(0, 4);
  const featuredProducts = products.filter((p) => p.active !== false && p.featured).slice(0, 4);
  const activeCoupons = coupons.filter((c) => c.active).slice(0, 2);

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* Main Promotional Product Carousel */}
      <ProductHeroCarousel variant="home" />

      {/* Photographic Categories */}
      <section className="min-w-0">
        <SectionHeader
          title="Categorias"
          subtitle="Escolha sua experiência com fotografias reais de cada especialidade"
          action={
            <button
              onClick={() => navigate('/servicos')}
              className="text-xs font-medium text-[#E2C675] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Ver todas <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          }
        />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {categoryCards.map((cat) => (
            <button
              key={cat.label}
              onClick={() => navigate(`/servicos?categoria=${encodeURIComponent(cat.label)}`)}
              className="group relative surface-3d rounded-2xl overflow-hidden w-full min-w-0 aspect-[4/3] sm:aspect-[4/5] flex items-end text-left hover:border-[#C9A449]/75 transition-all cursor-pointer"
            >
              <img
                src={cat.image}
                alt={cat.label}
                className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#080A0C]/92 via-[#080A0C]/35 to-transparent" />
              <div className="relative z-10 p-3 w-full min-w-0">
                <p className="text-sm font-serif font-semibold text-[#FAF8F5] leading-tight truncate">{cat.label}</p>
                <p className="text-[11px] text-[#E2C675] mt-0.5 truncate">{cat.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Featured Services */}
      <section className="min-w-0">
        <SectionHeader
          title="Serviços em destaque"
          subtitle="Tratamentos exclusivos com acabamento editorial"
          action={
            <button
              onClick={() => navigate('/servicos')}
              className="text-xs font-medium text-[#E2C675] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Catálogo completo <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          }
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {featuredServices.map((srv) => (
            <div
              key={srv.id}
              onClick={() => navigate(`/servicos/${srv.id}`)}
              className="group surface-3d rounded-2xl overflow-hidden min-w-0 w-full h-full flex flex-col hover:border-[#C9A449]/70 transition-all cursor-pointer"
            >
              <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414]">
                <ServiceArtwork service={srv} />
              </div>
              <div className="p-4 flex-1 min-w-0 flex flex-col gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-[#C9A449] font-medium leading-snug">
                    {srv.category} · {srv.durationMin} min
                    {srv.isPromo ? ' · Oferta' : ''}
                  </p>
                  <h3 className="text-base font-serif font-semibold text-[#FAF8F5] mt-1 leading-snug break-words group-hover:text-[#E2C675] transition-colors">
                    {srv.name}
                  </h3>
                  <p className="text-xs text-[#A7ABB2] line-clamp-2 mt-1 leading-relaxed break-words">{srv.description}</p>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
                  <div className="tabular-nums font-mono min-w-0">
                    {srv.isPromo && srv.promoPrice ? (
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[#E2C675]">{formatBRL(srv.promoPrice)}</span>
                        <span className="text-[11px] text-[#7D828C] line-through">{formatBRL(srv.price)}</span>
                      </div>
                    ) : (
                      <span className="text-sm font-semibold text-[#FAF8F5]">{formatBRL(srv.price)}</span>
                    )}
                  </div>
                  <span className="text-xs font-semibold text-[#E2C675] inline-flex items-center gap-0.5 shrink-0">
                    Agendar <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Professionals Spotlight */}
      <section className="min-w-0">
        <SectionHeader
          title="Nossos especialistas"
          subtitle="Equipe dedicada para cuidar de cada detalhe da sua beleza"
          action={
            <button
              onClick={() => navigate('/profissionais')}
              className="text-xs font-medium text-[#E2C675] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Ver equipe <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          }
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {professionals.filter((p) => p.active).slice(0, 4).map((pro) => (
            <button
              key={pro.id}
              onClick={() => navigate(`/profissionais/${pro.id}`)}
              className="group surface-3d rounded-2xl p-4 w-full min-w-0 text-left flex items-center gap-3.5 hover:border-[#C9A449]/70 transition-all cursor-pointer"
            >
              <PortraitAvatar name={pro.name} imageUrl={pro.imageUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-base font-serif font-semibold text-[#FAF8F5] truncate group-hover:text-[#E2C675] transition-colors">
                  {pro.name}
                </p>
                <p className="text-xs text-[#C9A449] truncate mt-0.5">{pro.roleTitle}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2 text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1 text-[#E2C675] font-medium shrink-0">
                    <Star className="w-3.5 h-3.5 fill-[#C9A449] text-[#C9A449]" /> {pro.rating.toFixed(1)}
                  </span>
                  <span className="text-[#595E66]" aria-hidden="true">·</span>
                  <span className="text-[#8E939C] inline-flex items-center gap-1 truncate">
                    <Clock className="w-3 h-3 shrink-0" /> {pro.workHours.split('–')[0].trim()}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Store Preview & Promos */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch min-w-0">
        <div className="lg:col-span-2 flex flex-col min-w-0">
          <SectionHeader
            title="Loja exclusiva"
            subtitle="Cosméticos e linha capilar de salão para levar para casa"
            action={
              <button
                onClick={() => navigate('/produtos')}
                className="text-xs font-medium text-[#E2C675] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Abrir loja <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
            {featuredProducts.map((prd) => (
              <div key={prd.id} className="group surface-3d rounded-2xl overflow-hidden min-w-0 w-full h-full flex flex-col hover:border-[#C9A449]/70 transition-all">
                <button
                  onClick={() => navigate(`/produtos/${prd.id}`)}
                  className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414] cursor-pointer block"
                >
                  <ProductArtwork product={prd} />
                </button>
                <div className="p-4 flex-1 min-w-0 flex flex-col gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#C9A449] font-medium truncate">{prd.category}</p>
                    <button
                      onClick={() => navigate(`/produtos/${prd.id}`)}
                      className="text-left text-sm sm:text-base font-serif font-semibold text-[#FAF8F5] leading-snug line-clamp-2 mt-0.5 break-words cursor-pointer group-hover:text-[#E2C675] transition-colors"
                    >
                      {prd.name}
                    </button>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
                    <div className="min-w-0">
                      <p className="text-[10px] text-[#8E939C]">Preço</p>
                      <span className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums">
                        {formatBRL(prd.salePrice)}
                      </span>
                    </div>
                    <button
                      onClick={() => addToCart(prd.id)}
                      aria-label={`Adicionar ${prd.name}`}
                      className="px-3 h-9 rounded-lg gold-icon-3d inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 hover:brightness-110 text-xs font-semibold text-[#080A0C]"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col min-w-0">
          <SectionHeader
            title="Promoções ativas"
            action={
              <button
                onClick={() => navigate('/promocoes')}
                className="text-xs font-medium text-[#E2C675] hover:underline cursor-pointer"
              >
                Ver cupons
              </button>
            }
          />
          <div className="flex-1 flex flex-col gap-3.5 min-w-0">
            {activeCoupons.map((cpn) => (
              <button
                key={cpn.id}
                onClick={() => navigate('/promocoes')}
                className="surface-3d rounded-2xl p-5 w-full min-w-0 text-left flex-1 flex flex-col justify-between gap-3 hover:border-[#C9A449]/75 transition-all cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-mono font-semibold text-[#E2C675] tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{cpn.code}</span>
                  </p>
                  <h3 className="text-lg font-serif text-[#FAF8F5] mt-1.5 leading-snug break-words">{cpn.title}</h3>
                  <p className="text-xs text-[#A7ABB2] mt-1.5 leading-relaxed break-words">{cpn.description}</p>
                </div>
                <span className="text-xs text-[#C9A449] font-semibold">Aplicar benefício →</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Virtual Receptionist — EXCLUSIVELY on public HomePage */}
      <SalonChatWidget hasBottomNav />
    </div>
  );
};
