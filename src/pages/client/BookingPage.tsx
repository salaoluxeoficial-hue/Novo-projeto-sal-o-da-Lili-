import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Calendar, Clock, Scissors, User, ArrowLeft, Tag } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AVAILABLE_TIME_SLOTS, formatBRL, formatDateBR, getTodayISO, offsetDateISO } from '../../data/seedData';
import { PaymentMethod } from '../../types';
import {
  getAvailableSlots,
  getCompatibleProfessionals,
  getServiceEffectivePrice,
  isSlotBlocked,
} from '../../utils/scheduling';
import { PortraitAvatar, ServiceArtwork } from '../../components/ui/LuxuryArtwork';
import { Field, GhostButton, GoldButton, SectionHeader, inputClass } from '../../components/ui/Common';

const DAYS_LIST = Array.from({ length: 14 }, (_, i) => {
  const iso = offsetDateISO(i);
  const d = new Date(`${iso}T12:00:00`);
  const weekday = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const dayNum = d.getDate();
  const monthShort = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  return { iso, weekday, dayNum, monthShort };
});

interface BookingPageProps {
  embedded?: boolean;
  onSuccess?: () => void;
}

export const BookingPage: React.FC<BookingPageProps> = ({ embedded = false, onSuccess }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const {
    services,
    professionals,
    appointments,
    timeBlocks,
    coupons,
    paymentMethods,
    currentClient,
    createAppointment,
    pushToast,
  } = useApp();

  const initialServiceId = params.get('servico') || '';
  const initialProId = params.get('profissional') || '';

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(
    initialServiceId && initialProId ? 3 : initialServiceId ? 2 : 1
  );
  const [serviceId, setServiceId] = useState(initialServiceId);
  const [proId, setProId] = useState(initialProId);
  const [date, setDate] = useState(getTodayISO());
  const [time, setTime] = useState('');
  const [clientName, setClientName] = useState(currentClient?.name || '');
  const [clientPhone, setClientPhone] = useState(currentClient?.phone || '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    currentClient?.preferredPaymentMethod || 'Pix'
  );
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [confirmedId, setConfirmedId] = useState<string>('');

  const activeServices = useMemo(() => services.filter((s) => s.active !== false), [services]);
  const selectedService = activeServices.find((s) => s.id === serviceId);
  const selectedPro = professionals.find((p) => p.id === proId && p.active);

  const compatiblePros = useMemo(
    () => getCompatibleProfessionals(selectedService, professionals),
    [professionals, selectedService]
  );

  const availableSlotsSet = useMemo(
    () => new Set(getAvailableSlots(date, proId, appointments, timeBlocks)),
    [appointments, timeBlocks, proId, date]
  );

  const basePrice = selectedService ? getServiceEffectivePrice(selectedService) : 0;

  const activeCouponObj = coupons.find((c) => c.active && c.code.toUpperCase() === appliedCoupon.toUpperCase());
  const discount =
    activeCouponObj && basePrice >= activeCouponObj.minPurchase
      ? activeCouponObj.discountType === 'percent'
        ? (basePrice * activeCouponObj.value) / 100
        : activeCouponObj.value
      : 0;
  const finalPrice = Math.max(0, basePrice - discount);

  const enabledPayments = paymentMethods.filter(
    (p) => p.enabled && (p.usage === 'ambos' || p.usage === 'servicos')
  );
  const effectivePaymentMethod = enabledPayments.some((p) => p.method === paymentMethod)
    ? paymentMethod
    : enabledPayments[0]?.method || '';

  const handleApplyCoupon = () => {
    const found = coupons.find((c) => c.active && c.code.toUpperCase() === couponInput.trim().toUpperCase());
    if (!found) {
      pushToast('Cupom inválido', 'Verifique o código e tente novamente.', 'warning');
      return;
    }
    if (basePrice < found.minPurchase) {
      pushToast('Valor mínimo não atingido', `Mínimo de ${formatBRL(found.minPurchase)}.`, 'warning');
      return;
    }
    setAppliedCoupon(found.code);
    pushToast('Cupom aplicado', `${found.code} adicionado ao agendamento.`, 'success');
  };

  const handleConfirm = () => {
    if (!selectedService || !selectedPro || !time || !effectivePaymentMethod) return;
    if (!clientName.trim()) {
      pushToast('Nome obrigatório', 'Informe seu nome completo para confirmar.', 'warning');
      return;
    }
    if (isSlotBlocked(time, date, selectedPro.id, appointments, timeBlocks)) {
      pushToast('Horário indisponível', 'Este horário acabou de ser reservado. Escolha outro.', 'warning');
      setTime('');
      setStep(3);
      return;
    }
    const created = createAppointment({
      clientId: currentClient?.id || 'cli-guest',
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim() || currentClient?.phone || undefined,
      serviceId: selectedService.id,
      serviceName: selectedService.name,
      professionalId: selectedPro.id,
      professionalName: selectedPro.name,
      date,
      time,
      durationMin: selectedService.durationMin,
      price: finalPrice,
      status: 'Confirmado',
      paymentMethod: effectivePaymentMethod,
      paymentStatus: 'Pendente',
      notes: notes.trim() || undefined,
      couponCode: appliedCoupon || undefined,
    });
    if (!created) {
      setTime('');
      setStep(3);
      return;
    }
    setConfirmedId(created.id);
    setStep(5);
  };

  const stepLabels = [
    { n: 1, label: 'Serviço', icon: Scissors },
    { n: 2, label: 'Profissional', icon: User },
    { n: 3, label: 'Data e hora', icon: Calendar },
    { n: 4, label: 'Confirmar', icon: CheckCircle2 },
  ];

  const resetWizard = () => {
    setServiceId('');
    setProId('');
    setTime('');
    setNotes('');
    setAppliedCoupon('');
    setCouponInput('');
    setConfirmedId('');
    setStep(1);
  };

  return (
    <div className={embedded ? 'space-y-5' : 'max-w-4xl mx-auto space-y-6'}>
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xl font-serif text-[#FAF8F5]">Novo agendamento</h3>
            <p className="text-xs text-[#A7ABB2] mt-0.5">
              Escolha serviço, profissional e um horário disponível em tempo real
            </p>
          </div>
          {onSuccess && (
            <GhostButton size="sm" onClick={onSuccess}>
              <ArrowLeft className="w-4 h-4" /> Voltar à agenda
            </GhostButton>
          )}
        </div>
      ) : (
        <SectionHeader
          title="Agendar Horário"
          subtitle="Selecione serviço, especialista e o melhor horário disponível"
        />
      )}

      {/* Stepper */}
      {step < 5 && (
        <div className="grid grid-cols-4 gap-2">
          {stepLabels.map((s) => {
            const Icon = s.icon;
            const active = step === s.n;
            const done = step > s.n;
            return (
              <button
                key={s.n}
                onClick={() => {
                  if (s.n === 1) setStep(1);
                  else if (s.n === 2 && serviceId) setStep(2);
                  else if (s.n === 3 && serviceId && proId) setStep(3);
                  else if (s.n === 4 && serviceId && proId && time) setStep(4);
                }}
                className={`rounded-2xl p-2.5 sm:p-3 border flex items-center justify-center sm:justify-start gap-2 transition-all cursor-pointer ${
                  active
                    ? 'surface-3d border-[#C9A449]/70 text-[#E2C675]'
                    : done
                    ? 'bg-[#C9A449]/10 border-[#C9A449]/35 text-[#FAF8F5]'
                    : 'bg-[#111419] border-[#FAF8F5]/8 text-[#7D828C]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-xs font-medium hidden sm:inline truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Step 1: Service */}
      {step === 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {activeServices.map((srv) => {
            const selected = srv.id === serviceId;
            return (
              <button
                key={srv.id}
                onClick={() => {
                  setServiceId(srv.id);
                  setProId('');
                  setTime('');
                  setStep(2);
                }}
                className={`rounded-2xl p-3 w-full min-w-0 flex items-center gap-3.5 text-left transition-all cursor-pointer ${
                  selected ? 'surface-3d border-[#C9A449]' : 'surface-3d-subtle hover:border-[#C9A449]/50'
                }`}
              >
                <div className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-[#141414]">
                  <ServiceArtwork service={srv} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-[#C9A449] leading-snug">
                    {srv.category} · {srv.durationMin} min
                  </p>
                  <p className="text-sm font-serif text-[#FAF8F5] leading-snug break-words mt-0.5">{srv.name}</p>
                  <p className="text-sm font-mono font-semibold text-[#E2C675] tabular-nums mt-1">
                    {formatBRL(getServiceEffectivePrice(srv))}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Step 2: Professional */}
      {step === 2 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {compatiblePros.map((pro) => (
              <button
                key={pro.id}
                onClick={() => {
                  setProId(pro.id);
                  setTime('');
                  setStep(3);
                }}
                className={`rounded-2xl p-4 w-full min-w-0 flex items-center gap-3.5 text-left transition-all cursor-pointer ${
                  pro.id === proId ? 'surface-3d border-[#C9A449]' : 'surface-3d-subtle hover:border-[#C9A449]/50'
                }`}
              >
                <PortraitAvatar name={pro.name} imageUrl={pro.imageUrl} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-base font-serif text-[#FAF8F5] break-words leading-snug">{pro.name}</p>
                  <p className="text-xs text-[#C9A449] break-words">{pro.roleTitle}</p>
                  <p className="text-[11px] text-[#A7ABB2] mt-1 break-words">
                    {pro.workDays.join(', ')} · {pro.workHours}
                  </p>
                </div>
              </button>
            ))}
          </div>
          <GhostButton onClick={() => setStep(1)}>
            <ArrowLeft className="w-4 h-4" /> Trocar serviço
          </GhostButton>
        </div>
      )}

      {/* Step 3: Calendar & Time Slots */}
      {step === 3 && (
        <div className="surface-3d rounded-3xl p-5 sm:p-6 space-y-6">
          <div>
            <p className="text-xs font-medium text-[#C8CBD1] mb-3">Escolha a data</p>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {DAYS_LIST.map((d) => {
                const active = d.iso === date;
                return (
                  <button
                    key={d.iso}
                    onClick={() => {
                      setDate(d.iso);
                      setTime('');
                    }}
                    className={`min-w-[64px] py-3 px-2 rounded-2xl flex flex-col items-center gap-0.5 transition-all cursor-pointer shrink-0 ${
                      active
                        ? 'gold-btn-3d'
                        : 'bg-[#0C0F14] border border-[#FAF8F5]/10 text-[#FAF8F5] hover:border-[#C9A449]/50'
                    }`}
                  >
                    <span className={`text-[10px] uppercase ${active ? 'text-[#080A0C]/80' : 'text-[#8E939C]'}`}>
                      {d.weekday}
                    </span>
                    <span className="text-lg font-mono font-semibold tabular-nums">{d.dayNum}</span>
                    <span className={`text-[10px] ${active ? 'text-[#080A0C]/80' : 'text-[#8E939C]'}`}>
                      {d.monthShort}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-[#C8CBD1]">Horários disponíveis em {formatDateBR(date)}</p>
              <span className="text-[11px] text-[#8E939C] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#C9A449]" /> {selectedService?.durationMin} min
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {AVAILABLE_TIME_SLOTS.map((slot) => {
                const busy = !availableSlotsSet.has(slot);
                const selected = slot === time;
                return (
                  <button
                    key={slot}
                    disabled={busy}
                    onClick={() => setTime(slot)}
                    className={`min-h-[44px] rounded-xl font-mono text-xs font-semibold tabular-nums transition-all ${
                      busy
                        ? 'bg-[#0B0D11] border border-[#FAF8F5]/5 text-[#4B5059] line-through cursor-not-allowed'
                        : selected
                        ? 'gold-btn-3d cursor-pointer'
                        : 'bg-[#13161C] border border-[#C9A449]/25 text-[#FAF8F5] hover:border-[#C9A449] cursor-pointer'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#FAF8F5]/10">
            <GhostButton onClick={() => setStep(2)}>
              <ArrowLeft className="w-4 h-4" /> Voltar
            </GhostButton>
            <GoldButton disabled={!time} onClick={() => setStep(4)}>
              Continuar para confirmação
            </GoldButton>
          </div>
        </div>
      )}

      {/* Step 4: Summary & Confirmation */}
      {step === 4 && selectedService && selectedPro && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 surface-3d rounded-3xl p-5 sm:p-6 space-y-4">
            <h3 className="text-lg font-serif text-[#FAF8F5]">Seus dados e preferência</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Nome da cliente">
                <input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className={inputClass}
                  placeholder="Seu nome completo"
                />
              </Field>
              <Field label="Telefone / WhatsApp">
                <input
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className={inputClass}
                  placeholder="(11) 99999-9999"
                />
              </Field>
            </div>
            <Field label="Forma de pagamento preferida (no salão)">
              {enabledPayments.length === 0 ? (
                <p className="text-xs text-amber-300 py-2">
                  Nenhuma forma de pagamento ativa para agendamentos no momento.
                </p>
              ) : (
                <select
                  value={effectivePaymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className={inputClass}
                >
                  {enabledPayments.map((pm) => (
                    <option key={pm.id || pm.method} value={pm.method}>
                      {pm.method}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Observações (opcional)">
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Preferências de finalização, alergias ou horários..."
                className={inputClass}
              />
            </Field>
            <div className="flex flex-wrap sm:flex-nowrap gap-2 items-end">
              <div className="flex-1 min-w-[160px]">
                <Field label="Cupom de desconto">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Ex: BELEZA15"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </Field>
              </div>
              <GhostButton onClick={handleApplyCoupon} className="shrink-0">
                <Tag className="w-4 h-4 shrink-0" /> Aplicar
              </GhostButton>
            </div>
          </div>

          <div className="lg:col-span-2 surface-3d rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <h3 className="text-lg font-serif text-[#FAF8F5]">Resumo do agendamento</h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-[#A7ABB2]">Serviço</span>
                  <span className="text-[#FAF8F5] font-medium text-right">{selectedService.name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#A7ABB2]">Profissional</span>
                  <span className="text-[#FAF8F5] font-medium text-right">{selectedPro.name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#A7ABB2]">Data</span>
                  <span className="text-[#FAF8F5] font-mono tabular-nums">{formatDateBR(date)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#A7ABB2]">Horário</span>
                  <span className="text-[#E2C675] font-mono font-semibold tabular-nums">{time}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#A7ABB2]">Duração</span>
                  <span className="text-[#FAF8F5] tabular-nums">{selectedService.durationMin} min</span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#FAF8F5]/10 space-y-1.5 text-sm font-mono tabular-nums">
                <div className="flex justify-between text-[#A7ABB2]">
                  <span>Subtotal</span>
                  <span>{formatBRL(basePrice)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Desconto ({appliedCoupon})</span>
                    <span>-{formatBRL(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg font-semibold text-[#E2C675] pt-2">
                  <span>Total</span>
                  <span>{formatBRL(finalPrice)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <GoldButton fullWidth size="lg" disabled={!effectivePaymentMethod} onClick={handleConfirm}>
                Confirmar agendamento
              </GoldButton>
              <GhostButton className="w-full" onClick={() => setStep(3)}>
                Alterar data ou horário
              </GhostButton>
            </div>
          </div>
        </div>
      )}

      {/* Step 5: Confirmation Receipt */}
      {step === 5 && selectedService && selectedPro && (
        <div className="surface-3d rounded-3xl p-8 text-center max-w-xl mx-auto space-y-5">
          <div className="w-16 h-16 rounded-full gold-icon-3d flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8 text-[#080A0C]" />
          </div>
          <div>
            <h2 className="text-2xl sm:text-3xl font-serif text-[#FAF8F5]">Agendamento confirmado</h2>
            <p className="text-sm text-[#A7ABB2] mt-1">
              Protocolo <span className="font-mono text-[#E2C675]">{confirmedId}</span>
            </p>
          </div>
          <div className="surface-3d-subtle rounded-2xl p-4 text-sm space-y-2.5 text-left min-w-0">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-[#A7ABB2]">Serviço</span>
              <span className="text-[#FAF8F5] font-medium text-right break-words">{selectedService.name}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-[#A7ABB2]">Especialista</span>
              <span className="text-[#FAF8F5] text-right break-words">{selectedPro.name}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-[#A7ABB2]">Quando</span>
              <span className="text-[#E2C675] font-mono tabular-nums">
                {formatDateBR(date)} às {time}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-[#A7ABB2]">Valor previsto</span>
              <span className="text-[#FAF8F5] font-mono tabular-nums">{formatBRL(finalPrice)}</span>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <GoldButton
              onClick={() => {
                if (onSuccess) onSuccess();
                else navigate('/perfil?aba=agenda');
              }}
            >
              Ver minha agenda
            </GoldButton>
            <GhostButton onClick={resetWizard}>Agendar outro horário</GhostButton>
          </div>
        </div>
      )}
    </div>
  );
};
