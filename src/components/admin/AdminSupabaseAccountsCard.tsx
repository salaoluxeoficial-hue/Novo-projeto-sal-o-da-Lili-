import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Shield, UserPlus, Ban, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useSupabase } from '../../context/SupabaseContext';
import { useApp } from '../../context/AppContext';
import { professionalAuthRepo } from '../../lib/supabaseService';
import type { AppRole, DbProfessionalAuthorization, DbProfile } from '../../lib/supabaseSchema';
import { Field, GhostButton, GoldButton, StatusText, inputClass } from '../ui/Common';

const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Administrador',
  manager: 'Gerente',
  professional: 'Profissional',
  client: 'Cliente',
};

const AUTH_STATUS_LABELS: Record<DbProfessionalAuthorization['status'], string> = {
  pending: 'Aguardando cadastro',
  claimed: 'Ativada',
  revoked: 'Revogada',
};

export const AdminSupabaseAccountsCard: React.FC = () => {
  const { configured, session, role, mfaCurrentLevel, mfaNextLevel, data, refreshTable } = useSupabase();
  const { pushToast } = useApp();

  const mfaPending = Boolean(mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2');
  const isStrictAdmin = Boolean(configured && session && role === 'admin' && !mfaPending);

  const [authorizations, setAuthorizations] = useState<DbProfessionalAuthorization[]>([]);
  const [authLoadError, setAuthLoadError] = useState<string | null>(null);
  const [loadingAuths, setLoadingAuths] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    commissionRate: 45,
  });
  const [submitting, setSubmitting] = useState(false);

  const loadAuthorizations = useCallback(async () => {
    if (!isStrictAdmin) return;
    setLoadingAuths(true);
    setAuthLoadError(null);
    const res = await professionalAuthRepo.listAuthorizations(role);
    setLoadingAuths(false);
    if (res.error) {
      const code = res.error.code || '';
      if (code === '42P01' || code === 'PGRST205' || res.error.httpStatus === 404) {
        setAuthLoadError(
          'A tabela de pré-autorização ainda não está ativa no banco. Execute supabase/individual_accounts_auth.sql no SQL Editor do Supabase.'
        );
      } else {
        setAuthLoadError(res.error.safeMessage);
      }
      return;
    }
    setAuthorizations(res.data || []);
  }, [isStrictAdmin, role]);

  useEffect(() => {
    if (isStrictAdmin) {
      void loadAuthorizations();
    }
  }, [isStrictAdmin, loadAuthorizations]);

  if (!configured || !session || role !== 'admin') {
    return null;
  }

  const realProfiles: DbProfile[] = data.profiles || [];

  const handleAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStrictAdmin) return;
    setSubmitting(true);
    const res = await professionalAuthRepo.authorizeProfessional(role, {
      fullName: form.fullName,
      email: form.email,
      phone: form.phone || undefined,
      commissionRate: Number(form.commissionRate) || 0,
    });
    setSubmitting(false);
    if (res.error) {
      pushToast('Não foi possível autorizar', res.error.safeMessage, 'danger');
      return;
    }
    pushToast(
      'Profissional autorizado',
      'Peça que acesse /entrar com este e-mail, crie sua própria senha e confirme o e-mail.',
      'success'
    );
    setForm({ fullName: '', email: '', phone: '', commissionRate: 45 });
    void loadAuthorizations();
  };

  const handleRevoke = async (id: string) => {
    if (!isStrictAdmin) return;
    setBusyId(id);
    const res = await professionalAuthRepo.revokeAuthorization(role, id);
    setBusyId(null);
    if (res.error) {
      pushToast('Erro ao revogar', res.error.safeMessage, 'danger');
      return;
    }
    pushToast('Autorização revogada', 'Este e-mail não será mais promovido automaticamente.', 'gold');
    void loadAuthorizations();
  };

  const handleAssignRole = async (target: DbProfile, newRole: AppRole, isActive: boolean) => {
    if (!isStrictAdmin) return;
    if (target.id === session.user.id && (newRole !== 'admin' || !isActive)) {
      pushToast('Ação bloqueada', 'Você não pode alterar seu próprio papel de ADM nem desativar sua conta.', 'warning');
      return;
    }
    setBusyId(target.id);
    const res = await professionalAuthRepo.assignAccountRole(role, target.id, newRole, isActive);
    setBusyId(null);
    if (res.error) {
      pushToast('Não foi possível atualizar', res.error.safeMessage, 'danger');
      return;
    }
    pushToast('Conta atualizada', `Papel definido como ${ROLE_LABELS[newRole]}.`, 'success');
    void refreshTable('profiles');
    void refreshTable('professional_details');
  };

  return (
    <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h3 className="text-lg font-serif text-[#FAF8F5] flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#C9A449] shrink-0" />
            Contas Individuais no Supabase
          </h3>
          <p className="text-xs text-[#A7ABB2] leading-relaxed">
            Cada pessoa utiliza seu próprio e-mail, senha e ID único (<code className="font-mono text-[#E2C675]">auth.uid()</code>). Nunca compartilhe credenciais.
          </p>
        </div>
        <GhostButton
          size="sm"
          type="button"
          disabled={loadingAuths}
          onClick={() => {
            void refreshTable('profiles');
            void loadAuthorizations();
          }}
        >
          <RefreshCw className={`w-4 h-4 ${loadingAuths ? 'animate-spin' : ''}`} />
          Atualizar
        </GhostButton>
      </div>

      {authLoadError && (
        <div className="rounded-2xl bg-amber-950/30 border border-amber-500/35 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{authLoadError}</span>
        </div>
      )}

      {/* Pre-authorize Professional Account (strictly role = 'professional', never 'admin') */}
      <form
        onSubmit={(e) => void handleAuthorize(e)}
        className="rounded-2xl bg-[#0B0E12] border border-[#C9A449]/25 p-4 space-y-4"
      >
        <div className="space-y-1">
          <h4 className="text-sm font-serif text-[#E2C675] flex items-center gap-2">
            <UserPlus className="w-4 h-4 shrink-0" />
            Pré-autorizar conta de Profissional
          </h4>
          <p className="text-[11px] text-[#A7ABB2] leading-relaxed">
            Libera exclusivamente o papel <strong className="text-[#FAF8F5]">Profissional</strong>. Após autorizar, oriente a pessoa a cadastrar a própria senha em <span className="font-mono text-[#E2C675]">/entrar</span> e confirmar o e-mail.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="Nome completo">
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="Nome do profissional"
              className={inputClass}
            />
          </Field>
          <Field label="E-mail individual">
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="profissional@dominio.com"
              className={inputClass}
            />
          </Field>
          <Field label="Telefone (opcional)">
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="(11) 99999-9999"
              className={inputClass}
            />
          </Field>
          <Field label="Comissão (%)">
            <input
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={form.commissionRate}
              onChange={(e) => setForm({ ...form, commissionRate: Number(e.target.value) })}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="flex justify-end">
          <GoldButton type="submit" size="sm" disabled={submitting || !isStrictAdmin}>
            <UserPlus className="w-4 h-4" />
            {submitting ? 'Autorizando...' : 'Autorizar Profissional'}
          </GoldButton>
        </div>
      </form>

      {/* Authorizations List */}
      {authorizations.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#A7ABB2]">
            Autorizações de Profissionais ({authorizations.length})
          </h4>
          <div className="overflow-x-auto rounded-2xl border border-[#FAF8F5]/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B0E12] border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
                <tr>
                  <th className="p-3">Profissional</th>
                  <th className="p-3">E-mail</th>
                  <th className="p-3">Comissão</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FAF8F5]/6">
                {authorizations.map((item) => (
                  <tr key={item.id}>
                    <td className="p-3 text-[#FAF8F5] font-medium">{item.full_name || '—'}</td>
                    <td className="p-3 text-[#C8CBD1] font-mono">{item.email}</td>
                    <td className="p-3 text-[#E2C675] font-mono tabular-nums">{item.commission_rate}%</td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#C8CBD1]">
                        {item.status === 'claimed' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                        {AUTH_STATUS_LABELS[item.status]}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      {item.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleRevoke(item.id)}
                          className="text-red-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Ban className="w-3.5 h-3.5" /> Revogar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Existing Real Profiles */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#A7ABB2]">
          Perfis individuais cadastrados ({realProfiles.length})
        </h4>
        {realProfiles.length === 0 ? (
          <p className="text-xs text-[#8E939C]">Nenhum perfil carregado nesta sessão.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#FAF8F5]/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B0E12] border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
                <tr>
                  <th className="p-3">Nome / ID</th>
                  <th className="p-3">Telefone</th>
                  <th className="p-3">Papel</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FAF8F5]/6">
                {realProfiles.map((p) => {
                  const isSelf = p.id === session.user.id;
                  return (
                    <tr key={p.id}>
                      <td className="p-3 min-w-0">
                        <p className="text-[#FAF8F5] font-medium truncate">
                          {p.full_name || 'Sem nome'} {isSelf && <span className="text-[#E2C675] text-[10px]">(Você)</span>}
                        </p>
                        <p className="text-[10px] font-mono text-[#7D828C] truncate max-w-[200px]">{p.id}</p>
                      </td>
                      <td className="p-3 text-[#C8CBD1]">{p.phone || '—'}</td>
                      <td className="p-3">
                        {isSelf ? (
                          <span className="text-[#E2C675] font-medium">{ROLE_LABELS[p.role]}</span>
                        ) : (
                          <select
                            aria-label={`Papel de ${p.full_name || p.id}`}
                            disabled={busyId === p.id}
                            value={p.role}
                            onChange={(e) =>
                              void handleAssignRole(p, e.target.value as AppRole, p.is_active)
                            }
                            className="bg-[#0B0E12] border border-[#C9A449]/30 rounded-lg px-2 py-1 text-xs text-[#FAF8F5]"
                          >
                            <option value="client">Cliente</option>
                            <option value="professional">Profissional</option>
                            <option value="manager">Gerente</option>
                            <option value="admin">Administrador</option>
                          </select>
                        )}
                      </td>
                      <td className="p-3">
                        <StatusText status={p.is_active ? 'Ativo' : 'Inativo'} />
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => void handleAssignRole(p, p.role, !p.is_active)}
                            className="text-[#E2C675] hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {p.is_active ? 'Desativar' : 'Ativar'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
