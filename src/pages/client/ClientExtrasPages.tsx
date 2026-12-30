import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Copy,
  Bell,
  MapPin,
  Phone,
  Clock,
  Instagram,
  Share2,
  Award,
  ShoppingBag,
  Calendar,
  LogOut,
  Check,
  Send,
  AlertTriangle,
  Fingerprint,
  KeyRound,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useSupabase } from '../../context/SupabaseContext';
import { getMfaAssuranceLevel, listTotpFactors, verifyTotpMfaCode } from '../../lib/supabaseMfa';
import { getPasskeySupport, type PasskeySupportInfo } from '../../lib/supabasePasskey';
import { getSupabaseUser, requestPasswordResetEmail, withAuthTimeout } from '../../lib/supabaseAuth';
import { profilesRepo, professionalAuthRepo } from '../../lib/supabaseService';
import type { DbProfile } from '../../lib/supabaseSchema';
import { canAccessPanel, getAuthorizedHomeRoute, saveLgpdConsent, toSafeUserError } from '../../lib/security';
import { TurnstileWidget, isTurnstileEnabled } from '../../components/auth/TurnstileWidget';
import { PasskeySection } from '../../components/auth/AccountSecurityCard';
import { Login3DBackdrop } from '../../components/auth/Login3DBackdrop';
import { formatBRL, formatDateBR } from '../../data/seedData';
import { BrandLogo, PortraitAvatar } from '../../components/ui/LuxuryArtwork';
import { EmptyState, Field, GhostButton, GoldButton, SectionHeader, StatusText, inputClass } from '../../components/ui/Common';

export const PromotionsPage: React.FC = () => {
  const { coupons, pushToast } = useApp();
  const navigate = useNavigate();
  const active = coupons.filter((c) => c.active);

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    pushToast('Código copiado', `${code} pronto para usar no agendamento ou carrinho.`, 'success');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Promoções & Cupons"
        subtitle="Aproveite condições exclusivas para clientes do Beleza & Estilo"
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {active.map((c) => (
          <div key={c.id} className="surface-3d rounded-3xl p-5 sm:p-6 min-w-0 w-full h-full flex flex-col justify-between gap-5">
            <div className="space-y-2 min-w-0">
              <p className="text-xs font-mono font-semibold text-[#E2C675] break-words">
                {c.discountType === 'percent' ? `${c.value}% OFF` : `${formatBRL(c.value)} OFF`} · Mín. {formatBRL(c.minPurchase)}
              </p>
              <h3 className="text-xl font-serif text-[#FAF8F5] break-words">{c.title}</h3>
              <p className="text-xs text-[#A7ABB2] leading-relaxed break-words">{c.description}</p>
              <p className="text-[11px] text-[#7D828C]">Válido até {formatDateBR(c.validUntil)}</p>
            </div>
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#0B0E12] border border-dashed border-[#C9A449]/60">
                <span className="font-mono font-semibold text-sm tracking-widest text-[#E2C675] break-all">{c.code}</span>
                <button
                  onClick={() => copyCode(c.code)}
                  className="text-xs text-[#FAF8F5] hover:text-[#E2C675] inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" /> Copiar
                </button>
              </div>
              <GoldButton fullWidth size="sm" onClick={() => navigate('/agendamento')}>
                Usar no agendamento
              </GoldButton>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ClientProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { currentClient, orders, updateClient, logoutClient } = useApp();
  const { session, signOut } = useSupabase();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(currentClient?.name || '');
  const [phone, setPhone] = useState(currentClient?.phone || '');
  const [preferences, setPreferences] = useState(currentClient?.preferences || '');

  if (!currentClient) {
    return (
      <EmptyState
        title="Acesse sua conta"
        description="Entre ou cadastre-se para acompanhar seus pontos de fidelidade, pedidos e agendamentos."
        icon={Award}
        action={<GoldButton onClick={() => navigate('/entrar')}>Entrar ou cadastrar</GoldButton>}
      />
    );
  }

  const myOrders = orders.filter((o) => o.clientId === currentClient.id);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="surface-3d rounded-3xl p-6 flex flex-col sm:flex-row items-center sm:items-start gap-5">
        <PortraitAvatar name={currentClient.name} imageUrl={currentClient.imageUrl} size="xl" />
        <div className="flex-1 text-center sm:text-left space-y-1.5 min-w-0">
          <h2 className="text-2xl font-serif text-[#FAF8F5]">{currentClient.name}</h2>
          <p className="text-xs text-[#A7ABB2]">
            {currentClient.email} · Cliente desde {currentClient.since}
          </p>
          <div className="flex flex-wrap justify-center sm:justify-start gap-4 pt-2 text-xs font-mono tabular-nums">
            <span className="text-[#E2C675] font-semibold">{currentClient.loyaltyPoints} pts fidelidade</span>
            <span className="text-[#FAF8F5]">{currentClient.visits} visitas</span>
            <span className="text-[#FAF8F5]">{formatBRL(currentClient.totalSpent)} acumulado</span>
          </div>
        </div>
        <div className="flex flex-wrap justify-center sm:justify-end gap-2 shrink-0">
          <GhostButton size="sm" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Cancelar' : 'Editar dados'}
          </GhostButton>
          <GhostButton
            size="sm"
            variant="danger"
            onClick={() => {
              logoutClient();
              void signOut().finally(() => navigate('/inicio', { replace: true }));
            }}
          >
            <LogOut className="w-4 h-4 shrink-0" /> Sair
          </GhostButton>
        </div>
      </div>

      {editing && (
        <div className="surface-3d rounded-3xl p-5 space-y-4">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Atualizar meus dados</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Nome completo">
              <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Telefone">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <Field label="Preferências de atendimento">
            <textarea rows={2} value={preferences} onChange={(e) => setPreferences(e.target.value)} className={inputClass} />
          </Field>
          <GoldButton
            onClick={() => {
              updateClient(currentClient.id, { name, phone, preferences });
              setEditing(false);
            }}
          >
            Salvar alterações
          </GoldButton>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          onClick={() => navigate('/meus-horarios')}
          className="surface-3d-subtle rounded-2xl p-4 flex items-center gap-3 hover:border-[#C9A449]/60 cursor-pointer"
        >
          <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </span>
          <div className="text-left">
            <p className="text-sm font-semibold text-[#FAF8F5]">Meus agendamentos</p>
            <p className="text-xs text-[#A7ABB2]">Próximos e histórico</p>
          </div>
        </button>
        <button
          onClick={() => navigate('/notificacoes')}
          className="surface-3d-subtle rounded-2xl p-4 flex items-center gap-3 hover:border-[#C9A449]/60 cursor-pointer"
        >
          <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </span>
          <div className="text-left">
            <p className="text-sm font-semibold text-[#FAF8F5]">Notificações</p>
            <p className="text-xs text-[#A7ABB2]">Avisos e promoções</p>
          </div>
        </button>
        <button
          onClick={() => navigate('/produtos')}
          className="surface-3d-subtle rounded-2xl p-4 flex items-center gap-3 hover:border-[#C9A449]/60 cursor-pointer"
        >
          <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </span>
          <div className="text-left">
            <p className="text-sm font-semibold text-[#FAF8F5]">Meus pedidos</p>
            <p className="text-xs text-[#A7ABB2]">{myOrders.length} pedido(s)</p>
          </div>
        </button>
      </div>

      {session && <PasskeySection />}

      <section className="space-y-3">
        <h3 className="text-xl font-serif text-[#FAF8F5]">Histórico de pedidos</h3>
        {myOrders.length === 0 ? (
          <p className="text-sm text-[#A7ABB2]">Nenhum pedido registrado até o momento.</p>
        ) : (
          myOrders.map((ord) => (
            <div key={ord.id} className="surface-3d-subtle rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-[#E2C675]">
                  {ord.id} · {formatDateBR(ord.date)} · <StatusText status={ord.status} />
                </p>
                <p className="text-sm text-[#FAF8F5] mt-1">
                  {ord.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                </p>
              </div>
              <span className="text-base font-mono font-semibold text-[#E2C675] tabular-nums">
                {formatBRL(ord.total)}
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
};

export const AuthClientPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    loginClientSession,
    loginProSession,
    loginAdminSession,
    logoutClient,
    settings,
    pushToast,
  } = useApp();
  const { configured, signIn, signInWithPasskey, signUp, signOut, refreshAll } = useSupabase();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [lgpdAccepted, setLgpdAccepted] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [passkeySupport, setPasskeySupport] = useState<PasskeySupportInfo | null>(null);

  useEffect(() => {
    void getPasskeySupport().then(setPasskeySupport);
  }, []);

  const failClosed = async (message: string) => {
    logoutClient();
    await signOut();
    setMfaFactorId(null);
    setMfaCode('');
    setAuthError(message);
  };

  const finalizeClientEntry = async (options?: {
    fallbackName?: string;
    fallbackPhone?: string;
    verifiedProfile?: DbProfile | null;
    verifiedEmail?: string | null;
    emailConfirmedAt?: string | null;
    mfaAlreadySatisfied?: boolean;
  }) => {
    const fallbackName = options?.fallbackName;
    const fallbackPhone = options?.fallbackPhone;

    let profile = options?.verifiedProfile ?? null;
    let userId = profile?.id ?? '';
    let userEmail = options?.verifiedEmail ?? email.trim();
    let emailConfirmedAt = options?.emailConfirmedAt ?? null;

    if (!profile) {
      const serverUser = await getSupabaseUser();
      if (!serverUser?.id) {
        await failClosed('Não foi possível validar sua sessão no servidor.');
        return;
      }
      userId = serverUser.id;
      userEmail = serverUser.email || userEmail;
      emailConfirmedAt = serverUser.email_confirmed_at ?? null;

      const profRes = await withAuthTimeout(
        profilesRepo.getById(serverUser.id),
        10_000,
        'Tempo esgotado ao carregar seu perfil.'
      );
      if (profRes.error || !profRes.data) {
        await failClosed('Perfil não localizado no servidor.');
        return;
      }
      profile = profRes.data;
    }

    if (profile.is_active === false) {
      await failClosed('Esta conta está desativada.');
      return;
    }

    // Backfill name/phone on fresh self-signup if the DB trigger didn't receive them
    if (
      (fallbackName && !profile.full_name?.trim()) ||
      (fallbackPhone && !profile.phone?.trim())
    ) {
      const patchRes = await withAuthTimeout(
        profilesRepo.updateSelf(userId, {
          ...(fallbackName && !profile.full_name?.trim() ? { full_name: fallbackName } : {}),
          ...(fallbackPhone && !profile.phone?.trim() ? { phone: fallbackPhone } : {}),
        }),
        8_000
      ).catch(() => ({ data: null, error: null }));
      if (!patchRes.error && patchRes.data) {
        profile = patchRes.data;
      }
    }

    // Only attempt professional claim for confirmed client accounts (never ADM/manager)
    if (profile.role === 'client' && emailConfirmedAt) {
      const claimRes = await withAuthTimeout(
        professionalAuthRepo.claimIfAuthorized(),
        2_500
      ).catch(() => ({ claimed: false }));
      if (claimRes.claimed) {
        const refreshed = await withAuthTimeout(profilesRepo.getById(userId), 8_000);
        if (!refreshed.error && refreshed.data) {
          profile = refreshed.data;
        }
      }
    }

    const freshRole = profile.role;
    if (!canAccessPanel(freshRole, 'client')) {
      await failClosed('Esta conta não possui acesso ao sistema.');
      return;
    }

    if (!options?.mfaAlreadySatisfied) {
      const aal = await withAuthTimeout(getMfaAssuranceLevel(), 8_000);
      if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        const list = await withAuthTimeout(listTotpFactors(), 8_000);
        const verified = list.factors.find((f) => f.status === 'verified');
        if (verified) {
          setMfaFactorId(verified.id);
          return;
        }
        await failClosed('Verificação em duas etapas exigida, mas nenhum autenticador válido foi encontrado.');
        return;
      }
    }

    // Hydrate tables asynchronously so the user is redirected without blocking on 14-20 queries
    void refreshAll();
    const targetRoute = getAuthorizedHomeRoute(freshRole);
    if (targetRoute === '/admin') {
      loginAdminSession({
        id: userId,
        name: profile.full_name || userEmail || 'Administrador',
        email: userEmail || email.trim(),
        adminRole: freshRole === 'admin' ? 'Proprietário' : 'Gerente',
      });
      pushToast('Sessão iniciada', 'Redirecionando ao Painel Administrativo.', 'success');
      navigate('/admin', { replace: true });
      return;
    }
    if (targetRoute === '/profissional') {
      loginProSession({
        id: userId,
        name: profile.full_name || userEmail || 'Profissional',
        email: userEmail || email.trim(),
        phone: profile.phone || '',
        roleTitle: 'Profissional',
      });
      pushToast('Sessão iniciada', 'Redirecionando ao Portal Profissional.', 'success');
      navigate('/profissional', { replace: true });
      return;
    }

    loginClientSession({
      id: userId,
      name: profile.full_name || fallbackName || userEmail || 'Cliente',
      email: userEmail || email.trim(),
      phone: profile.phone || fallbackPhone || phone.trim(),
    });
    pushToast('Sessão iniciada', 'Acesso realizado com sucesso.', 'success');
    navigate('/perfil', { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setAuthError(null);
    setAuthInfo(null);

    if (!configured) {
      setAuthError('Não foi possível entrar no momento. Tente novamente.');
      return;
    }

    if (mode === 'register' && password !== confirmPassword) {
      setAuthError('As senhas digitadas não coincidem.');
      return;
    }

    if (mode === 'register' && !lgpdAccepted) {
      setAuthError('Confirme o consentimento de privacidade (LGPD) para criar sua conta.');
      return;
    }

    if (isTurnstileEnabled && !captchaToken) {
      setAuthError('Confirme a verificação de segurança antes de continuar.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await signIn(
          email,
          password,
          captchaToken || undefined,
          (warning) => pushToast('Alerta de segurança da senha', warning, 'warning')
        );
        setCaptchaReset((n) => n + 1);
        if (!res.ok) {
          setAuthError(res.error || 'E-mail ou senha inválidos.');
          return;
        }
        if (res.requiresMfa) {
          const list = await withAuthTimeout(listTotpFactors(), 8_000);
          const verified = list.factors.find((f) => f.status === 'verified');
          if (verified) {
            setMfaFactorId(verified.id);
            return;
          }
          await failClosed('Verificação em duas etapas exigida, mas nenhum autenticador válido foi encontrado.');
          return;
        }
        await finalizeClientEntry({
          verifiedProfile: res.profile ?? null,
          verifiedEmail: res.email ?? email.trim(),
          emailConfirmedAt: res.emailConfirmedAt ?? null,
          mfaAlreadySatisfied: true,
        });
      } else {
        const cleanName = name.trim();
        const cleanPhone = phone.trim();
        const res = await withAuthTimeout(
          signUp(email, password, captchaToken || undefined, {
            fullName: cleanName,
            phone: cleanPhone,
          }),
          15_000,
          'Tempo esgotado ao criar sua conta. Tente novamente.'
        );
        setCaptchaReset((n) => n + 1);
        if (!res.ok) {
          setAuthError(res.error || 'Não foi possível criar a conta.');
          return;
        }
        saveLgpdConsent(true, false);
        if (res.hasSession) {
          await finalizeClientEntry({ fallbackName: cleanName, fallbackPhone: cleanPhone });
          return;
        }
        setPassword('');
        setConfirmPassword('');
        setAuthInfo('Cadastro enviado! Confirme seu e-mail na caixa de entrada antes de fazer login.');
        pushToast('Cadastro realizado', 'Confirme seu e-mail para entrar.', 'success');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : toSafeUserError(undefined, 0)
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasskeyLogin = async () => {
    if (submitting) return;
    setAuthError(null);
    setAuthInfo(null);
    if (!configured) {
      setAuthError('Não foi possível entrar no momento. Tente novamente.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await signInWithPasskey();
      if (!res.ok) {
        setAuthError(res.error || 'Não foi possível entrar com Passkey.');
        return;
      }
      if (res.requiresMfa) {
        const list = await withAuthTimeout(listTotpFactors(), 8_000);
        const verified = list.factors.find((f) => f.status === 'verified');
        if (verified) {
          setMfaFactorId(verified.id);
          return;
        }
        await failClosed('Verificação em duas etapas exigida, mas nenhum autenticador válido foi encontrado.');
        return;
      }
      await finalizeClientEntry({
        verifiedProfile: res.profile ?? null,
        verifiedEmail: res.email ?? null,
        emailConfirmedAt: res.emailConfirmedAt ?? null,
        mfaAlreadySatisfied: true,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : toSafeUserError(undefined, 0));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaFactorId || submitting) return;
    setAuthError(null);
    setSubmitting(true);
    try {
      const check = await withAuthTimeout(
        verifyTotpMfaCode(mfaFactorId, mfaCode),
        12_000,
        'Tempo esgotado ao validar o código de verificação.'
      );
      if (!check.ok) {
        setAuthError(check.error || 'Código de verificação inválido.');
        return;
      }
      setMfaFactorId(null);
      setMfaCode('');
      await finalizeClientEntry({ mfaAlreadySatisfied: true });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : toSafeUserError(undefined, 0));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    setAuthError(null);
    setAuthInfo(null);
    if (isTurnstileEnabled && !captchaToken) {
      setAuthError('Confirme a verificação de segurança antes de solicitar a redefinição.');
      return;
    }
    const res = await requestPasswordResetEmail(email, captchaToken || undefined);
    setCaptchaReset((n) => n + 1);
    if (!res.ok) {
      setAuthError(res.error || 'Informe um e-mail válido.');
      return;
    }
    setAuthInfo('Se este e-mail estiver cadastrado, enviaremos um link seguro de redefinição.');
  };

  return (
    <Login3DBackdrop>
      <div className="backdrop-blur-xl bg-[#0B0D12]/74 border border-[#C9A449]/35 rounded-3xl p-6 sm:p-8 space-y-6 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.9)]">
        <BrandLogo size="lg" logoDataUrl={settings.logoDataUrl} name={settings.name} tagline="Área do Cliente" />
        {mfaFactorId ? (
          <form onSubmit={handleVerifyMfa} className="space-y-4">
            <p className="text-xs text-[#C8CBD1] leading-relaxed">
              Confirme a verificação em duas etapas digitando o código de 6 dígitos do seu aplicativo autenticador.
            </p>
            <Field label="Código MFA (6 dígitos)">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className={inputClass}
              />
            </Field>
            {authError && (
              <div className="rounded-xl bg-red-950/35 border border-red-500/40 p-3 text-xs text-red-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}
            <GoldButton fullWidth size="lg" type="submit" disabled={submitting}>
              <KeyRound className="w-4 h-4" />
              {submitting ? 'Verificando...' : 'Confirmar código'}
            </GoldButton>
            <GhostButton
              type="button"
              size="sm"
              className="w-full"
              onClick={() => {
                setMfaFactorId(null);
                setMfaCode('');
                void signOut();
              }}
            >
              Cancelar
            </GhostButton>
          </form>
        ) : (
        <>
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10">
          <button
            type="button"
            onClick={() => { setMode('login'); setAuthError(null); setAuthInfo(null); }}
            className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${mode === 'login' ? 'gold-btn-3d' : 'text-[#A7ABB2]'}`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setAuthError(null); setAuthInfo(null); }}
            className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${mode === 'register' ? 'gold-btn-3d' : 'text-[#A7ABB2]'}`}
          >
            Cadastrar
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <Field label="Nome completo">
                <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Seu nome" />
              </Field>
              <Field label="Telefone / WhatsApp">
                <input required value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} placeholder="(11) 99999-9999" />
              </Field>
            </>
          )}
          <Field label="E-mail">
            <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" className={inputClass} />
          </Field>
          <Field label="Senha">
            <input
              required
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Mín. 8 caracteres (maiúsc., minúsc., número)' : 'Digite sua senha'}
              className={inputClass}
            />
          </Field>
          {mode === 'register' && (
            <>
              <Field label="Confirmar senha">
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita sua senha"
                  className={inputClass}
                />
              </Field>
              <p className="text-[11px] text-[#A7ABB2] leading-relaxed">
                O cadastro público cria apenas uma conta individual de <strong className="text-[#E2C675]">Cliente</strong>. Contas de Profissional e ADM são liberadas exclusivamente pela administração.
              </p>
              <label className="flex items-start gap-2.5 text-[11px] text-[#C8CBD1] cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={lgpdAccepted}
                  onChange={(e) => setLgpdAccepted(e.target.checked)}
                  className="mt-0.5 accent-[#C9A449]"
                />
                <span>
                  Concordo com o tratamento dos meus dados pessoais para agendamentos e atendimento, conforme a LGPD (Lei nº 13.709/2018).
                </span>
              </label>
            </>
          )}
          <TurnstileWidget
            onTokenChange={setCaptchaToken}
            onError={setAuthError}
            resetTrigger={captchaReset}
          />
          {authError && (
            <div className="rounded-xl bg-red-950/35 border border-red-500/40 p-3 text-xs text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}
          {authInfo && (
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/40 p-3 text-xs text-emerald-200">
              {authInfo}
            </div>
          )}
          <GoldButton fullWidth size="lg" type="submit" disabled={submitting}>
            {submitting ? 'Processando...' : mode === 'login' ? 'Entrar' : 'Criar conta'}
          </GoldButton>
          {mode === 'login' && (
            <>
              <GhostButton
                type="button"
                size="sm"
                className="w-full"
                disabled={submitting || passkeySupport?.supported === false}
                onClick={() => void handlePasskeyLogin()}
              >
                <Fingerprint className="w-4 h-4" />
                Entrar com Passkey / Biometria
              </GhostButton>
              <button
                type="button"
                onClick={() => void handleResetPassword()}
                className="w-full text-[11px] text-[#E2C675] hover:underline cursor-pointer"
              >
                Esqueci minha senha
              </button>
            </>
          )}
        </form>
        </>
        )}
      </div>
    </Login3DBackdrop>
  );
};

export const NotificationsPage: React.FC = () => {
  const { notifications, markNotificationRead, markAllNotificationsRead } = useApp();
  const list = notifications.filter((n) => n.audience === 'client' || n.audience === 'all');

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <SectionHeader
        title="Notificações"
        subtitle="Lembretes de agendamentos, cupons e novidades do salão"
        action={
          <GhostButton size="sm" onClick={() => markAllNotificationsRead('client')}>
            <Check className="w-4 h-4" /> Marcar todas como lidas
          </GhostButton>
        }
      />
      <div className="space-y-3">
        {list.map((n) => (
          <button
            key={n.id}
            onClick={() => markNotificationRead(n.id)}
            className={`w-full text-left rounded-2xl p-4 flex items-start gap-3.5 transition-all cursor-pointer ${
              n.read ? 'surface-3d-subtle opacity-75' : 'surface-3d border-[#C9A449]/50'
            }`}
          >
            <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#FAF8F5]">{n.title}</p>
                <span className="text-[11px] text-[#8E939C] shrink-0">{n.date}</span>
              </div>
              <p className="text-xs text-[#A7ABB2] mt-1 leading-relaxed">{n.message}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { settings, pushToast } = useApp();
  const [msg, setMsg] = useState({ name: '', phone: '', text: '' });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <SectionHeader title="Contato & Localização" subtitle="Visite nosso espaço ou fale com nossa equipe" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-3d rounded-3xl p-6 space-y-5">
          <div className="space-y-3.5 text-sm">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </span>
              <div>
                <p className="font-semibold text-[#FAF8F5]">Endereço</p>
                <p className="text-xs text-[#A7ABB2] mt-0.5">
                  {settings.address} · {settings.neighborhood} · {settings.cityState}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </span>
              <div>
                <p className="font-semibold text-[#FAF8F5]">Telefone & WhatsApp</p>
                <p className="text-xs text-[#A7ABB2] mt-0.5">
                  {settings.phone} · WhatsApp {settings.whatsapp}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </span>
              <div>
                <p className="font-semibold text-[#FAF8F5]">Horário de funcionamento</p>
                <p className="text-xs text-[#A7ABB2] mt-0.5">
                  Seg a Sex: {settings.hoursWeek} · Sáb: {settings.hoursSaturday} · Dom: {settings.hoursSunday}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#FAF8F5]/10">
            <p className="text-xs font-medium text-[#C8CBD1] mb-3">Redes sociais</p>
            <div className="flex flex-wrap gap-2.5 text-xs">
              <button
                onClick={() => pushToast('Instagram', settings.instagram, 'gold')}
                className="px-3.5 py-2 rounded-xl bg-[#0B0E12] border border-[#C9A449]/30 text-[#FAF8F5] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Instagram className="w-4 h-4 text-[#C9A449]" /> {settings.instagram}
              </button>
              <button
                onClick={() => pushToast('Facebook', settings.facebook, 'gold')}
                className="px-3.5 py-2 rounded-xl bg-[#0B0E12] border border-[#C9A449]/30 text-[#FAF8F5] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#C9A449]" /> Facebook
              </button>
              <button
                onClick={() => pushToast('TikTok', settings.tiktok, 'gold')}
                className="px-3.5 py-2 rounded-xl bg-[#0B0E12] border border-[#C9A449]/30 text-[#FAF8F5] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#C9A449]" /> {settings.tiktok}
              </button>
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            pushToast('Mensagem enviada', 'Nossa recepção retornará em breve.', 'success');
            setMsg({ name: '', phone: '', text: '' });
          }}
          className="surface-3d rounded-3xl p-6 space-y-4"
        >
          <h3 className="text-lg font-serif text-[#FAF8F5]">Envie uma mensagem</h3>
          <Field label="Seu nome">
            <input required value={msg.name} onChange={(e) => setMsg({ ...msg, name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Telefone / WhatsApp">
            <input required value={msg.phone} onChange={(e) => setMsg({ ...msg, phone: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Como podemos ajudar?">
            <textarea required rows={4} value={msg.text} onChange={(e) => setMsg({ ...msg, text: e.target.value })} className={inputClass} />
          </Field>
          <GoldButton fullWidth type="submit">
            <Send className="w-4 h-4" /> Enviar mensagem
          </GoldButton>
        </form>
      </div>
    </div>
  );
};
