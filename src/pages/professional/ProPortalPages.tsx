import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Calendar,
  Wallet,
  Target,
  CheckCircle2,
  Clock,
  Plus,
  Ban,
  Trash2,
  Bell,
  Camera,
  Phone,
  Mail,
  Star,
  Scissors,
  ShoppingBag,
  Check,
  Edit3,
  UserPlus,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useSupabase } from '../../context/SupabaseContext';
import { formatBRL, formatDateBR, getTodayISO, offsetDateISO } from '../../data/seedData';
import { getAvailableSlots } from '../../utils/scheduling';
import { Appointment, PaymentMethod } from '../../types';
import { PortraitAvatar } from '../../components/ui/LuxuryArtwork';
import { AccountSecurityCard } from '../../components/auth/AccountSecurityCard';
import {
  ConfirmModal,
  EmptyState,
  Field,
  GhostButton,
  GoldButton,
  ImageUploadWidget,
  MetricCard,
  Modal,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Common';

const DEFAULT_PRO_COVER = '/src/assets/images/hero_salon_luxury_1798230984250.jpg';

const chartTooltipStyle = {
  backgroundColor: '#12151C',
  border: '1px solid rgba(201,164,73,0.4)',
  borderRadius: '12px',
  color: '#FAF8F5',
  fontSize: '12px',
};

function useAuthorizedProCommission(
  proId: string | undefined,
  fallbackRate: number | undefined
): { canViewCommission: boolean; commissionRate: number | null } {
  const { configured, session, role, mfaCurrentLevel, mfaNextLevel, data } = useSupabase();
  if (!proId) return { canViewCommission: false, commissionRate: null };
  if (!configured) {
    return { canViewCommission: true, commissionRate: fallbackRate ?? 0 };
  }
  const mfaPending = Boolean(mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2');
  const authorized =
    !mfaPending &&
    Boolean(session?.user?.id) &&
    (role === 'admin' || (role === 'professional' && session!.user.id === proId));
  if (!authorized) {
    return { canViewCommission: false, commissionRate: null };
  }
  const dbRow = data.professional_details.find((pd) => pd.user_id === proId);
  const rate = typeof dbRow?.commission_rate === 'number' ? dbRow.commission_rate : (fallbackRate ?? 0);
  return { canViewCommission: true, commissionRate: rate };
}

const ProSocialHeader: React.FC<{
  onEdit?: () => void;
  showActions?: boolean;
}> = ({ onEdit, showActions = true }) => {
  const navigate = useNavigate();
  const { currentPro, services, appointments, logoutPro } = useApp();
  const { canViewCommission, commissionRate } = useAuthorizedProCommission(
    currentPro?.id,
    currentPro?.commissionRate
  );
  if (!currentPro) return null;

  const myApts = appointments.filter((a) => a.professionalId === currentPro.id);
  const completedCount = currentPro.completedCount + myApts.filter((a) => a.status === 'Concluído').length;
  const offeredServices = services.filter(
    (s) => currentPro.serviceIds.includes(s.id) || currentPro.specialties.includes(s.category)
  );

  return (
    <section className="surface-3d rounded-3xl overflow-hidden min-w-0">
      {/* Cover Banner */}
      <div className="relative w-full h-36 sm:h-48 lg:h-56 overflow-hidden bg-[#111419]">
        <img
          src={currentPro.coverUrl || DEFAULT_PRO_COVER}
          alt={`Capa de ${currentPro.name}`}
          className="absolute inset-0 w-full h-full object-cover object-center"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D11] via-[#0B0D11]/35 to-black/25" />
        {onEdit && (
          <button
            onClick={onEdit}
            className="absolute top-3 right-3 sm:top-4 sm:right-4 px-3 py-1.5 rounded-xl bg-[#080A0C]/80 backdrop-blur-md border border-[#C9A449]/45 text-[11px] sm:text-xs font-medium text-[#FAF8F5] hover:border-[#C9A449] inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
          >
            <Camera className="w-3.5 h-3.5 text-[#E2C675] shrink-0" />
            <span>Personalizar capa</span>
          </button>
        )}
      </div>

      {/* Identity Block */}
      <div className="px-4 sm:px-7 pb-5 sm:pb-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-14 relative z-10">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3.5 sm:gap-5 min-w-0">
            <div className="relative shrink-0 w-fit">
              <div className="rounded-full p-1 bg-[#0B0D11] border-2 border-[#C9A449]/85 shadow-[0_10px_28px_rgba(0,0,0,0.8)]">
                <PortraitAvatar name={currentPro.name} imageUrl={currentPro.imageUrl} size="xl" ring={false} />
              </div>
              {onEdit && (
                <button
                  onClick={onEdit}
                  aria-label="Alterar foto profissional"
                  className="absolute bottom-1 right-1 w-8 h-8 rounded-full gold-icon-3d flex items-center justify-center cursor-pointer hover:brightness-110"
                >
                  <Camera className="w-3.5 h-3.5 text-[#080A0C]" />
                </button>
              )}
            </div>

            <div className="min-w-0 space-y-1 pb-1">
              <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-[#FAF8F5] leading-tight break-words">
                {currentPro.name}
              </h2>
              <p className="text-xs sm:text-sm text-[#C9A449] font-medium break-words">
                {currentPro.roleTitle} · {currentPro.specialties.join(' / ')}
              </p>
            </div>
          </div>

          {showActions && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onEdit ? (
                <GoldButton size="sm" onClick={onEdit}>
                  <Edit3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Editar perfil</span>
                </GoldButton>
              ) : (
                <GoldButton size="sm" onClick={() => navigate('/profissional/perfil')}>
                  <Edit3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Meu perfil</span>
                </GoldButton>
              )}
            </div>
          )}
        </div>

        {/* Bio & Contact */}
        <div className="mt-4 space-y-3">
          {currentPro.bio && (
            <p className="text-xs sm:text-sm text-[#D1D3D8] leading-relaxed max-w-2xl break-words">
              {currentPro.bio}
            </p>
          )}
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#A7ABB2]">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#C9A449] shrink-0" /> {currentPro.phone}
            </span>
            <span className="inline-flex items-center gap-1.5 break-all">
              <Mail className="w-3.5 h-3.5 text-[#C9A449] shrink-0" /> {currentPro.email}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#C9A449] shrink-0" /> {currentPro.workDays.join(', ')} · {currentPro.workHours}
            </span>
          </div>
          {offeredServices.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-1 text-xs">
              <span className="inline-flex items-center gap-1 text-[#C9A449] font-medium shrink-0">
                <Scissors className="w-3.5 h-3.5" /> Serviços:
              </span>
              <span className="text-[#D1D3D8] break-words">
                {offeredServices.map((s) => s.name).join(' · ')}
              </span>
            </div>
          )}
        </div>

        {/* Professional Highlights */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-[#FAF8F5]/8">
          <div className="p-3 rounded-2xl bg-[#0B0E12]/80 border border-[#FAF8F5]/6 min-w-0">
            <p className="text-lg sm:text-xl font-mono font-semibold text-[#E2C675] tabular-nums">{completedCount}</p>
            <p className="text-[11px] text-[#A7ABB2] mt-0.5 truncate">Atendimentos</p>
          </div>
          <div className="p-3 rounded-2xl bg-[#0B0E12]/80 border border-[#FAF8F5]/6 min-w-0">
            <p className="text-lg sm:text-xl font-mono font-semibold text-[#FAF8F5] tabular-nums inline-flex items-center gap-1">
              <Star className="w-4 h-4 fill-[#C9A449] text-[#C9A449] shrink-0" /> {currentPro.rating.toFixed(1)}
            </p>
            <p className="text-[11px] text-[#A7ABB2] mt-0.5 truncate">Avaliação média</p>
          </div>
          <div className="p-3 rounded-2xl bg-[#0B0E12]/80 border border-[#FAF8F5]/6 min-w-0">
            <p className="text-lg sm:text-xl font-mono font-semibold text-[#FAF8F5] tabular-nums">
              {canViewCommission ? `${commissionRate}%` : 'Restrito'}
            </p>
            <p className="text-[11px] text-[#A7ABB2] mt-0.5 truncate">Comissão atual</p>
          </div>
          <div className="p-3 rounded-2xl bg-[#0B0E12]/80 border border-[#FAF8F5]/6 min-w-0">
            <p className="text-lg sm:text-xl font-mono font-semibold text-[#FAF8F5] tabular-nums">{offeredServices.length}</p>
            <p className="text-[11px] text-[#A7ABB2] mt-0.5 truncate">Serviços ativos</p>
          </div>
        </div>
      </div>
    </section>
  );
};

export const ProDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { currentPro, appointments, notifications, markNotificationRead } = useApp();
  const { canViewCommission, commissionRate } = useAuthorizedProCommission(
    currentPro?.id,
    currentPro?.commissionRate
  );
  if (!currentPro) return null;

  const today = getTodayISO();
  const mine = appointments.filter((a) => a.professionalId === currentPro.id);
  const todayList = mine.filter((a) => a.date === today && a.status !== 'Cancelado');
  const receivedUpcoming = mine.filter((a) => a.status === 'Pendente' || a.status === 'Confirmado');
  const completed = mine.filter((a) => a.status === 'Concluído');
  const revenue = completed.reduce((acc, a) => acc + a.price, 0);
  const commission = canViewCommission ? (revenue * (commissionRate ?? 0)) / 100 : 0;
  const goalPct = Math.min(100, Math.round((revenue / Math.max(1, currentPro.monthlyGoal)) * 100));

  const weeklySeries = [
    { day: 'Ter', valor: 0 },
    { day: 'Qua', valor: 0 },
    { day: 'Qui', valor: 0 },
    { day: 'Sex', valor: 0 },
    { day: 'Sáb', valor: 0 },
  ].map((entry, idx) => {
    const dayIso = offsetDateISO(idx - 2);
    const total = mine
      .filter((a) => a.date === dayIso && a.status !== 'Cancelado')
      .reduce((acc, a) => acc + a.price, 0);
    return { ...entry, valor: total };
  });

  const myNotes = notifications.filter(
    (n) => (n.audience === 'pro' && (!n.professionalId || n.professionalId === currentPro.id)) || n.audience === 'all'
  );

  return (
    <div className="space-y-6">
      <ProSocialHeader />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Hoje na agenda" value={String(todayList.length)} hint="atendimentos" icon={Calendar} />
        <MetricCard
          label="Agendamentos recebidos"
          value={String(receivedUpcoming.length)}
          hint="pendentes e confirmados"
          icon={CheckCircle2}
        />
        <MetricCard
          label="Comissão apurada"
          value={canViewCommission ? formatBRL(commission) : 'Restrito'}
          hint={canViewCommission ? `${commissionRate}% sobre concluídos` : 'Visível ao ADM e titular'}
          icon={Wallet}
        />
        <MetricCard label="Meta mensal" value={`${goalPct}%`} hint={formatBRL(currentPro.monthlyGoal)} icon={Target} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 min-w-0">
        <div className="lg:col-span-2 surface-3d rounded-3xl p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Movimento agendado (próximos dias)</h3>
            <button onClick={() => navigate('/profissional/agenda')} className="text-xs font-semibold text-[#E2C675] hover:underline cursor-pointer">
              Abrir agenda →
            </button>
          </div>
          <div className="h-60 min-w-0 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(250,248,245,0.06)" />
                <XAxis dataKey="day" stroke="#8E939C" fontSize={12} />
                <YAxis stroke="#8E939C" fontSize={12} />
                <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => formatBRL(Number(v ?? 0))} />
                <Bar dataKey="valor" fill="#C9A449" radius={[8, 8, 0, 0]} name="Valor agendado" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-3d rounded-3xl p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-serif text-[#FAF8F5] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#C9A449]" /> Avisos
            </h3>
            <button onClick={() => navigate('/profissional/notificacoes')} className="text-xs text-[#E2C675] hover:underline cursor-pointer">
              Ver todos
            </button>
          </div>
          {myNotes.length === 0 ? (
            <p className="text-xs text-[#A7ABB2]">Sem notificações novas.</p>
          ) : (
            myNotes.slice(0, 4).map((n) => (
              <button
                key={n.id}
                onClick={() => markNotificationRead(n.id)}
                className={`w-full text-left rounded-xl p-3 border cursor-pointer ${
                  n.read ? 'bg-[#0B0E12] border-[#FAF8F5]/5 opacity-70' : 'bg-[#171A21] border-[#C9A449]/35'
                }`}
              >
                <p className="text-xs font-semibold text-[#FAF8F5]">{n.title}</p>
                <p className="text-[11px] text-[#A7ABB2] mt-0.5 break-words">{n.message}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const ProSchedulePage: React.FC = () => {
  const {
    currentPro,
    appointments,
    clients,
    timeBlocks,
    createTimeBlock,
    deleteTimeBlock,
    updateAppointment,
    respondReschedule,
    pushToast,
  } = useApp();
  const [view, setView] = useState<'day' | 'week' | 'month'>('week');
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [blockModal, setBlockModal] = useState(false);
  const [blockForm, setBlockForm] = useState({ date: getTodayISO(), startTime: '13:00', endTime: '14:00', reason: 'Almoço / Intervalo' });
  const [cancelApt, setCancelApt] = useState<Appointment | null>(null);
  const [deleteBlockId, setDeleteBlockId] = useState<string | null>(null);

  if (!currentPro) return null;

  const days = useMemo(() => {
    const anchor = new Date(`${selectedDate}T12:00:00`);
    if (view === 'day') return [selectedDate];
    if (view === 'week') {
      const dow = anchor.getDay();
      const start = new Date(anchor);
      start.setDate(anchor.getDate() - dow);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      });
    }
    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    return Array.from(
      { length: daysInMonth },
      (_, i) => `${year}-${String(month + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
    );
  }, [view, selectedDate]);

  const shiftPeriod = (dir: -1 | 1) => {
    const d = new Date(`${selectedDate}T12:00:00`);
    if (view === 'day') d.setDate(d.getDate() + dir);
    else if (view === 'week') d.setDate(d.getDate() + dir * 7);
    else d.setMonth(d.getMonth() + dir);
    setSelectedDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  };

  const periodLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });

  const myDayApts = appointments
    .filter((a) => a.professionalId === currentPro.id && a.date === selectedDate)
    .sort((a, b) => a.time.localeCompare(b.time));

  const pendingReschedules = appointments.filter(
    (a) => a.professionalId === currentPro.id && a.rescheduleRequest?.status === 'Pendente'
  );

  const myDayBlocks = timeBlocks.filter((b) => b.professionalId === currentPro.id && b.date === selectedDate);
  const freeSlots = getAvailableSlots(selectedDate, currentPro.id, appointments, timeBlocks);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Minha Agenda"
        subtitle="Visualização diária, semanal e mensal com confirmação, remarcações e bloqueios"
        action={
          <div className="flex flex-wrap gap-2">
            <div className="inline-flex p-1 rounded-xl bg-[#12151B] border border-[#FAF8F5]/10">
              {(['day', 'week', 'month'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${view === v ? 'gold-btn-3d' : 'text-[#A7ABB2]'}`}
                >
                  {v === 'day' ? 'Diária' : v === 'week' ? 'Semanal' : 'Mensal'}
                </button>
              ))}
            </div>
            <GoldButton
              size="sm"
              onClick={() => {
                setBlockForm({ ...blockForm, date: selectedDate });
                setBlockModal(true);
              }}
            >
              <Ban className="w-4 h-4 shrink-0" /> Bloquear horário
            </GoldButton>
          </div>
        }
      />

      {pendingReschedules.length > 0 && (
        <div className="surface-3d rounded-3xl p-4 sm:p-5 border-amber-500/40 space-y-3">
          <h3 className="text-base font-serif text-amber-300 flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> Solicitações de remarcação pendentes ({pendingReschedules.length})
          </h3>
          <div className="space-y-2.5">
            {pendingReschedules.map((apt) => (
              <div
                key={apt.id}
                className="p-3.5 rounded-2xl bg-[#0B0E12] border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 text-xs">
                  <p className="text-[#FAF8F5] font-medium">
                    {apt.clientName} · {apt.serviceName}
                  </p>
                  <p className="text-[#A7ABB2] mt-0.5">
                    Atual: <span className="font-mono">{formatDateBR(apt.date)} {apt.time}</span> → Solicitado:{' '}
                    <span className="font-mono text-amber-300">
                      {formatDateBR(apt.rescheduleRequest!.requestedDate)} {apt.rescheduleRequest!.requestedTime}
                    </span>
                  </p>
                  {apt.rescheduleRequest?.reason && (
                    <p className="text-[#8E939C] mt-0.5">Motivo: {apt.rescheduleRequest.reason}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <GhostButton size="sm" onClick={() => respondReschedule(apt.id, 'Aprovada')}>
                    <Check className="w-3.5 h-3.5 text-emerald-400" /> Aprovar
                  </GhostButton>
                  <GhostButton size="sm" variant="danger" onClick={() => respondReschedule(apt.id, 'Recusada')}>
                    Recusar
                  </GhostButton>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {view === 'day' ? (
        <div className="surface-3d rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => shiftPeriod(-1)}
              aria-label="Dia anterior"
              className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center cursor-pointer hover:border-[#C9A449]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div>
              <p className="text-xs text-[#A7ABB2]">Data selecionada</p>
              <p className="text-lg font-serif text-[#FAF8F5]">{formatDateBR(selectedDate)}</p>
            </div>
            <button
              onClick={() => shiftPeriod(1)}
              aria-label="Próximo dia"
              className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center cursor-pointer hover:border-[#C9A449]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className={`${inputClass} sm:w-52`}
          />
        </div>
      ) : (
        <div className="surface-3d rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => shiftPeriod(-1)}
              aria-label="Período anterior"
              className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center cursor-pointer hover:border-[#C9A449]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <p className="text-sm sm:text-base font-serif text-[#FAF8F5] capitalize">{periodLabel}</p>
            <button
              onClick={() => shiftPeriod(1)}
              aria-label="Próximo período"
              className="w-9 h-9 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/10 flex items-center justify-center cursor-pointer hover:border-[#C9A449]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
            {days.map((iso) => {
              const d = new Date(`${iso}T12:00:00`);
              const count = appointments.filter(
                (a) => a.professionalId === currentPro.id && a.date === iso && a.status !== 'Cancelado'
              ).length;
              const active = iso === selectedDate;
              return (
                <button
                  key={iso}
                  onClick={() => setSelectedDate(iso)}
                  className={`rounded-2xl p-2 sm:p-2.5 min-w-0 w-full overflow-hidden flex flex-col items-center justify-center gap-1 transition-all cursor-pointer min-h-[68px] ${
                    active ? 'gold-btn-3d' : 'bg-[#0C0F14] border border-[#FAF8F5]/8 hover:border-[#C9A449]/45'
                  }`}
                >
                  <span className={`text-[10px] uppercase truncate max-w-full ${active ? 'text-[#080A0C]/80' : 'text-[#8E939C]'}`}>
                    {d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                  </span>
                  <span className="text-base font-mono font-semibold tabular-nums">{d.getDate()}</span>
                  <span className={`text-[10px] font-mono tabular-nums truncate max-w-full ${active ? 'text-[#080A0C]' : 'text-[#E2C675]'}`}>
                    {count > 0 ? `${count} hor.` : 'Livre'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-3 min-w-0">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Agendamentos de {formatDateBR(selectedDate)}</h3>
          {myDayApts.length === 0 ? (
            <EmptyState
              title="Agenda livre neste dia"
              description="Nenhum atendimento agendado para a data selecionada."
              icon={Calendar}
            />
          ) : (
            myDayApts.map((apt) => {
              const cliPhone = apt.clientPhone || clients.find((c) => c.id === apt.clientId)?.phone;
              return (
                <div key={apt.id} className="surface-3d-subtle rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="px-3 py-2 rounded-xl bg-[#0B0E12] border border-[#C9A449]/35 font-mono text-sm text-[#E2C675] tabular-nums shrink-0">
                      {apt.time}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-serif text-[#FAF8F5] break-words">{apt.clientName}</p>
                      <p className="text-xs text-[#C8CBD1] break-words">
                        {apt.serviceName} · {apt.durationMin} min · <StatusText status={apt.status} />
                      </p>
                      <p className="text-[11px] text-[#8E939C] break-words">
                        {cliPhone ? `${cliPhone} · ` : ''}{apt.paymentMethod} · {formatBRL(apt.price)}
                      </p>
                      {apt.notes && (
                        <p className="text-[11px] text-[#A7ABB2] italic break-words">Obs: {apt.notes}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {apt.status === 'Pendente' && (
                      <GhostButton size="sm" onClick={() => updateAppointment(apt.id, { status: 'Confirmado' })}>
                        Confirmar
                      </GhostButton>
                    )}
                    {apt.status === 'Confirmado' && (
                      <GoldButton
                        size="sm"
                        onClick={() => updateAppointment(apt.id, { status: 'Concluído', paymentStatus: 'Confirmado' })}
                      >
                        Concluir
                      </GoldButton>
                    )}
                    {(apt.status === 'Pendente' || apt.status === 'Confirmado') && (
                      <GhostButton size="sm" variant="danger" onClick={() => setCancelApt(apt)}>
                        Cancelar
                      </GhostButton>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-4 min-w-0">
          <div className="surface-3d rounded-3xl p-5 space-y-3">
            <h3 className="text-base font-serif text-[#FAF8F5]">Bloqueios do dia</h3>
            {myDayBlocks.length === 0 ? (
              <p className="text-xs text-[#8E939C]">Nenhum horário bloqueado nesta data.</p>
            ) : (
              myDayBlocks.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#0B0E12] border border-amber-500/25">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-amber-300 tabular-nums">
                      {b.startTime} – {b.endTime}
                    </p>
                    <p className="text-[11px] text-[#A7ABB2] break-words">{b.reason}</p>
                  </div>
                  <button
                    onClick={() => setDeleteBlockId(b.id)}
                    aria-label="Remover bloqueio"
                    className="text-red-400 hover:text-red-300 cursor-pointer p-1 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="surface-3d-subtle rounded-3xl p-5 space-y-3">
            <h3 className="text-base font-serif text-[#FAF8F5]">Horários disponíveis</h3>
            {freeSlots.length === 0 ? (
              <p className="text-xs text-[#8E939C]">Todos os horários estão ocupados ou bloqueados nesta data.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {freeSlots.map((slot) => (
                  <span key={slot} className="px-2.5 py-1 rounded-lg bg-[#0B0E12] border border-[#FAF8F5]/8 font-mono text-[11px] text-[#C8CBD1] tabular-nums">
                    {slot}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal open={blockModal} onClose={() => setBlockModal(false)} title="Bloquear horário na agenda">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (blockForm.endTime <= blockForm.startTime) {
              pushToast('Horário inválido', 'O término precisa ser maior que o início.', 'warning');
              return;
            }
            createTimeBlock({ professionalId: currentPro.id, ...blockForm });
            setBlockModal(false);
          }}
          className="space-y-4"
        >
          <Field label="Data">
            <input type="date" required value={blockForm.date} onChange={(e) => setBlockForm({ ...blockForm, date: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Início">
              <input type="time" required value={blockForm.startTime} onChange={(e) => setBlockForm({ ...blockForm, startTime: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Término">
              <input type="time" required value={blockForm.endTime} onChange={(e) => setBlockForm({ ...blockForm, endTime: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Motivo">
            <input required value={blockForm.reason} onChange={(e) => setBlockForm({ ...blockForm, reason: e.target.value })} className={inputClass} />
          </Field>
          <GoldButton fullWidth type="submit">Confirmar bloqueio</GoldButton>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(cancelApt)}
        onClose={() => setCancelApt(null)}
        onConfirm={() => {
          if (cancelApt) updateAppointment(cancelApt.id, { status: 'Cancelado' });
        }}
        title="Cancelar atendimento"
        message={`Deseja cancelar o atendimento de "${cancelApt?.clientName}" (${cancelApt?.serviceName}) às ${cancelApt?.time}?`}
        confirmLabel="Cancelar horário"
      />

      <ConfirmModal
        open={Boolean(deleteBlockId)}
        onClose={() => setDeleteBlockId(null)}
        onConfirm={() => {
          if (deleteBlockId) deleteTimeBlock(deleteBlockId);
        }}
        title="Remover bloqueio"
        message="Deseja liberar novamente este intervalo na sua agenda?"
      />
    </div>
  );
};

export const ProClientsPage: React.FC = () => {
  const { currentPro, appointments, clients, createClient } = useApp();
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [newModal, setNewModal] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    birthDate: '1994-01-01',
    preferences: '',
    notes: '',
  });
  if (!currentPro) return null;

  const myClientIds = new Set(appointments.filter((a) => a.professionalId === currentPro.id).map((a) => a.clientId));
  const myClients = clients.filter((c) => myClientIds.has(c.id));
  const activeClient = myClients.find((c) => c.id === selectedClientId);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Meus Clientes"
        subtitle="Cadastro rápido e histórico exclusivo de clientes atendidos por você"
        action={
          <GoldButton size="sm" onClick={() => setNewModal(true)}>
            <UserPlus className="w-4 h-4 shrink-0" /> Cadastrar cliente
          </GoldButton>
        }
      />

      {myClients.length === 0 ? (
        <EmptyState
          title="Nenhum cliente vinculado"
          description="Os clientes agendados com você aparecerão aqui."
          icon={UserPlus}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {myClients.map((c) => {
            const count = appointments.filter((a) => a.professionalId === currentPro.id && a.clientId === c.id).length;
            return (
              <button
                key={c.id}
                onClick={() => setSelectedClientId(c.id)}
                className="surface-3d rounded-2xl p-4 flex items-center justify-between gap-3 text-left hover:border-[#C9A449]/65 cursor-pointer min-w-0"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <PortraitAvatar name={c.name} imageUrl={c.imageUrl} size="md" />
                  <div className="min-w-0">
                    <p className="text-base font-serif text-[#FAF8F5] truncate">{c.name}</p>
                    <p className="text-xs text-[#A7ABB2] truncate">{c.phone}</p>
                  </div>
                </div>
                <span className="text-xs font-mono text-[#E2C675] tabular-nums shrink-0">{count} atend.</span>
              </button>
            );
          })}
        </div>
      )}

      <Modal open={Boolean(activeClient)} onClose={() => setSelectedClientId(null)} title={activeClient?.name || 'Cliente'}>
        {activeClient && (
          <div className="space-y-4">
            <div className="text-sm space-y-1">
              <p className="text-[#A7ABB2]">Telefone: <span className="text-[#FAF8F5]">{activeClient.phone}</span></p>
              <p className="text-[#A7ABB2]">E-mail: <span className="text-[#FAF8F5] break-all">{activeClient.email}</span></p>
              <p className="text-[#A7ABB2]">Preferências: <span className="text-[#FAF8F5]">{activeClient.preferences || 'Não informadas'}</span></p>
            </div>
            <div className="space-y-2 pt-3 border-t border-[#FAF8F5]/10">
              <p className="text-xs font-semibold text-[#C9A449]">Histórico comigo</p>
              {appointments
                .filter((a) => a.professionalId === currentPro.id && a.clientId === activeClient.id)
                .map((a) => (
                  <div key={a.id} className="p-3 rounded-xl bg-[#0B0E12] flex flex-wrap justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="text-[#FAF8F5] font-medium break-words">{a.serviceName}</p>
                      <p className="text-[#8E939C]">{formatDateBR(a.date)} · {a.time}</p>
                    </div>
                    <StatusText status={a.status} />
                  </div>
                ))}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={newModal} onClose={() => setNewModal(false)} title="Cadastrar nova cliente">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createClient({ ...form, loyaltyPoints: 0 });
            setForm({ name: '', email: '', phone: '', birthDate: '1994-01-01', preferences: '', notes: '' });
            setNewModal(false);
          }}
          className="space-y-4"
        >
          <Field label="Nome completo">
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Telefone">
              <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="E-mail">
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Preferências / observações">
            <textarea rows={2} value={form.preferences} onChange={(e) => setForm({ ...form, preferences: e.target.value })} className={inputClass} />
          </Field>
          <GoldButton fullWidth type="submit">Salvar cliente</GoldButton>
        </form>
      </Modal>
    </div>
  );
};

export const ProAttendancesPage: React.FC = () => {
  const { currentPro, appointments, services, clients, createAppointment } = useApp();
  const { canViewCommission, commissionRate } = useAuthorizedProCommission(
    currentPro?.id,
    currentPro?.commissionRate
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    clientId: clients[0]?.id || '',
    serviceId: services[0]?.id || 'srv-1',
    paymentMethod: 'Pix' as PaymentMethod,
    notes: '',
  });
  if (!currentPro) return null;

  const myDone = appointments
    .filter((a) => a.professionalId === currentPro.id && a.status === 'Concluído')
    .sort((a, b) => b.date.localeCompare(a.date));

  const myServices = services.filter(
    (s) => currentPro.serviceIds.includes(s.id) || currentPro.specialties.includes(s.category)
  );

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Serviços Realizados"
        subtitle="Histórico de atendimentos concluídos e registro de novos atendimentos"
        action={
          <GoldButton size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4 shrink-0" /> Registrar atendimento
          </GoldButton>
        }
      />
      {myDone.length === 0 ? (
        <EmptyState
          title="Nenhum atendimento concluído"
          description="Registre um atendimento finalizado ou conclua um horário em sua agenda."
          icon={CheckCircle2}
        />
      ) : (
        <div className="space-y-3">
          {myDone.map((a) => (
            <div key={a.id} className="surface-3d rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[#A7ABB2] font-mono tabular-nums">
                  {formatDateBR(a.date)} · {a.time} · <StatusText status={a.status} />
                </p>
                <h3 className="text-base font-serif text-[#FAF8F5] mt-0.5 break-words">{a.serviceName}</h3>
                <p className="text-xs text-[#A7ABB2]">Cliente: {a.clientName} · {a.paymentMethod}</p>
              </div>
              <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
                <p className="text-base font-semibold text-[#E2C675]">{formatBRL(a.price)}</p>
                {canViewCommission && (
                  <p className="text-[11px] text-emerald-400">
                    Comissão: {formatBRL((a.price * (commissionRate ?? 0)) / 100)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Registrar atendimento realizado">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cli = clients.find((c) => c.id === form.clientId) || clients[0];
            const srv = services.find((s) => s.id === form.serviceId) || services[0];
            if (!srv) return;
            const price = srv.isPromo && srv.promoPrice ? srv.promoPrice : srv.price;
            const created = await createAppointment({
              clientId: cli?.id || '',
              clientName: cli?.name || 'Cliente presencial',
              serviceId: srv.id,
              serviceName: srv.name,
              professionalId: currentPro.id,
              professionalName: currentPro.name,
              date: getTodayISO(),
              time: new Date().toTimeString().slice(0, 5),
              durationMin: srv.durationMin,
              price,
              status: 'Concluído',
              paymentMethod: form.paymentMethod,
              paymentStatus: 'Confirmado',
              notes: form.notes,
            });
            if (created) setModalOpen(false);
          }}
          className="space-y-4"
        >
          <Field label="Cliente">
            <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className={inputClass}>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Serviço executado">
            <select value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })} className={inputClass}>
              {(myServices.length ? myServices : services).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {formatBRL(s.isPromo && s.promoPrice ? s.promoPrice : s.price)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Forma de pagamento">
            <select
              value={form.paymentMethod}
              onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })}
              className={inputClass}
            >
              {['Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro'].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Observações">
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>
          <GoldButton fullWidth type="submit">Salvar atendimento</GoldButton>
        </form>
      </Modal>
    </div>
  );
};

export const ProOrdersPage: React.FC = () => {
  const { currentPro, appointments, orders, clients } = useApp();
  if (!currentPro) return null;

  const myClientIds = new Set(appointments.filter((a) => a.professionalId === currentPro.id).map((a) => a.clientId));
  const relatedOrders = orders
    .filter((o) => myClientIds.has(o.clientId))
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pedidos Relacionados"
        subtitle="Pedidos de produtos realizados pelas clientes vinculadas aos seus atendimentos"
      />
      {relatedOrders.length === 0 ? (
        <EmptyState
          title="Nenhum pedido vinculado"
          description="Quando uma cliente atendida por você fizer pedidos de produtos, o resumo aparecerá aqui."
          icon={ShoppingBag}
        />
      ) : (
        <div className="space-y-3">
          {relatedOrders.map((ord) => {
            const client = clients.find((c) => c.id === ord.clientId);
            return (
              <div key={ord.id} className="surface-3d rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-[#E2C675]">
                      {ord.id} · {formatDateBR(ord.date)} · <StatusText status={ord.status} />
                    </p>
                    <p className="text-sm font-serif text-[#FAF8F5] mt-0.5 break-words">
                      Cliente: {client?.name || 'Cliente'}
                    </p>
                  </div>
                  <span className="text-base font-mono font-semibold text-[#E2C675] tabular-nums shrink-0">
                    {formatBRL(ord.total)}
                  </span>
                </div>
                <div className="pt-2.5 border-t border-[#FAF8F5]/8 space-y-1 text-xs text-[#C8CBD1]">
                  {ord.items.map((it) => (
                    <div key={it.productId} className="flex flex-wrap justify-between gap-2">
                      <span className="break-words">{it.quantity}x {it.name}</span>
                      <span className="font-mono tabular-nums">{formatBRL(it.price * it.quantity)}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const ProCommissionsPage: React.FC = () => {
  const { currentPro, appointments } = useApp();
  const { canViewCommission, commissionRate } = useAuthorizedProCommission(
    currentPro?.id,
    currentPro?.commissionRate
  );
  if (!currentPro) return null;

  if (!canViewCommission) {
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Pagamentos & Comissões"
          subtitle="Acesso restrito ao administrador e ao próprio profissional autorizado"
        />
        <EmptyState
          title="Visualização restrita"
          description="A alíquota e os valores de comissão são visíveis somente ao administrador e ao próprio profissional autenticado."
          icon={Wallet}
        />
      </div>
    );
  }

  const rate = commissionRate ?? 0;
  const done = appointments
    .filter((a) => a.professionalId === currentPro.id && a.status === 'Concluído')
    .sort((a, b) => b.date.localeCompare(a.date));
  const totalServices = done.reduce((acc, a) => acc + a.price, 0);
  const totalCommission = (totalServices * rate) / 100;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pagamentos & Comissões"
        subtitle={`Percentual atual: ${rate}% sobre atendimentos concluídos`}
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Volume concluído" value={formatBRL(totalServices)} hint="serviços registrados" icon={Clock} />
        <MetricCard label="Comissão calculada" value={formatBRL(totalCommission)} hint={`${rate}% aplicável`} icon={Wallet} />
        <MetricCard label="Atendimentos pagos" value={String(done.length)} hint="no histórico" icon={CheckCircle2} />
      </div>
      <div className="surface-3d rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#FAF8F5]/10 text-[#A7ABB2]">
              <tr>
                <th className="p-4 font-medium">Data</th>
                <th className="p-4 font-medium">Cliente</th>
                <th className="p-4 font-medium">Serviço</th>
                <th className="p-4 font-medium">Pagamento</th>
                <th className="p-4 font-medium text-right">Valor</th>
                <th className="p-4 font-medium text-right">Comissão ({rate}%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF8F5]/6 font-mono tabular-nums">
              {done.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center font-sans text-[#8E939C]">
                    Nenhum pagamento ou comissão registrado até o momento.
                  </td>
                </tr>
              ) : (
                done.map((a) => (
                  <tr key={a.id} className="hover:bg-[#FAF8F5]/3">
                    <td className="p-4 text-[#A7ABB2] whitespace-nowrap">{formatDateBR(a.date)}</td>
                    <td className="p-4 font-sans text-[#FAF8F5] whitespace-nowrap">{a.clientName}</td>
                    <td className="p-4 font-sans text-[#C8CBD1]">{a.serviceName}</td>
                    <td className="p-4 font-sans text-[#A7ABB2] whitespace-nowrap">{a.paymentMethod}</td>
                    <td className="p-4 text-right text-[#FAF8F5] whitespace-nowrap">{formatBRL(a.price)}</td>
                    <td className="p-4 text-right text-[#E2C675] font-semibold whitespace-nowrap">
                      {formatBRL((a.price * rate) / 100)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const ProNotificationsPage: React.FC = () => {
  const { currentPro, notifications, markNotificationRead, markAllNotificationsRead } = useApp();
  if (!currentPro) return null;

  const list = notifications.filter(
    (n) => (n.audience === 'pro' && (!n.professionalId || n.professionalId === currentPro.id)) || n.audience === 'all'
  );

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <SectionHeader
        title="Notificações"
        subtitle="Novos agendamentos, alterações na agenda e avisos da equipe"
        action={
          <GhostButton size="sm" onClick={() => markAllNotificationsRead('pro')}>
            <Check className="w-4 h-4 shrink-0" /> Marcar lidas
          </GhostButton>
        }
      />
      {list.length === 0 ? (
        <EmptyState title="Sem notificações" description="Você está em dia com todos os avisos." icon={Bell} />
      ) : (
        <div className="space-y-3">
          {list.map((n) => (
            <button
              key={n.id}
              onClick={() => markNotificationRead(n.id)}
              className={`w-full text-left rounded-2xl p-4 flex items-start gap-3.5 transition-all cursor-pointer ${
                n.read ? 'surface-3d-subtle opacity-75' : 'surface-3d border-[#C9A449]/50'
              }`}
            >
              <span className="w-10 h-10 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#FAF8F5] break-words">{n.title}</p>
                  <span className="text-[11px] text-[#8E939C] shrink-0">{n.date}</span>
                </div>
                <p className="text-xs text-[#A7ABB2] mt-1 leading-relaxed break-words">{n.message}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const ProGoalsPage: React.FC = () => {
  const { currentPro, appointments, dayOffRequests, createDayOffRequest } = useApp();
  const [date, setDate] = useState(offsetDateISO(7));
  const [reason, setReason] = useState('');
  if (!currentPro) return null;

  const myRequests = dayOffRequests.filter((r) => r.professionalId === currentPro.id);
  const completedRevenue = appointments
    .filter((a) => a.professionalId === currentPro.id && a.status === 'Concluído')
    .reduce((acc, a) => acc + a.price, 0);
  const progress = Math.min(100, Math.round((completedRevenue / Math.max(1, currentPro.monthlyGoal)) * 100));

  return (
    <div className="space-y-6">
      <SectionHeader title="Metas & Folgas" subtitle="Acompanhe seus objetivos mensais e envie solicitações de folga" />

      <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#A7ABB2]">Meta de faturamento mensal</p>
            <h3 className="text-2xl font-serif text-[#FAF8F5] mt-0.5">{formatBRL(currentPro.monthlyGoal)}</h3>
          </div>
          <span className="text-2xl font-mono font-semibold text-[#E2C675] tabular-nums">{progress}%</span>
        </div>
        <div className="h-3 rounded-full bg-[#0B0E12] overflow-hidden border border-[#C9A449]/25">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#9B7827] via-[#C9A449] to-[#F0D88C]"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs text-[#A7ABB2]">
          Realizado registrado nos atendimentos concluídos:{' '}
          <span className="font-mono text-[#FAF8F5] tabular-nums">{formatBRL(completedRevenue)}</span>
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createDayOffRequest({
              professionalId: currentPro.id,
              professionalName: currentPro.name,
              date,
              reason: reason || 'Folga pessoal',
            });
            setReason('');
          }}
          className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <h3 className="text-lg font-serif text-[#FAF8F5]">Solicitar folga</h3>
          <Field label="Data desejada">
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Motivo / observação">
            <textarea rows={3} required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Informe o motivo da solicitação..." className={inputClass} />
          </Field>
          <GoldButton fullWidth type="submit">Enviar solicitação</GoldButton>
        </form>

        <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-3">
          <h3 className="text-lg font-serif text-[#FAF8F5]">Minhas solicitações</h3>
          {myRequests.length === 0 ? (
            <p className="text-xs text-[#8E939C]">Nenhuma solicitação enviada.</p>
          ) : (
            myRequests.map((r) => (
              <div key={r.id} className="p-3.5 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/8 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-mono text-[#E2C675] tabular-nums">{formatDateBR(r.date)}</p>
                  <p className="text-xs text-[#C8CBD1] mt-0.5 break-words">{r.reason}</p>
                </div>
                <StatusText status={r.status} />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const ProProfilePage: React.FC = () => {
  const { currentPro, services, updateProfessional } = useApp();
  const [editModal, setEditModal] = useState(false);
  const [form, setForm] = useState({
    phone: currentPro?.phone || '',
    bio: currentPro?.bio || '',
    imageUrl: currentPro?.imageUrl || '',
    coverUrl: currentPro?.coverUrl || '',
    workHours: currentPro?.workHours || '',
    serviceIds: currentPro?.serviceIds || [],
  });
  const [notifyPush, setNotifyPush] = useState(true);
  if (!currentPro) return null;

  const openEdit = () => {
    setForm({
      phone: currentPro.phone,
      bio: currentPro.bio,
      imageUrl: currentPro.imageUrl || '',
      coverUrl: currentPro.coverUrl || '',
      workHours: currentPro.workHours,
      serviceIds: currentPro.serviceIds,
    });
    setEditModal(true);
  };

  const toggleService = (id: string) => {
    setForm((prev) => ({
      ...prev,
      serviceIds: prev.serviceIds.includes(id)
        ? prev.serviceIds.filter((x) => x !== id)
        : [...prev.serviceIds, id],
    }));
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <ProSocialHeader onEdit={openEdit} />

      <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-4">
        <h3 className="text-lg font-serif text-[#FAF8F5]">Serviços oferecidos</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {services
            .filter((s) => currentPro.serviceIds.includes(s.id) || currentPro.specialties.includes(s.category))
            .map((srv) => (
              <div key={srv.id} className="surface-3d-subtle rounded-2xl p-4 flex flex-col justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-[11px] text-[#C9A449]">{srv.category} · {srv.durationMin} min</p>
                  <p className="text-sm font-serif text-[#FAF8F5] mt-0.5 break-words">{srv.name}</p>
                </div>
                <span className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums">
                  {formatBRL(srv.isPromo && srv.promoPrice ? srv.promoPrice : srv.price)}
                </span>
              </div>
            ))}
        </div>
      </div>

      <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-3 max-w-2xl">
        <h3 className="text-lg font-serif text-[#FAF8F5]">Configurações do perfil</h3>
        <label className="flex items-center justify-between gap-3 py-2 cursor-pointer">
          <span className="text-xs sm:text-sm text-[#C8CBD1]">Receber avisos de novos agendamentos</span>
          <input
            type="checkbox"
            checked={notifyPush}
            onChange={(e) => setNotifyPush(e.target.checked)}
            className="w-4 h-4 accent-[#C9A449]"
          />
        </label>
        <GoldButton size="sm" onClick={openEdit}>Editar dados e capa</GoldButton>
      </div>

      <AccountSecurityCard friendlyName="Salão da Lili — Profissional" />

      <Modal open={editModal} onClose={() => setEditModal(false)} title="Editar perfil profissional" subtitle="Personalize capa, foto, contato e serviços oferecidos" size="lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateProfessional(currentPro.id, form);
            setEditModal(false);
          }}
          className="space-y-5"
        >
          <ImageUploadWidget
            label="Banner de capa profissional"
            currentPreview={form.coverUrl}
            onSelectSingle={(url) => setForm({ ...form, coverUrl: url })}
          />
          <ImageUploadWidget
            label="Foto de perfil profissional"
            currentPreview={form.imageUrl}
            onSelectSingle={(url) => setForm({ ...form, imageUrl: url })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Telefone de contato">
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Horário de atendimento">
              <input value={form.workHours} onChange={(e) => setForm({ ...form, workHours: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Apresentação profissional">
            <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className={inputClass} />
          </Field>
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#C8CBD1]">Serviços que você realiza</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
              {services.map((srv) => {
                const checked = form.serviceIds.includes(srv.id);
                return (
                  <label key={srv.id} className="flex items-center gap-2 p-2.5 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/8 text-xs text-[#FAF8F5] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleService(srv.id)}
                      className="accent-[#C9A449] shrink-0"
                    />
                    <span className="truncate">{srv.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <GhostButton type="button" onClick={() => setEditModal(false)}>Cancelar</GhostButton>
            <GoldButton type="submit">Salvar alterações</GoldButton>
          </div>
        </form>
      </Modal>
    </div>
  );
};
