import { supabase, isSupabaseConfigured } from './supabase';
import { validateImageFile } from './security';

export const VITRINE_BUCKET = 'public-vitrine';
export const VITRINE_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const VITRINE_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface UploadVitrineResult {
  ok: boolean;
  url: string | null;
  path: string | null;
  error: string | null;
}

/**
 * Validates file type (JPEG/PNG/WebP only), real magic bytes, and <= 2 MB limit,
 * then uploads directly to the `public-vitrine` Supabase Storage bucket.
 * Returns ONLY the permanent HTTPS public URL (never Base64/Data URLs).
 */
export async function uploadVitrineImage(
  file: File,
  folderPath: string
): Promise<UploadVitrineResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      url: null,
      path: null,
      error: 'Conexão com o armazenamento não configurada.',
    };
  }

  if (!VITRINE_ALLOWED_MIME_TYPES.includes(file.type as (typeof VITRINE_ALLOWED_MIME_TYPES)[number])) {
    return {
      ok: false,
      url: null,
      path: null,
      error: 'Formato não permitido. Envie apenas imagens JPEG, PNG ou WebP.',
    };
  }

  if (file.size > VITRINE_MAX_BYTES) {
    return {
      ok: false,
      url: null,
      path: null,
      error: 'A imagem excede o limite máximo de 2 MB.',
    };
  }

  const securityCheck = await validateImageFile(file);
  if (!securityCheck.ok) {
    return {
      ok: false,
      url: null,
      path: null,
      error: securityCheck.error || 'Arquivo de imagem inválido.',
    };
  }

  const ext = MIME_TO_EXT[file.type] || 'jpg';
  const safeFolder = folderPath.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '');
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const fullPath = safeFolder ? `${safeFolder}/${fileName}` : fileName;

  const { error: uploadError } = await supabase.storage
    .from(VITRINE_BUCKET)
    .upload(fullPath, file, {
      contentType: file.type,
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadError) {
    const msg = (uploadError.message || '').toLowerCase();
    let friendly = 'Não foi possível enviar a imagem. Tente novamente em instantes.';
    if (msg.includes('row-level') || msg.includes('policy') || msg.includes('permission') || msg.includes('unauthorized')) {
      friendly = 'Apenas o administrador autorizado pode enviar imagens.';
    } else if (msg.includes('bucket') || msg.includes('not found')) {
      friendly = 'O armazenamento de imagens (public-vitrine) não foi encontrado.';
    } else if (msg.includes('size') || msg.includes('large') || msg.includes('limit')) {
      friendly = 'A imagem excede o limite máximo permitido de 2 MB.';
    } else if (msg.includes('mime') || msg.includes('type')) {
      friendly = 'Formato não permitido. Envie apenas JPEG, PNG ou WebP.';
    }
    return {
      ok: false,
      url: null,
      path: null,
      error: friendly,
    };
  }

  const { data } = supabase.storage.from(VITRINE_BUCKET).getPublicUrl(fullPath);
  if (!data?.publicUrl || !/^https:\/\//i.test(data.publicUrl)) {
    return {
      ok: false,
      url: null,
      path: fullPath,
      error: 'Não foi possível obter uma URL segura (HTTPS) para a imagem enviada.',
    };
  }
  return {
    ok: true,
    url: data.publicUrl,
    path: fullPath,
    error: null,
  };
}

/**
 * Extracts the storage object path from a public-vitrine URL for safe deletion on replace/remove.
 */
export function extractVitrineStoragePath(publicUrl?: string | null): string | null {
  if (!publicUrl || !publicUrl.includes(`/storage/v1/object/public/${VITRINE_BUCKET}/`)) {
    return null;
  }
  const part = publicUrl.split(`/storage/v1/object/public/${VITRINE_BUCKET}/`)[1];
  return part ? decodeURIComponent(part.split('?')[0]) : null;
}

export async function removeVitrineImage(publicUrl?: string | null): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const path = extractVitrineStoragePath(publicUrl);
  if (!path) return;
  await supabase.storage.from(VITRINE_BUCKET).remove([path]);
}
