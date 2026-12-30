import { supabase, isSupabaseConfigured } from './supabase';
import { validateImageFile } from './security';

export const PRIVATE_DOCS_BUCKET = 'private-documents';
export const PRIVATE_DOCS_MAX_BYTES = 5 * 1024 * 1024; // 5 MB (matches storage.buckets limit)
export const PRIVATE_DOCS_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export interface PrivateDocUploadResult {
  ok: boolean;
  path: string | null;
  error: string | null;
}

export interface PrivateDocSignedUrlResult {
  ok: boolean;
  signedUrl: string | null;
  error: string | null;
}

async function validatePdfMagicBytes(file: File): Promise<{ ok: boolean; error?: string }> {
  try {
    const buffer = await file.slice(0, 5).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    // %PDF-
    const isPdf =
      bytes.length >= 4 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46;
    if (!isPdf) {
      return { ok: false, error: 'O conteúdo do arquivo PDF é inválido ou está corrompido.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Não foi possível validar o arquivo enviado.' };
  }
}

function sanitizeSafeSegment(raw: string): string {
  return raw
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9/_-]/g, '')
    .replace(/^\/+|\/+$/g, '');
}

function mapPrivateDocError(message: string): string {
  const lower = (message || '').toLowerCase();
  if (lower.includes('row-level') || lower.includes('policy') || lower.includes('permission') || lower.includes('unauthorized')) {
    return 'Acesso negado ao armazenamento privado. Verifique sua sessão e autenticação em duas etapas (MFA).';
  }
  if (lower.includes('bucket') || lower.includes('not found')) {
    return 'O armazenamento privado (private-documents) ainda não foi provisionado no Supabase.';
  }
  if (lower.includes('size') || lower.includes('large') || lower.includes('limit')) {
    return 'O arquivo excede o limite máximo permitido de 5 MB.';
  }
  if (lower.includes('mime') || lower.includes('type')) {
    return 'Formato não permitido. Envie JPEG, PNG, WebP ou PDF.';
  }
  return 'Não foi possível concluir a operação no armazenamento privado.';
}

/**
 * Envia documento ou imagem privada para `{auth.uid()}/{folder}/{timestamp}-{rand}.{ext}`
 * no bucket privado `private-documents` respeitando RLS (owner + AAL2 ou admin).
 */
export async function uploadPrivateDocument(
  file: File,
  folderPath = 'geral'
): Promise<PrivateDocUploadResult> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, path: null, error: 'Conexão com o armazenamento não configurada.' };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) {
    return { ok: false, path: null, error: 'Sessão autenticada obrigatória para enviar documentos.' };
  }

  if (!PRIVATE_DOCS_ALLOWED_MIME_TYPES.includes(file.type as (typeof PRIVATE_DOCS_ALLOWED_MIME_TYPES)[number])) {
    return { ok: false, path: null, error: 'Formato não permitido. Envie JPEG, PNG, WebP ou PDF.' };
  }

  if (file.size <= 0 || file.size > PRIVATE_DOCS_MAX_BYTES) {
    return { ok: false, path: null, error: 'O arquivo deve ter no máximo 5 MB.' };
  }

  if (file.type === 'application/pdf') {
    const check = await validatePdfMagicBytes(file);
    if (!check.ok) return { ok: false, path: null, error: check.error || 'Arquivo PDF inválido.' };
  } else {
    const check = await validateImageFile(file);
    if (!check.ok) return { ok: false, path: null, error: check.error || 'Arquivo de imagem inválido.' };
  }

  const ext = MIME_TO_EXT[file.type] || 'bin';
  const safeFolder = sanitizeSafeSegment(folderPath) || 'geral';
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const fullPath = `${userId}/${safeFolder}/${fileName}`;

  if (fullPath.includes('..')) {
    return { ok: false, path: null, error: 'Caminho de arquivo inválido.' };
  }

  const { error } = await supabase.storage
    .from(PRIVATE_DOCS_BUCKET)
    .upload(fullPath, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: false,
    });

  if (error) {
    return { ok: false, path: null, error: mapPrivateDocError(error.message) };
  }

  return { ok: true, path: fullPath, error: null };
}

/**
 * Gera URL assinada temporária para leitura autenticada de objeto em `private-documents`.
 */
export async function getPrivateDocumentSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<PrivateDocSignedUrlResult> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, signedUrl: null, error: 'Conexão com o armazenamento não configurada.' };
  }
  const cleanPath = storagePath.trim();
  if (!cleanPath || cleanPath.includes('..') || cleanPath.startsWith('/')) {
    return { ok: false, signedUrl: null, error: 'Caminho de arquivo inválido.' };
  }
  const safeTtl = Math.min(Math.max(Math.floor(expiresInSeconds), 60), 3600);
  const { data, error } = await supabase.storage
    .from(PRIVATE_DOCS_BUCKET)
    .createSignedUrl(cleanPath, safeTtl);

  if (error || !data?.signedUrl) {
    return {
      ok: false,
      signedUrl: null,
      error: error ? mapPrivateDocError(error.message) : 'Não foi possível gerar link temporário.',
    };
  }
  return { ok: true, signedUrl: data.signedUrl, error: null };
}

/**
 * Remove documento privado autorizado pelas políticas RLS (`private_docs_delete_owner_or_admin`).
 */
export async function removePrivateDocument(storagePath: string): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Conexão com o armazenamento não configurada.' };
  }
  const cleanPath = storagePath.trim();
  if (!cleanPath || cleanPath.includes('..') || cleanPath.startsWith('/')) {
    return { ok: false, error: 'Caminho de arquivo inválido.' };
  }
  const { error } = await supabase.storage.from(PRIVATE_DOCS_BUCKET).remove([cleanPath]);
  if (error) {
    return { ok: false, error: mapPrivateDocError(error.message) };
  }
  return { ok: true, error: null };
}
