import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Edit3,
  Eye,
  Info,
  Lock,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
} from 'lucide-react';
import { useMiniStores } from '../../context/MiniStoreContext';
import { uploadVitrineImage } from '../../lib/vitrineStorage';
import { formatBRL } from '../../data/seedData';
import { MiniStore, MiniStoreCategory, MiniStoreProduct } from '../../types';
import {
  ConfirmModal,
  EmptyState,
  Field,
  GhostButton,
  GoldButton,
  ImageUploadWidget,
  Modal,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Common';

export const AdminMiniStoresPage: React.FC = () => {
  const {
    stores,
    categories,
    products,
    persistenceState,
    lastError,
    canWrite,
    refresh,
    createStore,
    updateStore,
    deactivateStore,
    hardDeleteStore,
    reorderStore,
    createCategory,
    updateCategory,
    deleteCategory,
    createProduct,
    updateProduct,
    deactivateProduct,
    hardDeleteProduct,
    reorderProduct,
  } = useMiniStores();

  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<MiniStore | null>(null);
  const [confirmDeactivateStore, setConfirmDeactivateStore] = useState<MiniStore | null>(null);
  const [confirmHardDeleteStore, setConfirmHardDeleteStore] = useState<MiniStore | null>(null);
  const [previewStore, setPreviewStore] = useState<MiniStore | null>(null);

  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [storeForm, setStoreForm] = useState({
    name: '',
    description: '',
    bannerUrl: '',
    coverUrl: '',
    initialCategoryName: 'Destaques',
    active: true,
  });

  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState<MiniStoreCategory | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [confirmDeleteCategory, setConfirmDeleteCategory] = useState<MiniStoreCategory | null>(null);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<MiniStoreProduct | null>(null);
  const [confirmDeactivateProduct, setConfirmDeactivateProduct] = useState<MiniStoreProduct | null>(null);
  const [confirmHardDeleteProduct, setConfirmHardDeleteProduct] = useState<MiniStoreProduct | null>(null);
  const [productForm, setProductForm] = useState({
    name: '',
    categoryId: '',
    price: 0,
    description: '',
    imageUrl: '',
    active: true,
  });

  const sortedStores = useMemo(
    () => [...stores].sort((a, b) => a.order - b.order),
    [stores]
  );

  const selectedStore = selectedStoreId
    ? stores.find((s) => s.id === selectedStoreId) || null
    : null;

  const selectedStoreCategories = useMemo(() => {
    if (!selectedStore) return [];
    return categories
      .filter((c) => c.storeId === selectedStore.id)
      .sort((a, b) => a.order - b.order);
  }, [selectedStore, categories]);

  const selectedStoreProducts = useMemo(() => {
    if (!selectedStore) return [];
    return products
      .filter((p) => p.storeId === selectedStore.id)
      .sort((a, b) => a.order - b.order);
  }, [selectedStore, products]);

  const handleUpload = async (file: File, folder: string, fieldKey: string, onUrl: (url: string) => void) => {
    setUploadError(null);
    setUploadingField(fieldKey);
    const res = await uploadVitrineImage(file, folder);
    setUploadingField(null);
    if (!res.ok || !res.url) {
      setUploadError(res.error || 'Falha no envio da imagem.');
      return;
    }
    onUrl(res.url);
  };

  const openNewStore = () => {
    setUploadError(null);
    setFormError(null);
    setEditingStore(null);
    setStoreForm({
      name: '',
      description: '',
      bannerUrl: '',
      coverUrl: '',
      initialCategoryName: 'Destaques',
      active: true,
    });
    setStoreModalOpen(true);
  };

  const openEditStore = (store: MiniStore) => {
    setUploadError(null);
    setFormError(null);
    setEditingStore(store);
    setStoreForm({
      name: store.name,
      description: store.description,
      bannerUrl: store.bannerUrl || '',
      coverUrl: store.coverUrl || '',
      initialCategoryName: 'Destaques',
      active: store.active,
    });
    setStoreModalOpen(true);
  };

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!storeForm.name.trim()) {
      setFormError('Informe o nome da lojinha.');
      return;
    }
    setSaving(true);
    const res = editingStore
      ? await updateStore(editingStore.id, {
          name: storeForm.name,
          description: storeForm.description,
          bannerUrl: storeForm.bannerUrl || null,
          coverUrl: storeForm.coverUrl || storeForm.bannerUrl || null,
          active: storeForm.active,
        })
      : await createStore({
          name: storeForm.name,
          description: storeForm.description,
          bannerUrl: storeForm.bannerUrl || undefined,
          coverUrl: storeForm.coverUrl || storeForm.bannerUrl || undefined,
          active: storeForm.active,
          initialCategoryName: storeForm.initialCategoryName,
        });
    setSaving(false);
    if (res.ok) setStoreModalOpen(false);
    else setFormError(res.error || 'Não foi possível salvar a lojinha.');
  };

  const openNewProduct = () => {
    if (!selectedStore) return;
    setUploadError(null);
    setFormError(null);
    setEditingProduct(null);
    setProductForm({
      name: '',
      categoryId: selectedStoreCategories[0]?.id || '',
      price: 0,
      description: '',
      imageUrl: '',
      active: true,
    });
    setProductModalOpen(true);
  };

  const openEditProduct = (p: MiniStoreProduct) => {
    setUploadError(null);
    setFormError(null);
    setEditingProduct(p);
    setProductForm({
      name: p.name,
      categoryId: p.categoryId || selectedStoreCategories[0]?.id || '',
      price: p.price,
      description: p.description,
      imageUrl: p.imageUrl || '',
      active: p.active,
    });
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!selectedStore || !productForm.categoryId) {
      setFormError('Selecione uma categoria válida para o produto.');
      return;
    }
    const price = Number(productForm.price);
    if (!Number.isFinite(price) || price < 0) {
      setFormError('Informe um preço válido e não negativo.');
      return;
    }

    setSaving(true);
    const res = editingProduct
      ? await updateProduct(editingProduct.id, {
          categoryId: productForm.categoryId,
          name: productForm.name,
          description: productForm.description,
          price,
          imageUrl: productForm.imageUrl || null,
          active: productForm.active,
        })
      : await createProduct({
          storeId: selectedStore.id,
          categoryId: productForm.categoryId,
          name: productForm.name,
          description: productForm.description,
          price,
          imageUrl: productForm.imageUrl || undefined,
          active: productForm.active,
        });
    setSaving(false);
    if (res.ok) setProductModalOpen(false);
    else setFormError(res.error || 'Não foi possível salvar o produto.');
  };

  const renderStatusNotices = () => (
    <div className="space-y-3">
      {persistenceState === 'migration_pending' && (
        <div className="rounded-2xl bg-[#16130B] border border-[#C9A449]/40 px-4 py-3 text-xs text-[#E2C675] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {lastError || 'As tabelas das lojinhas ainda não estão disponíveis no banco de dados.'}
            </p>
          </div>
          <GhostButton size="sm" onClick={() => void refresh(true)}>
            <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
          </GhostButton>
        </div>
      )}
      {persistenceState === 'error' && lastError && (
        <div className="rounded-2xl bg-red-950/35 border border-red-500/40 px-4 py-3 text-xs text-red-200 flex flex-wrap items-center justify-between gap-2.5">
          <span>{lastError}</span>
          <GhostButton size="sm" onClick={() => void refresh(true)}>
            <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
          </GhostButton>
        </div>
      )}
      {!canWrite && (
        <div className="rounded-2xl bg-[#12151C] border border-[#FAF8F5]/12 px-4 py-3 text-xs text-[#C8CBD1] flex items-start gap-2.5">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#E2C675]" />
          <p>
            Modo somente leitura. Apenas o administrador autorizado pode criar, editar, enviar imagens, publicar ou excluir lojinhas, categorias e produtos.
          </p>
        </div>
      )}
    </div>
  );

  const renderPreviewModal = () => {
    if (!previewStore) return null;
    const previewCats = categories.filter((c) => c.storeId === previewStore.id && c.active);
    const activeCatIds = new Set(previewCats.map((c) => c.id));
    const previewItems = products
      .filter((p) => p.storeId === previewStore.id && p.active && (!p.categoryId || activeCatIds.has(p.categoryId)))
      .sort((a, b) => a.order - b.order);

    return (
      <Modal
        open={Boolean(previewStore)}
        onClose={() => setPreviewStore(null)}
        title={`Prévia na vitrine — ${previewStore.name}`}
        size="xl"
      >
        <div className="space-y-5">
          <div className="relative surface-3d rounded-3xl overflow-hidden w-full h-[180px] sm:h-[225px] bg-[#0C0E12]">
            {previewStore.bannerUrl || previewStore.coverUrl ? (
              <img
                src={previewStore.bannerUrl || previewStore.coverUrl}
                alt={previewStore.name}
                className="w-full h-full object-cover object-center"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#231C10] to-[#080A0C]">
                <Sparkles className="w-10 h-10 text-[#C9A449]/40" />
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#080A0C]/65 to-transparent" />
          </div>

          <div className="space-y-1">
            <h3 className="text-xl font-serif text-[#FAF8F5]">{previewStore.name}</h3>
            <p className="text-xs text-[#A7ABB2]">{previewStore.description}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {previewCats.map((cat) => (
              <span
                key={cat.id}
                className="px-3 py-1 rounded-lg bg-[#13161C] border border-[#C9A449]/30 text-[11px] text-[#E2C675]"
              >
                {cat.name}
              </span>
            ))}
          </div>

          {previewItems.length === 0 ? (
            <p className="text-xs text-[#8E939C]">Nenhum produto ativo cadastrado nesta lojinha.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {previewItems.map((item) => (
                <div key={item.id} className="surface-3d-subtle rounded-2xl overflow-hidden flex flex-col">
                  <div className="aspect-[4/3] bg-[#141414] overflow-hidden">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-full h-full object-cover object-center"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <ShoppingBag className="w-8 h-8 text-[#C9A449]/35" />
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1">
                    <p className="text-[11px] text-[#C9A449]">{item.category}</p>
                    <p className="text-sm font-serif text-[#FAF8F5] truncate">{item.name}</p>
                    <p className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums">
                      {formatBRL(item.price)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    );
  };

  if (selectedStore) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedStoreId(null)}
          className="text-xs font-medium text-[#A7ABB2] hover:text-[#E2C675] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Voltar para todas as lojinhas
        </button>

        <SectionHeader
          title={`Gestão — ${selectedStore.name}`}
          subtitle="Categorias e produtos exclusivos desta lojinha (desativação lógica por padrão; exclusão definitiva protegida)"
          action={
            <div className="flex flex-wrap gap-2">
              <GhostButton size="sm" onClick={() => setPreviewStore(selectedStore)}>
                <Eye className="w-4 h-4" /> Visualizar
              </GhostButton>
              {canWrite && (
                <GoldButton
                  size="sm"
                  disabled={selectedStoreCategories.length === 0}
                  onClick={openNewProduct}
                >
                  <Plus className="w-4 h-4" /> Cadastrar produto
                </GoldButton>
              )}
            </div>
          }
        />

        {renderStatusNotices()}

        {/* Normalized Categories Section */}
        <section className="surface-3d rounded-3xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#C9A449]" />
            <h3 className="text-base font-serif text-[#FAF8F5]">Categorias da lojinha</h3>
          </div>

          <div className="flex flex-wrap gap-2">
            {selectedStoreCategories.map((cat) => (
              <div
                key={cat.id}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${
                  cat.active
                    ? 'bg-[#0B0E12] border-[#C9A449]/35 text-[#FAF8F5]'
                    : 'bg-[#0B0E12]/60 border-[#FAF8F5]/10 text-[#8E939C]'
                }`}
              >
                <span>{cat.name}</span>
                {!cat.active && <span className="text-[10px]">(Inativa)</span>}
                {canWrite && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(cat);
                        setEditingCategoryName(cat.name);
                      }}
                      aria-label={`Editar categoria ${cat.name}`}
                      className="text-[#A7ABB2] hover:text-[#E2C675] cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateCategory(cat.id, { active: !cat.active })}
                      aria-label={cat.active ? `Desativar ${cat.name}` : `Ativar ${cat.name}`}
                      className="text-[10px] text-[#E2C675] hover:underline cursor-pointer"
                    >
                      {cat.active ? 'Off' : 'On'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCategory(cat)}
                      aria-label={`Excluir categoria ${cat.name}`}
                      className="text-[#8E939C] hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            ))}
            {selectedStoreCategories.length === 0 && (
              <p className="text-xs text-[#8E939C]">Crie ao menos uma categoria antes de cadastrar produtos.</p>
            )}
          </div>

          {canWrite && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCategoryName.trim()) return;
                const res = await createCategory(selectedStore.id, newCategoryName.trim());
                if (res.ok) setNewCategoryName('');
              }}
              className="flex flex-col sm:flex-row gap-2 max-w-md"
            >
              <input
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Nova categoria..."
                className={inputClass}
              />
              <GhostButton type="submit" size="sm">
                Adicionar categoria
              </GhostButton>
            </form>
          )}
        </section>

        {/* Products List */}
        {selectedStoreProducts.length === 0 ? (
          <EmptyState
            title="Nenhum produto cadastrado"
            description="Cadastre produtos vinculados às categorias desta lojinha com upload direto para public-vitrine."
            icon={Package}
            action={
              canWrite && selectedStoreCategories.length > 0 ? (
                <GoldButton onClick={openNewProduct}>Cadastrar produto</GoldButton>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3.5">
            {selectedStoreProducts.map((item, idx) => (
              <div
                key={item.id}
                className="surface-3d rounded-3xl overflow-hidden grid grid-cols-1 sm:grid-cols-4 min-w-0"
              >
                <div className="relative aspect-[4/3] sm:aspect-auto sm:min-h-[128px] bg-[#141414] overflow-hidden">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover object-center"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <ShoppingBag className="w-8 h-8 text-[#C9A449]/35" />
                    </div>
                  )}
                </div>
                <div className="sm:col-span-3 p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#C9A449] font-medium">
                        Ordem #{idx + 1} · {item.category}
                      </p>
                      <h3 className="text-lg font-serif text-[#FAF8F5] break-words">{item.name}</h3>
                      <p className="text-xs text-[#A7ABB2] mt-1 line-clamp-2 break-words">
                        {item.description}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <p className="text-base font-mono font-semibold text-[#E2C675] tabular-nums">
                        {formatBRL(item.price)}
                      </p>
                      <StatusText status={item.active ? 'Ativo' : 'Inativo'} />
                    </div>
                  </div>
                  {canWrite && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void reorderProduct(selectedStore.id, item.id, 'up')}
                          disabled={idx === 0}
                          aria-label="Mover produto para cima"
                          className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void reorderProduct(selectedStore.id, item.id, 'down')}
                          disabled={idx === selectedStoreProducts.length - 1}
                          aria-label="Mover produto para baixo"
                          className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <GhostButton
                          size="sm"
                          onClick={() =>
                            item.active
                              ? setConfirmDeactivateProduct(item)
                              : void updateProduct(item.id, { active: true })
                          }
                        >
                          {item.active ? 'Desativar' : 'Ativar'}
                        </GhostButton>
                      </div>
                      <div className="flex gap-2">
                        <GhostButton size="sm" onClick={() => openEditProduct(item)}>
                          <Edit3 className="w-3.5 h-3.5" /> Editar
                        </GhostButton>
                        <GhostButton
                          size="sm"
                          variant="danger"
                          onClick={() => setConfirmHardDeleteProduct(item)}
                        >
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

        {/* Rename category modal */}
        <Modal
          open={Boolean(editingCategory)}
          onClose={() => setEditingCategory(null)}
          title="Renomear categoria"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingCategory || !editingCategoryName.trim()) return;
              const res = await updateCategory(editingCategory.id, { name: editingCategoryName.trim() });
              if (res.ok) setEditingCategory(null);
            }}
            className="space-y-4"
          >
            <Field label="Nome da categoria">
              <input
                required
                value={editingCategoryName}
                onChange={(e) => setEditingCategoryName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <GoldButton fullWidth type="submit">
              Salvar categoria
            </GoldButton>
          </form>
        </Modal>

        {/* Product Create/Edit Modal */}
        <Modal
          open={productModalOpen}
          onClose={() => setProductModalOpen(false)}
          title={editingProduct ? 'Editar produto da lojinha' : 'Novo produto da lojinha'}
          size="lg"
        >
          <form onSubmit={(e) => void handleSaveProduct(e)} className="space-y-4">
            <ImageUploadWidget
              label="Foto do produto (JPEG, PNG ou WebP · máx. 2 MB · enviada ao public-vitrine)"
              currentPreview={productForm.imageUrl}
              uploading={uploadingField === 'product'}
              onSelectFile={(file) =>
                void handleUpload(file, `stores/${selectedStore.id}/products`, 'product', (url) =>
                  setProductForm((prev) => ({ ...prev, imageUrl: url }))
                )
              }
            />
            {uploadError && <p className="text-xs text-red-300">{uploadError}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Nome do produto">
                <input
                  required
                  value={productForm.name}
                  onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                  placeholder="Ex: Scrunchie de Cetim"
                  className={inputClass}
                />
              </Field>
              <Field label="Categoria">
                <select
                  required
                  value={productForm.categoryId}
                  onChange={(e) => setProductForm({ ...productForm, categoryId: e.target.value })}
                  className={inputClass}
                >
                  {selectedStoreCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Preço (R$)">
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={productForm.price}
                onChange={(e) => setProductForm({ ...productForm, price: Number(e.target.value) })}
                className={inputClass}
              />
            </Field>
            <Field label="Descrição">
              <textarea
                rows={3}
                value={productForm.description}
                onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                className={inputClass}
              />
            </Field>
            <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
              <input
                type="checkbox"
                checked={productForm.active}
                onChange={(e) => setProductForm({ ...productForm, active: e.target.checked })}
                className="accent-[#C9A449]"
              />
              Produto ativo e visível na vitrine pública
            </label>
            {formError && <p className="text-xs text-red-300">{formError}</p>}
            <GoldButton fullWidth type="submit" disabled={Boolean(uploadingField) || saving}>
              {saving ? 'Salvando...' : 'Salvar produto'}
            </GoldButton>
          </form>
        </Modal>

        <ConfirmModal
          open={Boolean(confirmDeactivateProduct)}
          onClose={() => setConfirmDeactivateProduct(null)}
          onConfirm={() => {
            if (confirmDeactivateProduct) void deactivateProduct(confirmDeactivateProduct.id);
          }}
          title="Desativar produto"
          confirmLabel="Desativar"
          message={`O produto "${confirmDeactivateProduct?.name}" será ocultado da vitrine pública, mas permanecerá salvo no banco.`}
        />

        <ConfirmModal
          open={Boolean(confirmHardDeleteProduct)}
          onClose={() => setConfirmHardDeleteProduct(null)}
          onConfirm={() => {
            if (confirmHardDeleteProduct) void hardDeleteProduct(confirmHardDeleteProduct.id);
          }}
          title="Excluir produto definitivamente"
          confirmLabel="Excluir definitivamente"
          message={`Esta ação é irreversível e removerá "${confirmHardDeleteProduct?.name}" e sua imagem do armazenamento.`}
        />

        <ConfirmModal
          open={Boolean(confirmDeleteCategory)}
          onClose={() => setConfirmDeleteCategory(null)}
          onConfirm={() => {
            if (confirmDeleteCategory) void deleteCategory(confirmDeleteCategory.id);
          }}
          title="Excluir categoria"
          confirmLabel="Excluir"
          message={`A exclusão será bloqueada pelo banco caso ainda existam produtos vinculados à categoria "${confirmDeleteCategory?.name}".`}
        />

        {renderPreviewModal()}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Lojinhas & Achadinhos"
        subtitle="Persistência real isolada das 21 tabelas do salão · escrita exclusiva de ADM"
        action={
          canWrite ? (
            <GoldButton
              size="sm"
              disabled={persistenceState !== 'connected'}
              onClick={openNewStore}
            >
              <Plus className="w-4 h-4" /> Nova lojinha
            </GoldButton>
          ) : undefined
        }
      />

      {renderStatusNotices()}

      {persistenceState === 'loading' ? (
        <p className="text-xs text-[#A7ABB2]">Carregando lojinhas do banco de dados...</p>
      ) : sortedStores.length === 0 ? (
        <EmptyState
          title={
            persistenceState === 'connected'
              ? 'Nenhuma lojinha cadastrada no banco'
              : 'Não foi possível carregar as lojinhas'
          }
          description={
            persistenceState === 'connected'
              ? 'Crie sua primeira lojinha (ex.: Achadinhos, Moda, Acessórios).'
              : lastError || 'Verifique as permissões de acesso e tente novamente.'
          }
          icon={Store}
          action={
            canWrite && persistenceState === 'connected' ? (
              <GoldButton onClick={openNewStore}>Criar lojinha</GoldButton>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {sortedStores.map((st, idx) => {
            const totalItems = products.filter((p) => p.storeId === st.id).length;
            const activeItems = products.filter((p) => p.storeId === st.id && p.active).length;
            const storeCats = categories.filter((c) => c.storeId === st.id).length;

            return (
              <div
                key={st.id}
                className="surface-3d rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-3 min-w-0"
              >
                <div className="relative w-full aspect-[16/9] md:aspect-auto md:min-h-[168px] shrink-0 overflow-hidden bg-[#141414]">
                  {st.bannerUrl || st.coverUrl ? (
                    <img
                      src={st.bannerUrl || st.coverUrl}
                      alt={st.name}
                      className="w-full h-full object-cover object-center"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#231C10] to-[#080A0C]">
                      <Sparkles className="w-10 h-10 text-[#C9A449]/40" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#080A0C]/80 via-transparent to-transparent" />
                  <span className="absolute bottom-3 left-3 text-xs font-mono text-[#E2C675]">
                    Ordem #{idx + 1}
                  </span>
                </div>

                <div className="md:col-span-2 p-5 flex flex-col justify-between gap-4 min-w-0">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xl font-serif text-[#FAF8F5] break-words min-w-0">
                        {st.name}
                      </h3>
                      <StatusText status={st.active ? 'Ativo' : 'Inativo'} />
                    </div>
                    <p className="text-xs text-[#A7ABB2] break-words">{st.description}</p>
                    <p className="text-[11px] text-[#C9A449]">
                      {activeItems}/{totalItems} produto(s) ativo(s) · {storeCats} categoria(s)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
                    <div className="flex flex-wrap gap-1.5">
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => void reorderStore(st.id, 'up')}
                            disabled={idx === 0}
                            aria-label="Mover lojinha para cima"
                            className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void reorderStore(st.id, 'down')}
                            disabled={idx === sortedStores.length - 1}
                            aria-label="Mover lojinha para baixo"
                            className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <GhostButton
                            size="sm"
                            onClick={() =>
                              st.active
                                ? setConfirmDeactivateStore(st)
                                : void updateStore(st.id, { active: true })
                            }
                          >
                            {st.active ? 'Desativar' : 'Ativar'}
                          </GhostButton>
                        </>
                      )}
                      <GhostButton size="sm" onClick={() => setPreviewStore(st)}>
                        <Eye className="w-3.5 h-3.5" /> Prévia
                      </GhostButton>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <GoldButton size="sm" onClick={() => setSelectedStoreId(st.id)}>
                        <Package className="w-3.5 h-3.5" /> Categorias & produtos
                      </GoldButton>
                      {canWrite && (
                        <>
                          <GhostButton size="sm" onClick={() => openEditStore(st)}>
                            Editar
                          </GhostButton>
                          <GhostButton
                            size="sm"
                            variant="danger"
                            onClick={() => setConfirmHardDeleteStore(st)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </GhostButton>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Store Create/Edit Modal */}
      <Modal
        open={storeModalOpen}
        onClose={() => setStoreModalOpen(false)}
        title={editingStore ? 'Editar lojinha' : 'Nova lojinha'}
        size="lg"
      >
        <form onSubmit={(e) => void handleSaveStore(e)} className="space-y-4">
          <Field label="Nome da lojinha">
            <input
              required
              value={storeForm.name}
              onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })}
              placeholder="Ex: Achadinhos, Moda & Vestuário"
              className={inputClass}
            />
          </Field>
          <Field label="Descrição">
            <textarea
              rows={2}
              value={storeForm.description}
              onChange={(e) => setStoreForm({ ...storeForm, description: e.target.value })}
              className={inputClass}
            />
          </Field>
          {!editingStore && (
            <Field label="Primeira categoria (você poderá criar outras depois)">
              <input
                required
                value={storeForm.initialCategoryName}
                onChange={(e) => setStoreForm({ ...storeForm, initialCategoryName: e.target.value })}
                placeholder="Ex: Destaques"
                className={inputClass}
              />
            </Field>
          )}
          <ImageUploadWidget
            label="Banner da lojinha (JPEG, PNG ou WebP · máx. 2 MB · public-vitrine)"
            currentPreview={storeForm.bannerUrl}
            uploading={uploadingField === 'banner'}
            onSelectFile={(file) =>
              void handleUpload(
                file,
                `stores/${editingStore?.id || 'draft'}/banner`,
                'banner',
                (url) => setStoreForm((prev) => ({ ...prev, bannerUrl: url }))
              )
            }
          />
          <ImageUploadWidget
            label="Imagem de apresentação (card da lojinha — opcional · máx. 2 MB)"
            currentPreview={storeForm.coverUrl}
            uploading={uploadingField === 'cover'}
            onSelectFile={(file) =>
              void handleUpload(
                file,
                `stores/${editingStore?.id || 'draft'}/cover`,
                'cover',
                (url) => setStoreForm((prev) => ({ ...prev, coverUrl: url }))
              )
            }
          />
          {uploadError && <p className="text-xs text-red-300">{uploadError}</p>}
          {formError && <p className="text-xs text-red-300">{formError}</p>}

          <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
            <input
              type="checkbox"
              checked={storeForm.active}
              onChange={(e) => setStoreForm({ ...storeForm, active: e.target.checked })}
              className="accent-[#C9A449]"
            />
            Lojinha ativa e visível na vitrine pública
          </label>

          <GoldButton fullWidth type="submit" disabled={Boolean(uploadingField) || saving}>
            {saving ? 'Salvando...' : 'Salvar lojinha'}
          </GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDeactivateStore)}
        onClose={() => setConfirmDeactivateStore(null)}
        onConfirm={() => {
          if (confirmDeactivateStore) void deactivateStore(confirmDeactivateStore.id);
        }}
        title="Desativar lojinha"
        confirmLabel="Desativar"
        message={`A lojinha "${confirmDeactivateStore?.name}" e seus produtos ficarão ocultos na vitrine pública, preservando todos os dados no banco.`}
      />

      <ConfirmModal
        open={Boolean(confirmHardDeleteStore)}
        onClose={() => setConfirmHardDeleteStore(null)}
        onConfirm={() => {
          if (confirmHardDeleteStore) void hardDeleteStore(confirmHardDeleteStore.id);
        }}
        title="Excluir lojinha definitivamente"
        confirmLabel="Excluir definitivamente"
        message={`Por segurança (ON DELETE RESTRICT), a exclusão definitiva de "${confirmHardDeleteStore?.name}" será bloqueada se ainda existirem categorias ou produtos vinculados.`}
      />

      {renderPreviewModal()}
    </div>
  );
};
