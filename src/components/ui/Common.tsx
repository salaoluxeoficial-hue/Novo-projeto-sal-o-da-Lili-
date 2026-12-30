import React, { useRef, useState } from 'react';
import { X, Upload, Camera, FolderOpen, Trash2, CheckCircle2, AlertTriangle, Info, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const GoldButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    size?: 'sm' | 'md' | 'lg';
    fullWidth?: boolean;
  }
> = ({ size = 'md', fullWidth = false, className = '', children, ...props }) => {
  const pad = {
    sm: 'px-4 py-2 text-xs min-h-[38px]',
    md: 'px-5 py-2.5 text-sm min-h-[44px]',
    lg: 'px-7 py-3.5 text-sm min-h-[48px]',
  }[size];
  return (
    <button
      {...props}
      className={`gold-btn-3d rounded-xl font-semibold tracking-wide max-w-full leading-snug text-center inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${pad} ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {children}
    </button>
  );
};

export const GhostButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    size?: 'sm' | 'md' | 'lg';
    variant?: 'default' | 'danger';
  }
> = ({ size = 'md', variant = 'default', className = '', children, ...props }) => {
  const pad = {
    sm: 'px-3.5 py-2 text-xs min-h-[38px]',
    md: 'px-4 py-2.5 text-sm min-h-[44px]',
    lg: 'px-6 py-3 text-sm min-h-[48px]',
  }[size];
  const color =
    variant === 'danger'
      ? 'border-red-500/35 text-red-300 hover:bg-red-500/10'
      : 'border-[#C9A449]/35 text-[#FAF8F5] hover:border-[#C9A449]/70 hover:bg-[#C9A449]/10';
  return (
    <button
      {...props}
      className={`rounded-xl border bg-[#12151B]/80 font-medium max-w-full leading-snug text-center inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${pad} ${color} ${className}`}
    >
      {children}
    </button>
  );
};

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5 min-w-0">
    <div className="min-w-0">
      <h2 className="text-xl sm:text-2xl font-serif font-semibold text-[#FAF8F5] tracking-tight break-words">{title}</h2>
      {subtitle && <p className="text-xs sm:text-sm text-[#A7ABB2] mt-1 break-words">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0 max-w-full">{action}</div>}
  </div>
);

export const MetricCard: React.FC<{
  label: string;
  value: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  trend?: string;
  trendPositive?: boolean;
}> = ({ label, value, hint, icon: Icon, trend, trendPositive = true }) => (
  <div className="surface-3d rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0 w-full h-full overflow-hidden">
    <div className="flex items-start justify-between gap-2 min-w-0">
      <p className="text-xs text-[#A7ABB2] font-medium leading-snug break-words min-w-0">{label}</p>
      <div className="w-9 h-9 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
        <Icon className="w-4 h-4 text-[#080A0C]" />
      </div>
    </div>
    <div className="min-w-0">
      <p className="text-lg sm:text-xl xl:text-2xl font-semibold text-[#FAF8F5] font-mono tabular-nums tracking-tight leading-tight break-words">
        {value}
      </p>
      {(hint || trend) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1.5 text-xs min-w-0">
          {trend && (
            <span className={trendPositive ? 'text-emerald-400 font-medium tabular-nums shrink-0' : 'text-amber-400 font-medium tabular-nums shrink-0'}>
              {trend}
            </span>
          )}
          {trend && hint && <span className="text-[#595E66]" aria-hidden="true">·</span>}
          {hint && <span className="text-[#8E939C] break-words min-w-0">{hint}</span>}
        </div>
      )}
    </div>
  </div>
);

export const StatusText: React.FC<{
  status: string;
}> = ({ status }) => {
  const map: Record<string, string> = {
    Confirmado: 'text-emerald-400',
    Concluído: 'text-[#E2C675]',
    Aprovada: 'text-emerald-400',
    Entregue: 'text-emerald-400',
    Ativo: 'text-emerald-400',
    Pendente: 'text-amber-400',
    Cancelado: 'text-red-400',
    Recusada: 'text-red-400',
    Inativo: 'text-[#8E939C]',
    Entrada: 'text-emerald-400',
    Saída: 'text-red-400',
    Ajuste: 'text-[#E2C675]',
  };
  return <span className={`text-xs font-semibold ${map[status] || 'text-[#FAF8F5]'}`}>{status}</span>;
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
}> = ({ title, description, icon: Icon, action }) => (
  <div className="surface-3d-subtle rounded-2xl p-8 text-center flex flex-col items-center gap-3">
    <div className="w-12 h-12 rounded-2xl gold-icon-3d flex items-center justify-center">
      <Icon className="w-6 h-6 text-[#080A0C]" />
    </div>
    <h3 className="text-lg font-serif text-[#FAF8F5]">{title}</h3>
    <p className="text-xs sm:text-sm text-[#A7ABB2] max-w-md">{description}</p>
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'md', children }) => {
  if (!open) return null;
  const maxW = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size];
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`surface-3d w-full ${maxW} max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#FAF8F5]/10">
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-serif text-[#FAF8F5] truncate">{title}</h3>
            {subtitle && <p className="text-xs text-[#A7ABB2] mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 rounded-xl border border-[#FAF8F5]/10 hover:border-[#C9A449]/60 flex items-center justify-center text-[#A7ABB2] hover:text-[#FAF8F5] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  message: string;
  confirmLabel?: string;
}> = ({
  open,
  onClose,
  onConfirm,
  title = 'Confirmar exclusão',
  message,
  confirmLabel = 'Excluir',
}) => (
  <Modal open={open} onClose={onClose} title={title} size="sm">
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/35 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5 text-red-400" />
        </span>
        <p className="text-xs sm:text-sm text-[#D1D3D8] leading-relaxed break-words">{message}</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <GhostButton type="button" size="sm" onClick={onClose}>
          Cancelar
        </GhostButton>
        <GhostButton
          type="button"
          size="sm"
          variant="danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          <Trash2 className="w-3.5 h-3.5 shrink-0" />
          <span>{confirmLabel}</span>
        </GhostButton>
      </div>
    </div>
  </Modal>
);

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-[calc(132px+env(safe-area-inset-bottom,0px))] lg:bottom-24 right-4 left-4 sm:left-auto z-[70] flex flex-col gap-2 pointer-events-none sm:w-80">
      {toasts.map((t) => {
        const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'warning' || t.tone === 'danger' ? AlertTriangle : Info;
        const accent =
          t.tone === 'success'
            ? 'text-emerald-400'
            : t.tone === 'danger'
            ? 'text-red-400'
            : t.tone === 'warning'
            ? 'text-amber-400'
            : 'text-[#E2C675]';
        return (
          <div
            key={t.id}
            className="pointer-events-auto surface-3d rounded-2xl px-4 py-3 flex items-start gap-3 shadow-2xl"
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${accent}`} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#FAF8F5]">{t.title}</p>
              {t.description && <p className="text-xs text-[#A7ABB2] mt-0.5 leading-snug">{t.description}</p>}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              aria-label="Dispensar"
              className="text-[#8E939C] hover:text-[#FAF8F5] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const Field: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <label className="block space-y-1.5">
    <span className="text-xs font-medium text-[#C8CBD1]">{label}</span>
    {children}
  </label>
);

export const inputClass =
  'w-full rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/14 px-3.5 py-2.5 text-sm text-[#FAF8F5] placeholder:text-[#686D76] focus:outline-none focus:border-[#C9A449] transition-colors min-h-[44px]';

export interface UploadedPreview {
  id: string;
  name: string;
  dataUrl: string;
  category: string;
}

export const ImageUploadWidget: React.FC<{
  multiple?: boolean;
  categories?: string[];
  defaultCategory?: string;
  onSelectSingle?: (dataUrl: string) => void;
  onSelectFile?: (file: File) => void | Promise<void>;
  uploading?: boolean;
  onPublishMultiple?: (items: UploadedPreview[]) => void;
  currentPreview?: string;
  label?: string;
}> = ({
  multiple = false,
  categories = ['Cabelos', 'Unhas', 'Estética', 'Espaço', 'Produtos'],
  defaultCategory = 'Cabelos',
  onSelectSingle,
  onSelectFile,
  uploading = false,
  onPublishMultiple,
  currentPreview,
  label = 'Enviar imagem do celular ou computador',
}) => {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<UploadedPreview[]>([]);
  const [selectedCategory, setSelectedCategory] = useState(defaultCategory);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const readFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    Array.from(files).forEach(async (file) => {
      const { validateImageFile } = await import('../../lib/security');
      const check = await validateImageFile(file);
      if (!check.ok) {
        setUploadError(check.error || 'Arquivo inválido.');
        return;
      }
      if (!multiple && onSelectFile) {
        await onSelectFile(file);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result) return;
        if (replaceId) {
          setPreviews((prev) =>
            prev.map((p) => (p.id === replaceId ? { ...p, name: file.name, dataUrl: result } : p))
          );
          setReplaceId(null);
          return;
        }
        if (!multiple && onSelectSingle) {
          onSelectSingle(result);
        } else {
          setPreviews((prev) => [
            ...prev,
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name.replace(/\.[^.]+$/, ''),
              dataUrl: result,
              category: selectedCategory,
            },
          ]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  return (
    <div className="space-y-3">
      {uploadError && (
        <p role="alert" className="text-xs text-red-300 bg-red-950/35 border border-red-500/35 rounded-xl px-3 py-2">
          {uploadError}
        </p>
      )}
      {uploading && (
        <p className="text-xs text-[#E2C675] bg-[#16130B] border border-[#C9A449]/30 rounded-xl px-3 py-2">
          Enviando imagem para o armazenamento seguro...
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#C8CBD1]">{label}</span>
        {multiple && categories.length > 0 && (
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-lg bg-[#0B0E12] border border-[#C9A449]/30 px-2.5 py-1 text-xs text-[#FAF8F5] focus:outline-none focus:border-[#C9A449]"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Hidden inputs for real frontend file & camera access (SVG blocked for security) */}
      <input
        ref={galleryRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple={multiple && !replaceId}
        className="hidden"
        onChange={(e) => {
          readFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          readFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          className="surface-3d-subtle rounded-xl p-3 flex flex-col items-center gap-1.5 hover:border-[#C9A449]/60 transition-colors cursor-pointer min-h-[72px] justify-center"
        >
          <FolderOpen className="w-5 h-5 text-[#E2C675]" />
          <span className="text-xs font-medium text-[#FAF8F5]">Galeria</span>
        </button>
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          className="surface-3d-subtle rounded-xl p-3 flex flex-col items-center gap-1.5 hover:border-[#C9A449]/60 transition-colors cursor-pointer min-h-[72px] justify-center"
        >
          <Camera className="w-5 h-5 text-[#E2C675]" />
          <span className="text-xs font-medium text-[#FAF8F5]">Câmera</span>
        </button>
        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          className="surface-3d-subtle rounded-xl p-3 flex flex-col items-center gap-1.5 hover:border-[#C9A449]/60 transition-colors cursor-pointer min-h-[72px] justify-center"
        >
          <Upload className="w-5 h-5 text-[#E2C675]" />
          <span className="text-xs font-medium text-[#FAF8F5]">Arquivos</span>
        </button>
      </div>

      {!multiple && currentPreview && (
        <div className="relative rounded-2xl overflow-hidden border border-[#C9A449]/40 aspect-video max-h-52 w-full bg-[#0B0E12]">
          <img src={currentPreview} alt="Pré-visualização" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 to-transparent" />
          <div className="absolute bottom-2.5 right-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => galleryRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-[#080A0C]/90 border border-[#C9A449]/55 text-xs text-[#FAF8F5] inline-flex items-center gap-1 cursor-pointer min-h-[36px]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#E2C675]" /> Substituir
            </button>
            {onSelectSingle && (
              <button
                type="button"
                onClick={() => onSelectSingle('')}
                className="px-3 py-1.5 rounded-lg bg-red-950/90 border border-red-500/45 text-xs text-red-200 inline-flex items-center gap-1 cursor-pointer min-h-[36px]"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remover
              </button>
            )}
          </div>
        </div>
      )}

      {multiple && previews.length > 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {previews.map((item) => (
              <div key={item.id} className="surface-3d-subtle rounded-xl overflow-hidden flex flex-col min-w-0">
                <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#0B0E12]">
                  <img src={item.dataUrl} alt={item.name} className="absolute inset-0 w-full h-full object-cover object-center" />
                </div>
                <div className="p-2.5 space-y-2 min-w-0">
                  <input
                    value={item.name}
                    onChange={(e) =>
                      setPreviews((prev) => prev.map((p) => (p.id === item.id ? { ...p, name: e.target.value } : p)))
                    }
                    className="w-full bg-[#080A0C] border border-[#FAF8F5]/10 rounded-lg px-2 py-1 text-xs text-[#FAF8F5]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceId(item.id);
                        galleryRef.current?.click();
                      }}
                      className="text-[11px] text-[#E2C675] hover:underline cursor-pointer"
                    >
                      Substituir
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviews((prev) => prev.filter((p) => p.id !== item.id))}
                      className="text-[11px] text-red-400 hover:underline cursor-pointer"
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <GoldButton
            type="button"
            fullWidth
            onClick={() => {
              onPublishMultiple?.(previews);
              setPreviews([]);
            }}
          >
            Publicar {previews.length} imagem(ns) na galeria
          </GoldButton>
        </div>
      )}
    </div>
  );
};
