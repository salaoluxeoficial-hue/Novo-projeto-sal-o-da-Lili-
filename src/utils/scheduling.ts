import { Appointment, Professional, ServiceItem, TimeBlock } from '../types';
import { AVAILABLE_TIME_SLOTS, getTodayISO, offsetDateISO } from '../data/seedData';

export const normalizeText = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export const isSlotBlocked = (
  slot: string,
  date: string,
  professionalId: string,
  appointments: Appointment[],
  timeBlocks: TimeBlock[],
  excludeAppointmentId?: string
): boolean => {
  const hasAppointment = appointments.some(
    (a) =>
      a.id !== excludeAppointmentId &&
      a.professionalId === professionalId &&
      a.date === date &&
      a.status !== 'Cancelado' &&
      a.time === slot
  );
  if (hasAppointment) return true;

  const hasBlock = timeBlocks.some(
    (b) =>
      b.professionalId === professionalId &&
      b.date === date &&
      slot >= b.startTime &&
      slot < b.endTime
  );
  return hasBlock;
};

export const getAvailableSlots = (
  date: string,
  professionalId: string,
  appointments: Appointment[],
  timeBlocks: TimeBlock[],
  excludeAppointmentId?: string
): string[] => {
  if (!date || !professionalId) return [];
  return AVAILABLE_TIME_SLOTS.filter(
    (slot) => !isSlotBlocked(slot, date, professionalId, appointments, timeBlocks, excludeAppointmentId)
  );
};

export const getCompatibleProfessionals = (
  service: ServiceItem | undefined,
  professionals: Professional[]
): Professional[] => {
  const activePros = professionals.filter((p) => p.active);
  if (!service) return activePros;
  const matched = activePros.filter(
    (p) => (p.serviceIds || []).includes(service.id) || p.specialties.includes(service.category)
  );
  return matched.length > 0 ? matched : activePros;
};

export const getServiceEffectivePrice = (service: ServiceItem): number =>
  service.isPromo && service.promoPrice ? service.promoPrice : service.price;

const WEEKDAY_MAP: Record<string, number> = {
  domingo: 0,
  dom: 0,
  segunda: 1,
  seg: 1,
  terca: 2,
  ter: 2,
  quarta: 3,
  qua: 3,
  quinta: 4,
  qui: 4,
  sexta: 5,
  sex: 5,
  sabado: 6,
  sab: 6,
};

export const parseNaturalDate = (rawText: string): string | null => {
  const text = normalizeText(rawText);

  if (text.includes('depois de amanha')) return offsetDateISO(2);
  if (text.includes('amanha')) return offsetDateISO(1);
  if (text.includes('hoje')) return getTodayISO();

  // YYYY-MM-DD
  const isoMatch = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // DD/MM/YYYY or DD/MM
  const brMatch = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (brMatch) {
    const day = Number(brMatch[1]);
    const month = Number(brMatch[2]);
    if (day < 1 || day > 31 || month < 1 || month > 12) return null;
    const now = new Date();
    let year = brMatch[3]
      ? brMatch[3].length === 2
        ? 2000 + Number(brMatch[3])
        : Number(brMatch[3])
      : now.getFullYear();
    const candidate = new Date(year, month - 1, day, 12, 0, 0);
    if (candidate.getMonth() !== month - 1 || candidate.getDate() !== day) return null;
    // If DD/MM has already passed this year, advance to next year
    if (!brMatch[3]) {
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      if (candidate < todayStart) year += 1;
    }
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  // Weekday names (next occurrence within 7 days)
  for (const [label, targetDow] of Object.entries(WEEKDAY_MAP)) {
    const re = new RegExp(`\\b${label}(-feira)?\\b`);
    if (re.test(text)) {
      const now = new Date();
      const diff = (targetDow - now.getDay() + 7) % 7 || 7;
      return offsetDateISO(diff);
    }
  }

  return null;
};

export const parseNaturalTime = (rawText: string): string | null => {
  const text = normalizeText(rawText);

  // HH:MM or H:MM
  const colonMatch = text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (colonMatch) {
    const hh = String(Number(colonMatch[1])).padStart(2, '0');
    const mm = colonMatch[2];
    return `${hh}:${mm}`;
  }

  // 14h30 or 14h or 9 horas
  const hMatch = text.match(/\b(\d{1,2})\s*(?:h|hs|hora|horas)\s*(\d{2})?\b/);
  if (hMatch) {
    const hh = String(Number(hMatch[1])).padStart(2, '0');
    const mm = hMatch[2] || '00';
    return `${hh}:${mm}`;
  }

  return null;
};

export const buildWhatsappHref = (phone: string, text?: string): string | null => {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  const full = digits.startsWith('55') ? digits : `55${digits}`;
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${full}${query}`;
};

export const formatWeekdayDateBR = (isoDate: string): string => {
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};
