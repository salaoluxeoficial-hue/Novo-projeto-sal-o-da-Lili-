import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, AlertTriangle, KeyRound, Fingerprint } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useSupabase } from '../../context/SupabaseContext';
import { getMfaAssuranceLevel, listTotpFactors, verifyTotpMfaCode } from '../../lib/supabaseMfa';
import { getPasskeySupport, type PasskeySupportInfo } from '../../lib/supabasePasskey';
import { canAccessPanel } from '../../lib/security';
import { TurnstileWidget, isTurnstileEnabled } from '../../components/auth/TurnstileWidget';
import { Login3DBackdrop } from '../../components/auth/Login3DBackdrop';
import { BrandLogo } from '../../components/ui/LuxuryArtwork';
import { Field, GhostButton, GoldButton, inputClass } from '../../components/ui/Common';

export const ProLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { loginProSession, logoutPro, settings, pushToast } = useApp();
  const { configured, signIn, signInWithPasskey, signOut, refreshAll } = useSupabase();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    logoutPro();
    await signOut();
    setMfaFactorId(null);
    setMfaCode('');
    setAuthError(message);
  };

  const finalizeProEntry = async () => {
    const { getSupabaseUser } = await import('../../lib/supabaseAuth');
    const { profilesRepo, professionalAuthRepo } = await import('../../lib/supabaseService');
    const serverUser = await getSupabaseUser();
    if (!serverUser?.id) {
      await failClosed('Não foi possível validar sua sessão no servidor.');
      return;
    }

    const profRes = await profilesRepo.getById(serverUser.id);
    if (profRes.error || !profRes.data) {
      await failClosed('Perfil não localizado ou sem autorização para o Portal Profissional.');
      return;
    }
    let profile = profRes.data;

    if (profile.is_active === false) {
      await failClosed('Esta conta está desativada.');
      return;
    }

    if (profile.role === 'client' && serverUser.email_confirmed_at) {
      const claimRes = await professionalAuthRepo.claimIfAuthorized();
      if (claimRes.claimed) {
        const refreshed = await profilesRepo.getById(serverUser.id);
        if (!refreshed.error && refreshed.data) {
          profile = refreshed.data;
        }
      }
    }

    const freshRole = profile.role;
    if (!canAccessPanel(freshRole, 'professional')) {
      await failClosed('Esta conta não possui permissão para o Portal Profissional.');
      return;
    }

    const aal = await getMfaAssuranceLevel();
    if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      const list = await listTotpFactors();
      const verified = list.factors.find((f) => f.status === 'verified');
      if (verified) {
        setMfaFactorId(verified.id);
        return;
      }
      await failClosed('Verificação em duas etapas exigida, mas nenhum autenticador válido foi encontrado.');
      return;
    }

    await refreshAll();
    loginProSession({
      id: serverUser.id,
      name: profile.full_name || serverUser.email || 'Profissional',
      email: serverUser.email || email.trim(),
      phone: profile.phone || '',
      roleTitle: freshRole === 'admin' ? 'Administrador' : freshRole === 'manager' ? 'Gerência' : 'Profissional',
    });
    pushToast('Autenticado com segurança', 'Sessão profissional iniciada.', 'success');
    navigate('/profissional');
  };

  const handleRealLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    if (!configured) {
      setAuthError('Não foi possível entrar no momento. Tente novamente.');
      return;
    }
    if (isTurnstileEnabled && !captchaToken) {
      setAuthError('Confirme a verificação de segurança antes de continuar.');
      return;
    }
    setSubmitting(true);
    const res = await signIn(email, password, captchaToken || undefined);
    setCaptchaReset((n) => n + 1);
    if (!res.ok) {
      setSubmitting(false);
      setAuthError(res.error || 'Falha ao autenticar.');
      return;
    }
    if (res.pwnedWarning) {
      pushToast('Alerta de segurança da senha', res.pwnedWarning, 'warning');
    }
    if (res.requiresMfa) {
      const list = await listTotpFactors();
      const verified = list.factors.find((f) => f.status === 'verified');
      setSubmitting(false);
      if (verified) {
        setMfaFactorId(verified.id);
        return;
      }
      await failClosed('Verificação em duas etapas exigida, mas nenhum autenticador válido foi encontrado.');
      return;
    }
    await finalizeProEntry();
    setSubmitting(false);
  };

  const handlePasskeyLogin = async () => {
    setAuthError(null);
    setAuthInfo(null);
    if (!configured) {
      setAuthError('Não foi possível entrar no momento. Tente novamente.');
      return;
    }
    setSubmitting(true);
    const res = await signInWithPasskey();
    if (!res.ok) {
      setSubmitting(false);
      setAuthError(res.error || 'Não foi possível autenticar com Passkey.');
      return;
    }
    if (res.requiresMfa) {
      const list = await listTotpFactors();
      const verified = list.factors.find((f) => f.status === 'verified');
      setSubmitting(false);
      if (verified) {
        setMfaFactorId(verified.id);
        return;
      }
      await failClosed('Verificação em duas etapas exigida, mas nenhum autenticador válido foi encontrado.');
      return;
    }
    await finalizeProEntry();
    setSubmitting(false);
  };

  const handleResetPassword = async () => {
    setAuthError(null);
    setAuthInfo(null);
    if (isTurnstileEnabled && !captchaToken) {
      setAuthError('Confirme a verificação de segurança antes de solicitar a redefinição.');
      return;
    }
    const { requestPasswordResetEmail } = await import('../../lib/supabaseAuth');
    const res = await requestPasswordResetEmail(email, captchaToken || undefined);
    setCaptchaReset((n) => n + 1);
    if (!res.ok) {
      setAuthError(res.error || 'Informe um e-mail válido.');
      return;
    }
    setAuthInfo('Se este e-mail estiver cadastrado, enviaremos um link seguro de redefinição.');
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaFactorId) return;
    setAuthError(null);
    setSubmitting(true);
    const check = await verifyTotpMfaCode(mfaFactorId, mfaCode);
    if (!check.ok) {
      setSubmitting(false);
      setAuthError(check.error || 'Código de verificação inválido.');
      return;
    }
    setMfaFactorId(null);
    setMfaCode('');
    await finalizeProEntry();
    setSubmitting(false);
  };

  return (
    <Login3DBackdrop>
      <div className="backdrop-blur-xl bg-[#0B0D12]/74 border border-[#C9A449]/35 rounded-3xl p-6 sm:p-8 space-y-6 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.9)]">
          <BrandLogo
            size="lg"
            logoDataUrl={settings.logoDataUrl}
            name={settings.name}
            tagline="Portal do Profissional"
          />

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
            <form onSubmit={handleRealLogin} className="space-y-4">
              <Field label="E-mail profissional">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className={inputClass}
                />
              </Field>
              <Field label="Senha">
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  className={inputClass}
                />
              </Field>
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
                <Lock className="w-4 h-4" />
                {submitting ? 'Autenticando...' : 'Entrar'}
              </GoldButton>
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
              <p className="text-[10px] text-[#8E939C] text-center leading-relaxed pt-1">
                Contas profissionais são individuais e autorizadas exclusivamente pelo administrador.
              </p>
            </form>
          )}
      </div>
    </Login3DBackdrop>
  );
};
