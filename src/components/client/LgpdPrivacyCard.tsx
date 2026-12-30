import React, { useState } from 'react';
import { Shield, Download, Trash2, CheckCircle2 } from 'lucide-react';
import {
  buildLgpdExportPayload,
  getLgpdConsent,
  saveLgpdConsent,
  toSafeUserError,
} from '../../lib/security';
import { supabase } from '../../lib/supabase';
import { useSupabase } from '../../context/SupabaseContext';
import { ConfirmModal, GhostButton, GoldButton } from '../ui/Common';

interface LgpdPrivacyCardProps {
  profile: Record<string, unknown>;
  appointments: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  onAnonymizeLocal: () => void;
  onNotify: (title: string, description: string, tone: 'success' | 'gold' | 'danger') => void;
}

export const LgpdPrivacyCard: React.FC<LgpdPrivacyCardProps> = ({
  profile,
  appointments,
  orders,
  onAnonymizeLocal,
  onNotify,
}) => {
  const { session, signOut } = useSupabase();
  const [consent, setConsent] = useState(() => getLgpdConsent());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleToggleMarketing = (allowed: boolean) => {
    const next = saveLgpdConsent(true, allowed);
    setConsent(next);
    onNotify(
      'Preferência LGPD atualizada',
      allowed ? 'Comunicações promocionais autorizadas.' : 'Comunicações promocionais desativadas.',
      'success'
    );
  };

  const handleExport = () => {
    const payload = buildLgpdExportPayload({
      profile,
      appointments,
      orders,
      consent,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meus-dados-lgpd-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exportação concluída', 'Arquivo JSON gerado com seus dados pessoais.', 'success');
  };

  const handleConfirmAnonymize = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (supabase && session) {
        const { error, status } = await supabase.rpc('request_account_anonymization');
        if (error) {
          onNotify(
            'Não foi possível anonimizar no servidor',
            toSafeUserError(error.message, status, error.code),
            'danger'
          );
          return;
        }
        onAnonymizeLocal();
        await signOut();
        onNotify(
          'Dados anonimizados com sucesso',
          'Seu perfil foi anonimizado no servidor e neste dispositivo.',
          'gold'
        );
        return;
      }

      onAnonymizeLocal();
      onNotify(
        'Dados anonimizados neste dispositivo',
        'Seus dados pessoais locais foram substituídos.',
        'gold'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4 max-w-2xl">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
          <Shield className="w-5 h-5" />
        </span>
        <div>
          <h3 className="text-lg font-serif text-[#FAF8F5]">Privacidade &amp; Dados (LGPD)</h3>
          <p className="text-xs text-[#A7ABB2] mt-0.5 leading-relaxed">
            Exerça seus direitos da Lei nº 13.709/2018: gerencie consentimento, baixe uma cópia dos seus dados ou solicite anonimização.
          </p>
        </div>
      </div>

      <label className="flex items-center justify-between gap-3 cursor-pointer py-2 border-y border-[#FAF8F5]/8 text-xs sm:text-sm text-[#D1D3D8]">
        <span>Autorizo uso de contato para promoções e novidades</span>
        <input
          type="checkbox"
          checked={Boolean(consent?.marketingAllowed)}
          onChange={(e) => handleToggleMarketing(e.target.checked)}
          className="w-4 h-4 accent-[#C9A449]"
        />
      </label>

      {consent?.accepted && (
        <p className="text-[11px] text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Consentimento registrado (versão {consent.version})
        </p>
      )}

      <div className="flex flex-wrap gap-2.5">
        <GoldButton type="button" size="sm" onClick={handleExport}>
          <Download className="w-4 h-4" /> Baixar meus dados (JSON)
        </GoldButton>
        <GhostButton type="button" size="sm" variant="danger" disabled={busy} onClick={() => setConfirmOpen(true)}>
          <Trash2 className="w-4 h-4" /> {busy ? 'Processando...' : 'Solicitar anonimização'}
        </GhostButton>
      </div>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmAnonymize()}
        title="Anonimizar meus dados pessoais"
        message="Seus dados identificáveis (nome, telefone e preferências) serão anonimizados e sua conta será desativada, preservando apenas registros históricos essenciais. Deseja continuar?"
        confirmLabel="Anonimizar"
      />
    </div>
  );
};
