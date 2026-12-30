import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Instagram,
  Facebook,
  Globe,
  MessageCircle,
  Youtube,
  Linkedin,
  Share2,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SocialIconKey, SocialNetworkItem } from '../../types';
import {
  ConfirmModal,
  EmptyState,
  Field,
  GhostButton,
  GoldButton,
  ImageUploadWidget,
  Modal,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Common';

const ICON_OPTIONS: { value: SocialIconKey; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'globe', label: 'Site / Outro' },
];

const ICON_MAP: Record<SocialIconKey, React.ComponentType<{ className?: string }>> = {
  instagram: Instagram,
  facebook: Facebook,
  tiktok: Share2,
  whatsapp: MessageCircle,
  youtube: Youtube,
  linkedin: Linkedin,
  globe: Globe,
};

export const AdminSocialPage: React.FC = () => {
  const {
    socialNetworks,
    createSocialNetwork,
    updateSocialNetwork,
    deleteSocialNetwork,
    reorderSocialNetwork,
    pushToast,
  } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SocialNetworkItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SocialNetworkItem | null>(null);
  const [form, setForm] = useState({
    name: '',
    icon: 'instagram' as SocialIconKey,
    handle: '',
    url: 'https://',
    imageUrl: '',
    active: true,
  });

  const sorted = [...socialNetworks].sort((a, b) => a.order - b.order);

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      icon: 'instagram',
      handle: '',
      url: 'https://',
      imageUrl: '',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (item: SocialNetworkItem) => {
    setEditing(item);
    setForm({
      name: item.name,
      icon: item.icon,
      handle: item.handle,
      url: item.url,
      imageUrl: item.imageUrl || '',
      active: item.active,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    const handle = form.handle.trim();
    const url = form.url.trim();
    if (!name || !handle) {
      pushToast('Campos obrigatórios', 'Informe o nome da rede e o usuário/telefone.', 'warning');
      return;
    }
    if (url && !/^https?:\/\//i.test(url)) {
      pushToast('Link inválido', 'Informe um endereço iniciando com https:// ou http://.', 'warning');
      return;
    }
    if (editing) {
      updateSocialNetwork(editing.id, { ...form, name, handle, url });
    } else {
      createSocialNetwork({ ...form, name, handle, url, order: socialNetworks.length + 1 });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestão de Rede Social"
        subtitle="Configure os canais exibidos na página pública Rede Social (somente itens ativos aparecem para clientes)"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Adicionar rede
          </GoldButton>
        }
      />

      {sorted.length === 0 ? (
        <EmptyState
          title="Nenhuma rede cadastrada"
          description="Adicione Instagram, WhatsApp, TikTok ou outros canais oficiais do salão."
          icon={Share2}
          action={
            <GoldButton size="sm" onClick={openNew}>
              <Plus className="w-4 h-4" /> Adicionar primeira rede
            </GoldButton>
          }
        />
      ) : (
        <div className="space-y-3.5">
          {sorted.map((item, idx) => {
            const Icon = ICON_MAP[item.icon] || Globe;
            return (
              <div
                key={item.id}
                className="surface-3d rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0"
              >
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-[#C9A449]/35"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-2xl gold-icon-3d flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 text-[#080A0C]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-serif text-[#FAF8F5] break-words">{item.name}</h3>
                      <StatusText status={item.active ? 'Ativo' : 'Inativo'} />
                    </div>
                    <p className="text-xs text-[#E2C675] truncate mt-0.5">{item.handle}</p>
                    <p className="text-[11px] text-[#8E939C] truncate flex items-center gap-1 mt-0.5">
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{item.url}</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => reorderSocialNetwork(item.id, 'up')}
                    disabled={idx === 0}
                    aria-label="Mover para cima"
                    className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => reorderSocialNetwork(item.id, 'down')}
                    disabled={idx === sorted.length - 1}
                    aria-label="Mover para baixo"
                    className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <GhostButton
                    size="sm"
                    onClick={() => updateSocialNetwork(item.id, { active: !item.active })}
                  >
                    {item.active ? 'Desativar' : 'Ativar'}
                  </GhostButton>
                  <GhostButton size="sm" onClick={() => openEdit(item)}>
                    Editar
                  </GhostButton>
                  <GhostButton
                    size="sm"
                    variant="danger"
                    onClick={() => setConfirmDelete(item)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </GhostButton>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar rede social' : 'Nova rede social'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <ImageUploadWidget
            label="Imagem de destaque (opcional)"
            currentPreview={form.imageUrl}
            onSelectSingle={(url) => setForm({ ...form, imageUrl: url })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nome da rede">
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ex: Instagram"
                className={inputClass}
              />
            </Field>
            <Field label="Ícone">
              <select
                value={form.icon}
                onChange={(e) => setForm({ ...form, icon: e.target.value as SocialIconKey })}
                className={inputClass}
              >
                {ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Usuário / Identificação">
            <input
              required
              value={form.handle}
              onChange={(e) => setForm({ ...form, handle: e.target.value })}
              placeholder="Ex: @belezaeestilo"
              className={inputClass}
            />
          </Field>
          <Field label="Link externo (https://...)">
            <input
              type="url"
              required
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              placeholder="https://instagram.com/belezaeestilo"
              className={inputClass}
            />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="accent-[#C9A449]"
            />
            Exibir publicamente na página Rede Social
          </label>
          <div className="flex justify-end gap-2">
            <GhostButton type="button" onClick={() => setModalOpen(false)}>
              Cancelar
            </GhostButton>
            <GoldButton type="submit">Salvar rede social</GoldButton>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteSocialNetwork(confirmDelete.id);
        }}
        title="Excluir rede social"
        message={`Deseja remover "${confirmDelete?.name}" da lista de redes sociais?`}
      />
    </div>
  );
};
