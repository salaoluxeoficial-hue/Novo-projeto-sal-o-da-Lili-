import React, { useEffect, useState } from 'react';
import { RefreshCw, LogOut, ShieldCheck } from 'lucide-react';
import { useSupabase } from '../../context/SupabaseContext';
import { useApp } from '../../context/AppContext';
import { salonSettingsRepo } from '../../lib/supabaseService';
import { PasskeySection, TotpMfaSection } from '../auth/AccountSecurityCard';
import { Field, GhostButton, GoldButton, inputClass } from '../ui/Common';

export const AdminSupabaseSyncSection: React.FC = () => {
  const {
    configured,
    session,
    profile,
    role,
    syncing,
    data,
    refreshAll,
    refreshTable,
    signOut,
    signOutGlobal,
  } = useSupabase();
  const { pushToast } = useApp();

  const realSetting = data.salon_settings[0];
  const [salonNameDraft, setSalonNameDraft] = useState(realSetting?.salon_name || '');
  const [phoneDraft, setPhoneDraft] = useState(realSetting?.phone || '');
  const [addressDraft, setAddressDraft] = useState(realSetting?.address || '');
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (!realSetting) return;
    setSalonNameDraft(realSetting.salon_name || '');
    setPhoneDraft(realSetting.phone || '');
    setAddressDraft(realSetting.address || '');
  }, [realSetting]);

  const handleSaveRealSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!realSetting || role !== 'admin') return;
    setSavingSettings(true);
    const res = await salonSettingsRepo.update(role, realSetting.id, {
      salon_name: salonNameDraft.trim() || realSetting.salon_name,
      phone: phoneDraft.trim() || null,
      address: addressDraft.trim() || null,
    });
    setSavingSettings(false);
    if (res.error) {
      pushToast('Não foi possível salvar', res.error.safeMessage, 'danger');
      return;
    }
    pushToast('Dados atualizados', 'As informações do salão foram salvas com sucesso.', 'success');
    void refreshTable('salon_settings');
  };

  return (
    <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h3 className="text-lg font-serif text-[#FAF8F5] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#C9A449] shrink-0" />
            Segurança &amp; Conta
          </h3>
          <p className="text-xs text-[#A7ABB2]">
            {!configured || !session
              ? 'Entre com sua conta administrativa para gerenciar sua segurança.'
              : `Sessão ativa: ${session.user.email}${role ? ` · Perfil: ${role}` : ''}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GhostButton size="sm" type="button" onClick={() => void refreshAll()} disabled={!configured || syncing}>
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Atualizando...' : 'Atualizar dados'}
          </GhostButton>
          {session && (
            <>
              <GhostButton size="sm" variant="danger" type="button" onClick={() => void signOut()}>
                <LogOut className="w-4 h-4" /> Encerrar sessão
              </GhostButton>
              <GhostButton size="sm" variant="danger" type="button" onClick={() => void signOutGlobal()}>
                Encerrar em todos os dispositivos
              </GhostButton>
            </>
          )}
        </div>
      </div>

      {profile && (
        <div className="rounded-2xl bg-[#0B0E12] border border-[#C9A449]/25 p-3.5 text-xs text-[#C8CBD1] flex flex-wrap gap-x-6 gap-y-1">
          <span>Nome: <strong className="text-[#FAF8F5]">{profile.full_name || '—'}</strong></span>
          <span>Telefone: <strong className="text-[#FAF8F5]">{profile.phone || '—'}</strong></span>
          <span>Perfil: <strong className="text-[#E2C675]">{profile.role}</strong></span>
          <span>Status: <strong className="text-[#FAF8F5]">{profile.is_active ? 'Ativo' : 'Inativo'}</strong></span>
        </div>
      )}

      {session && (
        <div className="space-y-3">
          <TotpMfaSection friendlyName="Salão da Lili — ADM" />
          <PasskeySection />
        </div>
      )}

      {realSetting && role === 'admin' && (
        <form onSubmit={handleSaveRealSettings} className="rounded-2xl bg-[#0B0E12] border border-[#C9A449]/30 p-4 space-y-3">
          <h4 className="text-sm font-serif text-[#E2C675]">Dados do salão</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Nome do salão">
              <input value={salonNameDraft} onChange={(e) => setSalonNameDraft(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Telefone">
              <input value={phoneDraft} onChange={(e) => setPhoneDraft(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Endereço">
              <input value={addressDraft} onChange={(e) => setAddressDraft(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <div className="flex justify-end">
            <GoldButton type="submit" size="sm" disabled={savingSettings}>
              {savingSettings ? 'Salvando...' : 'Salvar dados do salão'}
            </GoldButton>
          </div>
        </form>
      )}
    </div>
  );
};
