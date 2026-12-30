import React from 'react';
import { CheckCircle2, Download, Share, Smartphone, Info, WifiOff, MoreVertical } from 'lucide-react';
import { usePWA } from '../../context/PWAContext';
import { GhostButton, GoldButton, Modal } from './Common';

export const PWAInstallModal: React.FC = () => {
  const {
    installModalOpen,
    closeInstallModal,
    isInstalled,
    isInstallable,
    isIOS,
    isAndroid,
    triggerInstall,
    lastInstallFeedback,
  } = usePWA();

  const statusLabel = isInstalled
    ? 'Aplicativo já instalado'
    : isInstallable
    ? 'Pronto para instalar'
    : isIOS
    ? 'Instalação manual (iPhone/iPad)'
    : 'Instalação direta indisponível neste navegador';

  return (
    <Modal
      open={installModalOpen}
      onClose={closeInstallModal}
      title="Instalar aplicativo"
      subtitle="Tenha o Beleza & Estilo diretamente na tela inicial do seu aparelho"
      size="sm"
    >
      <div className="space-y-4">
        <div className="surface-3d-subtle rounded-2xl p-4 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl gold-icon-3d flex items-center justify-center shrink-0">
            {isInstalled ? (
              <CheckCircle2 className="w-6 h-6 text-[#080A0C]" />
            ) : (
              <Smartphone className="w-6 h-6 text-[#080A0C]" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-[#C9A449] font-medium">Estado da instalação</p>
            <p className="text-sm font-serif font-semibold text-[#FAF8F5] break-words">{statusLabel}</p>
          </div>
        </div>

        {isInstalled ? (
          <p className="text-xs sm:text-sm text-[#C8CBD1] leading-relaxed">
            Você já está utilizando o <strong className="text-[#E2C675]">Beleza &amp; Estilo</strong> como aplicativo instalado em modo independente.
          </p>
        ) : isInstallable ? (
          <div className="space-y-3">
            <p className="text-xs sm:text-sm text-[#C8CBD1] leading-relaxed">
              Seu navegador suporta instalação direta. Toque no botão abaixo para adicionar o aplicativo à tela inicial com carregamento rápido e suporte offline para recursos em cache.
            </p>
            <GoldButton fullWidth size="lg" onClick={() => void triggerInstall()}>
              <Download className="w-4 h-4 shrink-0" />
              <span>Instalar aplicativo agora</span>
            </GoldButton>
          </div>
        ) : isIOS ? (
          <div className="surface-3d-subtle rounded-2xl p-4 space-y-2.5 text-xs sm:text-sm text-[#D1D3D8] leading-relaxed">
            <p className="font-semibold text-[#E2C675] flex items-center gap-1.5">
              <Share className="w-4 h-4 shrink-0" /> Como instalar no Safari (iOS)
            </p>
            <p>1. Toque no botão <strong>Compartilhar</strong> na barra inferior do Safari.</p>
            <p>2. Role as opções e toque em <strong>Adicionar à Tela de Início</strong>.</p>
            <p>3. Confirme tocando em <strong>Adicionar</strong>.</p>
          </div>
        ) : (
          <div className="surface-3d-subtle rounded-2xl p-4 space-y-2.5 text-xs sm:text-sm text-[#D1D3D8] leading-relaxed">
            <p className="font-semibold text-[#E2C675] flex items-center gap-1.5">
              <Info className="w-4 h-4 shrink-0" /> Como instalar manualmente
            </p>
            {isAndroid ? (
              <>
                <p className="flex items-start gap-2">
                  <MoreVertical className="w-4 h-4 text-[#C9A449] shrink-0 mt-0.5" />
                  <span>No Chrome para Android, toque no menu de três pontos no canto superior direito e escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</span>
                </p>
                <p className="text-[11px] text-[#A7ABB2]">
                  O convite automático depende das regras do navegador (HTTPS e engajamento prévio). Se estiver em visualização incorporada (iframe), abra o endereço diretamente no navegador.
                </p>
              </>
            ) : (
              <p>
                O diálogo automático de instalação não foi disponibilizado por este navegador no momento. No Chrome ou Edge, clique no ícone de instalação na barra de endereço; em celulares Android, abra a URL diretamente no Chrome e use o menu <strong>Instalar aplicativo</strong>.
              </p>
            )}
          </div>
        )}

        {lastInstallFeedback && (
          <p className="text-xs text-[#E2C675] bg-[#C9A449]/10 border border-[#C9A449]/30 rounded-xl p-3 leading-relaxed">
            {lastInstallFeedback}
          </p>
        )}

        <div className="flex justify-end pt-1">
          <GhostButton size="sm" onClick={closeInstallModal}>
            Fechar
          </GhostButton>
        </div>
      </div>
    </Modal>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { isOnline } = usePWA();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[calc(76px+env(safe-area-inset-bottom,0px))] lg:bottom-6 left-4 z-[65] surface-3d border-amber-400/50 rounded-xl px-3.5 py-2 flex items-center gap-2 text-xs text-amber-200 shadow-xl"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>Modo offline — usando dados em cache</span>
    </div>
  );
};
