import { supabase, isSupabaseConfigured } from './supabase';
import {
  SUPABASE_TABLES,
  type AppRole,
  type DbAppointment,
  type DbAppointmentService,
  type DbAppointmentStatus,
  type DbAuditLog,
  type DbBlockedTime,
  type DbCashRegisterClosing,
  type DbCommission,
  type DbConversation,
  type DbExpense,
  type DbInventoryMovement,
  type DbMessage,
  type DbNotification,
  type DbPayment,
  type DbPaymentMethod,
  type DbPaymentStatus,
  type DbProduct,
  type DbProductCategory,
  type DbProfessionalAuthorization,
  type DbProfessionalDetails,
  type DbProfessionalService,
  type DbProfile,
  type DbSalonSettings,
  type DbService,
  type DbServiceCategory,
  type DbSocialLink,
  type DbWorkingHour,
  type SupabaseTableDescriptor,
  type SupabaseTableName,
  type SupabaseTableRowMap,
} from './supabaseSchema';

import {
  canPerformAction,
  hasSuspiciousSqlPattern,
  isSafeHttpUrl,
  isSafeImageSrc,
  sanitizeText,
  toSafeUserError,
  validateDateWindow,
  validateEmail,
  validateIntegerRange,
  validatePositiveAmount,
  validateUUID,
  type SecurityAction,
} from './security';

export type BlockerSource =
  | 'GRANT'
  | 'FUNCTION'
  | 'RLS'
  | 'AUTH'
  | 'CONFIG'
  | 'NETWORK'
  | 'VALIDATION'
  | 'OTHER';

export type TableAccessStatus = 'ready' | 'empty' | 'denied' | 'error' | 'unconfigured';

export interface SupabaseOpError {
  table: SupabaseTableName;
  operation: 'select' | 'insert' | 'update' | 'delete' | 'upsert';
  httpStatus: number;
  code?: string;
  source: BlockerSource;
  message: string;
  safeMessage: string;
}

export interface SupabaseOpResult<T> {
  data: T | null;
  error: SupabaseOpError | null;
}

export interface TableProbeResult {
  table: SupabaseTableName;
  module: SupabaseTableDescriptor['module'];
  label: string;
  status: TableAccessStatus;
  httpCode: number;
  rowCount: number;
  blockerSource?: BlockerSource;
  errorCode?: string;
  errorMessage?: string;
}

export function classifySupabaseError(
  table: SupabaseTableName,
  operation: SupabaseOpError['operation'],
  httpStatus: number,
  code: string | undefined,
  message: string
): SupabaseOpError {
  const lower = (message || '').toLowerCase();
  let source: BlockerSource = 'OTHER';

  if (lower.includes('permission denied for function')) {
    source = 'FUNCTION';
  } else if (lower.includes('row-level security') || lower.includes('violates row-level security')) {
    source = 'RLS';
  } else if (lower.includes('permission denied for table') || code === '42501') {
    source = 'GRANT';
  } else if (httpStatus === 401 || lower.includes('jwt') || lower.includes('not authenticated')) {
    source = 'AUTH';
  } else if (httpStatus === 0 || lower.includes('fetch') || lower.includes('network')) {
    source = 'NETWORK';
  }

  return {
    table,
    operation,
    httpStatus,
    code,
    source,
    message,
    safeMessage: toSafeUserError(message, httpStatus, code),
  };
}

function unconfiguredError(
  table: SupabaseTableName,
  operation: SupabaseOpError['operation']
): SupabaseOpError {
  const message = 'Variáveis VITE_SUPABASE_URL e/ou VITE_SUPABASE_PUBLISHABLE_KEY não configuradas.';
  return {
    table,
    operation,
    httpStatus: 0,
    source: 'CONFIG',
    message,
    safeMessage: 'Conexão com o banco indisponível no momento.',
  };
}

function validationError(
  table: SupabaseTableName,
  operation: SupabaseOpError['operation'],
  message: string
): SupabaseOpError {
  return {
    table,
    operation,
    httpStatus: 400,
    source: 'VALIDATION',
    message,
    safeMessage: message,
  };
}

async function getActiveSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

async function ensureSession(
  table: SupabaseTableName,
  operation: SupabaseOpError['operation']
): Promise<SupabaseOpError | null> {
  if (!supabase || !isSupabaseConfigured) return unconfiguredError(table, operation);
  const session = await getActiveSession();
  if (!session) {
    return {
      table,
      operation,
      httpStatus: 401,
      source: 'AUTH',
      message: `Sessão autenticada obrigatória para ${operation} em ${table}.`,
      safeMessage: 'Sessão autenticada obrigatória para esta operação.',
    };
  }
  return null;
}

function ensureStaffPermission(
  table: SupabaseTableName,
  operation: SupabaseOpError['operation'],
  role: AppRole | null | undefined,
  allowed: AppRole[] = ['admin', 'manager']
): SupabaseOpError | null {
  if (!role || !allowed.includes(role)) {
    return {
      table,
      operation,
      httpStatus: 403,
      source: 'RLS',
      message: `Permissão insuficiente (${role || 'sem perfil'}) para ${operation} em ${table}.`,
      safeMessage: 'Você não tem permissão para realizar esta operação.',
    };
  }
  return null;
}

function ensureActionPermission(
  table: SupabaseTableName,
  operation: SupabaseOpError['operation'],
  role: AppRole | null | undefined,
  action: SecurityAction
): SupabaseOpError | null {
  if (!canPerformAction(role, action)) {
    return {
      table,
      operation,
      httpStatus: 403,
      source: 'RLS',
      message: `Ação ${action} bloqueada para o perfil ${role || 'anon'}.`,
      safeMessage: 'Você não tem permissão para realizar esta operação.',
    };
  }
  return null;
}

async function logAuditEvent(
  _action: string,
  _tableName: SupabaseTableName,
  _recordId: string | null,
  _metadata?: Record<string, unknown>
): Promise<void> {
  // Authoritative audit logging executes server-side via PostgreSQL SECURITY DEFINER triggers.
}

// Generic safe SELECT helper using only real columns
export async function listTable<K extends SupabaseTableName>(
  table: K,
  options?: {
    columns?: string;
    orderBy?: string;
    ascending?: boolean;
    limit?: number;
    eq?: Record<string, string | number | boolean>;
  }
): Promise<SupabaseOpResult<SupabaseTableRowMap[K][]>> {
  if (!supabase || !isSupabaseConfigured) {
    return { data: null, error: unconfiguredError(table, 'select') };
  }

  let query = supabase.from(table).select(options?.columns || '*');
  if (options?.eq) {
    for (const [col, val] of Object.entries(options.eq)) {
      query = query.eq(col, val);
    }
  }
  if (options?.orderBy) {
    query = query.order(options.orderBy, { ascending: options.ascending ?? true });
  }
  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data, error, status } = await query;
  if (error) {
    return {
      data: null,
      error: classifySupabaseError(table, 'select', status, error.code, error.message),
    };
  }
  return { data: (data || []) as unknown as SupabaseTableRowMap[K][], error: null };
}

// Generic safe INSERT/UPDATE/DELETE helpers
async function insertRow<K extends SupabaseTableName>(
  table: K,
  payload: Record<string, unknown>
): Promise<SupabaseOpResult<SupabaseTableRowMap[K]>> {
  const authErr = await ensureSession(table, 'insert');
  if (authErr) return { data: null, error: authErr };
  const { data, error, status } = await supabase!.from(table).insert(payload).select().single();
  if (error) {
    return {
      data: null,
      error: classifySupabaseError(table, 'insert', status, error.code, error.message),
    };
  }
  return { data: data as unknown as SupabaseTableRowMap[K], error: null };
}

async function updateRowById<K extends SupabaseTableName>(
  table: K,
  idColumn: string,
  idValue: string,
  patch: Record<string, unknown>,
  selectColumns = '*'
): Promise<SupabaseOpResult<SupabaseTableRowMap[K]>> {
  if (!idValue || hasSuspiciousSqlPattern(idValue)) {
    return { data: null, error: validationError(table, 'update', 'Identificador inválido.') };
  }
  const authErr = await ensureSession(table, 'update');
  if (authErr) return { data: null, error: authErr };
  const { data, error, status } = await supabase!
    .from(table)
    .update(patch)
    .eq(idColumn, idValue)
    .select(selectColumns)
    .single();
  if (error) {
    return {
      data: null,
      error: classifySupabaseError(table, 'update', status, error.code, error.message),
    };
  }
  return { data: data as unknown as SupabaseTableRowMap[K], error: null };
}

async function deleteRowById(
  table: SupabaseTableName,
  idColumn: string,
  idValue: string
): Promise<SupabaseOpResult<boolean>> {
  if (!idValue || hasSuspiciousSqlPattern(idValue)) {
    return { data: null, error: validationError(table, 'delete', 'Identificador inválido.') };
  }
  const authErr = await ensureSession(table, 'delete');
  if (authErr) return { data: null, error: authErr };
  const { error, status } = await supabase!.from(table).delete().eq(idColumn, idValue);
  if (error) {
    return {
      data: null,
      error: classifySupabaseError(table, 'delete', status, error.code, error.message),
    };
  }
  return { data: true, error: null };
}

export const PROFESSIONAL_DETAILS_PUBLIC_COLUMNS =
  'user_id,bio,specialties,color_hex,accepts_online_booking,created_at,updated_at';

export const SALON_SETTINGS_PUBLIC_COLUMNS =
  'id,salon_name,logo_url,phone,address,timezone,booking_lead_time_minutes,cancellation_limit_hours,online_booking_enabled';

// ---------- PROBE ALL 21 TABLES ----------
export async function probeSupabaseTable(
  descriptor: SupabaseTableDescriptor
): Promise<TableProbeResult> {
  if (!supabase || !isSupabaseConfigured) {
    return {
      table: descriptor.name,
      module: descriptor.module,
      label: descriptor.label,
      status: 'unconfigured',
      httpCode: 0,
      rowCount: 0,
      blockerSource: 'CONFIG',
      errorMessage: 'Variáveis VITE_SUPABASE_URL e/ou VITE_SUPABASE_PUBLISHABLE_KEY ausentes.',
    };
  }

  try {
    const selectCols =
      descriptor.name === 'professional_details'
        ? PROFESSIONAL_DETAILS_PUBLIC_COLUMNS
        : descriptor.name === 'salon_settings'
        ? SALON_SETTINGS_PUBLIC_COLUMNS
        : '*';
    const { data, error, status } = await supabase.from(descriptor.name).select(selectCols).limit(1);
    if (error) {
      const classified = classifySupabaseError(
        descriptor.name,
        'select',
        status,
        error.code,
        error.message
      );
      return {
        table: descriptor.name,
        module: descriptor.module,
        label: descriptor.label,
        status: status === 401 || status === 403 || error.code === '42501' ? 'denied' : 'error',
        httpCode: status,
        rowCount: 0,
        blockerSource: classified.source,
        errorCode: error.code,
        errorMessage: error.message,
      };
    }

    const rows = (data || []) as unknown as Record<string, unknown>[];
    return {
      table: descriptor.name,
      module: descriptor.module,
      label: descriptor.label,
      status: rows.length > 0 ? 'ready' : 'empty',
      httpCode: status,
      rowCount: rows.length,
    };
  } catch (err) {
    return {
      table: descriptor.name,
      module: descriptor.module,
      label: descriptor.label,
      status: 'error',
      httpCode: 0,
      rowCount: 0,
      blockerSource: 'NETWORK',
      errorMessage: err instanceof Error ? err.message : 'Erro inesperado ao consultar tabela.',
    };
  }
}

export async function probeAllSupabaseTables(): Promise<TableProbeResult[]> {
  return Promise.all(SUPABASE_TABLES.map((d) => probeSupabaseTable(d)));
}

// ---------- 1. PROFILES ----------
export const profilesRepo = {
  list: () => listTable('profiles', { orderBy: 'created_at', ascending: false, limit: 200 }),
  getById: async (id: string): Promise<SupabaseOpResult<DbProfile>> => {
    if (!supabase) return { data: null, error: unconfiguredError('profiles', 'select') };
    const { data, error, status } = await supabase
      .from('profiles')
      .select('id,full_name,phone,avatar_url,role,is_active,created_at,updated_at')
      .eq('id', id)
      .maybeSingle();
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('profiles', 'select', status, error.code, error.message),
      };
    }
    return { data: (data as DbProfile | null) ?? null, error: null };
  },
  updateSelf: (id: string, patch: Pick<Partial<DbProfile>, 'full_name' | 'phone' | 'avatar_url'>) => {
    if (!validateUUID(id)) {
      return Promise.resolve({ data: null, error: validationError('profiles', 'update', 'ID de perfil inválido.') });
    }
    if (patch.avatar_url && !isSafeImageSrc(patch.avatar_url)) {
      return Promise.resolve({ data: null, error: validationError('profiles', 'update', 'URL de imagem inválida.') });
    }
    const cleanPatch = {
      ...(patch.full_name !== undefined ? { full_name: sanitizeText(patch.full_name || '', 120) } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone ? sanitizeText(patch.phone, 24) : null } : {}),
      ...(patch.avatar_url !== undefined ? { avatar_url: patch.avatar_url } : {}),
      updated_at: new Date().toISOString(),
    };
    return updateRowById('profiles', 'id', id, cleanPatch);
  },
  updateByAdmin: async (
    actorRole: AppRole | null | undefined,
    id: string,
    patch: Partial<Pick<DbProfile, 'full_name' | 'phone' | 'avatar_url' | 'role' | 'is_active'>>
  ): Promise<SupabaseOpResult<DbProfile>> => {
    const roleErr = ensureActionPermission('profiles', 'update', actorRole, 'manage_roles');
    if (roleErr) return { data: null, error: roleErr };
    if (!validateUUID(id)) {
      return { data: null, error: validationError('profiles', 'update', 'ID de perfil inválido.') };
    }
    const res = await updateRowById('profiles', 'id', id, { ...patch, updated_at: new Date().toISOString() });
    if (!res.error) void logAuditEvent('UPDATE_PROFILE_ADMIN', 'profiles', id, { fields: Object.keys(patch) });
    return res;
  },
};

// ---------- 2. PROFESSIONAL_DETAILS ----------
export const professionalDetailsRepo = {
  list: () =>
    listTable('professional_details', {
      columns: PROFESSIONAL_DETAILS_PUBLIC_COLUMNS,
      orderBy: 'created_at',
      ascending: false,
    }),
  getAuthorizedCommissionRate: async (
    actorRole: AppRole | null | undefined,
    currentUserId: string | null | undefined,
    targetUserId: string
  ): Promise<SupabaseOpResult<number | null>> => {
    if (!validateUUID(targetUserId)) {
      return { data: null, error: validationError('professional_details', 'select', 'ID de profissional inválido.') };
    }
    const authErr = await ensureSession('professional_details', 'select');
    if (authErr) return { data: null, error: authErr };
    const isAdminActor = actorRole === 'admin';
    const isOwnPro =
      actorRole === 'professional' && Boolean(currentUserId) && currentUserId === targetUserId;
    if (!isAdminActor && !isOwnPro) {
      return {
        data: null,
        error: {
          table: 'professional_details',
          operation: 'select',
          httpStatus: 403,
          source: 'RLS',
          message: 'Acesso à comissão restrito ao administrador e ao próprio profissional autorizado.',
          safeMessage: 'Você não tem permissão para visualizar esta comissão.',
        },
      };
    }
    const { data, error, status } = await supabase!.rpc('get_professional_commission_rate', {
      p_user_id: targetUserId,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('professional_details', 'select', status, error.code, error.message),
      };
    }
    if (data === null || data === undefined) {
      return { data: null, error: null };
    }
    const parsed = Number(data);
    return { data: Number.isFinite(parsed) ? parsed : null, error: null };
  },
  upsert: async (
    actorRole: AppRole | null | undefined,
    payload: Omit<DbProfessionalDetails, 'created_at' | 'updated_at'>
  ): Promise<SupabaseOpResult<DbProfessionalDetails>> => {
    const roleErr = ensureStaffPermission('professional_details', 'upsert', actorRole, ['admin', 'manager', 'professional']);
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('professional_details', 'upsert');
    if (authErr) return { data: null, error: authErr };
    if (!validateUUID(payload.user_id)) {
      return { data: null, error: validationError('professional_details', 'upsert', 'ID de profissional inválido.') };
    }
    if (actorRole === 'admin' && payload.commission_rate !== undefined) {
      if (
        typeof payload.commission_rate !== 'number' ||
        !Number.isFinite(payload.commission_rate) ||
        payload.commission_rate < 0 ||
        payload.commission_rate > 100
      ) {
        return { data: null, error: validationError('professional_details', 'upsert', 'Alíquota de comissão inválida (0% a 100%).') };
      }
    }
    const cleanPayload: Record<string, unknown> = {
      user_id: payload.user_id,
      bio: payload.bio !== undefined ? (payload.bio ? sanitizeText(payload.bio, 1000) : null) : undefined,
      specialties: payload.specialties,
      color_hex: payload.color_hex,
      accepts_online_booking: payload.accepts_online_booking,
      ...(actorRole === 'admin' && payload.commission_rate !== undefined
        ? { commission_rate: payload.commission_rate }
        : {}),
      updated_at: new Date().toISOString(),
    };
    Object.keys(cleanPayload).forEach((k) => {
      if (cleanPayload[k] === undefined) delete cleanPayload[k];
    });
    const { data, error, status } = await supabase!
      .from('professional_details')
      .upsert(cleanPayload, { onConflict: 'user_id' })
      .select(PROFESSIONAL_DETAILS_PUBLIC_COLUMNS)
      .single();
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('professional_details', 'upsert', status, error.code, error.message),
      };
    }
    return { data: data as DbProfessionalDetails, error: null };
  },
};

// ---------- 3. SERVICE_CATEGORIES ----------
export const serviceCategoriesRepo = {
  list: () => listTable('service_categories', { orderBy: 'sort_order', ascending: true }),
  create: (actorRole: AppRole | null | undefined, payload: Pick<DbServiceCategory, 'name' | 'description' | 'sort_order' | 'is_active'>) => {
    const roleErr = ensureActionPermission('service_categories', 'insert', actorRole, 'manage_catalog');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return insertRow('service_categories', { ...payload, name: sanitizeText(payload.name, 100) });
  },
  update: (actorRole: AppRole | null | undefined, id: string, patch: Partial<Pick<DbServiceCategory, 'name' | 'description' | 'sort_order' | 'is_active'>>) => {
    const roleErr = ensureActionPermission('service_categories', 'update', actorRole, 'manage_catalog');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return updateRowById('service_categories', 'id', id, patch);
  },
  remove: (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureActionPermission('service_categories', 'delete', actorRole, 'manage_catalog');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return deleteRowById('service_categories', 'id', id);
  },
};

// ---------- 4. SERVICES ----------
export const servicesRepo = {
  list: () => listTable('services', { orderBy: 'name', ascending: true }),
  create: async (
    actorRole: AppRole | null | undefined,
    payload: Pick<DbService, 'category_id' | 'name' | 'description' | 'duration_minutes' | 'price' | 'image_url' | 'is_active'>
  ) => {
    const roleErr = ensureActionPermission('services', 'insert', actorRole, 'manage_catalog');
    if (roleErr) return { data: null, error: roleErr };
    if (!validatePositiveAmount(payload.price)) {
      return { data: null, error: validationError('services', 'insert', 'Preço de serviço inválido.') };
    }
    if (!validateIntegerRange(payload.duration_minutes, 5, 720)) {
      return { data: null, error: validationError('services', 'insert', 'Duração inválida.') };
    }
    if (payload.image_url && !isSafeImageSrc(payload.image_url)) {
      return { data: null, error: validationError('services', 'insert', 'URL de imagem inválida.') };
    }
    const res = await insertRow('services', { ...payload, name: sanitizeText(payload.name, 120) });
    if (!res.error && res.data) void logAuditEvent('CREATE_SERVICE', 'services', res.data.id);
    return res;
  },
  update: async (
    actorRole: AppRole | null | undefined,
    id: string,
    patch: Partial<Pick<DbService, 'category_id' | 'name' | 'description' | 'duration_minutes' | 'price' | 'image_url' | 'is_active'>>
  ) => {
    const roleErr = ensureActionPermission('services', 'update', actorRole, 'manage_catalog');
    if (roleErr) return { data: null, error: roleErr };
    if (patch.price !== undefined && !validatePositiveAmount(patch.price)) {
      return { data: null, error: validationError('services', 'update', 'Preço de serviço inválido.') };
    }
    if (patch.image_url && !isSafeImageSrc(patch.image_url)) {
      return { data: null, error: validationError('services', 'update', 'URL de imagem inválida.') };
    }
    const res = await updateRowById('services', 'id', id, { ...patch, updated_at: new Date().toISOString() });
    if (!res.error) void logAuditEvent('UPDATE_SERVICE', 'services', id);
    return res;
  },
  remove: async (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureActionPermission('services', 'delete', actorRole, 'manage_catalog');
    if (roleErr) return { data: null, error: roleErr };
    const res = await deleteRowById('services', 'id', id);
    if (!res.error) void logAuditEvent('DELETE_SERVICE', 'services', id);
    return res;
  },
};

// ---------- 5. PROFESSIONAL_SERVICES ----------
export const professionalServicesRepo = {
  list: () => listTable('professional_services'),
  upsert: async (
    actorRole: AppRole | null | undefined,
    payload: DbProfessionalService
  ): Promise<SupabaseOpResult<DbProfessionalService>> => {
    const roleErr = ensureStaffPermission('professional_services', 'upsert', actorRole);
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('professional_services', 'upsert');
    if (authErr) return { data: null, error: authErr };
    const { data, error, status } = await supabase!
      .from('professional_services')
      .upsert(payload, { onConflict: 'professional_id,service_id' })
      .select()
      .single();
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('professional_services', 'upsert', status, error.code, error.message),
      };
    }
    return { data: data as DbProfessionalService, error: null };
  },
  remove: async (
    actorRole: AppRole | null | undefined,
    professionalId: string,
    serviceId: string
  ): Promise<SupabaseOpResult<boolean>> => {
    const roleErr = ensureStaffPermission('professional_services', 'delete', actorRole);
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('professional_services', 'delete');
    if (authErr) return { data: null, error: authErr };
    const { error, status } = await supabase!
      .from('professional_services')
      .delete()
      .eq('professional_id', professionalId)
      .eq('service_id', serviceId);
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('professional_services', 'delete', status, error.code, error.message),
      };
    }
    return { data: true, error: null };
  },
};

// ---------- 6. WORKING_HOURS ----------
export const workingHoursRepo = {
  list: () => listTable('working_hours', { orderBy: 'weekday', ascending: true }),
  create: (
    actorRole: AppRole | null | undefined,
    payload: Omit<DbWorkingHour, 'id'>
  ) => {
    const roleErr = ensureStaffPermission('working_hours', 'insert', actorRole, ['admin', 'manager', 'professional']);
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return insertRow('working_hours', payload);
  },
  update: (
    actorRole: AppRole | null | undefined,
    id: string,
    patch: Partial<Omit<DbWorkingHour, 'id'>>
  ) => {
    const roleErr = ensureStaffPermission('working_hours', 'update', actorRole, ['admin', 'manager', 'professional']);
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return updateRowById('working_hours', 'id', id, patch);
  },
  remove: (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureStaffPermission('working_hours', 'delete', actorRole, ['admin', 'manager', 'professional']);
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return deleteRowById('working_hours', 'id', id);
  },
};

// ---------- 7. BLOCKED_TIMES ----------
export const blockedTimesRepo = {
  list: () => listTable('blocked_times', { orderBy: 'starts_at', ascending: true }),
  create: (
    actorRole: AppRole | null | undefined,
    payload: Omit<DbBlockedTime, 'id' | 'created_at'>
  ) => {
    const roleErr = ensureStaffPermission('blocked_times', 'insert', actorRole, ['admin', 'manager', 'professional']);
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return insertRow('blocked_times', payload);
  },
  remove: (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureStaffPermission('blocked_times', 'delete', actorRole, ['admin', 'manager', 'professional']);
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return deleteRowById('blocked_times', 'id', id);
  },
};

// ---------- 8. APPOINTMENTS & 9. APPOINTMENT_SERVICES ----------
export const appointmentsRepo = {
  list: () => listTable('appointments', { orderBy: 'starts_at', ascending: false, limit: 300 }),
  create: async (payload: Omit<DbAppointment, 'id' | 'created_at' | 'updated_at'>) => {
    if (!validateDateWindow(payload.starts_at, payload.ends_at)) {
      return { data: null, error: validationError('appointments', 'insert', 'Período de agendamento inválido.') };
    }
    if (!validatePositiveAmount(payload.total_amount)) {
      return { data: null, error: validationError('appointments', 'insert', 'Valor do agendamento inválido.') };
    }
    const res = await insertRow('appointments', {
      ...payload,
      customer_name: sanitizeText(payload.customer_name, 120),
      customer_notes: payload.customer_notes ? sanitizeText(payload.customer_notes, 500) : null,
    });
    if (!res.error && res.data) void logAuditEvent('CREATE_APPOINTMENT', 'appointments', res.data.id);
    return res;
  },
  updateStatus: async (id: string, status: DbAppointmentStatus, internal_notes?: string | null) => {
    const res = await updateRowById('appointments', 'id', id, {
      status,
      ...(internal_notes !== undefined ? { internal_notes: internal_notes ? sanitizeText(internal_notes, 500) : null } : {}),
      updated_at: new Date().toISOString(),
    });
    if (!res.error) void logAuditEvent('UPDATE_APPOINTMENT_STATUS', 'appointments', id, { status });
    return res;
  },
  update: (id: string, patch: Partial<Omit<DbAppointment, 'id' | 'created_at'>>) =>
    updateRowById('appointments', 'id', id, { ...patch, updated_at: new Date().toISOString() }),
  remove: async (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureActionPermission('appointments', 'delete', actorRole, 'manage_schedule_all');
    if (roleErr) return { data: null, error: roleErr };
    const res = await deleteRowById('appointments', 'id', id);
    if (!res.error) void logAuditEvent('DELETE_APPOINTMENT', 'appointments', id);
    return res;
  },
  createSecure: async (payload: {
    professionalId: string;
    serviceIds: string[];
    startsAt: string;
    customerNotes?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    customerId?: string | null;
  }): Promise<SupabaseOpResult<string>> => {
    const authErr = await ensureSession('appointments', 'insert');
    if (authErr) return { data: null, error: authErr };
    if (!validateUUID(payload.professionalId)) {
      return { data: null, error: validationError('appointments', 'insert', 'ID de profissional inválido.') };
    }
    if (!Array.isArray(payload.serviceIds) || payload.serviceIds.length === 0 || !payload.serviceIds.every(validateUUID)) {
      return { data: null, error: validationError('appointments', 'insert', 'Selecione ao menos um serviço válido.') };
    }
    if (!payload.startsAt || Number.isNaN(Date.parse(payload.startsAt))) {
      return { data: null, error: validationError('appointments', 'insert', 'Data/hora de início inválida.') };
    }
    if (payload.customerId && !validateUUID(payload.customerId)) {
      return { data: null, error: validationError('appointments', 'insert', 'ID de cliente inválido.') };
    }
    const { data, error, status } = await supabase!.rpc('create_secure_appointment', {
      p_professional_id: payload.professionalId,
      p_service_ids: payload.serviceIds,
      p_starts_at: payload.startsAt,
      p_customer_notes: payload.customerNotes ? sanitizeText(payload.customerNotes, 500) : null,
      p_customer_name: payload.customerName ? sanitizeText(payload.customerName, 120) : null,
      p_customer_phone: payload.customerPhone ? sanitizeText(payload.customerPhone, 24) : null,
      p_customer_id: payload.customerId ?? null,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('appointments', 'insert', status, error.code, error.message),
      };
    }
    return { data: typeof data === 'string' ? data : String(data || ''), error: null };
  },
};

export const appointmentServicesRepo = {
  list: () => listTable('appointment_services', { orderBy: 'created_at', ascending: true }),
  create: (payload: Omit<DbAppointmentService, 'id' | 'created_at'>) =>
    insertRow('appointment_services', payload),
  remove: (id: string) => deleteRowById('appointment_services', 'id', id),
};

// ---------- 10. CONVERSATIONS & 11. MESSAGES ----------
export const conversationsRepo = {
  list: () => listTable('conversations', { orderBy: 'last_message_at', ascending: false }),
  create: (payload: Omit<DbConversation, 'id' | 'created_at'>) =>
    insertRow('conversations', payload),
  touch: (id: string) =>
    updateRowById('conversations', 'id', id, { last_message_at: new Date().toISOString() }),
};

export const messagesRepo = {
  listByConversation: (conversationId: string) =>
    listTable('messages', {
      eq: { conversation_id: conversationId },
      orderBy: 'created_at',
      ascending: true,
      limit: 200,
    }),
  send: (payload: Pick<DbMessage, 'conversation_id' | 'sender_id' | 'body'>) => {
    const body = sanitizeText(payload.body, 2000);
    if (!body) {
      return Promise.resolve({ data: null, error: validationError('messages', 'insert', 'Mensagem vazia.') });
    }
    return insertRow('messages', { ...payload, body });
  },
  markRead: (id: string) =>
    updateRowById('messages', 'id', id, { read_at: new Date().toISOString() }),
};

// ---------- 12. PRODUCT_CATEGORIES & 13. PRODUCTS ----------
export const productCategoriesRepo = {
  list: () => listTable('product_categories', { orderBy: 'sort_order', ascending: true }),
  create: (actorRole: AppRole | null | undefined, payload: Pick<DbProductCategory, 'name' | 'sort_order' | 'is_active'>) => {
    const roleErr = ensureActionPermission('product_categories', 'insert', actorRole, 'manage_catalog');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return insertRow('product_categories', { ...payload, name: sanitizeText(payload.name, 100) });
  },
  update: (actorRole: AppRole | null | undefined, id: string, patch: Partial<Pick<DbProductCategory, 'name' | 'sort_order' | 'is_active'>>) => {
    const roleErr = ensureActionPermission('product_categories', 'update', actorRole, 'manage_catalog');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return updateRowById('product_categories', 'id', id, patch);
  },
  remove: (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureActionPermission('product_categories', 'delete', actorRole, 'manage_catalog');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return deleteRowById('product_categories', 'id', id);
  },
};

export const productsRepo = {
  list: () => listTable('products', { orderBy: 'name', ascending: true }),
  create: async (
    actorRole: AppRole | null | undefined,
    payload: Pick<DbProduct, 'category_id' | 'name' | 'description' | 'sku' | 'price' | 'stock_quantity' | 'image_url' | 'is_active'>
  ) => {
    const roleErr = ensureActionPermission('products', 'insert', actorRole, 'manage_catalog');
    if (roleErr) return { data: null, error: roleErr };
    if (!validatePositiveAmount(payload.price)) {
      return { data: null, error: validationError('products', 'insert', 'Preço de produto inválido.') };
    }
    if (!validateIntegerRange(payload.stock_quantity, 0, 100_000)) {
      return { data: null, error: validationError('products', 'insert', 'Quantidade em estoque inválida.') };
    }
    if (payload.image_url && !isSafeImageSrc(payload.image_url)) {
      return { data: null, error: validationError('products', 'insert', 'URL de imagem inválida.') };
    }
    const res = await insertRow('products', { ...payload, name: sanitizeText(payload.name, 140) });
    if (!res.error && res.data) void logAuditEvent('CREATE_PRODUCT', 'products', res.data.id);
    return res;
  },
  update: async (
    actorRole: AppRole | null | undefined,
    id: string,
    patch: Partial<Pick<DbProduct, 'category_id' | 'name' | 'description' | 'sku' | 'price' | 'stock_quantity' | 'image_url' | 'is_active'>>
  ) => {
    const roleErr = ensureActionPermission('products', 'update', actorRole, 'manage_catalog');
    if (roleErr) return { data: null, error: roleErr };
    if (patch.price !== undefined && !validatePositiveAmount(patch.price)) {
      return { data: null, error: validationError('products', 'update', 'Preço de produto inválido.') };
    }
    if (patch.stock_quantity !== undefined && !validateIntegerRange(patch.stock_quantity, 0, 100_000)) {
      return { data: null, error: validationError('products', 'update', 'Estoque inválido.') };
    }
    if (patch.image_url && !isSafeImageSrc(patch.image_url)) {
      return { data: null, error: validationError('products', 'update', 'URL de imagem inválida.') };
    }
    const res = await updateRowById('products', 'id', id, { ...patch, updated_at: new Date().toISOString() });
    if (!res.error) void logAuditEvent('UPDATE_PRODUCT', 'products', id);
    return res;
  },
  remove: async (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureActionPermission('products', 'delete', actorRole, 'manage_catalog');
    if (roleErr) return { data: null, error: roleErr };
    const res = await deleteRowById('products', 'id', id);
    if (!res.error) void logAuditEvent('DELETE_PRODUCT', 'products', id);
    return res;
  },
};

// ---------- 14. INVENTORY_MOVEMENTS ----------
export const inventoryMovementsRepo = {
  list: () => listTable('inventory_movements', { orderBy: 'created_at', ascending: false, limit: 200 }),
  create: (
    actorRole: AppRole | null | undefined,
    payload: Omit<DbInventoryMovement, 'id' | 'created_at'>
  ) => {
    const roleErr = ensureActionPermission('inventory_movements', 'insert', actorRole, 'manage_inventory');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return insertRow('inventory_movements', payload);
  },
  adjustStockAtomic: async (
    actorRole: AppRole | null | undefined,
    payload: {
      productId: string;
      quantityDelta: number;
      reason?: string | null;
      referenceId?: string | null;
    }
  ): Promise<SupabaseOpResult<number>> => {
    const roleErr = ensureActionPermission('inventory_movements', 'insert', actorRole, 'manage_inventory');
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('inventory_movements', 'insert');
    if (authErr) return { data: null, error: authErr };
    if (!validateUUID(payload.productId)) {
      return { data: null, error: validationError('inventory_movements', 'insert', 'ID de produto inválido.') };
    }
    if (!Number.isInteger(payload.quantityDelta) || payload.quantityDelta === 0) {
      return { data: null, error: validationError('inventory_movements', 'insert', 'Quantidade de movimentação inválida.') };
    }
    if (payload.referenceId && !validateUUID(payload.referenceId)) {
      return { data: null, error: validationError('inventory_movements', 'insert', 'Referência inválida.') };
    }
    const { data, error, status } = await supabase!.rpc('adjust_product_stock', {
      p_product_id: payload.productId,
      p_quantity_delta: payload.quantityDelta,
      p_reason: payload.reason ? sanitizeText(payload.reason, 200) : null,
      p_reference_id: payload.referenceId ?? null,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('inventory_movements', 'insert', status, error.code, error.message),
      };
    }
    return { data: Number(data), error: null };
  },
};

// ---------- 15. PAYMENTS, 16. COMMISSIONS, 17. EXPENSES ----------
export const paymentsRepo = {
  list: () => listTable('payments', { orderBy: 'created_at', ascending: false, limit: 200 }),
  create: async (
    actorRole: AppRole | null | undefined,
    payload: {
      appointment_id: string | null;
      amount: number;
      method: DbPaymentMethod;
      status: DbPaymentStatus;
      external_reference: string | null;
      paid_at: string | null;
      created_by: string | null;
    }
  ): Promise<SupabaseOpResult<DbPayment>> => {
    const roleErr = ensureActionPermission('payments', 'insert', actorRole, 'manage_finance');
    if (roleErr) return { data: null, error: roleErr };
    if (!validatePositiveAmount(payload.amount)) {
      return { data: null, error: validationError('payments', 'insert', 'Valor de pagamento inválido.') };
    }
    const res = await insertRow('payments', payload);
    if (!res.error && res.data) void logAuditEvent('CREATE_PAYMENT', 'payments', res.data.id, { amount: payload.amount, status: payload.status });
    return res;
  },
  updateStatus: async (
    actorRole: AppRole | null | undefined,
    id: string,
    status: DbPaymentStatus,
    paidAt: string | null
  ) => {
    const roleErr = ensureActionPermission('payments', 'update', actorRole, 'manage_finance');
    if (roleErr) return { data: null, error: roleErr };
    const res = await updateRowById('payments', 'id', id, { status, paid_at: paidAt });
    if (!res.error) void logAuditEvent('UPDATE_PAYMENT_STATUS', 'payments', id, { status });
    return res;
  },
  registerAppointmentPaymentAndCommission: async (
    actorRole: AppRole | null | undefined,
    payload: {
      appointmentId: string;
      amount: number;
      method: DbPaymentMethod;
      externalReference?: string | null;
    }
  ): Promise<SupabaseOpResult<{ payment_id: string; commission_id: string | null; appointment_id: string }>> => {
    const roleErr = ensureActionPermission('payments', 'insert', actorRole, 'manage_finance');
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('payments', 'insert');
    if (authErr) return { data: null, error: authErr };
    if (!validateUUID(payload.appointmentId)) {
      return { data: null, error: validationError('payments', 'insert', 'ID de agendamento inválido.') };
    }
    if (!validatePositiveAmount(payload.amount)) {
      return { data: null, error: validationError('payments', 'insert', 'Valor de pagamento inválido.') };
    }
    const { data, error, status } = await supabase!.rpc('register_appointment_payment_and_commission', {
      p_appointment_id: payload.appointmentId,
      p_amount: payload.amount,
      p_method: payload.method,
      p_external_reference: payload.externalReference ? sanitizeText(payload.externalReference, 120) : null,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('payments', 'insert', status, error.code, error.message),
      };
    }
    return {
      data: data as { payment_id: string; commission_id: string | null; appointment_id: string },
      error: null,
    };
  },
};

export const commissionsRepo = {
  list: () => listTable('commissions', { orderBy: 'created_at', ascending: false, limit: 200 }),
  create: (
    actorRole: AppRole | null | undefined,
    payload: Omit<DbCommission, 'id' | 'created_at'>
  ) => {
    const roleErr = ensureActionPermission('commissions', 'insert', actorRole, 'manage_finance');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return insertRow('commissions', payload);
  },
  updateStatus: (actorRole: AppRole | null | undefined, id: string, status: string) => {
    const roleErr = ensureActionPermission('commissions', 'update', actorRole, 'manage_finance');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return updateRowById('commissions', 'id', id, { status });
  },
};

export const expensesRepo = {
  list: () => listTable('expenses', { orderBy: 'incurred_on', ascending: false, limit: 200 }),
  create: (
    actorRole: AppRole | null | undefined,
    payload: Omit<DbExpense, 'id' | 'created_at'>
  ) => {
    const roleErr = ensureActionPermission('expenses', 'insert', actorRole, 'manage_finance');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    if (!validatePositiveAmount(payload.amount)) {
      return Promise.resolve({ data: null, error: validationError('expenses', 'insert', 'Valor de despesa inválido.') });
    }
    return insertRow('expenses', payload);
  },
  update: (
    actorRole: AppRole | null | undefined,
    id: string,
    patch: Partial<Pick<DbExpense, 'description' | 'amount' | 'category' | 'incurred_on' | 'notes'>>
  ) => {
    const roleErr = ensureActionPermission('expenses', 'update', actorRole, 'manage_finance');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return updateRowById('expenses', 'id', id, patch);
  },
  remove: (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureActionPermission('expenses', 'delete', actorRole, 'manage_finance');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return deleteRowById('expenses', 'id', id);
  },
};

// ---------- 18. NOTIFICATIONS ----------
export const notificationsRepo = {
  list: () => listTable('notifications', { orderBy: 'created_at', ascending: false, limit: 100 }),
  create: (
    actorRole: AppRole | null | undefined,
    payload: Pick<DbNotification, 'user_id' | 'title' | 'body'>
  ) => {
    const roleErr = ensureActionPermission('notifications', 'insert', actorRole, 'manage_notifications');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return insertRow('notifications', {
      ...payload,
      title: sanitizeText(payload.title, 140),
      body: sanitizeText(payload.body, 800),
    });
  },
  markRead: (id: string) =>
    updateRowById('notifications', 'id', id, { read_at: new Date().toISOString() }),
};

// ---------- 19. SALON_SETTINGS ----------
export const salonSettingsRepo = {
  list: () =>
    listTable('salon_settings', {
      columns: SALON_SETTINGS_PUBLIC_COLUMNS,
      limit: 5,
    }),
  update: async (
    actorRole: AppRole | null | undefined,
    id: string,
    patch: Partial<
      Pick<
        DbSalonSettings,
        | 'salon_name'
        | 'logo_url'
        | 'phone'
        | 'address'
        | 'timezone'
        | 'booking_lead_time_minutes'
        | 'cancellation_limit_hours'
        | 'online_booking_enabled'
      >
    >
  ) => {
    const roleErr = ensureActionPermission('salon_settings', 'update', actorRole, 'manage_settings');
    if (roleErr) return { data: null, error: roleErr };
    if (patch.logo_url && !isSafeImageSrc(patch.logo_url)) {
      return { data: null, error: validationError('salon_settings', 'update', 'URL do logotipo inválida.') };
    }
    if (
      patch.booking_lead_time_minutes !== undefined &&
      !validateIntegerRange(patch.booking_lead_time_minutes, 0, 10_080)
    ) {
      return { data: null, error: validationError('salon_settings', 'update', 'Antecedência mínima de agendamento inválida.') };
    }
    if (
      patch.cancellation_limit_hours !== undefined &&
      !validateIntegerRange(patch.cancellation_limit_hours, 0, 720)
    ) {
      return { data: null, error: validationError('salon_settings', 'update', 'Limite de cancelamento inválido.') };
    }
    const cleanPatch: Record<string, unknown> = {
      ...(patch.salon_name !== undefined ? { salon_name: sanitizeText(patch.salon_name, 120) } : {}),
      ...(patch.logo_url !== undefined ? { logo_url: patch.logo_url } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone ? sanitizeText(patch.phone, 24) : null } : {}),
      ...(patch.address !== undefined ? { address: patch.address ? sanitizeText(patch.address, 240) : null } : {}),
      ...(patch.timezone !== undefined ? { timezone: sanitizeText(patch.timezone, 64) } : {}),
      ...(patch.booking_lead_time_minutes !== undefined
        ? { booking_lead_time_minutes: patch.booking_lead_time_minutes }
        : {}),
      ...(patch.cancellation_limit_hours !== undefined
        ? { cancellation_limit_hours: patch.cancellation_limit_hours }
        : {}),
      ...(patch.online_booking_enabled !== undefined
        ? { online_booking_enabled: Boolean(patch.online_booking_enabled) }
        : {}),
      updated_at: new Date().toISOString(),
    };
    const res = await updateRowById('salon_settings', 'id', id, cleanPatch, SALON_SETTINGS_PUBLIC_COLUMNS);
    if (!res.error) void logAuditEvent('UPDATE_SALON_SETTINGS', 'salon_settings', id);
    return res;
  },
};

// ---------- 20. SOCIAL_LINKS ----------
export const socialLinksRepo = {
  list: () => listTable('social_links', { orderBy: 'sort_order', ascending: true }),
  create: (
    actorRole: AppRole | null | undefined,
    payload: Pick<DbSocialLink, 'label' | 'url' | 'icon' | 'sort_order' | 'is_active'>
  ) => {
    const roleErr = ensureActionPermission('social_links', 'insert', actorRole, 'manage_social');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    if (!isSafeHttpUrl(payload.url)) {
      return Promise.resolve({ data: null, error: validationError('social_links', 'insert', 'A URL deve começar com https:// ou http://.') });
    }
    return insertRow('social_links', { ...payload, label: sanitizeText(payload.label, 80), url: payload.url.trim() });
  },
  update: (
    actorRole: AppRole | null | undefined,
    id: string,
    patch: Partial<Pick<DbSocialLink, 'label' | 'url' | 'icon' | 'sort_order' | 'is_active'>>
  ) => {
    const roleErr = ensureActionPermission('social_links', 'update', actorRole, 'manage_social');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    if (patch.url !== undefined && !isSafeHttpUrl(patch.url)) {
      return Promise.resolve({ data: null, error: validationError('social_links', 'update', 'A URL deve começar com https:// ou http://.') });
    }
    return updateRowById('social_links', 'id', id, patch);
  },
  remove: (actorRole: AppRole | null | undefined, id: string) => {
    const roleErr = ensureActionPermission('social_links', 'delete', actorRole, 'manage_social');
    if (roleErr) return Promise.resolve({ data: null, error: roleErr });
    return deleteRowById('social_links', 'id', id);
  },
};

// ---------- 21. AUDIT_LOGS ----------
export const auditLogsRepo = {
  list: () => listTable('audit_logs', { orderBy: 'created_at', ascending: false, limit: 200 }),
  create: (payload: Omit<DbAuditLog, 'id' | 'created_at'>) =>
    insertRow('audit_logs', payload),
};

// ---------- 22. CONTAS INDIVIDUAIS / PRÉ-AUTORIZAÇÃO DE PROFISSIONAIS ----------
export interface ClaimProfessionalResult {
  claimed: boolean;
  role?: AppRole;
  reason?: string;
}

let claimRpcUnavailable = false;

export const professionalAuthRepo = {
  listAuthorizations: async (
    actorRole: AppRole | null | undefined
  ): Promise<SupabaseOpResult<DbProfessionalAuthorization[]>> => {
    const roleErr = ensureActionPermission('profiles', 'select', actorRole, 'manage_roles');
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('profiles', 'select');
    if (authErr) return { data: null, error: authErr };
    const { data, error, status } = await supabase!
      .from('professional_authorizations')
      .select('id,email,full_name,phone,role_assigned,commission_rate,status,authorized_by,claimed_user_id,claimed_at,created_at,updated_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('profiles', 'select', status, error.code, error.message),
      };
    }
    return { data: (data || []) as DbProfessionalAuthorization[], error: null };
  },
  authorizeProfessional: async (
    actorRole: AppRole | null | undefined,
    payload: { email: string; fullName: string; phone?: string; commissionRate?: number }
  ): Promise<SupabaseOpResult<DbProfessionalAuthorization>> => {
    const roleErr = ensureActionPermission('profiles', 'insert', actorRole, 'manage_roles');
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('profiles', 'insert');
    if (authErr) return { data: null, error: authErr };
    const cleanEmail = (payload.email || '').trim().toLowerCase();
    const cleanName = sanitizeText(payload.fullName || '', 120);
    const cleanPhone = payload.phone ? sanitizeText(payload.phone, 24) : null;
    const rate = payload.commissionRate ?? 0;
    if (!validateEmail(cleanEmail)) {
      return { data: null, error: validationError('profiles', 'insert', 'Informe um e-mail válido.') };
    }
    if (!cleanName) {
      return { data: null, error: validationError('profiles', 'insert', 'Informe o nome completo do profissional.') };
    }
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100) {
      return { data: null, error: validationError('profiles', 'insert', 'A comissão deve estar entre 0% e 100%.') };
    }
    const { data, error, status } = await supabase!.rpc('authorize_professional_account', {
      p_email: cleanEmail,
      p_full_name: cleanName,
      p_phone: cleanPhone,
      p_commission_rate: rate,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('profiles', 'insert', status, error.code, error.message),
      };
    }
    return { data: data as DbProfessionalAuthorization, error: null };
  },
  revokeAuthorization: async (
    actorRole: AppRole | null | undefined,
    authorizationId: string
  ): Promise<SupabaseOpResult<DbProfessionalAuthorization>> => {
    const roleErr = ensureActionPermission('profiles', 'update', actorRole, 'manage_roles');
    if (roleErr) return { data: null, error: roleErr };
    if (!validateUUID(authorizationId)) {
      return { data: null, error: validationError('profiles', 'update', 'ID de autorização inválido.') };
    }
    const authErr = await ensureSession('profiles', 'update');
    if (authErr) return { data: null, error: authErr };
    const { data, error, status } = await supabase!.rpc('revoke_professional_authorization', {
      p_authorization_id: authorizationId,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('profiles', 'update', status, error.code, error.message),
      };
    }
    return { data: data as DbProfessionalAuthorization, error: null };
  },
  assignAccountRole: async (
    actorRole: AppRole | null | undefined,
    userId: string,
    newRole: AppRole,
    isActive = true
  ): Promise<SupabaseOpResult<DbProfile>> => {
    const roleErr = ensureActionPermission('profiles', 'update', actorRole, 'manage_roles');
    if (roleErr) return { data: null, error: roleErr };
    if (!validateUUID(userId)) {
      return { data: null, error: validationError('profiles', 'update', 'ID de usuário inválido.') };
    }
    const authErr = await ensureSession('profiles', 'update');
    if (authErr) return { data: null, error: authErr };
    const { data, error, status } = await supabase!.rpc('assign_account_role', {
      p_user_id: userId,
      p_new_role: newRole,
      p_is_active: Boolean(isActive),
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('profiles', 'update', status, error.code, error.message),
      };
    }
    return { data: data as DbProfile, error: null };
  },
  claimIfAuthorized: async (): Promise<ClaimProfessionalResult> => {
    if (!supabase || !isSupabaseConfigured) {
      return { claimed: false, reason: 'unconfigured' };
    }
    if (claimRpcUnavailable) {
      return { claimed: false, reason: 'rpc_unavailable' };
    }
    try {
      const { data, error, status } = await supabase.rpc('claim_professional_authorization');
      if (error) {
        if (error.code === 'PGRST202' || error.code === '42883' || status === 404) {
          claimRpcUnavailable = true;
        }
        return { claimed: false, reason: error.code || 'unavailable' };
      }
      if (!data) {
        return { claimed: false, reason: 'empty' };
      }
      return data as ClaimProfessionalResult;
    } catch {
      return { claimed: false, reason: 'network_error' };
    }
  },
};

// ---------- 23. FECHAMENTO DE CAIXA (cash_register_closings) ----------
export const cashRegisterRepo = {
  list: async (
    actorRole: AppRole | null | undefined
  ): Promise<SupabaseOpResult<DbCashRegisterClosing[]>> => {
    const roleErr = ensureActionPermission('payments', 'select', actorRole, 'manage_finance');
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('payments', 'select');
    if (authErr) return { data: null, error: authErr };
    const { data, error, status } = await supabase!
      .from('cash_register_closings')
      .select('id,closing_date,opening_balance,gross_revenue,refunds_total,expenses_total,commissions_total,net_balance,payment_breakdown,status,notes,closed_by,closed_at,reopened_by,reopened_at,created_at,updated_at')
      .order('closing_date', { ascending: false })
      .limit(90);
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('payments', 'select', status, error.code, error.message),
      };
    }
    return { data: (data || []) as DbCashRegisterClosing[], error: null };
  },
  isDateClosed: async (dateISO: string): Promise<SupabaseOpResult<boolean>> => {
    const authErr = await ensureSession('payments', 'select');
    if (authErr) return { data: null, error: authErr };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
      return { data: null, error: validationError('payments', 'select', 'Data inválida (use AAAA-MM-DD).') };
    }
    const { data, error, status } = await supabase!.rpc('is_cash_date_closed', {
      p_date: dateISO,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('payments', 'select', status, error.code, error.message),
      };
    }
    return { data: Boolean(data), error: null };
  },
  close: async (
    actorRole: AppRole | null | undefined,
    payload: { closingDate: string; openingBalance?: number; notes?: string | null }
  ): Promise<SupabaseOpResult<DbCashRegisterClosing>> => {
    const roleErr = ensureActionPermission('payments', 'insert', actorRole, 'manage_finance');
    if (roleErr) return { data: null, error: roleErr };
    const authErr = await ensureSession('payments', 'insert');
    if (authErr) return { data: null, error: authErr };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.closingDate)) {
      return { data: null, error: validationError('payments', 'insert', 'Data de fechamento inválida.') };
    }
    const opening = payload.openingBalance ?? 0;
    if (typeof opening !== 'number' || !Number.isFinite(opening) || opening < 0) {
      return { data: null, error: validationError('payments', 'insert', 'Saldo inicial inválido.') };
    }
    const { data, error, status } = await supabase!.rpc('close_cash_register', {
      p_closing_date: payload.closingDate,
      p_opening_balance: opening,
      p_notes: payload.notes ? sanitizeText(payload.notes, 400) : null,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('payments', 'insert', status, error.code, error.message),
      };
    }
    return { data: data as DbCashRegisterClosing, error: null };
  },
  reopen: async (
    actorRole: AppRole | null | undefined,
    payload: { closingDate: string; reason: string }
  ): Promise<SupabaseOpResult<DbCashRegisterClosing>> => {
    if (actorRole !== 'admin') {
      return {
        data: null,
        error: {
          table: 'payments',
          operation: 'update',
          httpStatus: 403,
          source: 'RLS',
          message: 'Somente administrador (ADM) pode reabrir um caixa fechado.',
          safeMessage: 'Somente o administrador pode reabrir um caixa fechado.',
        },
      };
    }
    const authErr = await ensureSession('payments', 'update');
    if (authErr) return { data: null, error: authErr };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.closingDate)) {
      return { data: null, error: validationError('payments', 'update', 'Data de fechamento inválida.') };
    }
    const cleanReason = sanitizeText(payload.reason || '', 300);
    if (!cleanReason) {
      return { data: null, error: validationError('payments', 'update', 'Informe o motivo obrigatório para reabrir o caixa.') };
    }
    const { data, error, status } = await supabase!.rpc('reopen_cash_register', {
      p_closing_date: payload.closingDate,
      p_reason: cleanReason,
    });
    if (error) {
      return {
        data: null,
        error: classifySupabaseError('payments', 'update', status, error.code, error.message),
      };
    }
    return { data: data as DbCashRegisterClosing, error: null };
  },
};
