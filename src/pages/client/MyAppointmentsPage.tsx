import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Clock, Star, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBRL, formatDateBR } from '../../data/seedData';
import { EmptyState, GhostButton, GoldButton, SectionHeader, StatusText } from '../../components/ui/Common';

export const MyAppointmentsPage: React.FC = () => {
  const navigate = useNavigate();
  const { appointments, currentClientId, updateAppointment } = useApp();
  const [tab, setTab] = useState<'upcoming' | 'history'>('upcoming');

  const mine = appointments.filter(
    (a) => (currentClientId && a.clientId === currentClientId) || a.clientId === 'cli-guest'
  );
  const upcoming = mine.filter((a) => a.status === 'Pendente' || a.status === 'Confirmado');
  const history = mine.filter((a) => a.status === 'Concluído' || a.status === 'Cancelado');
  const list = tab === 'upcoming' ? upcoming : history;

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <SectionHeader
        title="Meus Horários"
        subtitle="Acompanhe seus próximos agendamentos e seu histórico de atendimentos"
        action={
          <GoldButton size="sm" onClick={() => navigate('/agendamento')}>
            <Calendar className="w-4 h-4" /> Novo horário
          </GoldButton>
        }
      />

      <div className="inline-flex p-1 rounded-xl bg-[#12151B] border border-[#FAF8F5]/10">
        <button
          onClick={() => setTab('upcoming')}
          className={`px-4 py-2 rounded-lg text-xs font-medium cursor-pointer transition-all ${
            tab === 'upcoming' ? 'gold-btn-3d' : 'text-[#A7ABB2] hover:text-[#FAF8F5]'
          }`}
        >
          Próximos ({upcoming.length})
        </button>
        <button
          onClick={() => setTab('history')}
          className={`px-4 py-2 rounded-lg text-xs font-medium cursor-pointer transition-all ${
            tab === 'history' ? 'gold-btn-3d' : 'text-[#A7ABB2] hover:text-[#FAF8F5]'
          }`}
        >
          Histórico ({history.length})
        </button>
      </div>

      {list.length === 0 ? (
        <EmptyState
          title={tab === 'upcoming' ? 'Nenhum horário agendado' : 'Histórico vazio'}
          description="Que tal reservar seu próximo momento de cuidado no Beleza & Estilo?"
          icon={Calendar}
          action={<GoldButton onClick={() => navigate('/agendamento')}>Agendar agora</GoldButton>}
        />
      ) : (
        <div className="space-y-3">
          {list.map((apt) => (
            <div
              key={apt.id}
              className="surface-3d rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <StatusText status={apt.status} />
                  <span className="text-[#595E66]" aria-hidden="true">·</span>
                  <span className="font-mono text-[#E2C675] tabular-nums">{formatDateBR(apt.date)}</span>
                  <span className="text-[#595E66]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[#FAF8F5] tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#C9A449]" /> {apt.time}
                  </span>
                </div>
                <h3 className="text-base font-serif text-[#FAF8F5]">{apt.serviceName}</h3>
                <p className="text-xs text-[#A7ABB2]">
                  Com {apt.professionalName} · {apt.durationMin} min · {apt.paymentMethod}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <span className="text-base font-mono font-semibold text-[#E2C675] tabular-nums">
                  {formatBRL(apt.price)}
                </span>
                {tab === 'upcoming' ? (
                  <GhostButton
                    size="sm"
                    variant="danger"
                    onClick={() => updateAppointment(apt.id, { status: 'Cancelado' })}
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancelar
                  </GhostButton>
                ) : apt.status === 'Concluído' ? (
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
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
