import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, MessageCircle, Search, ShoppingBag, Sparkles, Store } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useMiniStores } from '../../context/MiniStoreContext';
import { formatBRL } from '../../data/seedData';
import { MiniStore, MiniStoreProduct } from '../../types';
import { ProductHeroCarousel, CarouselVisualSlide } from '../../components/ui/ProductHeroCarousel';
import { EmptyState, GhostButton, GoldButton, Modal, SectionHeader, inputClass } from '../../components/ui/Common';

const buildWhatsappLink = (whatsapp: string, message: string): string => {
  const digits = whatsapp.replace(/\D/g, '');
  const phone = digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
};

const MiniStoreProductCard: React.FC<{
  product: MiniStoreProduct;
  storeName?: string;
  onSelect: () => void;
}> = ({ product, storeName, onSelect }) => (
  <button
    type="button"
    onClick={onSelect}
    className="group surface-3d rounded-3xl overflow-hidden min-w-0 w-full h-full flex flex-col text-left hover:border-[#C9A449]/75 transition-all cursor-pointer"
  >
    <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414]">
      {product.imageUrl ? (
        <img
          src={product.imageUrl}
          alt={product.name}
          className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#1C1810] via-[#111318] to-[#080A0C]">
          <ShoppingBag className="w-10 h-10 text-[#C9A449]/40" />
        </div>
      )}
    </div>
    <div className="p-4 sm:p-5 flex-1 min-w-0 flex flex-col gap-3">
      <div className="space-y-1.5 min-w-0">
        <p className="text-[11px] text-[#C9A449] font-medium truncate">
          {storeName ? `${storeName} · ` : ''}
          {product.category}
        </p>
        <h3 className="text-base sm:text-lg font-serif font-semibold text-[#FAF8F5] leading-snug break-words group-hover:text-[#E2C675] transition-colors">
          {product.name}
        </h3>
        <p className="text-xs text-[#A7ABB2] line-clamp-2 leading-relaxed break-words">
          {product.description}
        </p>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
        <div className="font-mono tabular-nums min-w-0">
          <p className="text-[10px] font-sans text-[#8E939C]">Valor</p>
          <span className="text-base font-semibold text-[#E2C675]">{formatBRL(product.price)}</span>
        </div>
        <span className="text-xs font-semibold text-[#E2C675] inline-flex items-center gap-0.5 shrink-0">
          Ver detalhes <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  </button>
);

const MiniStoreProductModal: React.FC<{
  product: MiniStoreProduct | null;
  store: MiniStore | undefined;
  onClose: () => void;
}> = ({ product, store, onClose }) => {
  const { settings } = useApp();
  if (!product) return null;

  const interestMessage = `Olá! Tenho interesse no item "${product.name}" (${formatBRL(product.price)}) da lojinha ${store?.name || 'Achadinhos'}.`;
  const waHref = settings.whatsapp ? buildWhatsappLink(settings.whatsapp, interestMessage) : '';

  return (
    <Modal open={Boolean(product)} onClose={onClose} title={store?.name || 'Achadinhos'} size="lg">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-[#141414]">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.name}
              className="w-full h-full object-cover object-center"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#1C1810] to-[#080A0C]">
              <ShoppingBag className="w-12 h-12 text-[#C9A449]/40" />
            </div>
          )}
        </div>
        <div className="flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-2.5">
            <p className="text-xs text-[#C9A449] font-medium">{product.category}</p>
            <h3 className="text-2xl font-serif font-semibold text-[#FAF8F5] break-words">{product.name}</h3>
            <p className="text-sm text-[#C8CBD1] leading-relaxed break-words">{product.description}</p>
            <p className="text-2xl font-mono font-semibold text-[#E2C675] tabular-nums pt-2">
              {formatBRL(product.price)}
            </p>
          </div>
          <div className="space-y-2">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full gold-btn-3d rounded-xl px-4 py-3 text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                Tenho interesse pelo WhatsApp
              </a>
            )}
            <GhostButton size="sm" className="w-full" onClick={onClose}>
              Fechar
            </GhostButton>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export const MiniStoresDirectoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { stores, products, categories, persistenceState, refresh } = useMiniStores();
  const [search, setSearch] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('todas');
  const [activeProduct, setActiveProduct] = useState<MiniStoreProduct | null>(null);

  const activeStores = useMemo(
    () => [...stores].filter((s) => s.active).sort((a, b) => a.order - b.order),
    [stores]
  );

  const activeCategoryIds = useMemo(
    () => new Set(categories.filter((c) => c.active).map((c) => c.id)),
    [categories]
  );

  const bannerSlides = useMemo<CarouselVisualSlide[]>(
    () =>
      activeStores
        .filter((s) => Boolean(s.bannerUrl || s.coverUrl))
        .map((s) => ({
          id: s.id,
          imageUrl: (s.bannerUrl || s.coverUrl) as string,
          alt: s.name,
        })),
    [activeStores]
  );

  const activeStoreIds = useMemo(() => new Set(activeStores.map((s) => s.id)), [activeStores]);

  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        if (!p.active || !activeStoreIds.has(p.storeId)) return false;
        if (p.categoryId && !activeCategoryIds.has(p.categoryId)) return false;
        if (selectedStoreId !== 'todas' && p.storeId !== selectedStoreId) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.order - b.order);
  }, [products, activeStoreIds, activeCategoryIds, selectedStoreId, search]);

  return (
    <div className="space-y-7 sm:space-y-8">
      <SectionHeader
        title="Achadinhos & Lojinhas"
        subtitle="Seleção especial de achadinhos, moda, acessórios e cuidados — independente do catálogo do salão"
      />

      {bannerSlides.length > 0 && (
        <ProductHeroCarousel customSlides={bannerSlides} ariaLabel="Vitrine visual de achadinhos e lojinhas" />
      )}

      {/* Lojinhas Directory */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-serif text-[#FAF8F5] inline-flex items-center gap-2">
            <Store className="w-5 h-5 text-[#C9A449]" /> Nossas lojinhas
          </h2>
          <span className="text-xs text-[#A7ABB2] tabular-nums">{activeStores.length} ativa(s)</span>
        </div>

        {persistenceState === 'loading' ? (
          <EmptyState
            title="Carregando lojinhas..."
            description="Buscando as novidades disponíveis no momento."
            icon={Sparkles}
          />
        ) : persistenceState === 'migration_pending' || persistenceState === 'error' ? (
          <EmptyState
            title="Lojinhas temporariamente indisponíveis"
            description="Não foi possível carregar as lojinhas no momento. Tente novamente em instantes."
            icon={Store}
            action={<GhostButton size="sm" onClick={() => void refresh(true)}>Tentar novamente</GhostButton>}
          />
        ) : activeStores.length === 0 ? (
          <EmptyState
            title="Nenhuma lojinha publicada no momento"
            description="Volte em breve para conferir novidades e achadinhos selecionados."
            icon={Sparkles}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {activeStores.map((st) => {
              const count = products.filter(
                (p) => p.storeId === st.id && p.active && (!p.categoryId || activeCategoryIds.has(p.categoryId))
              ).length;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => navigate(`/achadinhos/${st.slug}`)}
                  className="group surface-3d rounded-3xl overflow-hidden text-left flex flex-col hover:border-[#C9A449]/75 transition-all cursor-pointer min-w-0"
                >
                  <div className="relative w-full aspect-[16/9] overflow-hidden bg-[#141414]">
                    {st.coverUrl || st.bannerUrl ? (
                      <img
                        src={st.coverUrl || st.bannerUrl}
                        alt={st.name}
                        className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#231C10] to-[#080A0C]">
                        <Sparkles className="w-10 h-10 text-[#C9A449]/50" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#080A0C]/85 via-transparent to-transparent" />
                    <span className="absolute bottom-3 left-3 text-[11px] font-medium text-[#E2C675] bg-[#080A0C]/75 border border-[#C9A449]/40 px-2.5 py-0.5 rounded-lg tabular-nums">
                      {count} produto(s)
                    </span>
                  </div>
                  <div className="p-4 sm:p-5 flex-1 flex flex-col gap-2 min-w-0">
                    <h3 className="text-lg font-serif font-semibold text-[#FAF8F5] group-hover:text-[#E2C675] transition-colors break-words">
                      {st.name}
                    </h3>
                    <p className="text-xs text-[#A7ABB2] line-clamp-2 leading-relaxed break-words">
                      {st.description}
                    </p>
                    <span className="mt-auto pt-2 text-xs font-semibold text-[#E2C675] inline-flex items-center gap-1">
                      Explorar lojinha <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Curated Finds Feed */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-serif text-[#FAF8F5]">Destaques das lojinhas</h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#8E939C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar achadinhos..."
              className={`${inputClass} pl-10`}
            />
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedStoreId('todas')}
            className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
              selectedStoreId === 'todas'
                ? 'gold-btn-3d'
                : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#B5B8BF] hover:text-[#FAF8F5]'
            }`}
          >
            Todas as lojinhas
          </button>
          {activeStores.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setSelectedStoreId(st.id)}
              className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                selectedStoreId === st.id
                  ? 'gold-btn-3d'
                  : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#B5B8BF] hover:text-[#FAF8F5]'
              }`}
            >
              {st.name}
            </button>
          ))}
        </div>

        {filteredProducts.length === 0 ? (
          <EmptyState
            title="Nenhum item encontrado"
            description="Ajuste a busca ou selecione outra lojinha para visualizar os produtos disponíveis."
            icon={Search}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredProducts.map((item) => {
              const owner = activeStores.find((s) => s.id === item.storeId);
              return (
                <MiniStoreProductCard
                  key={item.id}
                  product={item}
                  storeName={owner?.name}
                  onSelect={() => setActiveProduct(item)}
                />
              );
            })}
          </div>
        )}
      </section>

      <MiniStoreProductModal
        product={activeProduct}
        store={activeStores.find((s) => s.id === activeProduct?.storeId)}
        onClose={() => setActiveProduct(null)}
      />
    </div>
  );
};

export const MiniStoreDetailPage: React.FC = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { stores, products, categories, persistenceState } = useMiniStores();
  const [category, setCategory] = useState<string>('Todos');
  const [search, setSearch] = useState('');
  const [activeProduct, setActiveProduct] = useState<MiniStoreProduct | null>(null);

  const store = stores.find((s) => s.slug === slug && s.active);

  const activeStoreCategories = useMemo(() => {
    if (!store) return [];
    return categories
      .filter((c) => c.storeId === store.id && c.active)
      .sort((a, b) => a.order - b.order);
  }, [store, categories]);

  const activeCategoryIds = useMemo(
    () => new Set(activeStoreCategories.map((c) => c.id)),
    [activeStoreCategories]
  );

  const storeProducts = useMemo(() => {
    if (!store) return [];
    return products
      .filter((p) => {
        if (p.storeId !== store.id || !p.active) return false;
        if (p.categoryId && !activeCategoryIds.has(p.categoryId)) return false;
        if (category !== 'Todos' && p.category !== category) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a, b) => a.order - b.order);
  }, [store, products, activeCategoryIds, category, search]);

  if (persistenceState === 'loading') {
    return (
      <EmptyState
        title="Carregando lojinha..."
        description="Buscando os produtos disponíveis."
        icon={Store}
      />
    );
  }

  if (!store) {
    return (
      <EmptyState
        title="Lojinha não encontrada"
        description="Esta lojinha pode estar temporariamente inativa ou ter sido removida."
        icon={Store}
        action={<GoldButton onClick={() => navigate('/achadinhos')}>Voltar para Achadinhos</GoldButton>}
      />
    );
  }

  const bannerSlides: CarouselVisualSlide[] =
    store.bannerUrl || store.coverUrl
      ? [
          {
            id: store.id,
            imageUrl: (store.bannerUrl || store.coverUrl) as string,
            alt: store.name,
          },
        ]
      : [];

  const categoryTabs = ['Todos', ...activeStoreCategories.map((c) => c.name)];

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('/achadinhos')}
        className="text-xs font-medium text-[#A7ABB2] hover:text-[#E2C675] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" /> Voltar para Achadinhos
      </button>

      <SectionHeader title={store.name} subtitle={store.description} />

      {bannerSlides.length > 0 && (
        <ProductHeroCarousel customSlides={bannerSlides} ariaLabel={`Banner da lojinha ${store.name}`} />
      )}

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#8E939C] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Buscar em ${store.name}...`}
          className={`${inputClass} pl-10`}
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {categoryTabs.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
              category === cat
                ? 'gold-btn-3d'
                : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#B5B8BF] hover:text-[#FAF8F5]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {storeProducts.length === 0 ? (
        <EmptyState
          title="Nenhum produto nesta categoria"
          description="Ajuste o filtro ou aguarde novos itens publicados pelo administrador."
          icon={ShoppingBag}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {storeProducts.map((item) => (
            <MiniStoreProductCard
              key={item.id}
              product={item}
              onSelect={() => setActiveProduct(item)}
            />
          ))}
        </div>
      )}

      <MiniStoreProductModal product={activeProduct} store={store} onClose={() => setActiveProduct(null)} />
    </div>
  );
};
