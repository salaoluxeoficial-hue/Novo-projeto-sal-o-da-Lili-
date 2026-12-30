import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  DollarSign,
  Users,
  Calendar,
  Scissors,
  Package,
  Plus,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Trash2,
  Lock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatBRL,
  formatDateBR,
  getTodayISO,
  offsetDateISO,
} from '../../data/seedData';
import { buildMonthlyRevenueSeries } from '../../lib/supabaseMappers';
import { Appointment, PaymentMethod } from '../../types';
import {
  ConfirmModal,
  Field,
  GhostButton,
  GoldButton,
  MetricCard,
  Modal,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Common';

const tooltipStyle = {
  backgroundColor: '#12151C',
  border: '1px solid rgba(201,164,73,0.4)',
  borderRadius: '12px',
  color: '#FAF8F5',
  fontSize: '12px',
};

export const AdminDashboardPage: React.FC = () => {
  const { appointments, clients, professionals, products, orders, transactions, dayOffRequests } = useApp();
  const today = getTodayISO();

  const totalRevenue = transactions
    .filter((t) => t.type === 'Entrada' && t.status === 'Confirmado')
    .reduce((acc, t) => acc + t.amount, 0);
  const activeClients = clients.filter((c) => c.active !== false).length;
  const todayApts = appointments.filter((a) => a.date === today && a.status !== 'Cancelado');
  const completedCount = appointments.filter((a) => a.status === 'Concluído').length;
  const soldProductUnits = orders.reduce(
    (sum, o) => sum + o.items.reduce((s, it) => s + it.quantity, 0),
    0
  );
  const lowStock = products.filter((p) => p.active !== false && p.stock <= p.minStock);
  const pendingDayOff = dayOffRequests.filter((r) => r.status === 'Pendente');

  const proPerfData = professionals.map((p) => ({
    name: p.name.split(' ')[0],
    atendimentos: appointments.filter((a) => a.professionalId === p.id && a.status === 'Concluído').length,
  }));

  const serviceRank = useMemo(() => {
    const map = new Map<string, number>();
    appointments.forEach((a) => map.set(a.serviceName, (map.get(a.serviceName) || 0) + 1));
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [appointments]);

  const revenueSeries = useMemo(
    () => buildMonthlyRevenueSeries(transactions, appointments),
    [transactions, appointments]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Visão Geral do Salão"
        subtitle="Indicadores calculados em tempo real a partir dos registros confirmados"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <MetricCard
          label="Faturamento confirmado"
          value={formatBRL(totalRevenue)}
          hint="entradas confirmadas"
          icon={DollarSign}
        />
        <MetricCard label="Clientes ativos" value={String(activeClients)} hint={`de ${clients.length} cadastrados`} icon={Users} />
        <MetricCard label="Agendamentos hoje" value={String(todayApts.length)} hint="em operação" icon={Calendar} />
        <MetricCard label="Serviços concluídos" value={String(completedCount)} hint="nos registros" icon={Scissors} />
        <MetricCard label="Produtos vendidos" value={`${soldProductUnits} un.`} hint="pedidos registrados" icon={Package} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 min-w-0">
        <div className="lg:col-span-2 surface-3d rounded-3xl p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Histórico (6 meses)</h3>
            <span className="text-xs text-[#A7ABB2]">Em R$</span>
          </div>
          <div className="h-64 min-w-0 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueSeries}>
                <defs>
                  <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C9A449" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#C9A449" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(250,248,245,0.06)" />
                <XAxis dataKey="month" stroke="#8E939C" fontSize={12} />
                <YAxis stroke="#8E939C" fontSize={12} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatBRL(Number(v ?? 0))} />
                <Area type="monotone" dataKey="faturamento" stroke="#C9A449" strokeWidth={2.2} fill="url(#revFill)" name="Faturamento" />
                <Area type="monotone" dataKey="despesas" stroke="#6B7280" strokeWidth={1.8} fill="transparent" name="Despesas" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-3d rounded-3xl p-4 sm:p-5 space-y-4 min-w-0">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Atendimentos concluídos</h3>
          <div className="h-64 min-w-0 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={proPerfData} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(250,248,245,0.06)" />
                <XAxis type="number" allowDecimals={false} stroke="#8E939C" fontSize={11} />
                <YAxis type="category" dataKey="name" stroke="#C8CBD1" fontSize={11} width={68} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="atendimentos" fill="#C9A449" radius={[0, 8, 8, 0]} name="Concluídos" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Operational Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-3d rounded-3xl p-5 space-y-3">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Serviços mais procurados</h3>
          <div className="space-y-2.5">
            {serviceRank.length === 0 ? (
              <p className="text-xs text-[#8E939C]">Nenhum agendamento registrado ainda.</p>
            ) : (
              serviceRank.map((item, idx) => (
                <div key={item.name} className="flex items-center justify-between gap-3 py-2 border-b border-[#FAF8F5]/6 last:border-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono text-[#E2C675] tabular-nums">0{idx + 1}.</span>
                    <span className="text-sm text-[#FAF8F5] truncate">{item.name}</span>
                  </div>
                  <span className="text-xs font-mono text-[#A7ABB2] tabular-nums shrink-0">{item.count} agend.</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="surface-3d rounded-3xl p-5 space-y-3">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Resumo operacional</h3>
          <div className="space-y-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/8 flex items-center justify-between">
              <span className="flex items-center gap-2 text-[#FAF8F5]">
                <AlertTriangle className="w-4 h-4 text-amber-400" /> Produtos abaixo do estoque mínimo
              </span>
              <span className="font-mono text-amber-400 font-semibold tabular-nums">{lowStock.length}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/8 flex items-center justify-between">
              <span className="flex items-center gap-2 text-[#FAF8F5]">
                <Calendar className="w-4 h-4 text-[#C9A449]" /> Solicitações de folga pendentes
              </span>
              <span className="font-mono text-[#E2C675] font-semibold tabular-nums">{pendingDayOff.length}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/8 flex items-center justify-between">
              <span className="flex items-center gap-2 text-[#FAF8F5]">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Profissionais ativos em operação
              </span>
              <span className="font-mono text-emerald-400 font-semibold tabular-nums">
                {professionals.filter((p) => p.active).length}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AdminAgendaPage: React.FC = () => {
  const {
    appointments,
    professionals,
    clients,
    services,
    paymentMethods,
    timeBlocks,
    createAppointment,
    updateAppointment,
    deleteAppointment,
    createTimeBlock,
    deleteTimeBlock,
    pushToast,
  } = useApp();

  const [view, setView] = useState<'day' | 'week' | 'month'>('day');
  const [proFilter, setProFilter] = useState('all');
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [confirmDeleteApt, setConfirmDeleteApt] = useState<Appointment | null>(null);
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [confirmDeleteBlockId, setConfirmDeleteBlockId] = useState<string | null>(null);

  const methodOptions = useMemo(
    () => paymentMethods.filter((pm) => pm.enabled).map((pm) => pm.method),
    [paymentMethods]
  );
  const defaultMethod = methodOptions[0] || paymentMethods[0]?.method || 'Pix';

  const [form, setForm] = useState({
    clientId: clients[0]?.id || '',
    serviceId: services[0]?.id || '',
    professionalId: professionals[0]?.id || '',
    date: getTodayISO(),
    time: '10:00',
    paymentMethod: defaultMethod as PaymentMethod,
    status: 'Confirmado' as Appointment['status'],
    notes: '',
  });

  const [blockForm, setBlockForm] = useState({
    professionalId: professionals[0]?.id || '',
    date: getTodayISO(),
    startTime: '12:00',
    endTime: '13:00',
    reason: 'Intervalo / Reunião',
  });

  const filtered = useMemo(() => {
    return appointments
      .filter((a) => {
        if (proFilter !== 'all' && a.professionalId !== proFilter) return false;
        if (view === 'day') return a.date === selectedDate;
        if (view === 'week') {
          const min = offsetDateISO(-1);
          const max = offsetDateISO(6);
          return a.date >= min && a.date <= max;
        }
        return true;
      })
      .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  }, [appointments, proFilter, view, selectedDate]);

  const filteredBlocks = useMemo(
    () =>
      timeBlocks
        .filter((b) => proFilter === 'all' || b.professionalId === proFilter)
        .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)),
    [timeBlocks, proFilter]
  );

  const openNew = () => {
    setEditing(null);
    setForm({
      clientId: clients[0]?.id || '',
      serviceId: services[0]?.id || '',
      professionalId: professionals[0]?.id || '',
      date: selectedDate,
      time: '10:00',
      paymentMethod: defaultMethod,
      status: 'Confirmado',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (apt: Appointment) => {
    setEditing(apt);
    setForm({
      clientId: apt.clientId,
      serviceId: apt.serviceId,
      professionalId: apt.professionalId,
      date: apt.date,
      time: apt.time,
      paymentMethod: apt.paymentMethod,
      status: apt.status,
      notes: apt.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cli = clients.find((c) => c.id === form.clientId) || clients[0];
    const srv = services.find((s) => s.id === form.serviceId) || services[0];
    const pro = professionals.find((p) => p.id === form.professionalId) || professionals[0];
    if (!cli || !srv || !pro) {
      pushToast('Dados incompletos', 'Cadastre cliente, serviço e profissional antes de agendar.', 'warning');
      return;
    }
    const price = srv.isPromo && srv.promoPrice ? srv.promoPrice : srv.price;

    if (editing) {
      updateAppointment(editing.id, {
        clientId: cli.id,
        clientName: cli.name,
        serviceId: srv.id,
        serviceName: srv.name,
        professionalId: pro.id,
        professionalName: pro.name,
        date: form.date,
        time: form.time,
        durationMin: srv.durationMin,
        price,
        status: form.status,
        paymentMethod: form.paymentMethod,
        notes: form.notes,
      });
    } else {
      const created = await createAppointment({
        clientId: cli.id,
        clientName: cli.name,
        serviceId: srv.id,
        serviceName: srv.name,
        professionalId: pro.id,
        professionalName: pro.name,
        date: form.date,
        time: form.time,
        durationMin: srv.durationMin,
        price,
        status: form.status,
        paymentMethod: form.paymentMethod,
        paymentStatus: 'Pendente',
        notes: form.notes,
      });
      if (!created) return;
    }
    setModalOpen(false);
  };

  const handleCreateBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockForm.professionalId || !blockForm.reason.trim()) {
      pushToast('Campos obrigatórios', 'Selecione o profissional e informe o motivo.', 'warning');
      return;
    }
    if (blockForm.endTime <= blockForm.startTime) {
      pushToast('Horário inválido', 'O horário de término deve ser após o início.', 'warning');
      return;
    }
    createTimeBlock({
      professionalId: blockForm.professionalId,
      date: blockForm.date,
      startTime: blockForm.startTime,
      endTime: blockForm.endTime,
      reason: blockForm.reason.trim(),
    });
    setBlockModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Agenda Geral"
        subtitle="Controle diário, semanal, mensal e bloqueios de horário dos profissionais"
        action={
          <div className="flex flex-wrap gap-2">
            <GhostButton size="sm" onClick={() => setBlockModalOpen(true)}>
              <Lock className="w-4 h-4" /> Bloquear horário
            </GhostButton>
            <GoldButton size="sm" onClick={openNew}>
              <Plus className="w-4 h-4" /> Novo agendamento
            </GoldButton>
          </div>
        }
      />

      <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
        <div className="inline-flex p-1 rounded-xl bg-[#12151B] border border-[#FAF8F5]/10">
          {([
            { id: 'day', label: 'Diária' },
            { id: 'week', label: 'Semanal' },
            { id: 'month', label: 'Mensal' },
          ] as const).map((t) => (
            <button
              key={t.id}
              onClick={() => setView(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${view === t.id ? 'gold-btn-3d' : 'text-[#A7ABB2]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {view === 'day' && (
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className={`${inputClass} sm:w-48`}
          />
        )}
        <select value={proFilter} onChange={(e) => setProFilter(e.target.value)} className={`${inputClass} sm:w-60`}>
          <option value="all">Todos os profissionais</option>
          {professionals.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      <div className="surface-3d rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
              <tr>
                <th className="p-4 font-medium">Data / Hora</th>
                <th className="p-4 font-medium">Cliente</th>
                <th className="p-4 font-medium">Serviço</th>
                <th className="p-4 font-medium">Profissional</th>
                <th className="p-4 font-medium">Status</th>
                <th className="p-4 font-medium text-right">Valor</th>
                <th className="p-4 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF8F5]/6">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-[#8E939C]">
                    Nenhum agendamento encontrado para o filtro selecionado.
                  </td>
                </tr>
              ) : (
                filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-[#FAF8F5]/3">
                    <td className="p-4 font-mono tabular-nums whitespace-nowrap">
                      <span className="text-[#FAF8F5]">{formatDateBR(a.date)}</span>
                      <span className="text-[#E2C675] ml-2">{a.time}</span>
                    </td>
                    <td className="p-4 text-[#FAF8F5] font-medium whitespace-nowrap">{a.clientName}</td>
                    <td className="p-4 text-[#C8CBD1] whitespace-nowrap">{a.serviceName}</td>
                    <td className="p-4 text-[#A7ABB2] whitespace-nowrap">{a.professionalName}</td>
                    <td className="p-4 whitespace-nowrap"><StatusText status={a.status} /></td>
                    <td className="p-4 text-right font-mono text-[#E2C675] tabular-nums whitespace-nowrap">
                      {formatBRL(a.price)}
                    </td>
                    <td className="p-4 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => openEdit(a)}
                        className="text-[#E2C675] hover:underline cursor-pointer"
                      >
                        Editar
                      </button>
                      {a.status !== 'Confirmado' && a.status !== 'Concluído' && (
                        <button
                          onClick={() => updateAppointment(a.id, { status: 'Confirmado' })}
                          className="text-emerald-400 hover:underline cursor-pointer"
                          title="Confirmar"
                        >
                          <CheckCircle2 className="w-4 h-4 inline" />
                        </button>
                      )}
                      {a.status !== 'Cancelado' && a.status !== 'Concluído' && (
                        <button
                          onClick={() => updateAppointment(a.id, { status: 'Cancelado' })}
                          className="text-amber-400 hover:underline cursor-pointer"
                          title="Cancelar"
                        >
                          <XCircle className="w-4 h-4 inline" />
                        </button>
                      )}
                      <button
                        onClick={() => setConfirmDeleteApt(a)}
                        className="text-red-400 hover:text-red-300 cursor-pointer"
                        title="Excluir agendamento"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Time Blocks Section */}
      <div className="surface-3d rounded-3xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-serif text-[#FAF8F5] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#C9A449]" /> Bloqueios de horário ({filteredBlocks.length})
          </h3>
          <GhostButton size="sm" onClick={() => setBlockModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Novo bloqueio
          </GhostButton>
        </div>
        {filteredBlocks.length === 0 ? (
          <p className="text-xs text-[#8E939C]">Nenhum horário bloqueado no momento.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredBlocks.map((b) => {
              const pro = professionals.find((p) => p.id === b.professionalId);
              return (
                <div
                  key={b.id}
                  className="p-3.5 rounded-2xl bg-[#0B0E12] border border-[#FAF8F5]/8 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#FAF8F5] truncate">
                      {pro?.name || 'Profissional'} · <span className="font-mono text-[#E2C675]">{formatDateBR(b.date)}</span>
                    </p>
                    <p className="text-[11px] text-[#A7ABB2] font-mono tabular-nums mt-0.5">
                      {b.startTime} – {b.endTime} · <span className="font-sans">{b.reason}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteBlockId(b.id)}
                    aria-label="Remover bloqueio"
                    className="text-red-400 hover:text-red-300 cursor-pointer shrink-0 p-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Appointment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar agendamento' : 'Criar novo agendamento'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Cliente">
            <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className={inputClass}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Serviço">
            <select value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })} className={inputClass}>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name} ({formatBRL(s.price)})</option>)}
            </select>
          </Field>
          <Field label="Profissional">
            <select value={form.professionalId} onChange={(e) => setForm({ ...form, professionalId: e.target.value })} className={inputClass}>
              {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Data">
              <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Hora">
              <input type="time" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Pagamento">
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })}
                className={inputClass}
              >
                {Array.from(new Set([...methodOptions, form.paymentMethod])).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Appointment['status'] })}
                className={inputClass}
              >
                <option value="Pendente">Pendente</option>
                <option value="Confirmado">Confirmado</option>
                <option value="Concluído">Concluído</option>
                <option value="Cancelado">Cancelado</option>
              </select>
            </Field>
          </div>
          <Field label="Observações">
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex gap-2 justify-end">
            <GhostButton type="button" onClick={() => setModalOpen(false)}>Cancelar</GhostButton>
            <GoldButton type="submit">Salvar</GoldButton>
          </div>
        </form>
      </Modal>

      {/* Time Block Modal */}
      <Modal
        open={blockModalOpen}
        onClose={() => setBlockModalOpen(false)}
        title="Bloquear horário na agenda"
      >
        <form onSubmit={handleCreateBlock} className="space-y-4">
          <Field label="Profissional">
            <select
              value={blockForm.professionalId}
              onChange={(e) => setBlockForm({ ...blockForm, professionalId: e.target.value })}
              className={inputClass}
            >
              {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Data">
            <input
              type="date"
              required
              value={blockForm.date}
              onChange={(e) => setBlockForm({ ...blockForm, date: e.target.value })}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Início">
              <input
                type="time"
                required
                value={blockForm.startTime}
                onChange={(e) => setBlockForm({ ...blockForm, startTime: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Término">
              <input
                type="time"
                required
                value={blockForm.endTime}
                onChange={(e) => setBlockForm({ ...blockForm, endTime: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Motivo do bloqueio">
            <input
              required
              value={blockForm.reason}
              onChange={(e) => setBlockForm({ ...blockForm, reason: e.target.value })}
              placeholder="Ex: Almoço, curso externo, folga parcial"
              className={inputClass}
            />
          </Field>
          <div className="flex gap-2 justify-end">
            <GhostButton type="button" onClick={() => setBlockModalOpen(false)}>Cancelar</GhostButton>
            <GoldButton type="submit">Criar bloqueio</GoldButton>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDeleteApt)}
        onClose={() => setConfirmDeleteApt(null)}
        onConfirm={() => {
          if (confirmDeleteApt) deleteAppointment(confirmDeleteApt.id);
        }}
        title="Excluir agendamento"
        message={`Deseja excluir permanentemente o agendamento de "${confirmDeleteApt?.clientName}" (${confirmDeleteApt?.serviceName})?`}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteBlockId)}
        onClose={() => setConfirmDeleteBlockId(null)}
        onConfirm={() => {
          if (confirmDeleteBlockId) deleteTimeBlock(confirmDeleteBlockId);
        }}
        title="Remover bloqueio"
        message="Deseja remover este bloqueio de horário da agenda?"
      />
    </div>
  );
};
