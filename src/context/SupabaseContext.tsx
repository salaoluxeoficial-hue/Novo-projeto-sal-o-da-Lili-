import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  getSupabaseSession,
  getSupabaseUser,
  onSupabaseAuthChange,
  signInSupabaseWithEmail,
  signOutSupabase,
  signOutSupabaseGlobal,
  signUpSupabaseWithEmail,
  withAuthTimeout,
  type SignUpProfileData,
} from '../lib/supabaseAuth';
import {
  getMfaAssuranceLevel,
  listTotpFactors,
  type MfaAssuranceLevel,
  type MfaFactorSummary,
} from '../lib/supabaseMfa';
import { signInWithSupabasePasskey } from '../lib/supabasePasskey';
import { subscribeToSalonRealtime, type RealtimePayload } from '../lib/supabaseRealtime';
import {
  appointmentServicesRepo,
  appointmentsRepo,
  auditLogsRepo,
  blockedTimesRepo,
  commissionsRepo,
  conversationsRepo,
  expensesRepo,
  inventoryMovementsRepo,
  messagesRepo,
  notificationsRepo,
  paymentsRepo,
  productCategoriesRepo,
  productsRepo,
  professionalDetailsRepo,
  professionalServicesRepo,
  profilesRepo,
  salonSettingsRepo,
  serviceCategoriesRepo,
  servicesRepo,
  socialLinksRepo,
  workingHoursRepo,
  type SupabaseOpError,
} from '../lib/supabaseService';
import type {
  AppRole,
  DbAppointment,
  DbAppointmentService,
  DbAuditLog,
  DbBlockedTime,
  DbCommission,
  DbConversation,
  DbExpense,
  DbInventoryMovement,
  DbMessage,
  DbNotification,
  DbPayment,
  DbProduct,
  DbProductCategory,
  DbProfessionalDetails,
  DbProfessionalService,
  DbProfile,
  DbSalonSettings,
  DbService,
  DbServiceCategory,
  DbSocialLink,
  DbWorkingHour,
  SupabaseTableName,
} from '../lib/supabaseSchema';

export interface SupabaseDataSnapshot {
  profiles: DbProfile[];
  professional_details: DbProfessionalDetails[];
  service_categories: DbServiceCategory[];
  services: DbService[];
  professional_services: DbProfessionalService[];
  working_hours: DbWorkingHour[];
  blocked_times: DbBlockedTime[];
  appointments: DbAppointment[];
  appointment_services: DbAppointmentService[];
  conversations: DbConversation[];
  messages: DbMessage[];
  product_categories: DbProductCategory[];
  products: DbProduct[];
  inventory_movements: DbInventoryMovement[];
  payments: DbPayment[];
  commissions: DbCommission[];
  expenses: DbExpense[];
  notifications: DbNotification[];
  salon_settings: DbSalonSettings[];
  social_links: DbSocialLink[];
  audit_logs: DbAuditLog[];
}

const EMPTY_DATA: SupabaseDataSnapshot = {
  profiles: [],
  professional_details: [],
  service_categories: [],
  services: [],
  professional_services: [],
  working_hours: [],
  blocked_times: [],
  appointments: [],
  appointment_services: [],
  conversations: [],
  messages: [],
  product_categories: [],
  products: [],
  inventory_movements: [],
  payments: [],
  commissions: [],
  expenses: [],
  notifications: [],
  salon_settings: [],
  social_links: [],
  audit_logs: [],
};

interface SupabaseContextValue {
  configured: boolean;
  session: Session | null;
  profile: DbProfile | null;
  role: AppRole | null;
  mfaCurrentLevel: MfaAssuranceLevel;
  mfaNextLevel: MfaAssuranceLevel;
  mfaFactors: MfaFactorSummary[];
  loading: boolean;
  syncing: boolean;
  data: SupabaseDataSnapshot;
  tableErrors: Partial<Record<SupabaseTableName, SupabaseOpError>>;
  verifiedTables: SupabaseTableName[];
  lastRealtimeEvent: { table: SupabaseTableName; eventType: string; at: number } | null;
  signIn: (
    email: string,
    password: string,
    captchaToken?: string,
    onPwnedWarning?: (warning: string) => void
  ) => Promise<{
    ok: boolean;
    error: string | null;
    requiresMfa?: boolean;
    retryAfterSeconds?: number;
    pwnedWarning?: string | null;
    profile?: DbProfile | null;
    userId?: string | null;
    email?: string | null;
    emailConfirmedAt?: string | null;
  }>;
  signInWithPasskey: () => Promise<{
    ok: boolean;
    error: string | null;
    requiresMfa?: boolean;
    profile?: DbProfile | null;
    userId?: string | null;
    email?: string | null;
    emailConfirmedAt?: string | null;
  }>;
  signUp: (
    email: string,
    password: string,
    captchaToken?: string,
    profileData?: SignUpProfileData
  ) => Promise<{
    ok: boolean;
    error: string | null;
    hasSession?: boolean;
    retryAfterSeconds?: number;
  }>;
  signOut: () => Promise<void>;
  signOutGlobal: () => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshTable: (table: SupabaseTableName) => Promise<void>;
  refreshMfa: () => Promise<void>;
}

const SupabaseContext = createContext<SupabaseContextValue | null>(null);

export const SupabaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<DbProfile | null>(null);
  const [mfaCurrentLevel, setMfaCurrentLevel] = useState<MfaAssuranceLevel>(null);
  const [mfaNextLevel, setMfaNextLevel] = useState<MfaAssuranceLevel>(null);
  const [mfaFactors, setMfaFactors] = useState<MfaFactorSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [data, setData] = useState<SupabaseDataSnapshot>(EMPTY_DATA);
  const [tableErrors, setTableErrors] = useState<Partial<Record<SupabaseTableName, SupabaseOpError>>>({});
  const [verifiedTables, setVerifiedTables] = useState<SupabaseTableName[]>([]);
  const [lastRealtimeEvent, setLastRealtimeEvent] = useState<{
    table: SupabaseTableName;
    eventType: string;
    at: number;
  } | null>(null);

  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const authFlowInProgressRef = useRef<boolean>(false);
  const conversationsRef = useRef<DbConversation[]>([]);
  const authCtxRef = useRef<{ role: AppRole | null; userId: string | null; mfaPending: boolean }>({
    role: null,
    userId: null,
    mfaPending: false,
  });

  useEffect(() => {
    conversationsRef.current = data.conversations;
  }, [data.conversations]);

  useEffect(() => {
    authCtxRef.current = {
      role: profile?.role ?? null,
      userId: session?.user?.id ?? null,
      mfaPending: Boolean(mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2'),
    };
  }, [profile?.role, session?.user?.id, mfaNextLevel, mfaCurrentLevel]);

  const clearAuthState = useCallback(() => {
    setSession(null);
    setProfile(null);
    setMfaCurrentLevel(null);
    setMfaNextLevel(null);
    setMfaFactors([]);
    setData(EMPTY_DATA);
    setTableErrors({});
    setVerifiedTables([]);
  }, []);

  const refreshMfa = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const [aal, list] = await Promise.all([
      getMfaAssuranceLevel(),
      listTotpFactors(),
    ]);
    setMfaCurrentLevel(aal.currentLevel);
    setMfaNextLevel(aal.nextLevel);
    setMfaFactors(list.factors);
  }, []);

  const enrichProfessionalDetailsCommission = useCallback(
    async (
      rows: DbProfessionalDetails[],
      actorRole: AppRole | null,
      userId: string | null,
      mfaPending: boolean
    ): Promise<DbProfessionalDetails[]> => {
      if (!userId || mfaPending || (actorRole !== 'admin' && actorRole !== 'professional')) {
        return rows.map(({ commission_rate: _omit, ...rest }) => rest);
      }
      if (actorRole === 'professional') {
        const res = await professionalDetailsRepo.getAuthorizedCommissionRate(
          'professional',
          userId,
          userId
        );
        return rows.map(({ commission_rate: _omit, ...rest }) =>
          rest.user_id === userId && !res.error && res.data !== null
            ? { ...rest, commission_rate: res.data }
            : rest
        );
      }
      return Promise.all(
        rows.map(async ({ commission_rate: _omit, ...rest }) => {
          const res = await professionalDetailsRepo.getAuthorizedCommissionRate(
            'admin',
            userId,
            rest.user_id
          );
          return !res.error && res.data !== null
            ? { ...rest, commission_rate: res.data }
            : rest;
        })
      );
    },
    []
  );

  const loadSingleTable = useCallback(
    async (
      table: SupabaseTableName,
      authCtx?: { role: AppRole | null; userId: string | null; mfaPending: boolean }
    ) => {
      const fetchers: Record<SupabaseTableName, () => Promise<{ data: unknown[] | null; error: SupabaseOpError | null }>> = {
        profiles: profilesRepo.list,
        professional_details: professionalDetailsRepo.list,
        service_categories: serviceCategoriesRepo.list,
        services: servicesRepo.list,
        professional_services: professionalServicesRepo.list,
        working_hours: workingHoursRepo.list,
        blocked_times: blockedTimesRepo.list,
        appointments: appointmentsRepo.list,
        appointment_services: appointmentServicesRepo.list,
        conversations: conversationsRepo.list,
        messages: async () => {
          const convs = conversationsRef.current.slice(0, 10);
          if (convs.length === 0) return { data: [], error: null };
          const allMsgs = await Promise.all(convs.map((c) => messagesRepo.listByConversation(c.id)));
          const firstErr = allMsgs.find((r) => r.error)?.error ?? null;
          if (firstErr) return { data: null, error: firstErr };
          return { data: allMsgs.flatMap((r) => r.data || []), error: null };
        },
        product_categories: productCategoriesRepo.list,
        products: productsRepo.list,
        inventory_movements: inventoryMovementsRepo.list,
        payments: paymentsRepo.list,
        commissions: commissionsRepo.list,
        expenses: expensesRepo.list,
        notifications: notificationsRepo.list,
        salon_settings: salonSettingsRepo.list,
        social_links: socialLinksRepo.list,
        audit_logs: auditLogsRepo.list,
      };

      const res = await fetchers[table]();
      if (res.error) {
        setTableErrors((prev) => ({ ...prev, [table]: res.error! }));
        setVerifiedTables((prev) => prev.filter((t) => t !== table));
        return;
      }

      let rows = res.data || [];
      if (table === 'professional_details') {
        const effectiveRole = authCtx ? authCtx.role : (profile?.role ?? null);
        const effectiveUserId = authCtx ? authCtx.userId : (session?.user?.id ?? null);
        const effectiveMfaPending = authCtx
          ? authCtx.mfaPending
          : Boolean(mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2');
        rows = await enrichProfessionalDetailsCommission(
          rows as DbProfessionalDetails[],
          effectiveRole,
          effectiveUserId,
          effectiveMfaPending
        );
      }

      setTableErrors((prev) => {
        const next = { ...prev };
        delete next[table];
        return next;
      });
      setVerifiedTables((prev) => (prev.includes(table) ? prev : [...prev, table]));
      setData((prev) => ({ ...prev, [table]: rows as never }));
    },
    [enrichProfessionalDetailsCommission, mfaCurrentLevel, mfaNextLevel, profile?.role, session?.user?.id]
  );

  const refreshAll = useCallback(
    async (overrides?: {
      sessionOverride?: Session | null;
      profileOverride?: DbProfile | null;
      aalOverride?: { currentLevel: MfaAssuranceLevel; nextLevel: MfaAssuranceLevel };
    }) => {
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }
      if (refreshInFlightRef.current) {
        return refreshInFlightRef.current;
      }

      const task = (async () => {
        setSyncing(true);
        try {
          const activeSession = overrides?.sessionOverride ?? (await getSupabaseSession());
          setSession(activeSession);

          let loadedRole: AppRole | null = null;
          let loadedUserId: string | null = null;
          let mfaPending = false;
          if (activeSession?.user?.id) {
            if (overrides?.profileOverride && overrides?.aalOverride) {
              if (overrides.profileOverride.is_active === false) {
                await signOutSupabase();
                clearAuthState();
                return;
              }
              setProfile(overrides.profileOverride);
              setMfaCurrentLevel(overrides.aalOverride.currentLevel);
              setMfaNextLevel(overrides.aalOverride.nextLevel);
              loadedRole = overrides.profileOverride.role;
              loadedUserId = overrides.profileOverride.id;
              mfaPending =
                overrides.aalOverride.nextLevel === 'aal2' &&
                overrides.aalOverride.currentLevel !== 'aal2';
              void listTotpFactors()
                .then((list) => setMfaFactors(list.factors))
                .catch(() => undefined);
            } else {
              // Re-verify session token against Auth server instead of trusting cached storage blindly
              const serverUser = await getSupabaseUser();
              if (!serverUser) {
                await signOutSupabase();
                clearAuthState();
                return;
              }
              const [profRes, aal, factorList] = await Promise.all([
                profilesRepo.getById(serverUser.id),
                getMfaAssuranceLevel(),
                listTotpFactors(),
              ]);
              setMfaCurrentLevel(aal.currentLevel);
              setMfaNextLevel(aal.nextLevel);
              setMfaFactors(factorList.factors);
              if (profRes.error || !profRes.data || profRes.data.is_active === false) {
                // Fail-closed: terminate session if profile is missing, unreachable, or disabled
                await signOutSupabase();
                clearAuthState();
                return;
              }
              setProfile(profRes.data);
              loadedRole = profRes.data.role;
              loadedUserId = serverUser.id;
              mfaPending = aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2';
            }
          } else {
            setProfile(null);
            setMfaCurrentLevel(null);
            setMfaNextLevel(null);
            setMfaFactors([]);
          }

          const publicCatalogTables: SupabaseTableName[] = [
            'salon_settings',
            'social_links',
            'service_categories',
            'services',
            'professional_services',
            'product_categories',
            'products',
            'professional_details',
            'working_hours',
          ];

      // Least-privilege client loading: fail-closed when profile/role invalid or MFA pending
      const tablesToLoad: SupabaseTableName[] =
        !activeSession || !loadedRole || mfaPending
          ? publicCatalogTables
          : loadedRole === 'client'
          ? [
              ...publicCatalogTables,
              'profiles',
              'professional_services',
              'appointments',
              'appointment_services',
              'conversations',
              'notifications',
            ]
          : loadedRole === 'professional'
          ? [
              ...publicCatalogTables,
              'profiles',
              'professional_services',
              'blocked_times',
              'appointments',
              'appointment_services',
              'conversations',
              'commissions',
              'notifications',
            ]
          : loadedRole === 'admin' || loadedRole === 'manager'
          ? [
              'profiles',
              'professional_details',
              'service_categories',
              'services',
              'professional_services',
              'working_hours',
              'blocked_times',
              'appointments',
              'appointment_services',
              'conversations',
              'product_categories',
              'products',
              'inventory_movements',
              'payments',
              'commissions',
              'expenses',
              'notifications',
              'salon_settings',
              'social_links',
              'audit_logs',
            ]
          : publicCatalogTables;

          let loadedConversations: DbConversation[] = [];
          await Promise.all(
            tablesToLoad.map(async (t) => {
              if (t === 'conversations') {
                const convRes = await conversationsRepo.list();
                if (convRes.error) {
                  setTableErrors((prev) => ({ ...prev, conversations: convRes.error! }));
                  setVerifiedTables((prev) => prev.filter((item) => item !== 'conversations'));
                  return;
                }
                loadedConversations = convRes.data || [];
                setTableErrors((prev) => {
                  const next = { ...prev };
                  delete next.conversations;
                  return next;
                });
                setVerifiedTables((prev) => (prev.includes('conversations') ? prev : [...prev, 'conversations']));
                setData((prev) => ({ ...prev, conversations: loadedConversations }));
                return;
              }
              await loadSingleTable(t, { role: loadedRole, userId: loadedUserId, mfaPending });
            })
          );

          if (activeSession && loadedConversations.length > 0) {
            const allMsgs = await Promise.all(
              loadedConversations.slice(0, 10).map((c) => messagesRepo.listByConversation(c.id))
            );
            const firstErr = allMsgs.find((r) => r.error)?.error;
            if (firstErr) {
              setTableErrors((prev) => ({ ...prev, messages: firstErr }));
            } else {
              const flat = allMsgs.flatMap((r) => r.data || []);
              setData((prev) => ({ ...prev, messages: flat }));
              setVerifiedTables((prev) => (prev.includes('messages') ? prev : [...prev, 'messages']));
            }
          }
        } finally {
          setSyncing(false);
          setLoading(false);
        }
      })();

      refreshInFlightRef.current = task;
      try {
        await task;
      } finally {
        if (refreshInFlightRef.current === task) {
          refreshInFlightRef.current = null;
        }
      }
    },
    [clearAuthState, loadSingleTable]
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    let active = true;
    void getSupabaseSession().then((initialSession) => {
      if (!active) return;
      setSession(initialSession);
      void refreshAll({ sessionOverride: initialSession });
    });

    const unsub = onSupabaseAuthChange((event, nextSession) => {
      if (!active) return;
      const isExpired =
        Boolean(nextSession?.expires_at) && (nextSession?.expires_at ?? 0) * 1000 < Date.now();
      if (event === 'SIGNED_OUT' || !nextSession || isExpired) {
        clearAuthState();
        return;
      }
      setSession(nextSession);
      // Skip duplicate refresh on mount/token rotation or while signIn()/passkey handles auth directly
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED' || authFlowInProgressRef.current) {
        return;
      }
      // Defer outside GoTrueClient callback to avoid auth lock contention / deadlock
      window.setTimeout(() => {
        if (active && !authFlowInProgressRef.current) {
          void refreshAll();
        }
      }, 0);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [refreshAll, clearAuthState]);

  // Token expiration check for active Supabase sessions (inactivity lock is managed by InactivityProvider)
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => {
      const tokenExpired =
        Boolean(session.expires_at) && (session.expires_at ?? 0) * 1000 < Date.now();
      if (tokenExpired) {
        void signOutSupabase().then(clearAuthState);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [session, clearAuthState]);

  useEffect(() => {
    if (!isSupabaseConfigured || !session) return;
    const unsub = subscribeToSalonRealtime({
      onChange: (table: SupabaseTableName, payload: RealtimePayload) => {
        setLastRealtimeEvent({ table, eventType: payload.eventType, at: Date.now() });
        if (table === 'messages') {
          const nextConvId = String((payload.new as Record<string, unknown>)?.conversation_id || '');
          const oldConvId = String((payload.old as Record<string, unknown>)?.conversation_id || '');
          const convId = nextConvId || oldConvId;
          if (convId) {
            void messagesRepo.listByConversation(convId).then((res) => {
              if (!res.error && res.data) {
                setData((prev) => {
                  const others = prev.messages.filter((m) => m.conversation_id !== convId);
                  return { ...prev, messages: [...others, ...res.data!] };
                });
              }
            });
          } else {
            void loadSingleTable('messages', authCtxRef.current);
          }
        } else {
          void loadSingleTable(table, authCtxRef.current);
        }
      },
    });
    return unsub;
  }, [session, loadSingleTable]);

  const signIn = useCallback(
    async (
      email: string,
      password: string,
      captchaToken?: string,
      onPwnedWarning?: (warning: string) => void
    ) => {
      authFlowInProgressRef.current = true;
      try {
        const res = await signInSupabaseWithEmail(email, password, captchaToken, onPwnedWarning);
        if (res.error || !res.data?.user?.id) {
          return {
            ok: false,
            error: res.error || 'E-mail ou senha inválidos.',
            retryAfterSeconds: res.retryAfterSeconds,
          };
        }
        const activeSession = res.data;
        const [aal, profRes] = await withAuthTimeout(
          Promise.all([getMfaAssuranceLevel(), profilesRepo.getById(activeSession.user.id)]),
          12_000,
          'Tempo esgotado ao carregar seu perfil. Tente novamente.'
        );
        if (profRes.error || !profRes.data) {
          await signOutSupabase();
          clearAuthState();
          return {
            ok: false,
            error: 'Perfil não localizado no servidor.',
          };
        }
        if (profRes.data.is_active === false) {
          await signOutSupabase();
          clearAuthState();
          return {
            ok: false,
            error: 'Esta conta está desativada.',
          };
        }

        setSession(activeSession);
        setProfile(profRes.data);
        setMfaCurrentLevel(aal.currentLevel);
        setMfaNextLevel(aal.nextLevel);
        const requiresMfa = aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2';
        if (!requiresMfa) {
          // Hydrate tables in background without blocking the login button or redirect
          void refreshAll({
            sessionOverride: activeSession,
            profileOverride: profRes.data,
            aalOverride: aal,
          });
        }
        return {
          ok: true,
          error: null,
          requiresMfa,
          pwnedWarning: res.pwnedWarning ?? null,
          profile: profRes.data,
          userId: activeSession.user.id,
          email: activeSession.user.email ?? email.trim(),
          emailConfirmedAt: activeSession.user.email_confirmed_at ?? null,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Não foi possível concluir o login agora.',
        };
      } finally {
        authFlowInProgressRef.current = false;
      }
    },
    [clearAuthState, refreshAll]
  );

  const signInWithPasskey = useCallback(async () => {
    authFlowInProgressRef.current = true;
    try {
      const res = await withAuthTimeout(
        signInWithSupabasePasskey(),
        15_000,
        'Tempo esgotado ao entrar com Passkey. Tente novamente.'
      );
      if (res.error || !res.session?.user?.id) {
        return {
          ok: false,
          error: res.error || 'Não foi possível entrar com Passkey.',
        };
      }
      const activeSession = res.session;
      const [aal, profRes] = await withAuthTimeout(
        Promise.all([getMfaAssuranceLevel(), profilesRepo.getById(activeSession.user.id)]),
        12_000,
        'Tempo esgotado ao carregar seu perfil. Tente novamente.'
      );
      if (profRes.error || !profRes.data) {
        await signOutSupabase();
        clearAuthState();
        return { ok: false, error: 'Perfil não localizado no servidor.' };
      }
      if (profRes.data.is_active === false) {
        await signOutSupabase();
        clearAuthState();
        return { ok: false, error: 'Esta conta está desativada.' };
      }
      setSession(activeSession);
      setProfile(profRes.data);
      setMfaCurrentLevel(aal.currentLevel);
      setMfaNextLevel(aal.nextLevel);
      const requiresMfa = aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2';
      if (!requiresMfa) {
        void refreshAll({
          sessionOverride: activeSession,
          profileOverride: profRes.data,
          aalOverride: aal,
        });
      }
      return {
        ok: true,
        error: null,
        requiresMfa,
        profile: profRes.data,
        userId: activeSession.user.id,
        email: activeSession.user.email ?? null,
        emailConfirmedAt: activeSession.user.email_confirmed_at ?? null,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Não foi possível entrar com Passkey.',
      };
    } finally {
      authFlowInProgressRef.current = false;
    }
  }, [clearAuthState, refreshAll]);

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      captchaToken?: string,
      profileData?: SignUpProfileData
    ) => {
      const res = await signUpSupabaseWithEmail(email, password, captchaToken, profileData);
      if (res.error) {
        return { ok: false, error: res.error, retryAfterSeconds: res.retryAfterSeconds };
      }
      return { ok: true, error: null, hasSession: Boolean(res.data) };
    },
    []
  );

  const signOut = useCallback(async () => {
    await signOutSupabase();
    clearAuthState();
  }, [clearAuthState]);

  const signOutGlobal = useCallback(async () => {
    await signOutSupabaseGlobal();
    clearAuthState();
  }, [clearAuthState]);

  return (
    <SupabaseContext.Provider
      value={{
        configured: isSupabaseConfigured,
        session,
        profile,
        role: profile?.role ?? null,
        mfaCurrentLevel,
        mfaNextLevel,
        mfaFactors,
        loading,
        syncing,
        data,
        tableErrors,
        verifiedTables,
        lastRealtimeEvent,
        signIn,
        signInWithPasskey,
        signUp,
        signOut,
        signOutGlobal,
        refreshAll,
        refreshTable: loadSingleTable,
        refreshMfa,
      }}
    >
      {children}
    </SupabaseContext.Provider>
  );
};

export const useSupabase = (): SupabaseContextValue => {
  const ctx = useContext(SupabaseContext);
  if (!ctx) throw new Error('useSupabase must be used inside SupabaseProvider');
  return ctx;
};
