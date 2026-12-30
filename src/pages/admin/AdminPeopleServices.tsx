import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Trash2, Edit3, Check, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useSupabase } from '../../context/SupabaseContext';
import { formatBRL, formatDateBR } from '../../data/seedData';
import { ClientItem, Professional, ServiceCategory, ServiceItem } from '../../types';
import { PortraitAvatar, ServiceArtwork } from '../../components/ui/LuxuryArtwork';
import {
  ConfirmModal,
  Field,
  GhostButton,
  GoldButton,
  ImageUploadWidget,
  Modal,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Common';

const CATS: ServiceCategory[] = ['Cabelos', 'Unhas', 'Estética', 'Sobrancelhas', 'Maquiagem', 'Spa'];
const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export const AdminClientsPage: React.FC = () => {
  const { clients, appointments, orders, transactions, createClient, updateClient, deleteClient } = useApp();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClientItem | null>(null);
  const [detailClient, setDetailClient] = useState<ClientItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ClientItem | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    birthDate: '1994-01-01',
    loyaltyPoints: 0,
    preferences: '',
    notes: '',
    active: true,
  });

  const filtered = clients.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || c.phone.includes(q);
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      phone: '',
      birthDate: '1994-01-01',
      loyaltyPoints: 50,
      preferences: '',
      notes: '',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (c: ClientItem) => {
    setEditing(c);
    setForm({
      name: c.name,
      email: c.email,
      phone: c.phone,
      birthDate: c.birthDate,
      loyaltyPoints: c.loyaltyPoints,
      preferences: c.preferences,
      notes: c.notes,
      active: c.active !== false,
    });
    setModalOpen(true);
  };

  const clientAppointments = detailClient ? appointments.filter((a) => a.clientId === detailClient.id) : [];
  const clientOrders = detailClient ? orders.filter((o) => o.clientId === detailClient.id) : [];
  const clientPayments = detailClient
    ? transactions.filter((t) => {
        if (t.type !== 'Entrada') return false;
        const desc = (t.description || '').toLowerCase();
        if (desc.includes(detailClient.name.toLowerCase())) return true;
        return clientOrders.some((o) => desc.includes(o.id.toLowerCase()));
      })
    : [];

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestão de Clientes"
        subtitle="Cadastro, status, histórico de atendimentos, pedidos e pagamentos"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Cadastrar cliente
          </GoldButton>
        }
      />

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#8E939C] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, e-mail ou telefone..." className={`${inputClass} pl-10`} />
      </div>

      <div className="surface-3d rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
              <tr>
                <th className="p-4 font-medium">Cliente</th>
                <th className="p-4 font-medium">Contato</th>
                <th className="p-4 font-medium">Status</th>
                <th className="p-4 font-medium text-right">Fidelidade</th>
                <th className="p-4 font-medium text-right">Visitas</th>
                <th className="p-4 font-medium text-right">Total gasto</th>
                <th className="p-4 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF8F5]/6">
              {filtered.map((c) => {
                const isActive = c.active !== false;
                return (
                  <tr key={c.id} className="hover:bg-[#FAF8F5]/3">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <PortraitAvatar name={c.name} imageUrl={c.imageUrl} size="sm" ring={false} />
                        <div className="min-w-0">
                          <p className="text-[#FAF8F5] font-medium whitespace-nowrap">{c.name}</p>
                          <p className="text-[11px] text-[#8E939C]">Desde {c.since}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-4 text-[#C8CBD1] whitespace-nowrap">
                      <p>{c.phone}</p>
                      <p className="text-[11px] text-[#8E939C]">{c.email}</p>
                    </td>
                    <td className="p-4 whitespace-nowrap">
                      <StatusText status={isActive ? 'Ativo' : 'Inativo'} />
                    </td>
                    <td className="p-4 text-right font-mono text-[#E2C675] tabular-nums">{c.loyaltyPoints} pts</td>
                    <td className="p-4 text-right font-mono text-[#FAF8F5] tabular-nums">{c.visits}</td>
                    <td className="p-4 text-right font-mono text-[#FAF8F5] tabular-nums">{formatBRL(c.totalSpent)}</td>
                    <td className="p-4 text-right whitespace-nowrap space-x-2">
                      <button onClick={() => setDetailClient(c)} className="text-[#E2C675] hover:underline cursor-pointer">Histórico</button>
                      <button
                        onClick={() => updateClient(c.id, { active: !isActive })}
                        className="text-[#A7ABB2] hover:text-[#FAF8F5] cursor-pointer"
                      >
                        {isActive ? 'Desativar' : 'Ativar'}
                      </button>
                      <button onClick={() => openEdit(c)} className="text-[#FAF8F5] hover:text-[#E2C675] cursor-pointer" aria-label="Editar cliente">
                        <Edit3 className="w-4 h-4 inline" />
                      </button>
                      <button onClick={() => setConfirmDelete(c)} className="text-red-400 hover:text-red-300 cursor-pointer" aria-label="Excluir cliente">
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar cliente' : 'Nova cliente'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editing) updateClient(editing.id, form);
            else createClient(form);
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <Field label="Nome completo">
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="E-mail">
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Telefone">
              <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nascimento">
              <input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Pontos de fidelidade">
              <input type="number" min={0} value={form.loyaltyPoints} onChange={(e) => setForm({ ...form, loyaltyPoints: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <Field label="Preferências">
            <input value={form.preferences} onChange={(e) => setForm({ ...form, preferences: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Observações internas">
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-[#C9A449]" />
            Cliente ativo
          </label>
          <GoldButton fullWidth type="submit">Salvar cliente</GoldButton>
        </form>
      </Modal>

      <Modal open={Boolean(detailClient)} onClose={() => setDetailClient(null)} title={detailClient?.name || 'Histórico'} size="lg">
        {detailClient && (
          <div className="space-y-5">
            <div className="text-xs space-y-1">
              <p className="text-[#A7ABB2]">Preferências: <span className="text-[#FAF8F5]">{detailClient.preferences || '—'}</span></p>
              <p className="text-[#A7ABB2]">Observações: <span className="text-[#FAF8F5]">{detailClient.notes || '—'}</span></p>
            </div>

            <div className="space-y-2 pt-3 border-t border-[#FAF8F5]/10">
              <h4 className="text-sm font-serif text-[#E2C675]">Agendamentos ({clientAppointments.length})</h4>
              {clientAppointments.length === 0 ? (
                <p className="text-xs text-[#8E939C]">Nenhum agendamento registrado.</p>
              ) : (
                clientAppointments.map((a) => (
                  <div key={a.id} className="p-3 rounded-xl bg-[#0B0E12] flex justify-between items-center text-xs gap-3">
                    <div className="min-w-0">
                      <p className="text-[#FAF8F5] font-medium truncate">{a.serviceName}</p>
                      <p className="text-[#8E939C] truncate">{formatDateBR(a.date)} · {a.time} · {a.professionalName}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-[#E2C675]">{formatBRL(a.price)}</p>
                      <StatusText status={a.status} />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 pt-3 border-t border-[#FAF8F5]/10">
              <h4 className="text-sm font-serif text-[#E2C675]">Pedidos da loja ({clientOrders.length})</h4>
              {clientOrders.length === 0 ? (
                <p className="text-xs text-[#8E939C]">Nenhum pedido realizado.</p>
              ) : (
                clientOrders.map((o) => (
                  <div key={o.id} className="p-3 rounded-xl bg-[#0B0E12] flex justify-between items-center text-xs gap-3">
                    <div className="min-w-0">
                      <p className="text-[#FAF8F5] font-medium font-mono">{o.id}</p>
                      <p className="text-[#8E939C] truncate">
                        {formatDateBR(o.date)} · {o.items.map((it) => `${it.quantity}x ${it.name}`).join(', ')}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-[#E2C675]">{formatBRL(o.total)}</p>
                      <StatusText status={o.status} />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 pt-3 border-t border-[#FAF8F5]/10">
              <h4 className="text-sm font-serif text-[#E2C675]">Pagamentos registrados ({clientPayments.length})</h4>
              {clientPayments.length === 0 ? (
                <p className="text-xs text-[#8E939C]">Nenhum lançamento financeiro vinculado diretamente.</p>
              ) : (
                clientPayments.map((t) => (
                  <div key={t.id} className="p-3 rounded-xl bg-[#0B0E12] flex justify-between items-center text-xs gap-3">
                    <div className="min-w-0">
                      <p className="text-[#FAF8F5] font-medium truncate">{t.description}</p>
                      <p className="text-[#8E939C]">{formatDateBR(t.date)} · {t.paymentMethod}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-emerald-400">{formatBRL(t.amount)}</p>
                      <StatusText status={t.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteClient(confirmDelete.id);
        }}
        title="Excluir cliente"
        message={`Deseja excluir "${confirmDelete?.name}" do cadastro de clientes?`}
      />
    </div>
  );
};

export const AdminProfessionalsPage: React.FC = () => {
  const {
    professionals,
    services,
    dayOffRequests,
    currentAdmin,
    createProfessional,
    updateProfessional,
    deleteProfessional,
    updateDayOffStatus,
  } = useApp();
  const { configured, role, mfaCurrentLevel, mfaNextLevel, data: sbData } = useSupabase();
  const mfaPending = Boolean(configured && mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2');
  const canManageCommission = configured
    ? role === 'admin' && !mfaPending
    : currentAdmin?.role === 'Proprietário';

  const getAuthorizedRate = (pro: Professional): number => {
    if (!canManageCommission) return 0;
    if (configured) {
      const dbRate = sbData.professional_details.find((pd) => pd.user_id === pro.id)?.commission_rate;
      if (typeof dbRate === 'number') return dbRate;
    }
    return pro.commissionRate;
  };

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Professional | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Professional | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    roleTitle: '',
    bio: '',
    specialties: ['Cabelos'] as ServiceCategory[],
    serviceIds: [] as string[],
    workDays: ['Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    workHours: '09:00 – 19:00',
    commissionRate: 45,
    monthlyGoal: 12000,
    phone: '',
    imageUrl: '',
    coverUrl: '',
    active: true,
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      roleTitle: 'Hair Stylist',
      bio: '',
      specialties: ['Cabelos'],
      serviceIds: [],
      workDays: ['Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
      workHours: '09:00 – 19:00',
      commissionRate: canManageCommission ? 45 : 0,
      monthlyGoal: 12000,
      phone: '',
      imageUrl: '',
      coverUrl: '',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (p: Professional) => {
    setEditing(p);
    setForm({
      name: p.name,
      email: p.email,
      roleTitle: p.roleTitle,
      bio: p.bio,
      specialties: p.specialties,
      serviceIds: p.serviceIds || [],
      workDays: p.workDays,
      workHours: p.workHours,
      commissionRate: getAuthorizedRate(p),
      monthlyGoal: p.monthlyGoal,
      phone: p.phone,
      imageUrl: p.imageUrl || '',
      coverUrl: p.coverUrl || '',
      active: p.active,
    });
    setModalOpen(true);
  };

  const toggleArr = <T,>(arr: T[], value: T): T[] =>
    arr.includes(value) ? arr.filter((item) => item !== value) : [...arr, value];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Gestão de Profissionais"
        subtitle="Equipe, especialidades, serviços vinculados, dias/horários, comissões e folgas"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Adicionar profissional
          </GoldButton>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {professionals.map((p) => (
          <div key={p.id} className="surface-3d rounded-3xl p-5 min-w-0 w-full h-full flex flex-col justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <PortraitAvatar name={p.name} imageUrl={p.imageUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-base font-serif text-[#FAF8F5] break-words leading-snug">{p.name}</p>
                <p className="text-xs text-[#C9A449] break-words">{p.roleTitle}</p>
                <p className="text-[11px] text-[#A7ABB2] mt-1 break-words">{p.workDays.join(', ')} · {p.workHours}</p>
                <p className="text-[11px] text-[#8E939C] mt-0.5 break-words">{p.phone}</p>
              </div>
            </div>
            <div className={`grid ${canManageCommission ? 'grid-cols-2' : 'grid-cols-1'} gap-2 text-xs font-mono tabular-nums pt-3 border-t border-[#FAF8F5]/8 min-w-0`}>
              {canManageCommission && (
                <div className="min-w-0">
                  <p className="text-[#8E939C] font-sans text-[11px]">Comissão</p>
                  <p className="text-[#E2C675] font-semibold">{getAuthorizedRate(p)}%</p>
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[#8E939C] font-sans text-[11px]">Meta mensal</p>
                <p className="text-[#FAF8F5] font-semibold break-words">{formatBRL(p.monthlyGoal)}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <StatusText status={p.active ? 'Ativo' : 'Inativo'} />
              <div className="flex items-center gap-2 shrink-0">
                <GhostButton size="sm" onClick={() => updateProfessional(p.id, { active: !p.active })}>
                  {p.active ? 'Desativar' : 'Ativar'}
                </GhostButton>
                <GhostButton size="sm" onClick={() => openEdit(p)}>Editar</GhostButton>
                <GhostButton size="sm" variant="danger" onClick={() => setConfirmDelete(p)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </GhostButton>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Day Off Requests */}
      <div className="surface-3d rounded-3xl p-5 space-y-3">
        <h3 className="text-lg font-serif text-[#FAF8F5]">Solicitações de folga da equipe</h3>
        <div className="space-y-2.5">
          {dayOffRequests.map((req) => (
            <div key={req.id} className="p-3.5 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#FAF8F5]">
                  {req.professionalName} · <span className="font-mono text-[#E2C675]">{formatDateBR(req.date)}</span>
                </p>
                <p className="text-xs text-[#A7ABB2] mt-0.5">{req.reason}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {req.status === 'Pendente' ? (
                  <>
                    <button
                      onClick={() => updateDayOffStatus(req.id, 'Aprovada')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Aprovar
                    </button>
                    <button
                      onClick={() => updateDayOffStatus(req.id, 'Recusada')}
                      className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Recusar
                    </button>
                  </>
                ) : (
                  <StatusText status={req.status} />
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar profissional' : 'Novo profissional'} size="lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editing) {
              if (canManageCommission) {
                updateProfessional(editing.id, form);
              } else {
                const { commissionRate: _omitted, ...safePatch } = form;
                updateProfessional(editing.id, safePatch);
              }
            } else {
              createProfessional({
                ...form,
                commissionRate: canManageCommission ? form.commissionRate : 0,
              });
            }
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ImageUploadWidget
              label="Foto de perfil"
              currentPreview={form.imageUrl}
              onSelectSingle={(url) => setForm({ ...form, imageUrl: url })}
            />
            <ImageUploadWidget
              label="Banner de capa do perfil"
              currentPreview={form.coverUrl}
              onSelectSingle={(url) => setForm({ ...form, coverUrl: url })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nome">
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Cargo / Especialidade principal">
              <input required value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} className={inputClass} />
            </Field>
            <Field label="E-mail">
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Telefone">
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
            {canManageCommission && (
              <Field label="Comissão (%)">
                <input type="number" min={0} max={100} value={form.commissionRate} onChange={(e) => setForm({ ...form, commissionRate: Number(e.target.value) })} className={inputClass} />
              </Field>
            )}
            <Field label="Meta mensal (R$)">
              <input type="number" min={0} value={form.monthlyGoal} onChange={(e) => setForm({ ...form, monthlyGoal: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          {configured && role === 'admin' && (
            <p className="rounded-xl bg-[#0B0E12] border border-[#C9A449]/25 px-3.5 py-2.5 text-[11px] text-[#A7ABB2]">
              O acesso individual de login desta profissional é autorizado exclusivamente pelo administrador em{' '}
              <Link to="/admin/usuarios" className="text-[#E2C675] hover:underline font-medium">
                Usuários &amp; Permissões
              </Link>
              .
            </p>
          )}
          <Field label="Horário de trabalho">
            <input value={form.workHours} onChange={(e) => setForm({ ...form, workHours: e.target.value })} className={inputClass} />
          </Field>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#C8CBD1]">Dias de atendimento</span>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => {
                const selected = form.workDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setForm({ ...form, workDays: toggleArr(form.workDays, day) })}
                    className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${
                      selected ? 'gold-btn-3d border-transparent' : 'bg-[#0B0E12] border-[#FAF8F5]/12 text-[#A7ABB2]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#C8CBD1]">Especialidades</span>
            <div className="flex flex-wrap gap-2">
              {CATS.map((cat) => {
                const selected = form.specialties.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setForm({ ...form, specialties: toggleArr(form.specialties, cat) })}
                    className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${
                      selected ? 'border-[#C9A449] bg-[#C9A449]/20 text-[#E2C675]' : 'bg-[#0B0E12] border-[#FAF8F5]/12 text-[#A7ABB2]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#C8CBD1]">Serviços que realiza</span>
            <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2.5 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10">
              {services.map((srv) => (
                <label key={srv.id} className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.serviceIds.includes(srv.id)}
                    onChange={() => setForm({ ...form, serviceIds: toggleArr(form.serviceIds, srv.id) })}
                    className="accent-[#C9A449]"
                  />
                  <span className="truncate">{srv.name}</span>
                </label>
              ))}
            </div>
          </div>
          <Field label="Biografia profissional">
            <textarea rows={2} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className={inputClass} />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-[#C9A449]" />
            Profissional ativo na agenda pública
          </label>
          <GoldButton fullWidth type="submit">Salvar profissional</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteProfessional(confirmDelete.id);
        }}
        title="Excluir profissional"
        message={`Deseja remover "${confirmDelete?.name}" da equipe?`}
      />
    </div>
  );
};

export const AdminServicesPage: React.FC = () => {
  const { services, professionals, createService, updateService, deleteService, updateProfessional } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ServiceItem | null>(null);
  const [assignedProIds, setAssignedProIds] = useState<string[]>([]);
  const [form, setForm] = useState({
    name: '',
    category: 'Cabelos' as ServiceCategory,
    description: '',
    price: 100,
    promoPrice: 80,
    durationMin: 60,
    featured: true,
    isPromo: false,
    active: true,
    imageUrl: '',
    artworkVariant: 'hair' as ServiceItem['artworkVariant'],
  });

  const openNew = () => {
    setEditing(null);
    setAssignedProIds([]);
    setForm({
      name: '',
      category: 'Cabelos',
      description: '',
      price: 100,
      promoPrice: 80,
      durationMin: 60,
      featured: true,
      isPromo: false,
      active: true,
      imageUrl: '',
      artworkVariant: 'hair',
    });
    setModalOpen(true);
  };

  const openEdit = (s: ServiceItem) => {
    setEditing(s);
    setAssignedProIds(
      professionals.filter((p) => (p.serviceIds || []).includes(s.id)).map((p) => p.id)
    );
    setForm({
      name: s.name,
      category: s.category,
      description: s.description,
      price: s.price,
      promoPrice: s.promoPrice || s.price,
      durationMin: s.durationMin,
      featured: s.featured,
      isPromo: s.isPromo,
      active: s.active !== false,
      imageUrl: s.imageUrl || '',
      artworkVariant: s.artworkVariant,
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      updateService(editing.id, form);
      // Sync enabled professionals association
      professionals.forEach((p) => {
        const had = (p.serviceIds || []).includes(editing.id);
        const wants = assignedProIds.includes(p.id);
        if (had !== wants) {
          const nextIds = wants
            ? [...(p.serviceIds || []), editing.id]
            : (p.serviceIds || []).filter((id) => id !== editing.id);
          updateProfessional(p.id, { serviceIds: nextIds });
        }
      });
    } else {
      createService(form);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestão de Serviços"
        subtitle="Preços, durações, promoções, profissionais habilitados e visibilidade na vitrine"
        action={
          <GoldButton size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" /> Adicionar serviço
          </GoldButton>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
        {services.map((s) => {
          const isActive = s.active !== false;
          const prosCount = professionals.filter(
            (p) => (p.serviceIds || []).includes(s.id) || p.specialties.includes(s.category)
          ).length;
          return (
            <div key={s.id} className="group surface-3d rounded-3xl overflow-hidden min-w-0 w-full h-full flex flex-col hover:border-[#C9A449]/65 transition-all">
              <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414]">
                <ServiceArtwork service={s} />
              </div>
              <div className="p-4 flex-1 min-w-0 flex flex-col gap-3">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-[#C9A449] leading-snug">
                      {s.category} · {s.durationMin} min
                      {s.featured ? ' · Destaque' : ''}
                      {s.isPromo ? ' · Promoção' : ''}
                    </p>
                    <StatusText status={isActive ? 'Ativo' : 'Inativo'} />
                  </div>
                  <h3 className="text-base font-serif text-[#FAF8F5] mt-0.5 leading-snug break-words">{s.name}</h3>
                  <p className="text-xs text-[#A7ABB2] line-clamp-2 mt-1 break-words">{s.description}</p>
                  <p className="text-[11px] text-[#8E939C] mt-1">{prosCount} profissional(is) habilitado(s)</p>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#FAF8F5]/8">
                  <span className="font-mono text-sm font-semibold text-[#E2C675] tabular-nums">
                    {formatBRL(s.isPromo && s.promoPrice ? s.promoPrice : s.price)}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <GhostButton size="sm" onClick={() => updateService(s.id, { active: !isActive })}>
                      {isActive ? 'Desativar' : 'Ativar'}
                    </GhostButton>
                    <GhostButton size="sm" onClick={() => openEdit(s)}>Editar</GhostButton>
                    <GhostButton size="sm" variant="danger" onClick={() => setConfirmDelete(s)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </GhostButton>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar serviço' : 'Novo serviço'} size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <ImageUploadWidget
            label="Foto do serviço"
            currentPreview={form.imageUrl}
            onSelectSingle={(url) => setForm({ ...form, imageUrl: url })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nome do serviço">
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Categoria">
              <select
                value={form.category}
                onChange={(e) => {
                  const category = e.target.value as ServiceCategory;
                  const map: Record<ServiceCategory, ServiceItem['artworkVariant']> = {
                    Cabelos: 'hair', Unhas: 'nails', Estética: 'facial', Sobrancelhas: 'brows', Maquiagem: 'makeup', Spa: 'spa',
                  };
                  setForm({ ...form, category, artworkVariant: map[category] });
                }}
                className={inputClass}
              >
                {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Preço normal (R$)">
              <input type="number" min={0} step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Duração (minutos)">
              <input type="number" min={10} step={5} required value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <Field label="Descrição">
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </Field>
          {editing && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#C8CBD1]">Profissionais habilitados para este serviço</span>
              <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2.5 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10">
                {professionals.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-xs text-[#C8CBD1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={assignedProIds.includes(p.id)}
                      onChange={() =>
                        setAssignedProIds((prev) =>
                          prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                        )
                      }
                      className="accent-[#C9A449]"
                    />
                    <span className="truncate">{p.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-5 items-center text-xs text-[#C8CBD1]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-[#C9A449]" />
              Ativo na vitrine
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} className="accent-[#C9A449]" />
              Em destaque
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.isPromo} onChange={(e) => setForm({ ...form, isPromo: e.target.checked })} className="accent-[#C9A449]" />
              Preço promocional
            </label>
          </div>
          {form.isPromo && (
            <Field label="Valor promocional (R$)">
              <input type="number" min={0} step="0.01" value={form.promoPrice} onChange={(e) => setForm({ ...form, promoPrice: Number(e.target.value) })} className={inputClass} />
            </Field>
          )}
          <GoldButton fullWidth type="submit">Salvar serviço</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deleteService(confirmDelete.id);
        }}
        title="Excluir serviço"
        message={`Deseja excluir o serviço "${confirmDelete?.name}"?`}
      />
    </div>
  );
};
