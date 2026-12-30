import { supabase, isSupabaseConfigured } from './supabase';
import {
  BannerItem,
  BannerSection,
  MiniStore,
  MiniStoreCategory,
  MiniStoreProduct,
} from '../types';

/**
 * Real Supabase repository for Lojinhas, Categories, Products, and Vitrine Banners.
 * Connects to:
 *   - public.mini_stores
 *   - public.mini_store_categories (composite FK per store)
 *   - public.mini_store_products (ON DELETE RESTRICT)
 *   - public.vitrine_banners ('home' | 'loja' | 'servicos')
 *
 * ZERO localStorage fallback. ZERO mock data fallback.
 */

export interface RepoResult<T> {
  ok: boolean;
  data: T | null;
  error: string | null;
  code?: string;
  migrationPending?: boolean;
}

interface DbMiniStoreRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  banner_url: string | null;
  cover_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface DbMiniStoreCategoryRow {
  id: string;
  store_id: string;
  name: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface DbMiniStoreProductRow {
  id: string;
  store_id: string;
  category_id: string;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface DbVitrineBannerRow {
  id: string;
  section: BannerSection;
  title: string;
  subtitle: string;
  image_url: string | null;
  cta_label: string;
  cta_route: string;
  theme: BannerItem['theme'];
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export function slugifyStoreName(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `lojinha-${Date.now()}`
  );
}

export function isValidHttpsUrl(url?: string | null): boolean {
  if (!url) return true;
  return /^https:\/\/[^\s]+$/i.test(url.trim());
}

const isTableMissingError = (err?: { code?: string; message?: string } | null): boolean => {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
};

const friendlyDbError = (
  err: { code?: string; message?: string } | null | undefined,
  fallback: string,
  operation: 'read' | 'write' = 'write'
): { error: string; code?: string; migrationPending?: boolean } => {
  const code = err?.code;
  const msg = (err?.message || '').toLowerCase();
  if (isTableMissingError(err)) {
    return {
      error: 'As tabelas de Lojinhas ainda não foram criadas no banco de dados.',
      code,
      migrationPending: true,
    };
  }
  if (code === '42501') {
    if (operation === 'read') {
      return {
        error: msg.includes('function')
          ? 'Permissão de leitura pública pendente nas políticas de acesso do banco de dados.'
          : 'Sem permissão para consultar estes dados no momento.',
        code,
      };
    }
    return { error: 'Apenas o administrador autorizado pode realizar esta operação.', code };
  }
  if (code === '23503') {
    return {
      error:
        'Exclusão bloqueada para evitar perda acidental: remova ou mova os itens vinculados antes de excluir definitivamente.',
      code,
    };
  }
  if (code === '23505') {
    return { error: 'Já existe um registro com este nome ou identificador nesta lojinha.', code };
  }
  if (code === '23514') {
    return { error: 'Dados inválidos. Verifique nome, preço não negativo e URL HTTPS da imagem.', code };
  }
  return { error: fallback, code };
};

const mapStore = (r: DbMiniStoreRow, categoryNames: string[]): MiniStore => ({
  id: r.id,
  name: r.name,
  slug: r.slug,
  description: r.description || '',
  bannerUrl: r.banner_url || undefined,
  coverUrl: r.cover_url || undefined,
  categories: categoryNames,
  active: r.is_active,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapCategory = (r: DbMiniStoreCategoryRow): MiniStoreCategory => ({
  id: r.id,
  storeId: r.store_id,
  name: r.name,
  active: r.is_active,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapProduct = (r: DbMiniStoreProductRow, categoryName: string): MiniStoreProduct => ({
  id: r.id,
  storeId: r.store_id,
  categoryId: r.category_id,
  category: categoryName,
  name: r.name,
  description: r.description || '',
  price: Number(r.price) || 0,
  imageUrl: r.image_url || undefined,
  active: r.is_active,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapBanner = (r: DbVitrineBannerRow): BannerItem => ({
  id: r.id,
  section: r.section,
  title: r.title,
  subtitle: r.subtitle || '',
  imageUrl: r.image_url || undefined,
  ctaLabel: r.cta_label || '',
  ctaRoute: r.cta_route || '',
  theme: r.theme || 'silk-gold',
  active: r.is_active,
  order: r.sort_order,
});

export interface LoadedMiniStoresSnapshot {
  stores: MiniStore[];
  categories: MiniStoreCategory[];
  products: MiniStoreProduct[];
  banners: BannerItem[];
}

export async function fetchAllMiniStoresData(): Promise<RepoResult<LoadedMiniStoresSnapshot>> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      data: null,
      error: 'Conexão com o banco de dados não configurada.',
      migrationPending: true,
    };
  }

  const [storesRes, categoriesRes, productsRes, bannersRes] = await Promise.all([
    supabase.from('mini_stores').select('*').order('sort_order', { ascending: true }),
    supabase.from('mini_store_categories').select('*').order('sort_order', { ascending: true }),
    supabase.from('mini_store_products').select('*').order('sort_order', { ascending: true }),
    supabase.from('vitrine_banners').select('*').order('sort_order', { ascending: true }),
  ]);

  const firstErr = storesRes.error || categoriesRes.error || productsRes.error || bannersRes.error;
  if (firstErr) {
    return {
      ok: false,
      data: null,
      ...friendlyDbError(firstErr, 'Não foi possível carregar as lojinhas.', 'read'),
    };
  }

  const rawCategories = (categoriesRes.data as DbMiniStoreCategoryRow[]) || [];
  const categories = rawCategories.map(mapCategory);
  const categoryById = new Map(categories.map((c) => [c.id, c.name]));

  const stores = ((storesRes.data as DbMiniStoreRow[]) || []).map((row) => {
    const names = categories.filter((c) => c.storeId === row.id).map((c) => c.name);
    return mapStore(row, names);
  });

  const products = ((productsRes.data as DbMiniStoreProductRow[]) || []).map((row) =>
    mapProduct(row, categoryById.get(row.category_id) || 'Sem categoria')
  );

  const banners = ((bannersRes.data as DbVitrineBannerRow[]) || []).map(mapBanner);

  return {
    ok: true,
    data: { stores, categories, products, banners },
    error: null,
  };
}

// ---------- Stores ----------
export async function dbCreateStore(input: {
  name: string;
  slug?: string;
  description: string;
  bannerUrl?: string;
  coverUrl?: string;
  active: boolean;
  sortOrder: number;
}): Promise<RepoResult<DbMiniStoreRow>> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, data: null, error: 'Banco indisponível.' };
  }
  if (!isValidHttpsUrl(input.bannerUrl) || !isValidHttpsUrl(input.coverUrl)) {
    return { ok: false, data: null, error: 'Envie imagens pelo upload seguro (somente URL HTTPS).' };
  }
  const { data, error } = await supabase
    .from('mini_stores')
    .insert({
      name: input.name.trim(),
      slug: slugifyStoreName(input.slug || input.name),
      description: input.description.trim(),
      banner_url: input.bannerUrl || null,
      cover_url: input.coverUrl || null,
      is_active: input.active,
      sort_order: Math.max(0, Math.round(input.sortOrder)),
    })
    .select()
    .single();
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao criar lojinha.') };
  return { ok: true, data: data as DbMiniStoreRow, error: null };
}

export async function dbUpdateStore(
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
): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  if (patch.bannerUrl !== undefined && !isValidHttpsUrl(patch.bannerUrl)) {
    return { ok: false, data: null, error: 'URL do banner inválida.' };
  }
  if (patch.coverUrl !== undefined && !isValidHttpsUrl(patch.coverUrl)) {
    return { ok: false, data: null, error: 'URL da imagem de capa inválida.' };
  }
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.slug !== undefined) payload.slug = slugifyStoreName(patch.slug);
  if (patch.description !== undefined) payload.description = patch.description.trim();
  if (patch.bannerUrl !== undefined) payload.banner_url = patch.bannerUrl || null;
  if (patch.coverUrl !== undefined) payload.cover_url = patch.coverUrl || null;
  if (patch.active !== undefined) payload.is_active = patch.active;
  if (patch.sortOrder !== undefined) payload.sort_order = Math.max(0, Math.round(patch.sortOrder));

  const { error } = await supabase.from('mini_stores').update(payload).eq('id', id);
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao atualizar lojinha.') };
  return { ok: true, data: null, error: null };
}

export async function dbHardDeleteStore(id: string): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  const { error } = await supabase.from('mini_stores').delete().eq('id', id);
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao excluir lojinha.') };
  return { ok: true, data: null, error: null };
}

// ---------- Categories ----------
export async function dbCreateCategory(input: {
  storeId: string;
  name: string;
  active?: boolean;
  sortOrder?: number;
}): Promise<RepoResult<MiniStoreCategory>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  const { data, error } = await supabase
    .from('mini_store_categories')
    .insert({
      store_id: input.storeId,
      name: input.name.trim(),
      is_active: input.active ?? true,
      sort_order: Math.max(0, Math.round(input.sortOrder ?? 0)),
    })
    .select()
    .single();
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao criar categoria.') };
  return { ok: true, data: mapCategory(data as DbMiniStoreCategoryRow), error: null };
}

export async function dbUpdateCategory(
  id: string,
  patch: Partial<{ name: string; active: boolean; sortOrder: number }>
): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.active !== undefined) payload.is_active = patch.active;
  if (patch.sortOrder !== undefined) payload.sort_order = Math.max(0, Math.round(patch.sortOrder));

  const { error } = await supabase.from('mini_store_categories').update(payload).eq('id', id);
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao atualizar categoria.') };
  return { ok: true, data: null, error: null };
}

export async function dbDeleteCategory(id: string): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  const { error } = await supabase.from('mini_store_categories').delete().eq('id', id);
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao excluir categoria.') };
  return { ok: true, data: null, error: null };
}

// ---------- Products ----------
export async function dbCreateProduct(input: {
  storeId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  active: boolean;
  sortOrder: number;
}): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  if (!Number.isFinite(Number(input.price)) || Number(input.price) < 0) {
    return { ok: false, data: null, error: 'Informe um preço válido e não negativo.' };
  }
  if (!isValidHttpsUrl(input.imageUrl)) {
    return { ok: false, data: null, error: 'Envie a imagem pelo upload seguro (somente URL HTTPS).' };
  }
  const { error } = await supabase.from('mini_store_products').insert({
    store_id: input.storeId,
    category_id: input.categoryId,
    name: input.name.trim(),
    description: input.description.trim(),
    price: Number(input.price),
    image_url: input.imageUrl || null,
    is_active: input.active,
    sort_order: Math.max(0, Math.round(input.sortOrder)),
  });
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao cadastrar produto.') };
  return { ok: true, data: null, error: null };
}

export async function dbUpdateProduct(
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
): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  if (patch.imageUrl !== undefined && !isValidHttpsUrl(patch.imageUrl)) {
    return { ok: false, data: null, error: 'URL da foto inválida.' };
  }
  const payload: Record<string, unknown> = {};
  if (patch.categoryId !== undefined) payload.category_id = patch.categoryId;
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.description !== undefined) payload.description = patch.description.trim();
  if (patch.price !== undefined) payload.price = Number(patch.price);
  if (patch.imageUrl !== undefined) payload.image_url = patch.imageUrl || null;
  if (patch.active !== undefined) payload.is_active = patch.active;
  if (patch.sortOrder !== undefined) payload.sort_order = Math.max(0, Math.round(patch.sortOrder));

  const { error } = await supabase.from('mini_store_products').update(payload).eq('id', id);
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao atualizar produto.') };
  return { ok: true, data: null, error: null };
}

export async function dbHardDeleteProduct(id: string): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  const { error } = await supabase.from('mini_store_products').delete().eq('id', id);
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao excluir produto.') };
  return { ok: true, data: null, error: null };
}

// ---------- Vitrine Banners ----------
export async function dbCreateVitrineBanner(input: Omit<BannerItem, 'id'>): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  if (!isValidHttpsUrl(input.imageUrl)) {
    return { ok: false, data: null, error: 'Envie o banner pelo upload seguro (somente URL HTTPS).' };
  }
  const { error } = await supabase.from('vitrine_banners').insert({
    section: input.section || 'home',
    title: input.title.trim(),
    subtitle: input.subtitle.trim(),
    image_url: input.imageUrl || null,
    cta_label: input.ctaLabel || '',
    cta_route: input.ctaRoute || '',
    theme: input.theme || 'silk-gold',
    is_active: input.active,
    sort_order: Math.max(0, Math.round(input.order)),
  });
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao criar banner.') };
  return { ok: true, data: null, error: null };
}

export async function dbUpdateVitrineBanner(
  id: string,
  patch: Partial<BannerItem>
): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  if (patch.imageUrl !== undefined && !isValidHttpsUrl(patch.imageUrl)) {
    return { ok: false, data: null, error: 'URL do banner inválida.' };
  }
  const payload: Record<string, unknown> = {};
  if (patch.section !== undefined) payload.section = patch.section;
  if (patch.title !== undefined) payload.title = patch.title.trim();
  if (patch.subtitle !== undefined) payload.subtitle = patch.subtitle.trim();
  if (patch.imageUrl !== undefined) payload.image_url = patch.imageUrl || null;
  if (patch.ctaLabel !== undefined) payload.cta_label = patch.ctaLabel;
  if (patch.ctaRoute !== undefined) payload.cta_route = patch.ctaRoute;
  if (patch.theme !== undefined) payload.theme = patch.theme;
  if (patch.active !== undefined) payload.is_active = patch.active;
  if (patch.order !== undefined) payload.sort_order = Math.max(0, Math.round(patch.order));

  const { error } = await supabase.from('vitrine_banners').update(payload).eq('id', id);
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao atualizar banner.') };
  return { ok: true, data: null, error: null };
}

export async function dbDeleteVitrineBanner(id: string): Promise<RepoResult<null>> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, data: null, error: 'Banco indisponível.' };
  const { error } = await supabase.from('vitrine_banners').delete().eq('id', id);
  if (error) return { ok: false, data: null, ...friendlyDbError(error, 'Erro ao excluir banner.') };
  return { ok: true, data: null, error: null };
}
