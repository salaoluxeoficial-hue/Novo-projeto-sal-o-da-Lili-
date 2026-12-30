import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Camera,
  Edit3,
  Phone,
  Mail,
  Calendar,
  Clock,
  ShoppingBag,
  CreditCard,
  Heart,
  Settings,
  Bell,
  Award,
  CheckCircle2,
  Star,
  History,
  Sparkles,
  User,
  Trash2,
  Check,
  Plus,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useSupabase } from '../../context/SupabaseContext';
import { formatBRL, formatDateBR, getTodayISO } from '../../data/seedData';
import { Appointment, PaymentMethod } from '../../types';
import { getAvailableSlots } from '../../utils/scheduling';
import { BookingPage } from './BookingPage';
import { LgpdPrivacyCard } from '../../components/client/LgpdPrivacyCard';
import { PortraitAvatar, ProductArtwork, ServiceArtwork } from '../../components/ui/LuxuryArtwork';
import {
  ConfirmModal,
  EmptyState,
  Field,
  GhostButton,
  GoldButton,
  ImageUploadWidget,
  Modal,
  StatusText,
  inputClass,
} from '../../components/ui/Common';

type ProfileTab =
  | 'geral'
  | 'agenda'
  | 'agendar'
  | 'atendimentos'
  | 'pedidos'
  | 'pagamentos'
  | 'favoritos'
  | 'notificacoes'
  | 'configuracoes';

const TABS: { id: ProfileTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'geral', label: 'Visão geral', icon: User },
  { id: 'agenda', label: 'Minha agenda', icon: Calendar },
  { id: 'agendar', label: 'Agendar', icon: Plus },
  { id: 'atendimentos', label: 'Atendimentos', icon: History },
  { id: 'pedidos', label: 'Pedidos', icon: ShoppingBag },
  { id: 'pagamentos', label: 'Pagamentos', icon: CreditCard },
  { id: 'favoritos', label: 'Favoritos', icon: Heart },
  { id: 'notificacoes', label: 'Notificações', icon: Bell },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
];

const DEFAULT_COVER = '/src/assets/images/banner_salon_mirrors.jpg';

export const ClientProfileHub: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const {
    currentClient,
    currentClientId,
    appointments,
    timeBlocks,
    orders,
    services,
    products,
    professionals,
    paymentMethods,
    notifications,
    favoriteServiceIds,
    favoriteProductIds,
    favoriteProIds,
    toggleFavoriteService,
    toggleFavoriteProduct,
    toggleFavoritePro,
    updateClient,
    updateAppointment,
    requestReschedule,
    markNotificationRead,
    markAllNotificationsRead,
    logoutClient,
    pushToast,
  } = useApp();
  const { session } = useSupabase();

  const rawTab = (params.get('aba') as ProfileTab) || 'geral';
  const activeTab: ProfileTab = TABS.some((t) => t.id === rawTab) ? rawTab : 'geral';
  const setTab = (tab: ProfileTab) => setParams({ aba: tab }, { replace: true });

  const [agendaFilter, setAgendaFilter] = useState<'proximos' | 'historico'>('proximos');
  const [detailApt, setDetailApt] = useState<Appointment | null>(null);
  const [cancelApt, setCancelApt] = useState<Appointment | null>(null);
  const [rescheduleApt, setRescheduleApt] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(getTodayISO());
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');

  const [editModal, setEditModal] = useState(false);
  const [form, setForm] = useState({
    name: currentClient?.name || '',
    phone: currentClient?.phone || '',
    email: currentClient?.email || '',
    birthDate: currentClient?.birthDate || '1994-01-01',
    bio: currentClient?.bio || '',
    preferences: currentClient?.preferences || '',
    imageUrl: currentClient?.imageUrl || '',
    coverUrl: currentClient?.coverUrl || '',
  });

  const [settingsForm, setSettingsForm] = useState({
    preferredPaymentMethod: (currentClient?.preferredPaymentMethod || 'Pix') as PaymentMethod,
    notifyWhatsapp: currentClient?.notifyWhatsapp ?? true,
    notifyEmail: currentClient?.notifyEmail ?? true,
    notifyPush: currentClient?.notifyPush ?? true,
  });

  const clientId = currentClientId || '';
  const myAppointments = useMemo(
    () =>
      appointments
        .filter((a) =>
          session?.user?.id
            ? Boolean(clientId) && a.clientId === clientId
            : (clientId && a.clientId === clientId) || a.clientId === 'cli-guest'
        )
        .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)),
    [appointments, clientId, session?.user?.id]
  );

  const upcomingApts = useMemo(
    () =>
      myAppointments
        .filter((a) => a.status === 'Pendente' || a.status === 'Confirmado')
        .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)),
    [myAppointments]
  );
  const historyApts = useMemo(
    () => myAppointments.filter((a) => a.status === 'Concluído' || a.status === 'Cancelado'),
    [myAppointments]
  );
  const completedApts = useMemo(
    () => myAppointments.filter((a) => a.status === 'Concluído'),
    [myAppointments]
  );
  const rescheduleSlots = useMemo(
    () =>
      rescheduleApt
        ? getAvailableSlots(rescheduleDate, rescheduleApt.professionalId, appointments, timeBlocks, rescheduleApt.id)
        : [],
    [rescheduleApt, rescheduleDate, appointments, timeBlocks]
  );
  const myOrders = useMemo(
    () => orders.filter((o) => o.clientId === clientId).sort((a, b) => b.date.localeCompare(a.date)),
    [orders, clientId]
  );

  const paymentHistory = useMemo(() => {
    const aptPayments = myAppointments
      .filter((a) => a.status !== 'Cancelado')
      .map((a) => ({
        id: `pay-apt-${a.id}`,
        date: a.date,
        title: a.serviceName,
        origin: 'Atendimento',
        method: a.paymentMethod,
        status: a.paymentStatus,
        amount: a.price,
      }));
    const orderPayments = myOrders.map((o) => ({
      id: `pay-ord-${o.id}`,
      date: o.date,
      title: `Pedido ${o.id}`,
      origin: 'Loja',
      method: o.paymentMethod,
      status: o.status === 'Pendente' ? 'Pendente' : 'Confirmado',
      amount: o.total,
    }));
    return [...aptPayments, ...orderPayments].sort((a, b) => b.date.localeCompare(a.date));
  }, [myAppointments, myOrders]);

  const favServices = services.filter((s) => favoriteServiceIds.includes(s.id));
  const favProducts = products.filter((p) => favoriteProductIds.includes(p.id));
  const favPros = professionals.filter((p) => favoriteProIds.includes(p.id));
  const totalFavorites = favServices.length + favProducts.length + favPros.length;

  const myNotifications = useMemo(
    () => notifications.filter((n) => n.audience === 'client' || n.audience === 'all'),
    [notifications]
  );
  const myUnreadNotes = myNotifications.filter((n) => !n.read).length;

  if (!currentClient) {
    return (
      <EmptyState
        title="Acesse seu perfil de cliente"
        description="Entre ou crie sua conta para personalizar sua capa, acompanhar agendamentos, pedidos, pagamentos e favoritos."
        icon={Award}
        action={<GoldButton onClick={() => navigate('/entrar')}>Entrar ou cadastrar</GoldButton>}
      />
    );
  }

  const openEditModal = () => {
    setForm({
      name: currentClient.name,
      phone: currentClient.phone,
      email: currentClient.email,
      birthDate: currentClient.birthDate,
      bio: currentClient.bio || '',
      preferences: currentClient.preferences || '',
      imageUrl: currentClient.imageUrl || '',
      coverUrl: currentClient.coverUrl || '',
    });
    setEditModal(true);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 sm:space-y-6">
      {/* Social-Profile Luxury Cover + Avatar Header */}
      <section className="surface-3d rounded-3xl overflow-hidden min-w-0">
        {/* Cover Banner */}
        <div className="relative w-full h-36 sm:h-52 lg:h-60 overflow-hidden bg-[#111419]">
          <img
            src={currentClient.coverUrl || DEFAULT_COVER}
            alt="Capa do perfil"
            className="absolute inset-0 w-full h-full object-cover object-center"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D11] via-[#0B0D11]/35 to-black/20" />
          <button
            onClick={openEditModal}
            className="absolute top-3 right-3 sm:top-4 sm:right-4 px-3 py-1.5 rounded-xl bg-[#080A0C]/80 backdrop-blur-md border border-[#C9A449]/45 text-[11px] sm:text-xs font-medium text-[#FAF8F5] hover:border-[#C9A449] inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
          >
            <Camera className="w-3.5 h-3.5 text-[#E2C675] shrink-0" />
            <span>Personalizar capa</span>
          </button>
        </div>

        {/* Profile Identity Row */}
        <div className="px-4 sm:px-7 pb-5 sm:pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-14 relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3.5 sm:gap-5 min-w-0">
              <div className="relative shrink-0 w-fit">
                <div className="rounded-full p-1 bg-[#0B0D11] border-2 border-[#C9A449]/80 shadow-[0_10px_28px_rgba(0,0,0,0.8)]">
                  <PortraitAvatar name={currentClient.name} imageUrl={currentClient.imageUrl} size="xl" ring={false} />
                </div>
                <button
                  onClick={openEditModal}
                  aria-label="Alterar foto de perfil"
                  className="absolute bottom-1 right-1 w-8 h-8 rounded-full gold-icon-3d flex items-center justify-center cursor-pointer hover:brightness-110"
                >
                  <Camera className="w-3.5 h-3.5 text-[#080A0C]" />
                </button>
              </div>

              <div className="min-w-0 space-y-1 pb-1">
                <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-[#FAF8F5] leading-tight break-words">
                  {currentClient.name}
                </h2>
                <p className="text-xs sm:text-sm text-[#C9A449] font-medium">
                  Cliente desde {currentClient.since} · {currentClient.loyaltyPoints} pts fidelidade
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <GoldButton size="sm" onClick={openEditModal}>
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>Editar perfil</span>
              </GoldButton>
            </div>
          </div>

          {/* Personal Info & Bio */}
          <div className="mt-4 space-y-3">
            {currentClient.bio && (
              <p className="text-xs sm:text-sm text-[#D1D3D8] leading-relaxed max-w-2xl break-words">
                {currentClient.bio}
              </p>
            )}
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#A7ABB2]">
              <span className="inline-flex items-center gap-1.5 min-w-0 break-all">
                <Phone className="w-3.5 h-3.5 text-[#C9A449] shrink-0" /> {currentClient.phone}
              </span>
              <span className="inline-flex items-center gap-1.5 min-w-0 break-all">
                <Mail className="w-3.5 h-3.5 text-[#C9A449] shrink-0" /> {currentClient.email}
              </span>
              {currentClient.preferences && (
                <span className="inline-flex items-center gap-1.5 min-w-0 break-words">
                  <Sparkles className="w-3.5 h-3.5 text-[#C9A449] shrink-0" /> {currentClient.preferences}
                </span>
              )}
            </div>
          </div>

          {/* Compact Social Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-[#FAF8F5]/8">
            <button onClick={() => setTab('agenda')} className="text-left p-3 rounded-2xl bg-[#0B0E12]/80 border border-[#FAF8F5]/6 hover:border-[#C9A449]/45 transition-colors cursor-pointer min-w-0">
              <p className="text-lg sm:text-xl font-mono font-semibold text-[#E2C675] tabular-nums">{upcomingApts.length}</p>
              <p className="text-[11px] text-[#A7ABB2] mt-0.5 truncate">Agendamentos ativos</p>
            </button>
            <button onClick={() => setTab('atendimentos')} className="text-left p-3 rounded-2xl bg-[#0B0E12]/80 border border-[#FAF8F5]/6 hover:border-[#C9A449]/45 transition-colors cursor-pointer min-w-0">
              <p className="text-lg sm:text-xl font-mono font-semibold text-[#FAF8F5] tabular-nums">{completedApts.length}</p>
              <p className="text-[11px] text-[#A7ABB2] mt-0.5 truncate">Serviços realizados</p>
            </button>
            <button onClick={() => setTab('pedidos')} className="text-left p-3 rounded-2xl bg-[#0B0E12]/80 border border-[#FAF8F5]/6 hover:border-[#C9A449]/45 transition-colors cursor-pointer min-w-0">
              <p className="text-lg sm:text-xl font-mono font-semibold text-[#FAF8F5] tabular-nums">{myOrders.length}</p>
              <p className="text-[11px] text-[#A7ABB2] mt-0.5 truncate">Pedidos realizados</p>
            </button>
            <button onClick={() => setTab('favoritos')} className="text-left p-3 rounded-2xl bg-[#0B0E12]/80 border border-[#FAF8F5]/6 hover:border-[#C9A449]/45 transition-colors cursor-pointer min-w-0">
              <p className="text-lg sm:text-xl font-mono font-semibold text-[#FAF8F5] tabular-nums">{totalFavorites}</p>
              <p className="text-[11px] text-[#A7ABB2] mt-0.5 truncate">Favoritos salvos</p>
            </button>
          </div>
        </div>

        {/* Social-style Horizontal Section Tabs */}
        <div className="border-t border-[#FAF8F5]/10 px-3 sm:px-5 py-2.5 overflow-x-auto">
          <div className="flex gap-1.5 min-w-max">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all min-h-[40px] ${
                    active
                      ? 'gold-btn-3d'
                      : 'text-[#B5B8BF] hover:text-[#FAF8F5] hover:bg-[#FAF8F5]/6 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* TAB: VISÃO GERAL */}
      {activeTab === 'geral' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 min-w-0">
          <div className="lg:col-span-2 space-y-5 min-w-0">
            <div className="surface-3d rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-serif text-[#FAF8F5]">Próximos agendamentos</h3>
                <button onClick={() => setTab('agenda')} className="text-xs font-semibold text-[#E2C675] hover:underline cursor-pointer">
                  Ver agenda →
                </button>
              </div>
              {upcomingApts.length === 0 ? (
                <p className="text-xs text-[#A7ABB2]">Você não possui horários futuros agendados no momento.</p>
              ) : (
                <div className="space-y-3">
                  {upcomingApts.slice(0, 3).map((apt) => (
                    <div key={apt.id} className="surface-3d-subtle rounded-2xl p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-mono text-[#E2C675] tabular-nums">
                          {formatDateBR(apt.date)} · {apt.time} · <StatusText status={apt.status} />
                        </p>
                        <p className="text-sm font-serif text-[#FAF8F5] mt-0.5 break-words">{apt.serviceName}</p>
                        <p className="text-xs text-[#A7ABB2]">Com {apt.professionalName}</p>
                      </div>
                      <span className="text-sm font-mono font-semibold text-[#FAF8F5] tabular-nums shrink-0">
                        {formatBRL(apt.price)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="surface-3d rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-serif text-[#FAF8F5]">Últimos pedidos realizados</h3>
                <button onClick={() => setTab('pedidos')} className="text-xs font-semibold text-[#E2C675] hover:underline cursor-pointer">
                  Ver todos →
                </button>
              </div>
              {myOrders.length === 0 ? (
                <p className="text-xs text-[#A7ABB2]">Nenhum pedido realizado ainda.</p>
              ) : (
                <div className="space-y-3">
                  {myOrders.slice(0, 2).map((ord) => (
                    <div key={ord.id} className="surface-3d-subtle rounded-2xl p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-mono text-[#E2C675]">
                          {ord.id} · {formatDateBR(ord.date)} · <StatusText status={ord.status} />
                        </p>
                        <p className="text-sm text-[#FAF8F5] mt-1 break-words">
                          {ord.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                        </p>
                      </div>
                      <span className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums shrink-0">
                        {formatBRL(ord.total)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4 min-w-0">
            <div className="surface-3d rounded-3xl p-5 space-y-3">
              <h3 className="text-lg font-serif text-[#FAF8F5]">Acesso rápido</h3>
              <button
                onClick={() => setTab('pedidos')}
                className="w-full surface-3d-subtle rounded-2xl p-3.5 flex items-center gap-3 hover:border-[#C9A449]/60 cursor-pointer text-left"
              >
                <span className="w-9 h-9 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#FAF8F5]">Pedidos realizados</p>
                  <p className="text-[11px] text-[#A7ABB2]">{myOrders.length} pedido(s) registrado(s)</p>
                </div>
              </button>
              <button
                onClick={() => setTab('notificacoes')}
                className="w-full surface-3d-subtle rounded-2xl p-3.5 flex items-center gap-3 hover:border-[#C9A449]/60 cursor-pointer text-left"
              >
                <span className="w-9 h-9 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#FAF8F5]">Notificações</p>
                  <p className="text-[11px] text-[#A7ABB2]">
                    {myUnreadNotes > 0 ? `${myUnreadNotes} não lida(s)` : 'Tudo atualizado'}
                  </p>
                </div>
              </button>
              <button
                onClick={() => setTab('pagamentos')}
                className="w-full surface-3d-subtle rounded-2xl p-3.5 flex items-center gap-3 hover:border-[#C9A449]/60 cursor-pointer text-left"
              >
                <span className="w-9 h-9 rounded-xl gold-icon-3d flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#FAF8F5]">Pagamentos e formas</p>
                  <p className="text-[11px] text-[#A7ABB2]">Histórico e preferência</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: MINHA AGENDA */}
      {activeTab === 'agenda' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xl font-serif text-[#FAF8F5]">Minha agenda</h3>
              <p className="text-xs text-[#A7ABB2] mt-0.5">
                {upcomingApts.length} próximo(s) · {historyApts.length} no histórico
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 rounded-xl bg-[#12151B] border border-[#FAF8F5]/10">
                <button
                  onClick={() => setAgendaFilter('proximos')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    agendaFilter === 'proximos' ? 'gold-btn-3d' : 'text-[#A7ABB2]'
                  }`}
                >
                  Próximos ({upcomingApts.length})
                </button>
                <button
                  onClick={() => setAgendaFilter('historico')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    agendaFilter === 'historico' ? 'gold-btn-3d' : 'text-[#A7ABB2]'
                  }`}
                >
                  Histórico ({historyApts.length})
                </button>
              </div>
              <GoldButton size="sm" onClick={() => setTab('agendar')}>
                <Plus className="w-4 h-4 shrink-0" /> Agendar horário
              </GoldButton>
            </div>
          </div>

          {(agendaFilter === 'proximos' ? upcomingApts : historyApts).length === 0 ? (
            <EmptyState
              title={agendaFilter === 'proximos' ? 'Nenhum próximo agendamento' : 'Histórico vazio'}
              description={
                agendaFilter === 'proximos'
                  ? 'Escolha um serviço e reserve seu horário diretamente por aqui.'
                  : 'Seus atendimentos concluídos ou cancelados aparecerão aqui.'
              }
              icon={Calendar}
              action={
                agendaFilter === 'proximos' ? (
                  <GoldButton size="sm" onClick={() => setTab('agendar')}>
                    <Plus className="w-4 h-4" /> Agendar agora
                  </GoldButton>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-3">
              {(agendaFilter === 'proximos' ? upcomingApts : historyApts).map((apt) => (
                <div key={apt.id} className="surface-3d rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <StatusText status={apt.status} />
                      <span className="text-[#595E66]">·</span>
                      <span className="font-mono text-[#E2C675] tabular-nums">{formatDateBR(apt.date)}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[#FAF8F5] tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[#C9A449]" /> {apt.time}
                      </span>
                    </div>
                    <p className="text-base font-serif text-[#FAF8F5] break-words">{apt.serviceName}</p>
                    <p className="text-xs text-[#A7ABB2]">
                      {apt.professionalName} · {apt.durationMin} min · {apt.paymentMethod}
                    </p>
                    {apt.rescheduleRequest && (
                      <p className="text-[11px] text-amber-300 mt-1">
                        Remarcação ({apt.rescheduleRequest.status}): {formatDateBR(apt.rescheduleRequest.requestedDate)} às {apt.rescheduleRequest.requestedTime}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-base font-mono font-semibold text-[#E2C675] tabular-nums mr-1">
                      {formatBRL(apt.price)}
                    </span>
                    <GhostButton size="sm" onClick={() => setDetailApt(apt)}>
                      <Eye className="w-3.5 h-3.5" /> Detalhes
                    </GhostButton>
                    {(apt.status === 'Pendente' || apt.status === 'Confirmado') && (
                      <>
                        <GhostButton
                          size="sm"
                          onClick={() => {
                            setRescheduleApt(apt);
                            setRescheduleDate(apt.date);
                            setRescheduleTime('');
                            setRescheduleReason('');
                          }}
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Remarcar
                        </GhostButton>
                        <GhostButton
                          size="sm"
                          variant="danger"
                          onClick={() => setCancelApt(apt)}
                        >
                          Cancelar
                        </GhostButton>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: NOVO AGENDAMENTO (inside Client Panel) */}
      {activeTab === 'agendar' && (
        <div className="surface-3d rounded-3xl p-4 sm:p-6">
          <BookingPage embedded onSuccess={() => setTab('agenda')} />
        </div>
      )}

      {/* TAB: ATENDIMENTOS REALIZADOS */}
      {activeTab === 'atendimentos' && (
        <div className="space-y-4">
          <h3 className="text-xl font-serif text-[#FAF8F5]">Histórico de atendimentos realizados</h3>
          {completedApts.length === 0 ? (
            <EmptyState
              title="Sem atendimentos concluídos"
              description="Seus serviços finalizados aparecerão aqui com opção de avaliação."
              icon={History}
            />
          ) : (
            <div className="space-y-3">
              {completedApts.map((apt) => (
                <div key={apt.id} className="surface-3d rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-mono text-[#E2C675] tabular-nums">
                      {formatDateBR(apt.date)} às {apt.time} · <StatusText status={apt.status} />
                    </p>
                    <p className="text-base font-serif text-[#FAF8F5] break-words">{apt.serviceName}</p>
                    <p className="text-xs text-[#A7ABB2]">Profissional: {apt.professionalName}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <span className="text-base font-mono font-semibold text-[#FAF8F5] tabular-nums">
                      {formatBRL(apt.price)}
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          onClick={() => updateAppointment(apt.id, { rating: star })}
                          aria-label={`Avaliar ${star} estrelas`}
                          className="cursor-pointer p-0.5"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              (apt.rating || 0) >= star ? 'fill-[#C9A449] text-[#C9A449]' : 'text-[#4C515A]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: PEDIDOS REALIZADOS */}
      {activeTab === 'pedidos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xl font-serif text-[#FAF8F5]">Pedidos realizados</h3>
            <span className="text-xs text-[#A7ABB2] font-mono tabular-nums">
              {myOrders.length} registro(s)
            </span>
          </div>
          {myOrders.length === 0 ? (
            <EmptyState
              title="Nenhum pedido realizado"
              description="Explore a loja de produtos profissionais e acompanhe seus pedidos aqui."
              icon={ShoppingBag}
            />
          ) : (
            <div className="space-y-3">
              {myOrders.map((ord) => (
                <div key={ord.id} className="surface-3d rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-[#E2C675]">
                        {ord.id} · {formatDateBR(ord.date)} · <StatusText status={ord.status} />
                      </p>
                      <p className="text-xs text-[#A7ABB2] mt-0.5">Pagamento: {ord.paymentMethod}</p>
                    </div>
                    <span className="text-lg font-mono font-semibold text-[#E2C675] tabular-nums">
                      {formatBRL(ord.total)}
                    </span>
                  </div>
                  <div className="pt-3 border-t border-[#FAF8F5]/8 space-y-1.5 text-xs">
                    {ord.items.map((it) => (
                      <div key={it.productId} className="flex flex-wrap justify-between gap-2 text-[#C8CBD1]">
                        <span className="break-words">{it.quantity}x {it.name}</span>
                        <span className="font-mono tabular-nums">{formatBRL(it.price * it.quantity)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: PAGAMENTOS & FORMAS */}
      {activeTab === 'pagamentos' && (
        <div className="space-y-6">
          <div className="surface-3d rounded-3xl p-5 space-y-4">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Formas de pagamento disponíveis</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {paymentMethods.filter((pm) => pm.enabled).map((pm) => {
                const isPreferred = (currentClient.preferredPaymentMethod || 'Pix') === pm.method;
                return (
                  <button
                    key={pm.method}
                    onClick={() => updateClient(currentClient.id, { preferredPaymentMethod: pm.method })}
                    className={`rounded-2xl p-4 text-left border transition-all cursor-pointer min-w-0 ${
                      isPreferred
                        ? 'surface-3d border-[#C9A449]'
                        : 'surface-3d-subtle border-[#FAF8F5]/8 hover:border-[#C9A449]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-serif text-[#FAF8F5]">{pm.method}</span>
                      {isPreferred && <CheckCircle2 className="w-4 h-4 text-[#E2C675] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[#A7ABB2] mt-1 leading-relaxed break-words">{pm.instructions}</p>
                    <p className="text-[11px] text-[#C9A449] mt-2 font-medium">
                      {isPreferred ? 'Forma preferida' : 'Definir como preferida'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="surface-3d rounded-3xl p-5 space-y-4">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Histórico de pagamentos</h3>
            {paymentHistory.length === 0 ? (
              <p className="text-xs text-[#A7ABB2]">Sem registros financeiros no momento.</p>
            ) : (
              <div className="space-y-2.5">
                {paymentHistory.map((item) => (
                  <div key={item.id} className="surface-3d-subtle rounded-2xl p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-[#A7ABB2] font-mono tabular-nums">
                        {formatDateBR(item.date)} · {item.origin} · {item.method}
                      </p>
                      <p className="text-sm font-medium text-[#FAF8F5] mt-0.5 break-words">{item.title}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 ml-auto">
                      <StatusText status={item.status} />
                      <span className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums">
                        {formatBRL(item.amount)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: FAVORITOS */}
      {activeTab === 'favoritos' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Serviços favoritos ({favServices.length})</h3>
            {favServices.length === 0 ? (
              <p className="text-xs text-[#A7ABB2]">Nenhum serviço favoritado ainda. Toque no ícone de coração no catálogo.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {favServices.map((srv) => (
                  <div key={srv.id} className="surface-3d rounded-2xl overflow-hidden flex flex-col min-w-0">
                    <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414]">
                      <ServiceArtwork service={srv} />
                    </div>
                    <div className="p-4 flex-1 flex flex-col gap-2 min-w-0">
                      <h4 className="text-base font-serif text-[#FAF8F5] break-words">{srv.name}</h4>
                      <p className="text-xs text-[#A7ABB2]">{srv.category} · {srv.durationMin} min</p>
                      <div className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#FAF8F5]/8">
                        <span className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums">
                          {formatBRL(srv.isPromo && srv.promoPrice ? srv.promoPrice : srv.price)}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => toggleFavoriteService(srv.id)}
                            aria-label="Remover favorito"
                            className="p-2 rounded-lg border border-red-500/30 text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Produtos favoritos ({favProducts.length})</h3>
            {favProducts.length === 0 ? (
              <p className="text-xs text-[#A7ABB2]">Nenhum produto favoritado ainda.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {favProducts.map((prd) => (
                  <div key={prd.id} className="surface-3d rounded-2xl overflow-hidden flex flex-col min-w-0">
                    <div className="relative w-full aspect-[4/3] shrink-0 overflow-hidden bg-[#141414]">
                      <ProductArtwork product={prd} />
                    </div>
                    <div className="p-4 flex-1 flex flex-col gap-2 min-w-0">
                      <h4 className="text-base font-serif text-[#FAF8F5] break-words">{prd.name}</h4>
                      <div className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#FAF8F5]/8">
                        <span className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums">
                          {formatBRL(prd.salePrice)}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => toggleFavoriteProduct(prd.id)}
                            aria-label="Remover favorito"
                            className="p-2 rounded-lg border border-red-500/30 text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Profissionais favoritos ({favPros.length})</h3>
            {favPros.length === 0 ? (
              <p className="text-xs text-[#A7ABB2]">Nenhum profissional favoritado ainda.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {favPros.map((pro) => (
                  <div key={pro.id} className="surface-3d rounded-2xl p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PortraitAvatar name={pro.name} imageUrl={pro.imageUrl} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-serif text-[#FAF8F5] truncate">{pro.name}</p>
                        <p className="text-xs text-[#C9A449] truncate">{pro.roleTitle}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                      <button
                        onClick={() => toggleFavoritePro(pro.id)}
                        aria-label="Remover favorito"
                        className="p-2 rounded-lg border border-red-500/30 text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: NOTIFICAÇÕES INTERNAS */}
      {activeTab === 'notificacoes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xl font-serif text-[#FAF8F5]">Notificações</h3>
            <GhostButton size="sm" onClick={() => markAllNotificationsRead('client')}>
              <Check className="w-4 h-4 shrink-0" /> Marcar todas como lidas
            </GhostButton>
          </div>
          {myNotifications.length === 0 ? (
            <EmptyState
              title="Nenhuma notificação"
              description="Avisos sobre seus agendamentos e pedidos aparecerão aqui."
              icon={Bell}
            />
          ) : (
            <div className="space-y-3">
              {myNotifications.map((n) => (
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
      )}

      {/* TAB: CONFIGURAÇÕES PESSOAIS */}
      {activeTab === 'configuracoes' && (
        <div className="space-y-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateClient(currentClient.id, settingsForm);
          }}
          className="surface-3d rounded-3xl p-5 sm:p-6 space-y-5 max-w-2xl"
        >
          <h3 className="text-lg font-serif text-[#FAF8F5]">Configurações pessoais</h3>
          <Field label="Forma de pagamento preferida">
            <select
              value={settingsForm.preferredPaymentMethod}
              onChange={(e) => setSettingsForm({ ...settingsForm, preferredPaymentMethod: e.target.value as PaymentMethod })}
              className={inputClass}
            >
              {paymentMethods.filter((pm) => pm.enabled).map((pm) => (
                <option key={pm.method} value={pm.method}>{pm.method}</option>
              ))}
            </select>
          </Field>
          <div className="space-y-3 pt-2 border-t border-[#FAF8F5]/8 text-xs sm:text-sm text-[#D1D3D8]">
            <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
              <span>Lembretes de agendamento via WhatsApp</span>
              <input
                type="checkbox"
                checked={settingsForm.notifyWhatsapp}
                onChange={(e) => setSettingsForm({ ...settingsForm, notifyWhatsapp: e.target.checked })}
                className="w-4 h-4 accent-[#C9A449]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
              <span>Receber confirmações e cupons por e-mail</span>
              <input
                type="checkbox"
                checked={settingsForm.notifyEmail}
                onChange={(e) => setSettingsForm({ ...settingsForm, notifyEmail: e.target.checked })}
                className="w-4 h-4 accent-[#C9A449]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
              <span>Notificações no aplicativo</span>
              <input
                type="checkbox"
                checked={settingsForm.notifyPush}
                onChange={(e) => setSettingsForm({ ...settingsForm, notifyPush: e.target.checked })}
                className="w-4 h-4 accent-[#C9A449]"
              />
            </label>
          </div>
          <GoldButton type="submit">Salvar preferências</GoldButton>
        </form>
        <LgpdPrivacyCard
          profile={currentClient as unknown as Record<string, unknown>}
          appointments={myAppointments as unknown as Record<string, unknown>[]}
          orders={myOrders as unknown as Record<string, unknown>[]}
          onAnonymizeLocal={() => {
            updateClient(currentClient.id, {
              name: 'Titular Anonimizado (LGPD)',
              phone: '',
              preferences: '',
              bio: '',
              imageUrl: undefined,
              coverUrl: undefined,
              notifyEmail: false,
              notifyWhatsapp: false,
              notifyPush: false,
            });
          }}
          onNotify={(title, desc, tone) => pushToast(title, desc, tone)}
        />
        </div>
      )}

      {/* EDIT PROFILE MODAL */}
      <Modal open={editModal} onClose={() => setEditModal(false)} title="Editar perfil" subtitle="Atualize sua capa, foto e informações pessoais" size="lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateClient(currentClient.id, form);
            setEditModal(false);
          }}
          className="space-y-5"
        >
          <ImageUploadWidget
            label="Banner de capa do perfil"
            currentPreview={form.coverUrl}
            onSelectSingle={(url) => setForm({ ...form, coverUrl: url })}
          />
          <ImageUploadWidget
            label="Foto de perfil"
            currentPreview={form.imageUrl}
            onSelectSingle={(url) => setForm({ ...form, imageUrl: url })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Nome completo">
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Telefone / WhatsApp">
              <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="E-mail">
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Data de nascimento">
              <input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Sobre mim / Apresentação">
            <textarea rows={2} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Conte um pouco sobre seu estilo e cuidados favoritos..." className={inputClass} />
          </Field>
          <Field label="Preferências de atendimento">
            <textarea rows={2} value={form.preferences} onChange={(e) => setForm({ ...form, preferences: e.target.value })} placeholder="Ex: Finalização com ondas leves, preferência por horários à tarde..." className={inputClass} />
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            <GhostButton type="button" onClick={() => setEditModal(false)}>Cancelar</GhostButton>
            <GoldButton type="submit">Salvar alterações</GoldButton>
          </div>
        </form>
      </Modal>

      {/* APPOINTMENT DETAILS MODAL */}
      <Modal
        open={Boolean(detailApt)}
        onClose={() => setDetailApt(null)}
        title="Detalhes do agendamento"
        size="sm"
      >
        {detailApt && (
          <div className="space-y-3 text-xs sm:text-sm">
            <div className="flex justify-between gap-2 pb-2 border-b border-[#FAF8F5]/10">
              <span className="text-[#A7ABB2]">Protocolo</span>
              <span className="font-mono text-[#E2C675]">{detailApt.id}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#A7ABB2]">Status</span>
              <StatusText status={detailApt.status} />
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#A7ABB2]">Serviço</span>
              <span className="text-[#FAF8F5] text-right font-medium">{detailApt.serviceName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#A7ABB2]">Profissional</span>
              <span className="text-[#FAF8F5] text-right">{detailApt.professionalName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#A7ABB2]">Data e horário</span>
              <span className="font-mono text-[#E2C675] tabular-nums">
                {formatDateBR(detailApt.date)} às {detailApt.time}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#A7ABB2]">Duração</span>
              <span className="text-[#FAF8F5]">{detailApt.durationMin} min</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#A7ABB2]">Pagamento</span>
              <span className="text-[#FAF8F5]">{detailApt.paymentMethod} ({detailApt.paymentStatus})</span>
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-[#FAF8F5]/10">
              <span className="text-[#A7ABB2]">Valor</span>
              <span className="font-mono font-semibold text-[#E2C675] tabular-nums">
                {formatBRL(detailApt.price)}
              </span>
            </div>
            {detailApt.notes && (
              <div className="p-3 rounded-xl bg-[#0B0E12] border border-[#FAF8F5]/8 text-xs text-[#C8CBD1]">
                <p className="text-[#8E939C] mb-0.5">Observações</p>
                <p>{detailApt.notes}</p>
              </div>
            )}
            {detailApt.rescheduleRequest && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                <p className="font-semibold">
                  Solicitação de remarcação: {detailApt.rescheduleRequest.status}
                </p>
                <p className="mt-0.5">
                  Nova data desejada: {formatDateBR(detailApt.rescheduleRequest.requestedDate)} às {detailApt.rescheduleRequest.requestedTime}
                </p>
                {detailApt.rescheduleRequest.reason && (
                  <p className="mt-0.5 opacity-85">Motivo: {detailApt.rescheduleRequest.reason}</p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* RESCHEDULE REQUEST MODAL */}
      <Modal
        open={Boolean(rescheduleApt)}
        onClose={() => setRescheduleApt(null)}
        title="Solicitar remarcação"
        subtitle={rescheduleApt ? `${rescheduleApt.serviceName} com ${rescheduleApt.professionalName}` : undefined}
      >
        {rescheduleApt && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!rescheduleTime) return;
              const ok = requestReschedule(rescheduleApt.id, rescheduleDate, rescheduleTime, rescheduleReason);
              if (ok) setRescheduleApt(null);
            }}
            className="space-y-4"
          >
            <Field label="Nova data">
              <input
                type="date"
                required
                min={getTodayISO()}
                value={rescheduleDate}
                onChange={(e) => {
                  setRescheduleDate(e.target.value);
                  setRescheduleTime('');
                }}
                className={inputClass}
              />
            </Field>
            <div className="space-y-2">
              <span className="text-xs font-medium text-[#C8CBD1]">Horários livres na agenda real</span>
              {rescheduleSlots.length === 0 ? (
                <p className="text-xs text-amber-300">
                  Sem horários disponíveis nesta data. Selecione outro dia.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {rescheduleSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setRescheduleTime(slot)}
                      className={`min-h-[40px] rounded-xl font-mono text-xs font-semibold tabular-nums cursor-pointer ${
                        rescheduleTime === slot
                          ? 'gold-btn-3d'
                          : 'bg-[#13161C] border border-[#C9A449]/25 text-[#FAF8F5] hover:border-[#C9A449]'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Field label="Motivo / observação (opcional)">
              <input
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="Ex: Imprevisto no trabalho"
                className={inputClass}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <GhostButton type="button" onClick={() => setRescheduleApt(null)}>Cancelar</GhostButton>
              <GoldButton type="submit" disabled={!rescheduleTime}>Enviar solicitação</GoldButton>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(cancelApt)}
        onClose={() => setCancelApt(null)}
        onConfirm={() => {
          if (cancelApt) updateAppointment(cancelApt.id, { status: 'Cancelado' });
        }}
        title="Cancelar agendamento"
        message={`Deseja cancelar o agendamento de "${cancelApt?.serviceName}" em ${cancelApt ? formatDateBR(cancelApt.date) : ''} às ${cancelApt?.time}?`}
        confirmLabel="Cancelar horário"
      />
    </div>
  );
};
