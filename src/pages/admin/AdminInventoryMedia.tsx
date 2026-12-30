import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Package,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useMiniStores } from '../../context/MiniStoreContext';
import { uploadVitrineImage } from '../../lib/vitrineStorage';
import { formatBRL, formatDateBR } from '../../data/seedData';
import { BannerItem, BannerSection, GalleryItem, ProductCategory, ProductItem } from '../../types';
import { BannerVisualBackground, ProductArtwork } from '../../components/ui/LuxuryArtwork';
import {
  ConfirmModal,
  Field,
  GhostButton,
  GoldButton,
  ImageUploadWidget,
  Modal,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Common';

const PROD_CATS: ProductCategory[] = ['Shampoo', 'Máscaras', 'Óleos Capilares', 'Finalizadores', 'Skincare', 'Kits'];
const GALLERY_CATS: GalleryItem['category'][] = ['Cabelos', 'Unhas', 'Estética', 'Espaço', 'Produtos'];

export const AdminProductsPage: React.FC = () => {
  const { products, createProduct, updateProduct, deleteProduct } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ProductItem | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'Shampoo' as ProductCategory,
    brand: 'Beleza & Estilo Atelier',
    description: '',
    costPrice: 35,
    salePrice: 89,
    stock: 10,
    minStock: 5,
    sku: 'BE-NV-001',
    imageUrl: '',
    bottleStyle: 'shampoo' as ProductItem['bottleStyle'],
    featured: true,
    active: true,
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      category: 'Shampoo',
      brand: 'Beleza & Estilo Atelier',
      description: '',
      costPrice: 35,
      salePrice: 89,
      stock: 10,
      minStock: 5,
      sku: `BE-${Math.floor(100 + Math.random() * 899)}`,
      imageUrl: '',
      bottleStyle: 'shampoo',
      featured: true,
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (p: ProductItem) => {
    setEditing(p);
    setForm({
      name: p.name,
      category: p.category,
      brand: p.brand,
      description: p.description,
      costPrice: p.costPrice,
      salePrice: p.salePrice,
      stock: p.stock,
      minStock: p.minStock,
      sku: p.sku,
      imageUrl: p.imageUrl || '',
      bottleStyle: p.bottleStyle,
      featured: p.featured,
      active: p.active !== false,
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestão de Produtos"
        subtitle="Cadastro completo com marca, SKU, foto, preço de compra, venda, destaque e visibilidade na loja"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Cadastrar produto
          </GoldButton>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
        {products.map((p) => {
          const isActive = p.active !== false;
          const margin = p.salePrice > 0 ? Math.round(((p.salePrice - p.costPrice) / p.salePrice) * 100) : 0;
          return (
            <div key={p.id} className="group surface-3d rounded-3xl overflow-hidden min-w-0 w-full h-full flex flex-col hover:border-[#C9A449]/65 transition-all">
              <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414]">
                <ProductArtwork product={p} />
              </div>
              <div className="p-4 flex-1 min-w-0 flex flex-col gap-3">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-[#C9A449] leading-snug truncate">
                      {p.category} · SKU {p.sku}
                      {p.featured ? ' · Destaque' : ''}
                    </p>
                    <StatusText status={isActive ? 'Ativo' : 'Inativo'} />
                  </div>
                  <h3 className="text-base font-serif text-[#FAF8F5] mt-0.5 leading-snug break-words">{p.name}</h3>
                  <p className="text-[11px] text-[#8E939C] truncate">{p.brand}</p>
                  <div className="grid grid-cols-3 gap-2 mt-3 text-xs font-mono tabular-nums min-w-0">
                    <div className="min-w-0">
                      <p className="text-[10px] font-sans text-[#8E939C]">Compra</p>
                      <p className="text-[#FAF8F5] break-words">{formatBRL(p.costPrice)}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-sans text-[#8E939C]">Venda</p>
                      <p className="text-[#E2C675] font-semibold break-words">{formatBRL(p.salePrice)}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-sans text-[#8E939C]">Margem</p>
                      <p className="text-emerald-400">{margin}%</p>
                    </div>
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
                  <span className={`text-xs font-mono tabular-nums ${p.stock <= p.minStock ? 'text-amber-400 font-semibold' : 'text-[#A7ABB2]'}`}>
                    Estoque: {p.stock} un.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <GhostButton size="sm" onClick={() => updateProduct(p.id, { active: !isActive })}>
                      {isActive ? 'Ocultar' : 'Ativar'}
                    </GhostButton>
                    <GhostButton size="sm" onClick={() => openEdit(p)}>Editar</GhostButton>
                    <GhostButton size="sm" variant="danger" onClick={() => setConfirmDelete(p)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </GhostButton>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar produto' : 'Cadastrar produto'} size="lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editing) updateProduct(editing.id, form);
            else createProduct(form);
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <ImageUploadWidget
            label="Foto do produto (galeria ou câmera)"
            currentPreview={form.imageUrl}
            onSelectSingle={(url) => setForm({ ...form, imageUrl: url })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nome do produto">
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Categoria">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ProductCategory })} className={inputClass}>
                {PROD_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Marca">
              <input required value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className={inputClass} />
            </Field>
            <Field label="SKU / Código">
              <input required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })} className={`${inputClass} font-mono uppercase`} />
            </Field>
            <Field label="Preço de compra (R$)">
              <input type="number" min={0} step="0.01" required value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Preço de venda (R$)">
              <input type="number" min={0} step="0.01" required value={form.salePrice} onChange={(e) => setForm({ ...form, salePrice: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Estoque atual">
              <input type="number" min={0} required value={form.stock} onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Estoque mínimo (alerta)">
              <input type="number" min={0} required value={form.minStock} onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <Field label="Descrição">
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex flex-wrap gap-5 items-center text-xs text-[#C8CBD1]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-[#C9A449]" />
              Visível na loja pública
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} className="accent-[#C9A449]" />
              Em destaque na página inicial
            </label>
          </div>
          <GoldButton fullWidth type="submit">Salvar produto</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteProduct(confirmDelete.id);
        }}
        title="Excluir produto"
        message={`Deseja excluir "${confirmDelete?.name}" da loja?`}
      />
    </div>
  );
};

export const AdminStockPage: React.FC = () => {
  const { products, stockMovements, adjustStock } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    productId: products[0]?.id || '',
    type: 'Entrada' as 'Entrada' | 'Saída' | 'Ajuste',
    qty: 10,
    reason: 'Reposição de fornecedor',
  });

  const lowStock = products.filter((p) => p.stock <= p.minStock);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Controle de Estoque"
        subtitle="Alertas de estoque baixo, entradas, saídas e histórico de movimentações"
        action={
          <GoldButton size="sm" onClick={() => setModalOpen(true)}>
            <RefreshCw className="w-4 h-4" /> Movimentar estoque
          </GoldButton>
        }
      />

      {lowStock.length > 0 && (
        <div className="surface-3d rounded-3xl p-5 border-amber-500/40 space-y-3">
          <h3 className="text-base font-serif text-amber-300 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5" /> Alertas de estoque baixo ({lowStock.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {lowStock.map((p) => (
              <div key={p.id} className="p-3.5 rounded-xl bg-[#0B0E12] border border-amber-500/25 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-[#FAF8F5] truncate">{p.name}</p>
                  <p className="text-[11px] text-amber-400 font-mono tabular-nums">
                    Atual: {p.stock} un. · Mínimo: {p.minStock} un.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setForm({ productId: p.id, type: 'Entrada', qty: 10, reason: 'Reposição de alerta mínimo' });
                    setModalOpen(true);
                  }}
                  className="text-xs text-[#E2C675] font-semibold hover:underline cursor-pointer shrink-0"
                >
                  Repor
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {products.map((p) => (
          <div key={p.id} className="surface-3d-subtle rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
                <Package className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm text-[#FAF8F5] truncate">{p.name}</p>
                <p className="text-[11px] text-[#8E939C]">SKU {p.sku}</p>
              </div>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <p className={`text-base font-semibold ${p.stock <= p.minStock ? 'text-amber-400' : 'text-emerald-400'}`}>
                {p.stock}
              </p>
              <p className="text-[10px] text-[#8E939C]">mín. {p.minStock}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="surface-3d rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#FAF8F5]/10">
          <h3 className="text-base font-serif text-[#FAF8F5]">Histórico de movimentações</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
              <tr>
                <th className="p-4 font-medium">Data</th>
                <th className="p-4 font-medium">Produto</th>
                <th className="p-4 font-medium">Tipo</th>
                <th className="p-4 font-medium text-right">Qtd</th>
                <th className="p-4 font-medium">Motivo</th>
                <th className="p-4 font-medium">Responsável</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF8F5]/6">
              {stockMovements.map((m) => (
                <tr key={m.id}>
                  <td className="p-4 font-mono text-[#A7ABB2] tabular-nums">{formatDateBR(m.date)}</td>
                  <td className="p-4 text-[#FAF8F5] font-medium">{m.productName}</td>
                  <td className="p-4"><StatusText status={m.type} /></td>
                  <td className="p-4 text-right font-mono text-[#E2C675] tabular-nums">{m.quantity}</td>
                  <td className="p-4 text-[#C8CBD1]">{m.reason}</td>
                  <td className="p-4 text-[#8E939C]">{m.user}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Registrar movimentação de estoque">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustStock(form.productId, form.type, form.qty, form.reason);
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <Field label="Produto">
            <select value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} className={inputClass}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} (Atual: {p.stock})</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'Entrada' | 'Saída' | 'Ajuste' })} className={inputClass}>
                <option value="Entrada">Entrada</option>
                <option value="Saída">Saída</option>
                <option value="Ajuste">Ajuste direto</option>
              </select>
            </Field>
            <Field label="Quantidade">
              <input type="number" min={1} required value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <Field label="Motivo">
            <input required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className={inputClass} />
          </Field>
          <GoldButton fullWidth type="submit">Confirmar movimentação</GoldButton>
        </form>
      </Modal>
    </div>
  );
};

const BANNER_SECTIONS: { id: BannerSection; label: string }[] = [
  { id: 'home', label: 'Início' },
  { id: 'loja', label: 'Loja' },
  { id: 'servicos', label: 'Serviços' },
];

const getBannerSectionLabel = (sec?: BannerSection) =>
  BANNER_SECTIONS.find((s) => s.id === (sec || 'home'))?.label || 'Início';

export const AdminBannersPage: React.FC = () => {
  const {
    vitrineBanners,
    persistenceState,
    lastError,
    canWrite,
    refresh,
    createVitrineBanner,
    updateVitrineBanner,
    deleteVitrineBanner,
    reorderVitrineBanner,
  } = useMiniStores();
  const useDb = persistenceState === 'connected';
  const banners = vitrineBanners;
  const allowMutations = canWrite && useDb;

  const [sectionFilter, setSectionFilter] = useState<'todas' | BannerSection>('todas');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BannerItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<BannerItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    subtitle: '',
    ctaLabel: 'Explorar',
    ctaRoute: '/produtos',
    active: true,
    imageUrl: '',
    theme: 'silk-gold' as BannerItem['theme'],
    section: 'home' as BannerSection,
  });

  const sorted = [...banners]
    .filter((b) => sectionFilter === 'todas' || (b.section || 'home') === sectionFilter)
    .sort((a, b) => a.order - b.order);

  const openNew = () => {
    const targetSection: BannerSection = sectionFilter === 'todas' ? 'home' : sectionFilter;
    setUploadError(null);
    setSaveError(null);
    setEditing(null);
    setForm({
      title: '',
      subtitle: '',
      ctaLabel: targetSection === 'servicos' ? 'Agendar' : 'Explorar produtos',
      ctaRoute: targetSection === 'servicos' ? '/servicos' : '/produtos',
      active: true,
      imageUrl: '',
      theme: 'silk-gold',
      section: targetSection,
    });
    setModalOpen(true);
  };

  const openEdit = (b: BannerItem) => {
    setUploadError(null);
    setSaveError(null);
    setEditing(b);
    setForm({
      title: b.title,
      subtitle: b.subtitle,
      ctaLabel: b.ctaLabel,
      ctaRoute: b.ctaRoute,
      active: b.active,
      imageUrl: b.imageUrl || '',
      theme: b.theme,
      section: b.section || 'home',
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestão de Banners"
        subtitle="Gerencie separadamente os banners da tela Início, da Loja e de Serviços com as mesmas proporções da vitrine"
        action={
          allowMutations ? (
            <GoldButton size="sm" onClick={openNew}>
              <Plus className="w-4 h-4" /> Criar banner
            </GoldButton>
          ) : undefined
        }
      />

      {persistenceState === 'error' && (
        <div className="rounded-2xl bg-red-950/35 border border-red-500/40 px-4 py-3 text-xs text-red-200 flex flex-wrap items-center justify-between gap-2">
          <span>{lastError || 'Não foi possível carregar os banners do banco de dados.'}</span>
          <GhostButton size="sm" onClick={() => void refresh(true)}>
            <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
          </GhostButton>
        </div>
      )}

      {persistenceState === 'migration_pending' && (
        <div className="rounded-2xl bg-[#16130B] border border-[#C9A449]/40 px-4 py-3 text-xs text-[#E2C675] flex flex-wrap items-center justify-between gap-2">
          <span>{lastError || 'A tabela vitrine_banners ainda não está disponível no banco de dados.'}</span>
          <GhostButton size="sm" onClick={() => void refresh(true)}>
            <RefreshCw className="w-3.5 h-3.5" /> Verificar novamente
          </GhostButton>
        </div>
      )}

      {!canWrite && (
        <div className="rounded-2xl bg-[#12151C] border border-[#FAF8F5]/12 px-4 py-3 text-xs text-[#C8CBD1]">
          Modo somente leitura. Apenas o administrador autorizado pode alterar os banners da vitrine.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSectionFilter('todas')}
          className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer min-h-[40px] ${
            sectionFilter === 'todas'
              ? 'gold-btn-3d'
              : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#B5B8BF] hover:text-[#FAF8F5]'
          }`}
        >
          Todas ({banners.length})
        </button>
        {BANNER_SECTIONS.map((sec) => {
          const count = banners.filter((b) => (b.section || 'home') === sec.id).length;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setSectionFilter(sec.id)}
              className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer min-h-[40px] ${
                sectionFilter === sec.id
                  ? 'gold-btn-3d'
                  : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#B5B8BF] hover:text-[#FAF8F5]'
              }`}
            >
              {sec.label} ({count})
            </button>
          );
        })}
      </div>

      {persistenceState === 'loading' ? (
        <p className="text-xs text-[#A7ABB2]">Carregando banners...</p>
      ) : sorted.length === 0 ? (
        <div className="surface-3d rounded-3xl p-8 text-center space-y-2">
          <p className="text-sm font-serif text-[#FAF8F5]">
            {useDb
              ? 'Nenhum banner cadastrado nesta seção.'
              : 'Não foi possível exibir os banners no momento.'}
          </p>
          {allowMutations && (
            <div className="pt-2">
              <GoldButton size="sm" onClick={openNew}>
                <Plus className="w-4 h-4" /> Criar primeiro banner
              </GoldButton>
            </div>
          )}
        </div>
      ) : (
      <div className="space-y-4">
        {sorted.map((b, idx) => (
          <div key={b.id} className="surface-3d rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-3 min-w-0">
            <div className="relative w-full aspect-[16/9] md:aspect-auto md:min-h-[150px] shrink-0 overflow-hidden bg-[#141414]">
              <BannerVisualBackground banner={b} />
              <div className="relative z-10 p-4 flex items-end justify-between h-full gap-2">
                <span className="text-xs font-mono text-[#E2C675]">Ordem #{idx + 1}</span>
                <span className="text-[11px] font-semibold text-[#FAF8F5] bg-[#080A0C]/75 border border-[#C9A449]/40 px-2.5 py-0.5 rounded-lg">
                  {getBannerSectionLabel(b.section)}
                </span>
              </div>
            </div>
            <div className="md:col-span-2 p-5 flex flex-col justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-serif text-[#FAF8F5] break-words min-w-0">{b.title}</h3>
                  <StatusText status={b.active ? 'Ativo' : 'Inativo'} />
                </div>
                <p className="text-xs text-[#A7ABB2] mt-1 break-words">{b.subtitle || 'Sem descrição interna.'}</p>
                {!b.imageUrl && (
                  <p className="text-[11px] text-amber-300 mt-1">
                    Envie uma imagem para que este banner apareça no carrossel visual.
                  </p>
                )}
              </div>
              {allowMutations && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => void reorderVitrineBanner(b.id, 'up')}
                      disabled={idx === 0}
                      aria-label="Mover para cima"
                      className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => void reorderVitrineBanner(b.id, 'down')}
                      disabled={idx === sorted.length - 1}
                      aria-label="Mover para baixo"
                      className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <GhostButton
                      size="sm"
                      onClick={() => void updateVitrineBanner(b.id, { active: !b.active })}
                    >
                      {b.active ? 'Desativar' : 'Ativar'}
                    </GhostButton>
                  </div>
                  <div className="flex gap-2">
                    <GhostButton size="sm" onClick={() => openEdit(b)}>Editar</GhostButton>
                    <GhostButton size="sm" variant="danger" onClick={() => setConfirmDelete(b)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </GhostButton>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar banner' : 'Novo banner'} size="lg">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!allowMutations) return;
            setSaveError(null);
            setSaving(true);
            const res = editing
              ? await updateVitrineBanner(editing.id, form)
              : await createVitrineBanner({ ...form, order: sorted.length });
            setSaving(false);
            if (res.ok) setModalOpen(false);
            else setSaveError(res.error || 'Não foi possível salvar o banner.');
          }}
          className="space-y-4"
        >
          <Field label="Seção de exibição">
            <select
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value as BannerSection })}
              className={inputClass}
            >
              {BANNER_SECTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <ImageUploadWidget
            label="Fotografia do banner (JPEG, PNG ou WebP · máx. 2 MB · public-vitrine)"
            currentPreview={form.imageUrl}
            uploading={uploading}
            onSelectFile={async (file) => {
              setUploadError(null);
              setUploading(true);
              const up = await uploadVitrineImage(file, `banners/${form.section}`);
              setUploading(false);
              if (!up.ok || !up.url) {
                setUploadError(up.error || 'Erro ao enviar imagem.');
                return;
              }
              setForm((prev) => ({ ...prev, imageUrl: up.url! }));
            }}
          />
          {uploadError && <p className="text-xs text-red-300">{uploadError}</p>}
          {saveError && <p className="text-xs text-red-300">{saveError}</p>}
          <Field label="Identificação interna / Texto alternativo">
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex: Linha Ouro Capilar" className={inputClass} />
          </Field>
          <Field label="Nota interna (opcional)">
            <textarea rows={2} value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} className={inputClass} />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-[#C9A449]" />
            Ativo no carrossel da seção selecionada
          </label>
          <GoldButton fullWidth type="submit" disabled={uploading || saving}>
            {saving ? 'Salvando...' : 'Salvar banner'}
          </GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) void deleteVitrineBanner(confirmDelete.id);
        }}
        title="Excluir banner"
        message={`Deseja excluir o banner "${confirmDelete?.title}"?`}
      />
    </div>
  );
};

export const AdminGalleryPage: React.FC = () => {
  const { gallery, addGalleryItems, deleteGalleryItem, updateGalleryItem } = useApp();
  const [catFilter, setCatFilter] = useState<'Todas' | GalleryItem['category']>('Todas');
  const [editing, setEditing] = useState<GalleryItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<GalleryItem | null>(null);
  const [editForm, setEditForm] = useState({
    title: '',
    category: 'Cabelos' as GalleryItem['category'],
    featured: false,
  });

  const filtered = gallery.filter((g) => catFilter === 'Todas' || g.category === catFilter);

  const openEdit = (item: GalleryItem) => {
    setEditing(item);
    setEditForm({ title: item.title, category: item.category, featured: item.featured });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Galeria & Upload pelo Celular"
        subtitle="Selecione imagens da galeria, abra a câmera, edite informações e organize por categoria"
      />

      <div className="surface-3d rounded-3xl p-5 sm:p-6">
        <ImageUploadWidget
          multiple
          categories={GALLERY_CATS}
          defaultCategory="Cabelos"
          label="Adicionar novas fotos (pré-visualização imediata no frontend)"
          onPublishMultiple={(items) =>
            addGalleryItems(
              items.map((it) => ({
                title: it.name,
                category: it.category as GalleryItem['category'],
                dataUrl: it.dataUrl,
                featured: false,
              }))
            )
          }
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {(['Todas', ...GALLERY_CATS] as const).map((c) => (
          <button
            key={c}
            onClick={() => setCatFilter(c)}
            className={`px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer ${
              catFilter === c ? 'gold-btn-3d' : 'bg-[#13161C] border border-[#FAF8F5]/10 text-[#B5B8BF]'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filtered.map((item) => {
          const src = item.dataUrl || item.imageUrl;
          return (
            <div key={item.id} className="group surface-3d rounded-2xl overflow-hidden min-w-0 w-full h-full flex flex-col hover:border-[#C9A449]/65 transition-all">
              <div className="relative w-full aspect-[4/3] shrink-0 bg-gradient-to-br from-[#282013] via-[#141310] to-[#080A0C] flex items-center justify-center overflow-hidden">
                {src ? (
                  <img
                    src={src}
                    alt={item.title}
                    className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="font-serif text-lg text-[#C9A449]/75 px-3 text-center">{item.category}</span>
                )}
              </div>
              <div className="p-3.5 flex-1 min-w-0 flex flex-col gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#FAF8F5] break-words leading-snug">{item.title}</p>
                  <p className="text-[11px] text-[#A7ABB2] mt-0.5">
                    {item.category} · {formatDateBR(item.createdAt)}
                  </p>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#FAF8F5]/8">
                  <button
                    onClick={() => updateGalleryItem(item.id, { featured: !item.featured })}
                    className={`text-[11px] font-medium cursor-pointer ${item.featured ? 'text-[#E2C675]' : 'text-[#8E939C]'}`}
                  >
                    {item.featured ? 'Em destaque' : 'Destacar'}
                  </button>
                  <div className="flex items-center gap-2.5">
                    <button
                      onClick={() => openEdit(item)}
                      className="text-[11px] text-[#FAF8F5] hover:text-[#E2C675] cursor-pointer"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => setConfirmDelete(item)}
                      className="text-[11px] text-red-400 hover:underline cursor-pointer"
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Editar item da galeria" size="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editing) updateGalleryItem(editing.id, editForm);
            setEditing(null);
          }}
          className="space-y-4"
        >
          <Field label="Título">
            <input required value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Categoria">
            <select
              value={editForm.category}
              onChange={(e) => setEditForm({ ...editForm, category: e.target.value as GalleryItem['category'] })}
              className={inputClass}
            >
              {GALLERY_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
            <input type="checkbox" checked={editForm.featured} onChange={(e) => setEditForm({ ...editForm, featured: e.target.checked })} className="accent-[#C9A449]" />
            Item em destaque
          </label>
          <GoldButton fullWidth type="submit">Salvar alterações</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteGalleryItem(confirmDelete.id);
        }}
        title="Excluir imagem"
        message={`Deseja excluir "${confirmDelete?.title}" da galeria?`}
      />
    </div>
  );
};
