import React, { useCallback, useEffect, useState } from 'react';
import { Fingerprint, KeyRound, ShieldCheck, Trash2 } from 'lucide-react';
import { useSupabase } from '../../context/SupabaseContext';
import { useApp } from '../../context/AppContext';
import {
  enrollTotpMfa,
  unenrollTotpMfa,
  verifyTotpMfaCode,
  type MfaEnrollmentResult,
} from '../../lib/supabaseMfa';
import {
  deleteSupabasePasskey,
  getPasskeySupport,
  listSupabasePasskeys,
  registerSupabasePasskey,
  type PasskeySummary,
  type PasskeySupportInfo,
} from '../../lib/supabasePasskey';
import { Field, GhostButton, GoldButton, inputClass } from '../ui/Common';

export const TotpMfaSection: React.FC<{ friendlyName?: string }> = ({
  friendlyName = 'Salão da Lili — Autenticador',
}) => {
  const { session, mfaCurrentLevel, mfaFactors, refreshMfa } = useSupabase();
  const { pushToast } = useApp();
  const [enrollData, setEnrollData] = useState<MfaEnrollmentResult | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  if (!session) return null;

  const handleStartMfa = async () => {
    setMfaBusy(true);
    const res = await enrollTotpMfa(friendlyName);
    setMfaBusy(false);
    if (res.error || !res.data) {
      pushToast('MFA não ativado', res.error || 'Tente novamente.', 'danger');
      return;
    }
    setEnrollData(res.data);
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollData) return;
    setMfaBusy(true);
    const res = await verifyTotpMfaCode(enrollData.factorId, verifyCode);
    setMfaBusy(false);
    if (!res.ok) {
      pushToast('Código inválido', res.error || 'Verifique o aplicativo autenticador.', 'danger');
      return;
    }
    setEnrollData(null);
    setVerifyCode('');
    await refreshMfa();
    pushToast('MFA ativado', 'Verificação em duas etapas configurada com sucesso.', 'success');
  };

  const handleRemoveMfa = async (factorId: string) => {
    setMfaBusy(true);
    const res = await unenrollTotpMfa(factorId);
    setMfaBusy(false);
    if (!res.ok) {
      pushToast('Erro ao remover MFA', res.error || 'Tente novamente.', 'danger');
      return;
    }
    await refreshMfa();
    pushToast('MFA removido', 'Fator de autenticação desativado.', 'gold');
  };

  return (
    <div className="rounded-2xl bg-[#0B0E12] border border-[#C9A449]/25 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-serif text-[#E2C675] flex items-center gap-2">
          <KeyRound className="w-4 h-4 shrink-0" /> Verificação em duas etapas
        </h4>
        <span className="text-[11px] font-mono text-[#A7ABB2]">
          {mfaCurrentLevel === 'aal2' ? 'Ativo' : 'Padrão'}
        </span>
      </div>

      {mfaFactors.length > 0 && (
        <div className="space-y-2">
          {mfaFactors.map((f) => (
            <div
              key={f.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#13161C] px-3 py-2 text-xs"
            >
              <span className="text-[#FAF8F5]">
                {f.friendlyName}{' '}
                <span className={f.status === 'verified' ? 'text-emerald-400' : 'text-amber-300'}>
                  ({f.status === 'verified' ? 'Ativo' : 'Pendente'})
                </span>
              </span>
              <GhostButton
                size="sm"
                variant="danger"
                type="button"
                disabled={mfaBusy}
                onClick={() => void handleRemoveMfa(f.id)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Remover
              </GhostButton>
            </div>
          ))}
        </div>
      )}

      {enrollData ? (
        <form onSubmit={handleConfirmMfa} className="space-y-3 pt-2 border-t border-[#FAF8F5]/10">
          <p className="text-xs text-[#C8CBD1] leading-relaxed">
            Adicione a chave abaixo no seu aplicativo autenticador (Google Authenticator, Authy ou 1Password) e digite o código de 6 dígitos gerado.
          </p>
          <div className="rounded-xl bg-[#13161C] border border-[#C9A449]/30 p-3 space-y-1">
            <p className="text-[11px] text-[#A7ABB2]">Chave secreta manual (TOTP):</p>
            <p className="font-mono text-xs text-[#E2C675] break-all select-all">{enrollData.secret}</p>
          </div>
          <Field label="Código de 6 dígitos">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className={inputClass}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <GoldButton type="submit" size="sm" disabled={mfaBusy}>
              {mfaBusy ? 'Validando...' : 'Ativar MFA'}
            </GoldButton>
            <GhostButton type="button" size="sm" onClick={() => setEnrollData(null)}>
              Cancelar
            </GhostButton>
          </div>
        </form>
      ) : (
        <GoldButton type="button" size="sm" disabled={mfaBusy} onClick={() => void handleStartMfa()}>
          <KeyRound className="w-4 h-4" /> Config. autenticador (2FA)
        </GoldButton>
      )}
    </div>
  );
};

export const PasskeySection: React.FC = () => {
  const { session } = useSupabase();
  const { pushToast } = useApp();
  const [support, setSupport] = useState<PasskeySupportInfo | null>(null);
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadPasskeys = useCallback(async () => {
    if (!session) return;
    setLoadError(null);
    const res = await listSupabasePasskeys();
    if (res.error) {
      setLoadError(res.error);
      return;
    }
    setPasskeys(res.passkeys);
  }, [session]);

  useEffect(() => {
    void getPasskeySupport().then(setSupport);
  }, []);

  useEffect(() => {
    if (!session) return;
    void loadPasskeys();
  }, [session, loadPasskeys]);

  if (!session) return null;

  const handleRegister = async () => {
    setBusy(true);
    const res = await registerSupabasePasskey();
    setBusy(false);
    if (!res.ok) {
      pushToast('Passkey não cadastrada', res.error || 'Use e-mail e senha normalmente.', 'warning');
      return;
    }
    await loadPasskeys();
    pushToast('Passkey cadastrada', 'Agora você também pode entrar usando biometria ou PIN.', 'success');
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    const res = await deleteSupabasePasskey(id);
    setBusy(false);
    if (!res.ok) {
      pushToast('Erro ao remover Passkey', res.error || 'Tente novamente.', 'danger');
      return;
    }
    await loadPasskeys();
    pushToast('Passkey removida', 'O login por senha continua funcionando normalmente.', 'gold');
  };

  return (
    <div className="rounded-2xl bg-[#0B0E12] border border-[#C9A449]/25 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-serif text-[#E2C675] flex items-center gap-2">
          <Fingerprint className="w-4 h-4 shrink-0" /> Biometria / Passkey (opcional)
        </h4>
        <span className="text-[11px] text-[#A7ABB2]">Alternativa à senha</span>
      </div>

      <p className="text-xs text-[#A7ABB2] leading-relaxed">
        Cadastre a biometria ou PIN deste dispositivo como alternativa opcional à senha.
      </p>

      {loadError && (
        <p className="text-[11px] text-amber-300 leading-snug">{loadError}</p>
      )}

      {passkeys.length > 0 && (
        <div className="space-y-2">
          {passkeys.map((pk) => (
            <div
              key={pk.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#13161C] px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="text-[#FAF8F5] truncate">{pk.friendlyName}</p>
                <p className="text-[10px] text-[#8E939C]">
                  Cadastrada em {new Date(pk.createdAt).toLocaleDateString('pt-BR')}
                </p>
              </div>
              <GhostButton
                size="sm"
                variant="danger"
                type="button"
                disabled={busy}
                onClick={() => void handleDelete(pk.id)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Remover
              </GhostButton>
            </div>
          ))}
        </div>
      )}

      <GoldButton
        type="button"
        size="sm"
        disabled={busy || support?.supported === false}
        onClick={() => void handleRegister()}
      >
        <Fingerprint className="w-4 h-4" />
        {busy ? 'Aguardando dispositivo...' : 'Cadastrar Passkey neste dispositivo'}
      </GoldButton>
    </div>
  );
};

export const AccountSecurityCard: React.FC<{ friendlyName?: string }> = ({ friendlyName }) => {
  const { session, configured } = useSupabase();

  return (
    <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="space-y-1">
        <h3 className="text-lg font-serif text-[#FAF8F5] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#C9A449] shrink-0" />
          Segurança da Conta
        </h3>
        <p className="text-xs text-[#A7ABB2]">
          {!configured || !session
            ? 'Entre com sua conta para gerenciar as opções de segurança.'
            : 'Configure a verificação em duas etapas e o acesso por biometria.'}
        </p>
      </div>
      {session && (
        <div className="space-y-3">
          <TotpMfaSection friendlyName={friendlyName} />
          <PasskeySection />
        </div>
      )}
    </div>
  );
};
