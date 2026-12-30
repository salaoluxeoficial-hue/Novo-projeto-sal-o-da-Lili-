import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  BannerItem,
  MiniStore,
  MiniStoreCategory,
  MiniStoreProduct,
} from '../types';
import {
  dbCreateCategory,
  dbCreateProduct,
  dbCreateStore,
  dbCreateVitrineBanner,
  dbDeleteCategory,
  dbDeleteVitrineBanner,
  dbHardDeleteProduct,
  dbHardDeleteStore,
  dbUpdateCategory,
  dbUpdateProduct,
  dbUpdateStore,
  dbUpdateVitrineBanner,
  fetchAllMiniStoresData,
} from '../lib/miniStoresRepo';
import { removeVitrineImage } from '../lib/vitrineStorage';
import { useApp } from './AppContext';
import { useSupabase } from './SupabaseContext';

export type MiniStorePersistenceState = 'loading' | 'connected' | 'migration_pending' | 'error';

interface MiniStoreContextValue {
  stores: MiniStore[];
  categories: MiniStoreCategory[];
  products: MiniStoreProduct[];
  vitrineBanners: BannerItem[];
  persistenceState: MiniStorePersistenceState;
  lastError: string | null;
  canWrite: boolean;
  refresh: (showLoading?: boolean) => Promise<void>;
  createStore: (input: {
    name: string;
    description: string;
    bannerUrl?: string;
    coverUrl?: string;
    active: boolean;
    initialCategoryName?: string;
  }) => Promise<{ ok: boolean; error: string | null }>;
  updateStore: (
    id: string,
    patch: Partial<{
      name: string;
      slug: string;
      description: string;
      bannerUrl: string | null;
      coverUrl: string | null;
      active: boolean;
      sortOrder: number;
    }>
  ) => Promise<{ ok: boolean; error: string | null }>;
  deactivateStore: (id: string) => Promise<{ ok: boolean; error: string | null }>;
  hardDeleteStore: (id: string) => Promise<{ ok: boolean; error: string | null }>;
  reorderStore: (id: string, direction: 'up' | 'down') => Promise<void>;
  createCategory: (storeId: string, name: string) => Promise<{ ok: boolean; error: string | null }>;
  updateCategory: (
    id: string,
    patch: Partial<{ name: string; active: boolean; sortOrder: number }>
  ) => Promise<{ ok: boolean; error: string | null }>;
  deleteCategory: (id: string) => Promise<{ ok: boolean; error: string | null }>;
  createProduct: (input: {
    storeId: string;
    categoryId: string;
    name: string;
    description: string;
    price: number;
    imageUrl?: string;
    active: boolean;
  }) => Promise<{ ok: boolean; error: string | null }>;
  updateProduct: (
    id: string,
    patch: Partial<{
      categoryId: string;
      name: string;
      description: string;
      price: number;
      imageUrl: string | null;
      active: boolean;
      sortOrder: number;
    }>
  ) => Promise<{ ok: boolean; error: string | null }>;
  deactivateProduct: (id: string) => Promise<{ ok: boolean; error: string | null }>;
  hardDeleteProduct: (id: string) => Promise<{ ok: boolean; error: string | null }>;
  reorderProduct: (storeId: string, productId: string, direction: 'up' | 'down') => Promise<void>;
  createVitrineBanner: (input: Omit<BannerItem, 'id'>) => Promise<{ ok: boolean; error: string | null }>;
  updateVitrineBanner: (id: string, patch: Partial<BannerItem>) => Promise<{ ok: boolean; error: string | null }>;
  deleteVitrineBanner: (id: string) => Promise<{ ok: boolean; error: string | null }>;
  reorderVitrineBanner: (id: string, direction: 'up' | 'down') => Promise<void>;
}

const MiniStoreContext = createContext<MiniStoreContextValue | null>(null);

export const MiniStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushToast } = useApp();
  const { session, role } = useSupabase();

  const [stores, setStores] = useState<MiniStore[]>([]);
  const [categories, setCategories] = useState<MiniStoreCategory[]>([]);
  const [products, setProducts] = useState<MiniStoreProduct[]>([]);
  const [vitrineBanners, setVitrineBanners] = useState<BannerItem[]>([]);
  const [persistenceState, setPersistenceState] = useState<MiniStorePersistenceState>('loading');
  const [lastError, setLastError] = useState<string | null>(null);

  // Write permission strictly matches RLS: public.is_admin() ONLY (manager excluded)
  const canWrite = Boolean(session && role === 'admin');

  const refresh = useCallback(async (showLoading = false) => {
    if (showLoading) setPersistenceState('loading');
    const res = await fetchAllMiniStoresData();
    if (!res.ok || !res.data) {
      setPersistenceState(res.migrationPending ? 'migration_pending' : 'error');
      setLastError(res.error);
      return;
    }
    setStores(res.data.stores);
    setCategories(res.data.categories);
    setProducts(res.data.products);
    setVitrineBanners(res.data.banners);
    setPersistenceState('connected');
    setLastError(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, session?.user?.id, role]);

  const guardAdmin = useCallback(() => {
    if (!canWrite) {
      const msg = 'Apenas o administrador autorizado pode alterar lojinhas, produtos ou banners.';
      pushToast('Acesso restrito', msg, 'danger');
      return { ok: false, error: msg };
    }
    return null;
  }, [canWrite, pushToast]);

  const createStore = useCallback(
    async (input: {
      name: string;
      description: string;
      bannerUrl?: string;
      coverUrl?: string;
      active: boolean;
      initialCategoryName?: string;
    }) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const res = await dbCreateStore({
        name: input.name,
        description: input.description,
        bannerUrl: input.bannerUrl,
        coverUrl: input.coverUrl,
        active: input.active,
        sortOrder: stores.length,
      });
      if (!res.ok || !res.data) {
        pushToast('Erro ao criar lojinha', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      const catName = input.initialCategoryName?.trim() || 'Destaques';
      const catRes = await dbCreateCategory({ storeId: res.data.id, name: catName, sortOrder: 0 });
      await refresh();
      if (!catRes.ok) {
        pushToast(
          'Lojinha criada, categoria pendente',
          catRes.error || 'Crie a categoria inicial dentro da lojinha.',
          'warning'
        );
      } else {
        pushToast('Lojinha salva no banco', res.data.name, 'success');
      }
      return { ok: true, error: null };
    },
    [guardAdmin, stores.length, refresh, pushToast]
  );

  const updateStore = useCallback(
    async (
      id: string,
      patch: Partial<{
        name: string;
        slug: string;
        description: string;
        bannerUrl: string | null;
        coverUrl: string | null;
        active: boolean;
        sortOrder: number;
      }>
    ) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const prev = stores.find((s) => s.id === id);
      const res = await dbUpdateStore(id, patch);
      if (!res.ok) {
        pushToast('Erro ao atualizar lojinha', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      if (patch.bannerUrl !== undefined && prev?.bannerUrl && prev.bannerUrl !== patch.bannerUrl) {
        void removeVitrineImage(prev.bannerUrl);
      }
      if (patch.coverUrl !== undefined && prev?.coverUrl && prev.coverUrl !== patch.coverUrl) {
        void removeVitrineImage(prev.coverUrl);
      }
      await refresh();
      pushToast('Lojinha atualizada', undefined, 'gold');
      return { ok: true, error: null };
    },
    [guardAdmin, stores, refresh, pushToast]
  );

  const deactivateStore = useCallback(
    async (id: string) => updateStore(id, { active: false }),
    [updateStore]
  );

  const hardDeleteStore = useCallback(
    async (id: string) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const prev = stores.find((s) => s.id === id);
      const res = await dbHardDeleteStore(id);
      if (!res.ok) {
        pushToast('Exclusão bloqueada', res.error || undefined, 'warning');
        return { ok: false, error: res.error };
      }
      if (prev?.bannerUrl) void removeVitrineImage(prev.bannerUrl);
      if (prev?.coverUrl) void removeVitrineImage(prev.coverUrl);
      await refresh();
      pushToast('Lojinha excluída definitivamente', undefined, 'warning');
      return { ok: true, error: null };
    },
    [guardAdmin, stores, refresh, pushToast]
  );

  const reorderStore = useCallback(
    async (id: string, direction: 'up' | 'down') => {
      if (guardAdmin()) return;
      const sorted = [...stores].sort((a, b) => a.order - b.order);
      const idx = sorted.findIndex((s) => s.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
      const [r1, r2] = await Promise.all([
        dbUpdateStore(sorted[idx].id, { sortOrder: sorted[swapIdx].order }),
        dbUpdateStore(sorted[swapIdx].id, { sortOrder: sorted[idx].order }),
      ]);
      if (!r1.ok || !r2.ok) {
        pushToast('Erro ao reordenar lojinhas', r1.error || r2.error || undefined, 'danger');
      }
      await refresh();
    },
    [guardAdmin, stores, refresh, pushToast]
  );

  const createCategory = useCallback(
    async (storeId: string, name: string) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const count = categories.filter((c) => c.storeId === storeId).length;
      const res = await dbCreateCategory({ storeId, name, sortOrder: count });
      if (!res.ok) {
        pushToast('Erro ao criar categoria', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      await refresh();
      pushToast('Categoria adicionada', name, 'success');
      return { ok: true, error: null };
    },
    [guardAdmin, categories, refresh, pushToast]
  );

  const updateCategory = useCallback(
    async (id: string, patch: Partial<{ name: string; active: boolean; sortOrder: number }>) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const res = await dbUpdateCategory(id, patch);
      if (!res.ok) {
        pushToast('Erro ao atualizar categoria', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      await refresh();
      pushToast('Categoria atualizada', undefined, 'gold');
      return { ok: true, error: null };
    },
    [guardAdmin, refresh, pushToast]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const res = await dbDeleteCategory(id);
      if (!res.ok) {
        pushToast('Exclusão bloqueada', res.error || undefined, 'warning');
        return { ok: false, error: res.error };
      }
      await refresh();
      pushToast('Categoria excluída', undefined, 'warning');
      return { ok: true, error: null };
    },
    [guardAdmin, refresh, pushToast]
  );

  const createProduct = useCallback(
    async (input: {
      storeId: string;
      categoryId: string;
      name: string;
      description: string;
      price: number;
      imageUrl?: string;
      active: boolean;
    }) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const count = products.filter((p) => p.storeId === input.storeId).length;
      const res = await dbCreateProduct({ ...input, sortOrder: count });
      if (!res.ok) {
        pushToast('Erro ao cadastrar produto', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      await refresh();
      pushToast('Produto salvo no banco', input.name, 'success');
      return { ok: true, error: null };
    },
    [guardAdmin, products, refresh, pushToast]
  );

  const updateProduct = useCallback(
    async (
      id: string,
      patch: Partial<{
        categoryId: string;
        name: string;
        description: string;
        price: number;
        imageUrl: string | null;
        active: boolean;
        sortOrder: number;
      }>
    ) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const prev = products.find((p) => p.id === id);
      const res = await dbUpdateProduct(id, patch);
      if (!res.ok) {
        pushToast('Erro ao atualizar produto', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      if (patch.imageUrl !== undefined && prev?.imageUrl && prev.imageUrl !== patch.imageUrl) {
        void removeVitrineImage(prev.imageUrl);
      }
      await refresh();
      pushToast('Produto atualizado', undefined, 'gold');
      return { ok: true, error: null };
    },
    [guardAdmin, products, refresh, pushToast]
  );

  const deactivateProduct = useCallback(
    async (id: string) => updateProduct(id, { active: false }),
    [updateProduct]
  );

  const hardDeleteProduct = useCallback(
    async (id: string) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const prev = products.find((p) => p.id === id);
      const res = await dbHardDeleteProduct(id);
      if (!res.ok) {
        pushToast('Erro ao excluir produto', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      if (prev?.imageUrl) void removeVitrineImage(prev.imageUrl);
      await refresh();
      pushToast('Produto excluído definitivamente', undefined, 'warning');
      return { ok: true, error: null };
    },
    [guardAdmin, products, refresh, pushToast]
  );

  const reorderProduct = useCallback(
    async (storeId: string, productId: string, direction: 'up' | 'down') => {
      if (guardAdmin()) return;
      const sorted = products
        .filter((p) => p.storeId === storeId)
        .sort((a, b) => a.order - b.order);
      const idx = sorted.findIndex((p) => p.id === productId);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
      const [r1, r2] = await Promise.all([
        dbUpdateProduct(sorted[idx].id, { sortOrder: sorted[swapIdx].order }),
        dbUpdateProduct(sorted[swapIdx].id, { sortOrder: sorted[idx].order }),
      ]);
      if (!r1.ok || !r2.ok) {
        pushToast('Erro ao reordenar produtos', r1.error || r2.error || undefined, 'danger');
      }
      await refresh();
    },
    [guardAdmin, products, refresh, pushToast]
  );

  const createVitrineBanner = useCallback(
    async (input: Omit<BannerItem, 'id'>) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const res = await dbCreateVitrineBanner(input);
      if (!res.ok) {
        pushToast('Erro ao criar banner', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      await refresh();
      pushToast('Banner salvo no banco', input.title, 'success');
      return { ok: true, error: null };
    },
    [guardAdmin, refresh, pushToast]
  );

  const updateVitrineBanner = useCallback(
    async (id: string, patch: Partial<BannerItem>) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const prev = vitrineBanners.find((b) => b.id === id);
      const res = await dbUpdateVitrineBanner(id, patch);
      if (!res.ok) {
        pushToast('Erro ao atualizar banner', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      if (patch.imageUrl !== undefined && prev?.imageUrl && prev.imageUrl !== patch.imageUrl) {
        void removeVitrineImage(prev.imageUrl);
      }
      await refresh();
      pushToast('Banner atualizado', undefined, 'gold');
      return { ok: true, error: null };
    },
    [guardAdmin, vitrineBanners, refresh, pushToast]
  );

  const deleteVitrineBanner = useCallback(
    async (id: string) => {
      const blocked = guardAdmin();
      if (blocked) return blocked;
      const prev = vitrineBanners.find((b) => b.id === id);
      const res = await dbDeleteVitrineBanner(id);
      if (!res.ok) {
        pushToast('Erro ao excluir banner', res.error || undefined, 'danger');
        return { ok: false, error: res.error };
      }
      if (prev?.imageUrl) void removeVitrineImage(prev.imageUrl);
      await refresh();
      pushToast('Banner excluído', undefined, 'warning');
      return { ok: true, error: null };
    },
    [guardAdmin, vitrineBanners, refresh, pushToast]
  );

  const reorderVitrineBanner = useCallback(
    async (id: string, direction: 'up' | 'down') => {
      if (guardAdmin()) return;
      const target = vitrineBanners.find((b) => b.id === id);
      if (!target) return;
      const sec = target.section || 'home';
      const sorted = vitrineBanners
        .filter((b) => (b.section || 'home') === sec)
        .sort((a, b) => a.order - b.order);
      const idx = sorted.findIndex((b) => b.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
      const [r1, r2] = await Promise.all([
        dbUpdateVitrineBanner(sorted[idx].id, { order: sorted[swapIdx].order }),
        dbUpdateVitrineBanner(sorted[swapIdx].id, { order: sorted[idx].order }),
      ]);
      if (!r1.ok || !r2.ok) {
        pushToast('Erro ao reordenar banners', r1.error || r2.error || undefined, 'danger');
      }
      await refresh();
    },
    [guardAdmin, vitrineBanners, refresh, pushToast]
  );

  return (
    <MiniStoreContext.Provider
      value={{
        stores,
        categories,
        products,
        vitrineBanners,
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
        createVitrineBanner,
        updateVitrineBanner,
        deleteVitrineBanner,
        reorderVitrineBanner,
      }}
    >
      {children}
    </MiniStoreContext.Provider>
  );
};

export const useMiniStores = (): MiniStoreContextValue => {
  const ctx = useContext(MiniStoreContext);
  if (!ctx) throw new Error('useMiniStores must be used inside MiniStoreProvider');
  return ctx;
};
