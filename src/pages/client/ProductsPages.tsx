import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Search, ShoppingBag, ArrowLeft, Plus, Minus, Trash2, CheckCircle2, Tag, Heart } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBRL } from '../../data/seedData';
import { PaymentMethod, ProductCategory } from '../../types';
import { ProductArtwork } from '../../components/ui/LuxuryArtwork';
import { ProductHeroCarousel } from '../../components/ui/ProductHeroCarousel';
import { EmptyState, Field, GhostButton, GoldButton, SectionHeader, inputClass } from '../../components/ui/Common';

const PRODUCT_CATS: ('Todos' | ProductCategory)[] = [
  'Todos',
  'Shampoo',
  'Máscaras',
  'Óleos Capilares',
  'Finalizadores',
  'Skincare',
  'Kits',
];

export const ProductsPage: React.FC = () => {
  const { products, addToCart, favoriteProductIds, toggleFavoriteProduct } = useApp();
  const navigate = useNavigate();
  const [cat, setCat] = useState<'Todos' | ProductCategory>('Todos');
  const [search, setSearch] = useState('');

  const filtered = useMemo(
    () =>
      products.filter((p) => {
        if (p.active === false) return false;
        if (cat !== 'Todos' && p.category !== cat) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
        }
        return true;
      }),
    [products, cat, search]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Loja de Produtos"
        subtitle="Fórmulas profissionais selecionadas para o seu ritual diário"
      />

      <ProductHeroCarousel variant="store" />

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#8E939C] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar produto..."
          className={`${inputClass} pl-10`}
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {PRODUCT_CATS.map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
            className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
              cat === c
                ? 'gold-btn-3d'
                : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#B5B8BF] hover:text-[#FAF8F5]'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((prd) => (
          <div key={prd.id} className="group surface-3d rounded-3xl overflow-hidden min-w-0 w-full h-full flex flex-col hover:border-[#C9A449]/75 transition-all">
            <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414]">
              <button
                onClick={() => navigate(`/produtos/${prd.id}`)}
                className="absolute inset-0 w-full h-full cursor-pointer block"
                aria-label={`Ver ${prd.name}`}
              >
                <ProductArtwork product={prd} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFavoriteProduct(prd.id);
                }}
                aria-label="Favoritar produto"
                className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-[#080A0C]/75 backdrop-blur-sm border border-[#C9A449]/40 flex items-center justify-center cursor-pointer hover:border-[#C9A449] transition-colors"
              >
                <Heart
                  className={`w-4 h-4 ${
                    favoriteProductIds.includes(prd.id) ? 'fill-[#E2C675] text-[#E2C675]' : 'text-[#FAF8F5]'
                  }`}
                />
              </button>
            </div>
            <div className="p-4 sm:p-5 flex-1 min-w-0 flex flex-col gap-3">
              <div className="space-y-1.5 min-w-0">
                <p className="text-[11px] text-[#C9A449] font-medium leading-snug">
                  {prd.category} · {prd.stock > 0 ? `${prd.stock} em estoque` : 'Indisponível'}
                </p>
                <button
                  onClick={() => navigate(`/produtos/${prd.id}`)}
                  className="text-left text-lg font-serif font-semibold text-[#FAF8F5] group-hover:text-[#E2C675] transition-colors leading-snug break-words cursor-pointer"
                >
                  {prd.name}
                </button>
                <p className="text-xs text-[#A7ABB2] line-clamp-2 leading-relaxed break-words">{prd.description}</p>
              </div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#FAF8F5]/8">
                <div className="font-mono tabular-nums min-w-0">
                  <p className="text-[10px] font-sans text-[#8E939C]">Preço</p>
                  <span className="text-base font-semibold text-[#E2C675]">{formatBRL(prd.salePrice)}</span>
                </div>
                <GoldButton size="sm" disabled={prd.stock === 0} onClick={() => addToCart(prd.id)}>
                  <ShoppingBag className="w-3.5 h-3.5 shrink-0" /> Comprar
                </GoldButton>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ProductDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { products, addToCart } = useApp();
  const [qty, setQty] = useState(1);

  const product = products.find((p) => p.id === id);
  if (!product) {
    return (
      <EmptyState
        title="Produto não encontrado"
        description="Volte à loja para conhecer nossa coleção completa."
        icon={ShoppingBag}
        action={<GoldButton onClick={() => navigate('/produtos')}>Voltar à loja</GoldButton>}
      />
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <button
        onClick={() => navigate('/produtos')}
        className="text-xs font-medium text-[#A7ABB2] hover:text-[#E2C675] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" /> Voltar para produtos
      </button>

      <div className="surface-3d rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-2 min-w-0">
        <div className="relative w-full aspect-[4/3] md:aspect-auto md:min-h-[320px] shrink-0 overflow-hidden bg-[#141414]">
          <ProductArtwork product={product} />
        </div>
        <div className="p-5 sm:p-8 flex flex-col justify-between gap-6 min-w-0">
          <div className="space-y-3 min-w-0">
            <p className="text-xs text-[#C9A449]">
              {product.brand} · {product.category}
            </p>
            <h2 className="text-2xl sm:text-3xl font-serif text-[#FAF8F5] break-words">{product.name}</h2>
            <p className="text-sm text-[#C8CBD1] leading-relaxed break-words">{product.description}</p>
            <p className="text-xs text-[#A7ABB2] font-mono tabular-nums">
              SKU: {product.sku} · Disponível: {product.stock} unidade(s)
            </p>
          </div>

          <div className="space-y-4 pt-4 border-t border-[#FAF8F5]/10">
            <p className="text-3xl font-mono font-semibold text-[#E2C675] tabular-nums">
              {formatBRL(product.salePrice)}
            </p>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
              <div className="flex items-center rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/14 shrink-0">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="w-10 h-11 flex items-center justify-center text-[#FAF8F5] cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center font-mono text-sm tabular-nums">{qty}</span>
                <button
                  onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                  className="w-10 h-11 flex items-center justify-center text-[#FAF8F5] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <GoldButton
                size="lg"
                className="flex-1 min-w-[180px]"
                disabled={product.stock === 0}
                onClick={() => {
                  addToCart(product.id, qty);
                  navigate('/carrinho');
                }}
              >
                <ShoppingBag className="w-4 h-4 shrink-0" /> Adicionar ao carrinho
              </GoldButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CartPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    cart,
    products,
    coupons,
    paymentMethods,
    settings,
    updateCartQty,
    removeFromCart,
    checkoutCart,
    pushToast,
  } = useApp();
  const [couponInput, setCouponInput] = useState('');
  const [appliedCode, setAppliedCode] = useState('');
  const availableStorePayments = paymentMethods.filter(
    (pm) => pm.enabled && (pm.usage === 'ambos' || pm.usage === 'loja')
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    availableStorePayments[0]?.method || 'Pix'
  );
  const [doneOrderId, setDoneOrderId] = useState<string | null>(null);
  const selectedPaymentMethod = availableStorePayments.some((pm) => pm.method === paymentMethod)
    ? paymentMethod
    : availableStorePayments[0]?.method || '';
  const isCartEnabled = settings.cartEnabled !== false;

  const items = cart
    .map((c) => {
      const product = products.find((p) => p.id === c.productId);
      return product ? { ...c, product } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const subtotal = items.reduce((acc, i) => acc + i.product.salePrice * i.quantity, 0);
  const coupon = coupons.find((c) => c.active && c.code.toUpperCase() === appliedCode.toUpperCase());
  const discount =
    coupon && subtotal >= coupon.minPurchase
      ? coupon.discountType === 'percent'
        ? (subtotal * coupon.value) / 100
        : coupon.value
      : 0;
  const total = Math.max(0, subtotal - discount);

  if (doneOrderId) {
    return (
      <div className="surface-3d rounded-3xl p-8 max-w-lg mx-auto text-center space-y-4">
        <div className="w-16 h-16 rounded-full gold-icon-3d flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8 text-[#080A0C]" />
        </div>
        <h2 className="text-2xl font-serif text-[#FAF8F5]">Pedido registrado</h2>
        <p className="text-sm text-[#A7ABB2]">
          Número do pedido: <span className="font-mono text-[#E2C675]">{doneOrderId}</span>.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <GoldButton onClick={() => navigate('/perfil?aba=pedidos')}>Ver meus pedidos</GoldButton>
          <GhostButton onClick={() => navigate('/produtos')}>Continuar comprando</GhostButton>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <SectionHeader
        title="Sacola de Compras"
        subtitle="Revise os produtos selecionados na loja e conclua seu pedido"
        action={
          <GhostButton size="sm" onClick={() => navigate('/produtos')}>
            <ArrowLeft className="w-4 h-4 shrink-0" /> Voltar à loja
          </GhostButton>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          title="Sua sacola de produtos está vazia"
          description="Explore nossa loja de produtos profissionais e adicione seus favoritos."
          icon={ShoppingBag}
          action={<GoldButton onClick={() => navigate('/produtos')}>Explorar loja</GoldButton>}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-3">
            {items.map(({ product, quantity }) => (
              <div key={product.id} className="surface-3d rounded-2xl p-3 sm:p-4 flex flex-wrap sm:flex-nowrap items-center gap-3.5 min-w-0">
                <div className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-[#141414]">
                  <ProductArtwork product={product} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-serif text-[#FAF8F5] leading-snug break-words">{product.name}</h3>
                  <p className="text-xs text-[#A7ABB2] mt-0.5">{product.category}</p>
                  <p className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums mt-1">
                    {formatBRL(product.salePrice)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <div className="flex items-center rounded-lg bg-[#0B0E12] border border-[#FAF8F5]/12">
                    <button
                      onClick={() => updateCartQty(product.id, quantity - 1)}
                      className="w-8 h-8 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center font-mono text-xs tabular-nums">{quantity}</span>
                    <button
                      onClick={() => updateCartQty(product.id, Math.min(product.stock, quantity + 1))}
                      className="w-8 h-8 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    onClick={() => removeFromCart(product.id)}
                    aria-label="Remover"
                    className="w-8 h-8 rounded-lg border border-red-500/30 text-red-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="surface-3d rounded-3xl p-5 space-y-4 h-fit">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Resumo</h3>
            <div className="flex gap-2">
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Cupom (ex: OURO30)"
                className={`${inputClass} font-mono uppercase`}
              />
              <GhostButton
                onClick={() => {
                  const found = coupons.find((c) => c.active && c.code.toUpperCase() === couponInput.trim().toUpperCase());
                  if (!found) return pushToast('Cupom inválido', undefined, 'warning');
                  setAppliedCode(found.code);
                  pushToast('Cupom aplicado', found.code, 'success');
                }}
              >
                <Tag className="w-4 h-4" />
              </GhostButton>
            </div>
            <Field label="Forma de pagamento">
              {availableStorePayments.length === 0 ? (
                <p className="text-xs text-amber-300 py-2">
                  Nenhuma forma de pagamento ativa para a loja no momento.
                </p>
              ) : (
                <select
                  value={selectedPaymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className={inputClass}
                >
                  {availableStorePayments.map((pm) => (
                    <option key={pm.id || pm.method} value={pm.method}>
                      {pm.method}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {settings.orderNotes && (
              <p className="text-[11px] text-[#A7ABB2] leading-relaxed bg-[#0B0E12] border border-[#FAF8F5]/8 rounded-xl p-3">
                {settings.orderNotes}
              </p>
            )}
            <div className="space-y-1.5 text-sm font-mono tabular-nums pt-2 border-t border-[#FAF8F5]/10">
              <div className="flex justify-between text-[#A7ABB2]">
                <span>Subtotal</span>
                <span>{formatBRL(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Desconto</span>
                  <span>-{formatBRL(discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-lg font-semibold text-[#E2C675] pt-2">
                <span>Total</span>
                <span>{formatBRL(total)}</span>
              </div>
            </div>
            {!isCartEnabled ? (
              <p className="text-xs text-amber-300 text-center py-2">
                A finalização de pedidos pela sacola está temporariamente pausada pela administração.
              </p>
            ) : (
              <GoldButton
                fullWidth
                size="lg"
                disabled={!selectedPaymentMethod}
                onClick={() => {
                  const order = checkoutCart(selectedPaymentMethod, appliedCode);
                  if (order) setDoneOrderId(order.id);
                }}
              >
                Finalizar pedido
              </GoldButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
