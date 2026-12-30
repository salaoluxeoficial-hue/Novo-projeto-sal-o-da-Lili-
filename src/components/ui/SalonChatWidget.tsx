import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Send,
  RotateCcw,
  Calendar,
  Clock,
  CheckCircle2,
  Phone,
  Mail,
  MapPin,
  ExternalLink,
  Scissors,
  User,
  Headphones,
  ShoppingBag,
  Search,
  Star,
  ChevronRight,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBRL, formatDateBR, getTodayISO, offsetDateISO } from '../../data/seedData';
import { PaymentMethod, ProductItem, Professional, ServiceItem } from '../../types';
import {
  buildWhatsappHref,
  formatWeekdayDateBR,
  getAvailableSlots,
  getCompatibleProfessionals,
  getServiceEffectivePrice,
  isSlotBlocked,
  normalizeText,
  parseNaturalDate,
  parseNaturalTime,
} from '../../utils/scheduling';
import { PortraitAvatar, ProductArtwork, ServiceArtwork } from './LuxuryArtwork';
import sofiaAvatar from '../../assets/images/receptionist_sofia_1798237802610.jpg';
import receptionBanner from '../../assets/images/receptionist_banner_1798237803355.jpg';

const RECEPTIONIST_NAME = 'Sofia Martins';
const RECEPTIONIST_ROLE = 'Recepcionista Virtual';

type ChatStep =
  | 'idle'
  | 'service'
  | 'professional'
  | 'date'
  | 'time'
  | 'contact'
  | 'confirm'
  | 'done';

type ChatTab = 'conversa' | 'produtos';

interface QuickOption {
  label: string;
  value: string;
  variant?: 'default' | 'gold' | 'ghost';
  action?: 'route' | 'human' | 'confirm' | 'reset' | 'products-tab' | 'book-service' | 'book-pro';
  route?: string;
  entityId?: string;
}

interface BookingDraft {
  serviceId?: string;
  professionalId?: string;
  date?: string;
  time?: string;
  clientName?: string;
  clientPhone?: string;
  paymentMethod?: PaymentMethod;
  notes?: string;
}

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  options?: QuickOption[];
  showHumanCard?: boolean;
  summaryDraft?: BookingDraft;
  confirmedAppointmentId?: string;
  productCards?: ProductItem[];
  serviceCards?: ServiceItem[];
  proCards?: Professional[];
}

interface SalonChatWidgetProps {
  hasBottomNav?: boolean;
}

const makeId = () => `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

const BASE_QUICK_OPTIONS: QuickOption[] = [
  { label: 'Agendar horário', value: 'Quero agendar um horário', variant: 'gold' },
  { label: 'Produtos', value: 'Abrir vitrine de produtos', action: 'products-tab' },
  { label: 'Serviços', value: 'Quais serviços vocês oferecem?' },
  { label: 'Profissionais', value: 'Quem são os profissionais?' },
  { label: 'Horários livres', value: 'Quais horários estão livres hoje?' },
  { label: 'Recepção humana', value: 'Falar com a recepção', action: 'human' },
];

export const SalonChatWidget: React.FC<SalonChatWidgetProps> = ({ hasBottomNav = true }) => {
  const navigate = useNavigate();
  const {
    services,
    professionals,
    products,
    appointments,
    timeBlocks,
    paymentMethods,
    settings,
    currentClient,
    createAppointment,
    addToCart,
  } = useApp();

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ChatTab>('conversa');
  const [input, setInput] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [step, setStep] = useState<ChatStep>('idle');
  const [draft, setDraft] = useState<BookingDraft>({});
  const [hasUnreadHint, setHasUnreadHint] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const activeServices = useMemo(() => services.filter((s) => s.active !== false), [services]);
  const activePros = useMemo(() => professionals.filter((p) => p.active), [professionals]);
  const activeProducts = useMemo(() => products.filter((p) => p.active !== false), [products]);
  const enabledServicePayments = useMemo(
    () => paymentMethods.filter((pm) => pm.enabled && (pm.usage === 'ambos' || pm.usage === 'servicos')),
    [paymentMethods]
  );

  const filteredProducts = useMemo(() => {
    const q = normalizeText(productQuery);
    if (!q) return activeProducts;
    return activeProducts.filter(
      (p) =>
        normalizeText(p.name).includes(q) ||
        normalizeText(p.category).includes(q) ||
        normalizeText(p.brand).includes(q) ||
        normalizeText(p.description).includes(q)
    );
  }, [activeProducts, productQuery]);

  const buildGreeting = (): ChatMessage => ({
    id: makeId(),
    sender: 'bot',
    text: currentClient
      ? `Olá, ${currentClient.name.split(' ')[0]}! Sou ${RECEPTIONIST_NAME}, recepcionista do ${settings.name}. Posso apresentar nossos produtos com fotos e preços reais, mostrar serviços e especialistas ou agendar seu horário agora mesmo.`
      : `Olá! Sou ${RECEPTIONIST_NAME}, recepcionista do ${settings.name}. Estou aqui para apresentar nossos produtos, serviços e equipe, consultar a agenda em tempo real e registrar seu agendamento.`,
    options: BASE_QUICK_OPTIONS,
  });

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([buildGreeting()]);
    }
    if (open) setHasUnreadHint(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || activeTab !== 'conversa') return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, open, activeTab]);

  const appendBot = (msg: Omit<ChatMessage, 'id' | 'sender'>) => {
    setMessages((prev) => [...prev, { id: makeId(), sender: 'bot', ...msg }]);
  };

  const appendUser = (text: string) => {
    setMessages((prev) => [...prev, { id: makeId(), sender: 'user', text }]);
  };

  const getDefaultPayment = (): PaymentMethod => {
    if (
      currentClient?.preferredPaymentMethod &&
      enabledServicePayments.some((p) => p.method === currentClient.preferredPaymentMethod)
    ) {
      return currentClient.preferredPaymentMethod;
    }
    return enabledServicePayments[0]?.method || 'Pix';
  };

  const matchService = (text: string) => {
    const norm = normalizeText(text);
    const exact = activeServices.find((s) => normalizeText(s.name) === norm);
    if (exact) return exact;
    const byId = activeServices.find((s) => s.id === text.trim());
    if (byId) return byId;
    const contains = activeServices.find((s) => norm.includes(normalizeText(s.name)));
    if (contains) return contains;
    return activeServices.find((s) => {
      const words = normalizeText(s.name).split(/\s+/).filter((w) => w.length >= 4);
      return words.some((w) => norm.includes(w));
    });
  };

  const matchPro = (text: string) => {
    const norm = normalizeText(text);
    const exact = activePros.find((p) => normalizeText(p.name) === norm);
    if (exact) return exact;
    const byId = activePros.find((p) => p.id === text.trim());
    if (byId) return byId;
    const contains = activePros.find((p) => norm.includes(normalizeText(p.name)));
    if (contains) return contains;
    return activePros.find((p) => {
      const firstName = normalizeText(p.name.split(' ')[0]);
      return firstName.length >= 3 && norm.includes(firstName);
    });
  };

  const searchProductsByText = (queryText: string): ProductItem[] => {
    const cleaned = normalizeText(queryText)
      .replace(/\b(buscar|procurar|pesquisar|mostrar|ver|quero|comprar|tem|voces tem|produto|produtos|loja|preco|valor|quanto custa|de|do|da|dos|das|um|uma|me|o|a|os|as)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return activeProducts;
    const tokens = cleaned.split(' ').filter((t) => t.length >= 2);
    if (tokens.length === 0) return activeProducts;
    return activeProducts.filter((p) => {
      const haystack = normalizeText(`${p.name} ${p.category} ${p.brand} ${p.description}`);
      return tokens.some((tk) => haystack.includes(tk));
    });
  };

  const showServiceOptions = (intro?: string) => {
    setActiveTab('conversa');
    setStep('service');
    if (activeServices.length === 0) {
      appendBot({
        text: 'No momento não há serviços ativos cadastrados no sistema. Você pode falar diretamente com nossa recepção.',
        showHumanCard: true,
        options: BASE_QUICK_OPTIONS,
      });
      setStep('idle');
      return;
    }
    appendBot({
      text: intro || 'Qual serviço você gostaria de agendar? Clique em uma opção ou digite o nome:',
      serviceCards: activeServices.slice(0, 6),
      options: [
        ...activeServices.slice(6, 10).map((s) => ({
          label: `${s.name} (${formatBRL(getServiceEffectivePrice(s))})`,
          value: s.name,
        })),
        { label: 'Recepção humana', value: 'Falar com a recepção', action: 'human' as const },
      ],
    });
  };

  const showProOptions = (serviceId: string, intro?: string) => {
    const srv = activeServices.find((s) => s.id === serviceId);
    const pros = getCompatibleProfessionals(srv, professionals);
    setActiveTab('conversa');
    setStep('professional');
    if (pros.length === 0) {
      appendBot({
        text: 'Não há profissionais ativos disponíveis para este serviço no momento. Deseja falar com nossa recepção?',
        showHumanCard: true,
        options: [{ label: 'Escolher outro serviço', value: 'Quero agendar um horário' }],
      });
      return;
    }
    appendBot({
      text: intro || `Ótima escolha! Com qual profissional você prefere fazer ${srv?.name || 'o atendimento'}?`,
      proCards: pros,
    });
  };

  const showDateOptions = (proId: string, intro?: string) => {
    const pro = activePros.find((p) => p.id === proId);
    setActiveTab('conversa');
    setStep('date');
    const days = Array.from({ length: 5 }, (_, i) => {
      const iso = offsetDateISO(i);
      const label =
        i === 0
          ? `Hoje (${formatDateBR(iso).slice(0, 5)})`
          : i === 1
          ? `Amanhã (${formatDateBR(iso).slice(0, 5)})`
          : formatWeekdayDateBR(iso).replace(/\/\d{4}$/, '');
      return { label, value: iso };
    });
    appendBot({
      text:
        intro ||
        `Para qual data você deseja consultar a agenda de ${pro?.name || 'nossa equipe'}? Escolha abaixo ou digite (ex: "sexta" ou "28/12").`,
      options: days,
    });
  };

  const showTimeOptions = (nextDraft: BookingDraft, intro?: string) => {
    const proId = nextDraft.professionalId;
    const date = nextDraft.date;
    if (!proId || !date) {
      showDateOptions(proId || '', intro);
      return;
    }
    const pro = activePros.find((p) => p.id === proId);
    const slots = getAvailableSlots(date, proId, appointments, timeBlocks);
    setActiveTab('conversa');
    setStep('time');
    if (slots.length === 0) {
      appendBot({
        text: `Não há horários livres na agenda de ${pro?.name || 'nosso profissional'} em ${formatDateBR(date)}. Que tal escolher outra data?`,
        options: [
          ...Array.from({ length: 4 }, (_, i) => {
            const iso = offsetDateISO(i + 1);
            return {
              label: i === 0 ? `Amanhã (${formatDateBR(iso).slice(0, 5)})` : formatWeekdayDateBR(iso).replace(/\/\d{4}$/, ''),
              value: iso,
            };
          }),
          { label: 'Trocar profissional', value: 'Trocar profissional' },
        ],
      });
      return;
    }
    appendBot({
      text:
        intro ||
        `Estes são os horários realmente disponíveis na agenda de ${pro?.name || 'nosso profissional'} em ${formatDateBR(date)}:`,
      options: slots.map((slot) => ({
        label: slot,
        value: slot,
      })),
    });
  };

  const showSummary = (nextDraft: BookingDraft) => {
    setActiveTab('conversa');
    setStep('confirm');
    setDraft(nextDraft);
    appendBot({
      text: 'Confira o resumo antes de confirmar o agendamento na agenda oficial:',
      summaryDraft: nextDraft,
      options: [
        { label: 'Confirmar agendamento', value: 'Confirmar agendamento', variant: 'gold', action: 'confirm' },
        { label: 'Trocar horário', value: 'Trocar horário' },
        { label: 'Recomeçar', value: 'Recomeçar', variant: 'ghost', action: 'reset' },
      ],
    });
  };

  const advanceAfterTime = (nextDraft: BookingDraft) => {
    const clientName = nextDraft.clientName || currentClient?.name || '';
    const clientPhone = nextDraft.clientPhone || currentClient?.phone || '';
    const enriched: BookingDraft = {
      ...nextDraft,
      clientName: clientName || undefined,
      clientPhone: clientPhone || undefined,
      paymentMethod: nextDraft.paymentMethod || getDefaultPayment(),
    };
    setDraft(enriched);

    if (clientName && clientPhone) {
      showSummary(enriched);
    } else {
      setStep('contact');
      appendBot({
        text: 'Para registrar sua reserva, informe seu nome completo e telefone/WhatsApp (ex: "Maria Silva, (11) 99999-8888").',
        options: currentClient
          ? [{ label: `Usar dados de ${currentClient.name}`, value: `${currentClient.name}, ${currentClient.phone}`, variant: 'gold' }]
          : [{ label: 'Falar com a recepção', value: 'Falar com a recepção', action: 'human' }],
      });
    }
  };

  const startBookingWithService = (srv: ServiceItem) => {
    appendUser(`Agendar: ${srv.name}`);
    const nextDraft: BookingDraft = { ...draft, serviceId: srv.id, time: undefined };
    setDraft(nextDraft);
    if (nextDraft.professionalId) {
      const compatible = getCompatibleProfessionals(srv, professionals);
      if (compatible.some((p) => p.id === nextDraft.professionalId)) {
        if (nextDraft.date) {
          showTimeOptions(nextDraft);
        } else {
          showDateOptions(nextDraft.professionalId);
        }
        return;
      }
      nextDraft.professionalId = undefined;
    }
    showProOptions(srv.id);
  };

  const startBookingWithPro = (pro: Professional) => {
    appendUser(`Profissional: ${pro.name}`);
    const nextDraft: BookingDraft = { ...draft, professionalId: pro.id, time: undefined };
    setDraft(nextDraft);
    if (!nextDraft.serviceId) {
      showServiceOptions(`Perfeito! Vamos agendar com ${pro.name}. Qual serviço você deseja?`);
      return;
    }
    if (!nextDraft.date) {
      showDateOptions(pro.id);
      return;
    }
    showTimeOptions(nextDraft);
  };

  const handleConfirmBooking = async () => {
    const srv = activeServices.find((s) => s.id === draft.serviceId);
    const pro = activePros.find((p) => p.id === draft.professionalId);
    if (!srv || !pro || !draft.date || !draft.time || !draft.clientName) {
      appendBot({
        text: 'Faltam algumas informações para concluir. Vamos retomar do início?',
        options: BASE_QUICK_OPTIONS,
      });
      setStep('idle');
      return;
    }

    if (isSlotBlocked(draft.time, draft.date, pro.id, appointments, timeBlocks)) {
      appendBot({
        text: `O horário ${draft.time} em ${formatDateBR(draft.date)} com ${pro.name} não está mais disponível. Escolha outro horário livre abaixo:`,
      });
      showTimeOptions({ ...draft, time: undefined });
      return;
    }

    const paymentMethod = draft.paymentMethod || getDefaultPayment();
    const created = await createAppointment({
      clientId: currentClient?.id || '',
      clientName: draft.clientName,
      clientPhone: draft.clientPhone,
      serviceId: srv.id,
      serviceName: srv.name,
      professionalId: pro.id,
      professionalName: pro.name,
      date: draft.date,
      time: draft.time,
      durationMin: srv.durationMin,
      price: getServiceEffectivePrice(srv),
      status: 'Confirmado',
      paymentMethod,
      paymentStatus: 'Pendente',
      notes: `Agendado via ${RECEPTIONIST_NAME} (Recepção Virtual)`,
    });

    if (!created) {
      appendBot({
        text: 'Não foi possível confirmar o agendamento agora. Verifique se você está conectado à sua conta ou escolha outro horário disponível.',
        options: BASE_QUICK_OPTIONS,
      });
      return;
    }

    setStep('done');
    setDraft({});
    appendBot({
      text: `Agendamento confirmado com sucesso! Ele já aparece sincronizado na agenda do painel Cliente e do profissional ${pro.name}.`,
      confirmedAppointmentId: created.id,
      options: [
        { label: 'Ver minha agenda', value: 'Ver minha agenda', variant: 'gold', action: 'route', route: '/perfil?aba=agenda' },
        { label: 'Ver produtos', value: 'Produtos', action: 'products-tab' },
        { label: 'Agendar outro horário', value: 'Quero agendar um horário' },
      ],
    });
  };

  const resetChat = () => {
    setActiveTab('conversa');
    setStep('idle');
    setDraft({});
    setProductQuery('');
    setMessages([buildGreeting()]);
  };

  const handleHumanHandoff = () => {
    setActiveTab('conversa');
    appendBot({
      text: 'Claro! Nossa equipe humana está pronta para ajudar pelos canais oficiais do salão:',
      showHumanCard: true,
      options: [
        { label: 'Agendar pelo chat', value: 'Quero agendar um horário', variant: 'gold' },
        { label: 'Ver produtos', value: 'Produtos', action: 'products-tab' },
      ],
    });
  };

  const processUserMessage = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setActiveTab('conversa');
    appendUser(trimmed);

    const norm = normalizeText(trimmed);

    // Global reset
    if (norm === 'recomecar' || norm === 'reiniciar' || norm === 'inicio' || norm === 'menu') {
      setStep('idle');
      setDraft({});
      appendBot({
        text: 'Certo, recomeçamos! Como posso ajudar você agora?',
        options: BASE_QUICK_OPTIONS,
      });
      return;
    }

    // Human handoff
    if (
      norm.includes('humano') ||
      norm.includes('atendente') ||
      norm.includes('recepcao') ||
      norm.includes('whatsapp') ||
      norm.includes('telefone') ||
      norm.includes('falar com alguem') ||
      norm.includes('ajuda humana')
    ) {
      handleHumanHandoff();
      return;
    }

    // Salon hours / address info
    if (
      norm.includes('endereco') ||
      norm.includes('localizacao') ||
      norm.includes('onde fica') ||
      norm.includes('funcionamento') ||
      norm.includes('abre') ||
      norm.includes('fecha')
    ) {
      const hoursSummary = [
        settings.hoursWeek && `Seg–Sex: ${settings.hoursWeek}`,
        settings.hoursSaturday && `Sáb: ${settings.hoursSaturday}`,
        settings.hoursSunday && `Dom: ${settings.hoursSunday}`,
      ]
        .filter(Boolean)
        .join(' · ');
      const fullAddress = [settings.address, settings.neighborhood, settings.cityState]
        .filter(Boolean)
        .join(' — ');
      appendBot({
        text: `${settings.name} fica em ${fullAddress}.\nHorários: ${hoursSummary}.\nTelefone: ${settings.phone}.`,
        showHumanCard: true,
        options: BASE_QUICK_OPTIONS,
      });
      return;
    }

    // Cancel / reschedule guidance
    if (
      norm.includes('remarcar') ||
      norm.includes('reagendar') ||
      norm.includes('cancelar meu') ||
      norm.includes('meus agendamentos') ||
      norm.includes('minha agenda')
    ) {
      appendBot({
        text: 'Você pode consultar detalhes, cancelar ou solicitar remarcação diretamente em Minha Agenda no painel do Cliente, sempre com verificação real de horários livres.',
        options: [
          { label: 'Abrir Minha Agenda', value: 'Abrir Minha Agenda', variant: 'gold', action: 'route', route: '/perfil?aba=agenda' },
          { label: 'Fazer novo agendamento', value: 'Quero agendar um horário' },
        ],
      });
      return;
    }

    // Product search & catalog inside chat
    const askingProducts =
      norm.includes('produto') ||
      norm.includes('shampoo') ||
      norm.includes('mascara') ||
      norm.includes('oleo') ||
      norm.includes('serum') ||
      norm.includes('spray') ||
      norm.includes('kit') ||
      norm.includes('cosmetico') ||
      norm.includes('loja') ||
      norm.includes('buscar') ||
      norm.includes('procurar') ||
      norm.includes('pesquisar') ||
      norm.includes('comprar');
    if (askingProducts && step !== 'contact') {
      const found = searchProductsByText(trimmed);
      if (found.length === 0) {
        appendBot({
          text: `Não encontrei produtos cadastrados para "${trimmed}". Você pode pesquisar por nome, marca ou categoria na aba Produtos abaixo:`,
          options: [
            { label: 'Pesquisar produtos', value: 'Produtos', variant: 'gold', action: 'products-tab' },
            { label: 'Ver todos os produtos', value: 'Mostrar produtos' },
          ],
        });
      } else {
        appendBot({
          text:
            found.length === activeProducts.length
              ? `Confira nossos ${found.length} produtos cadastrados com fotos e preços reais:`
              : `Encontrei ${found.length} produto(s) correspondente(s) no catálogo do salão:`,
          productCards: found.slice(0, 6),
          options: [
            { label: 'Abrir pesquisa de produtos', value: 'Produtos', variant: 'gold', action: 'products-tab' },
            { label: 'Agendar horário', value: 'Quero agendar um horário' },
          ],
        });
      }
      return;
    }

    // Confirmation step direct commands
    if (step === 'confirm') {
      if (norm.includes('confirmar') || norm === 'sim' || norm === 'ok' || norm === 'pode confirmar') {
        handleConfirmBooking();
        return;
      }
      if (norm.includes('trocar horario') || norm.includes('outro horario') || norm.includes('mudar hora')) {
        showTimeOptions({ ...draft, time: undefined });
        return;
      }
      if (norm.includes('trocar profissional') || norm.includes('outro profissional')) {
        if (draft.serviceId) showProOptions(draft.serviceId);
        else showServiceOptions();
        return;
      }
      if (norm.includes('trocar data') || norm.includes('outra data')) {
        if (draft.professionalId) showDateOptions(draft.professionalId);
        else showServiceOptions();
        return;
      }
    }

    // Mid-flow: contact info
    if (step === 'contact') {
      const phoneMatch = trimmed.match(/(\+?\d[\d\s().-]{7,}\d)/);
      const extractedPhone = phoneMatch ? phoneMatch[1].trim() : currentClient?.phone || '';
      const extractedName = trimmed
        .replace(phoneMatch ? phoneMatch[0] : '', '')
        .replace(/[,;|/-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const finalName = extractedName || currentClient?.name || '';

      if (finalName.length < 2) {
        appendBot({
          text: 'Por favor, informe seu nome completo para registrarmos a reserva (ex: "Ana Paula, (11) 98888-7777").',
        });
        return;
      }
      if (!extractedPhone || extractedPhone.replace(/\D/g, '').length < 8) {
        setDraft((prev) => ({ ...prev, clientName: finalName }));
        appendBot({
          text: `Obrigada, ${finalName}! Agora informe seu telefone ou WhatsApp com DDD para contato.`,
        });
        return;
      }
      showSummary({
        ...draft,
        clientName: finalName,
        clientPhone: extractedPhone,
        paymentMethod: draft.paymentMethod || getDefaultPayment(),
      });
      return;
    }

    // Entity extraction
    const detectedService = matchService(trimmed);
    const detectedPro = matchPro(trimmed);
    const detectedDate = parseNaturalDate(trimmed);
    const detectedTime = parseNaturalTime(trimmed);

    if (norm.includes('trocar profissional') && draft.serviceId) {
      showProOptions(draft.serviceId);
      return;
    }
    if (norm.includes('trocar horario') && draft.professionalId && draft.date) {
      showTimeOptions({ ...draft, time: undefined });
      return;
    }

    // List services with photo cards
    if (
      (norm.includes('servico') || norm.includes('preco') || norm.includes('valor') || norm.includes('quanto custa')) &&
      !detectedService &&
      step !== 'service'
    ) {
      appendBot({
        text: activeServices.length
          ? 'Confira nossos serviços ativos com fotos, duração e valores cadastrados:'
          : 'Nenhum serviço ativo cadastrado no momento.',
        serviceCards: activeServices.slice(0, 6),
        options: [
          { label: 'Agendar horário', value: 'Quero agendar um horário', variant: 'gold' },
          { label: 'Ver produtos', value: 'Produtos', action: 'products-tab' },
        ],
      });
      return;
    }

    // List professionals with photo cards
    if (
      (norm.includes('profissional') || norm.includes('profissionais') || norm.includes('equipe') || norm.includes('especialista')) &&
      !detectedPro &&
      step !== 'professional'
    ) {
      appendBot({
        text: activePros.length
          ? 'Conheça nossa equipe de especialistas cadastrados:'
          : 'Nenhum profissional ativo cadastrado no momento.',
        proCards: activePros,
        options: [
          { label: 'Consultar horários livres', value: 'Quais horários estão livres hoje?' },
        ],
      });
      return;
    }

    // Booking flow progression
    const nextDraft: BookingDraft = { ...draft };
    if (detectedService) nextDraft.serviceId = detectedService.id;
    if (detectedPro) nextDraft.professionalId = detectedPro.id;
    if (detectedDate) nextDraft.date = detectedDate;
    if (detectedTime) nextDraft.time = detectedTime;

    if (detectedTime && nextDraft.professionalId && nextDraft.date) {
      if (isSlotBlocked(detectedTime, nextDraft.date, nextDraft.professionalId, appointments, timeBlocks)) {
        nextDraft.time = undefined;
        setDraft(nextDraft);
        appendBot({
          text: `O horário ${detectedTime} já está ocupado ou bloqueado em ${formatDateBR(nextDraft.date)}. Veja os horários livres:`,
        });
        showTimeOptions(nextDraft);
        return;
      }
    }

    // Availability overview
    const askingAvailability =
      norm.includes('horario') || norm.includes('livre') || norm.includes('disponiv') || norm.includes('agenda');
    if (askingAvailability && !nextDraft.serviceId && !nextDraft.professionalId) {
      const dateToCheck = detectedDate || getTodayISO();
      const summaryLines = activePros
        .slice(0, 6)
        .map((p) => {
          const slots = getAvailableSlots(dateToCheck, p.id, appointments, timeBlocks);
          return slots.length > 0
            ? `• ${p.name}: ${slots.slice(0, 4).join(', ')}${slots.length > 4 ? ` (+${slots.length - 4})` : ''}`
            : `• ${p.name}: sem horários livres`;
        })
        .join('\n');
      appendBot({
        text: `Disponibilidade real em ${formatDateBR(dateToCheck)}:\n${summaryLines}\n\nEscolha um serviço abaixo para reservar:`,
        serviceCards: activeServices.slice(0, 4),
      });
      setStep('service');
      return;
    }

    const wantsBooking =
      step !== 'idle' ||
      norm.includes('agendar') ||
      norm.includes('marcar') ||
      norm.includes('reservar') ||
      Boolean(detectedService) ||
      Boolean(detectedPro) ||
      Boolean(detectedDate) ||
      Boolean(detectedTime);

    if (wantsBooking) {
      setDraft(nextDraft);

      if (step === 'date' && !nextDraft.date) {
        appendBot({
          text: 'Não consegui entender essa data. Escolha uma das opções abaixo ou digite no formato DD/MM (ex: 28/12) ou "amanhã".',
        });
        showDateOptions(nextDraft.professionalId || '');
        return;
      }

      if (step === 'time' && !nextDraft.time) {
        appendBot({
          text: 'Escolha um dos horários livres clicando abaixo ou digite no formato HH:MM (ex: 14:30).',
        });
        showTimeOptions(nextDraft);
        return;
      }

      if (!nextDraft.serviceId) {
        showServiceOptions(
          detectedPro
            ? `Perfeito! Vamos agendar com ${detectedPro.name}. Qual serviço você deseja?`
            : 'Perfeito! Vamos agendar seu horário. Qual serviço você deseja?'
        );
        return;
      }
      if (!nextDraft.professionalId) {
        showProOptions(nextDraft.serviceId);
        return;
      }
      if (!nextDraft.date) {
        showDateOptions(nextDraft.professionalId);
        return;
      }
      if (!nextDraft.time) {
        showTimeOptions(nextDraft);
        return;
      }
      advanceAfterTime(nextDraft);
      return;
    }

    if (norm.includes('oi') || norm.includes('ola') || norm.includes('bom dia') || norm.includes('boa tarde') || norm.includes('boa noite')) {
      appendBot({
        text: `Olá! Sou ${RECEPTIONIST_NAME}. Posso mostrar nossos produtos com preços reais, apresentar serviços e profissionais ou agendar um horário na agenda do salão.`,
        options: BASE_QUICK_OPTIONS,
      });
      return;
    }

    appendBot({
      text: 'Posso apresentar nossos produtos com fotos e preços, mostrar serviços e equipe, consultar horários reais ou concluir seu agendamento por aqui. O que você prefere?',
      options: BASE_QUICK_OPTIONS,
    });
  };

  const handleOptionClick = (opt: QuickOption) => {
    if (opt.action === 'products-tab') {
      setActiveTab('produtos');
      return;
    }
    if (opt.action === 'route' && opt.route) {
      setOpen(false);
      navigate(opt.route);
      return;
    }
    if (opt.action === 'confirm') {
      appendUser(opt.label);
      handleConfirmBooking();
      return;
    }
    if (opt.action === 'reset') {
      resetChat();
      return;
    }
    if (opt.action === 'human') {
      appendUser(opt.label);
      handleHumanHandoff();
      return;
    }
    processUserMessage(opt.value);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const text = input;
    setInput('');
    processUserMessage(text);
  };

  const waHref = buildWhatsappHref(
    settings.whatsapp || settings.phone,
    `Olá! Gostaria de falar com a recepção do ${settings.name}.`
  );

  const triggerPositionClass = hasBottomNav
    ? 'bottom-[calc(74px+env(safe-area-inset-bottom,0px))] right-4 lg:bottom-6 lg:right-6'
    : 'bottom-[calc(18px+env(safe-area-inset-bottom,0px))] right-4 lg:bottom-6 lg:right-6';

  const panelPositionClass = hasBottomNav
    ? 'bottom-[calc(72px+env(safe-area-inset-bottom,0px))] right-2.5 sm:right-4 lg:bottom-6 lg:right-6'
    : 'bottom-[calc(16px+env(safe-area-inset-bottom,0px))] right-2.5 sm:right-4 lg:bottom-6 lg:right-6';

  const renderSummaryCard = (d: BookingDraft) => {
    const srv = activeServices.find((s) => s.id === d.serviceId);
    const pro = activePros.find((p) => p.id === d.professionalId);
    if (!srv || !pro || !d.date || !d.time) return null;
    return (
      <div className="mt-2.5 p-3 rounded-xl bg-[#080A0C]/95 border border-[#C9A449]/40 space-y-1.5 text-[11px]">
        <p className="font-semibold text-[#E2C675] flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5" /> Resumo da reserva
        </p>
        <div className="flex justify-between gap-2">
          <span className="text-[#8E939C]">Serviço</span>
          <span className="text-[#FAF8F5] text-right font-medium">{srv.name}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#8E939C]">Profissional</span>
          <span className="text-[#FAF8F5] text-right">{pro.name}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#8E939C]">Data</span>
          <span className="text-[#FAF8F5] font-mono">{formatDateBR(d.date)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#8E939C]">Horário</span>
          <span className="text-[#E2C675] font-mono font-semibold">{d.time} ({srv.durationMin} min)</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#8E939C]">Cliente</span>
          <span className="text-[#FAF8F5] text-right">{d.clientName}</span>
        </div>
        {d.clientPhone && (
          <div className="flex justify-between gap-2">
            <span className="text-[#8E939C]">Contato</span>
            <span className="text-[#FAF8F5] text-right">{d.clientPhone}</span>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <span className="text-[#8E939C]">Pagamento</span>
          <span className="text-[#FAF8F5] text-right">{d.paymentMethod || getDefaultPayment()}</span>
        </div>
        <div className="flex justify-between gap-2 pt-1.5 border-t border-[#FAF8F5]/10">
          <span className="text-[#8E939C]">Valor</span>
          <span className="text-[#E2C675] font-mono font-bold">
            {formatBRL(getServiceEffectivePrice(srv))}
          </span>
        </div>
      </div>
    );
  };

  const renderHumanCard = () => (
    <div className="mt-2.5 p-3 rounded-xl bg-[#080A0C]/95 border border-[#C9A449]/40 space-y-2 text-[11px]">
      <p className="font-semibold text-[#E2C675] flex items-center gap-1.5">
        <Headphones className="w-3.5 h-3.5" /> Atendimento humano — {settings.name}
      </p>
      <p className="text-[#C8CBD1] flex items-start gap-1.5">
        <MapPin className="w-3.5 h-3.5 text-[#C9A449] shrink-0 mt-0.5" />
        <span>
          {[settings.address, settings.neighborhood, settings.cityState].filter(Boolean).join(' — ')}
        </span>
      </p>
      <p className="text-[#C8CBD1] flex items-start gap-1.5">
        <Clock className="w-3.5 h-3.5 text-[#C9A449] shrink-0 mt-0.5" />
        <span>
          {[
            settings.hoursWeek && `Seg–Sex: ${settings.hoursWeek}`,
            settings.hoursSaturday && `Sáb: ${settings.hoursSaturday}`,
            settings.hoursSunday && `Dom: ${settings.hoursSunday}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </p>
      <div className="flex flex-wrap gap-2 pt-1">
        {waHref && (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg gold-btn-3d text-[11px] font-semibold"
          >
            <ExternalLink className="w-3 h-3" /> WhatsApp
          </a>
        )}
        <a
          href={`tel:${settings.phone.replace(/[^\d+]/g, '')}`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#C9A449]/35 bg-[#13161C] text-[#FAF8F5] hover:border-[#C9A449]"
        >
          <Phone className="w-3 h-3 text-[#C9A449]" /> {settings.phone}
        </a>
        {settings.email && (
          <a
            href={`mailto:${settings.email}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#FAF8F5]/15 bg-[#13161C] text-[#C8CBD1] hover:border-[#C9A449]/50"
          >
            <Mail className="w-3 h-3 text-[#C9A449]" /> E-mail
          </a>
        )}
      </div>
    </div>
  );

  const renderProductCard = (prd: ProductItem, compact = false) => (
    <div
      key={prd.id}
      className="rounded-xl overflow-hidden bg-[#0A0C10] border border-[#C9A449]/25 flex gap-2.5 p-2 items-center min-w-0 hover:border-[#C9A449]/60 transition-colors"
    >
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          navigate(`/produtos/${prd.id}`);
        }}
        className={`relative ${compact ? 'w-14 h-14' : 'w-16 h-16'} rounded-lg overflow-hidden shrink-0 bg-[#141414] cursor-pointer`}
      >
        <ProductArtwork product={prd} />
      </button>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[10px] text-[#C9A449] truncate">
          {prd.category} · {prd.stock > 0 ? `${prd.stock} em estoque` : 'Indisponível'}
        </p>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            navigate(`/produtos/${prd.id}`);
          }}
          className="text-left text-xs font-serif font-semibold text-[#FAF8F5] hover:text-[#E2C675] line-clamp-1 cursor-pointer block w-full"
        >
          {prd.name}
        </button>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-xs font-mono font-bold text-[#E2C675] tabular-nums">
            {formatBRL(prd.salePrice)}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={prd.stock <= 0}
              onClick={() => addToCart(prd.id)}
              className="px-2 py-1 rounded-lg gold-btn-3d text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <ShoppingBag className="w-3 h-3" /> Comprar
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Abrir conversa com ${RECEPTIONIST_NAME}, recepcionista virtual`}
          className={`fixed ${triggerPositionClass} z-40 group rounded-full p-1 pr-3.5 sm:pr-4 bg-gradient-to-r from-[#14171E] via-[#0B0D11] to-[#14171E] border border-[#C9A449]/70 shadow-[0_14px_34px_-8px_rgba(201,164,73,0.58)] flex items-center gap-2.5 cursor-pointer transition-transform hover:scale-[1.03] active:scale-[0.98]`}
        >
          <span className="relative w-11 h-11 rounded-full overflow-hidden border-2 border-[#C9A449] shrink-0 bg-[#14171E]">
            <img
              src={sofiaAvatar}
              alt={RECEPTIONIST_NAME}
              className="w-full h-full object-cover object-top"
            />
            <span className="sr-only">Foto de {RECEPTIONIST_NAME}</span>
          </span>
          <div className="text-left leading-tight">
            <p className="text-xs font-serif font-semibold text-[#FAF8F5] group-hover:text-[#E2C675] transition-colors whitespace-nowrap">
              {RECEPTIONIST_NAME}
            </p>
            <p className="text-[10px] text-[#C9A449] whitespace-nowrap">Recepcionista</p>
          </div>
          {hasUnreadHint && (
            <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#080A0C]" />
          )}
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={`${RECEPTIONIST_NAME} — ${RECEPTIONIST_ROLE}`}
          className={`fixed ${panelPositionClass} z-50 w-[calc(100vw-20px)] sm:w-[404px] h-[min(640px,80dvh)] bg-[#080A0C] rounded-3xl flex flex-col overflow-hidden shadow-[0_28px_68px_-14px_rgba(0,0,0,0.95)] border border-[#C9A449]/50`}
        >
          {/* Premium Header with Real Receptionist Portrait */}
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#161920] via-[#0D1015] to-[#161920] border-b border-[#C9A449]/25 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-[#C9A449] shrink-0 bg-[#14171E]">
                <img
                  src={sofiaAvatar}
                  alt={RECEPTIONIST_NAME}
                  className="w-full h-full object-cover object-top"
                />
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-[#080A0C]"
                />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-serif font-semibold text-[#FAF8F5] truncate leading-tight">
                  {RECEPTIONIST_NAME}
                </p>
                <p className="text-[10px] text-[#C9A449] truncate">
                  {RECEPTIONIST_ROLE} · {settings.name}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={resetChat}
                aria-label="Reiniciar conversa"
                title="Recomeçar"
                className="w-8 h-8 rounded-lg border border-[#FAF8F5]/12 text-[#A7ABB2] hover:text-[#FAF8F5] hover:border-[#C9A449]/50 flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar janela do chat"
                title="Fechar chat"
                className="w-8 h-8 rounded-lg border border-[#FAF8F5]/12 text-[#A7ABB2] hover:text-[#FAF8F5] hover:border-[#C9A449]/50 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mode Tabs: Conversa | Produtos */}
          <div className="grid grid-cols-2 bg-[#0B0E12] border-b border-[#FAF8F5]/8 px-2 py-1.5 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('conversa')}
              className={`min-h-[34px] rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'conversa'
                  ? 'gold-btn-3d'
                  : 'text-[#A7ABB2] hover:text-[#FAF8F5] hover:bg-[#FAF8F5]/5'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" /> Atendimento
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('produtos')}
              className={`min-h-[34px] rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'produtos'
                  ? 'gold-btn-3d'
                  : 'text-[#A7ABB2] hover:text-[#FAF8F5] hover:bg-[#FAF8F5]/5'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" /> Produtos ({activeProducts.length})
            </button>
          </div>

          {activeTab === 'produtos' ? (
            /* Live Product Search & Showcase View */
            <div className="flex-1 min-h-0 flex flex-col bg-[#080A0C]">
              <div className="p-3 border-b border-[#FAF8F5]/8 bg-[#0C0F14] shrink-0 space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#C9A449] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    placeholder="Pesquisar produto, marca ou categoria..."
                    aria-label="Pesquisar produtos"
                    className="w-full rounded-xl bg-[#080A0C] border border-[#C9A449]/30 pl-9 pr-8 py-2 text-xs text-[#FAF8F5] placeholder:text-[#6E737D] focus:outline-none focus:border-[#C9A449] min-h-[38px]"
                  />
                  {productQuery && (
                    <button
                      type="button"
                      onClick={() => setProductQuery('')}
                      aria-label="Limpar pesquisa"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E939C] hover:text-[#FAF8F5] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between text-[10px] text-[#8E939C] px-0.5">
                  <span>{filteredProducts.length} produto(s) encontrado(s)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate('/produtos');
                    }}
                    className="text-[#E2C675] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    Abrir loja completa <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
                {filteredProducts.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <p className="text-xs font-serif text-[#FAF8F5]">Nenhum produto encontrado</p>
                    <p className="text-[11px] text-[#8E939C]">
                      Tente buscar por shampoo, máscara, óleo, sérum ou kit.
                    </p>
                  </div>
                ) : (
                  filteredProducts.map((prd) => renderProductCard(prd))
                )}
              </div>
            </div>
          ) : (
            /* Conversational Receptionist View */
            <>
              <div
                ref={scrollRef}
                className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3 bg-[#080A0C]"
              >
                {/* Visual Welcome Banner */}
                <div className="relative rounded-2xl overflow-hidden border border-[#C9A449]/35 h-28 shrink-0">
                  <img
                    src={receptionBanner}
                    alt={`Recepção ${settings.name}`}
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#080A0C]/95 via-[#080A0C]/55 to-[#080A0C]/20" />
                  <div className="relative z-10 h-full p-3 flex flex-col justify-end">
                    <p className="text-[10px] tracking-[0.18em] uppercase text-[#E2C675] font-medium">
                      Bem-vindo(a) ao {settings.name}
                    </p>
                    <p className="text-sm font-serif font-semibold text-[#FAF8F5] leading-snug">
                      Atendimento exclusivo, produtos e agenda ao vivo
                    </p>
                  </div>
                </div>

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line break-words ${
                        msg.sender === 'user'
                          ? 'bg-[#C9A449]/20 border border-[#C9A449]/45 text-[#FAF8F5] rounded-br-sm'
                          : 'bg-[#12151C] border border-[#FAF8F5]/10 text-[#ECEEEF] rounded-bl-sm'
                      }`}
                    >
                      {msg.confirmedAppointmentId && (
                        <div className="mb-1.5 flex items-center gap-1.5 text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Protocolo {msg.confirmedAppointmentId}</span>
                        </div>
                      )}
                      <p>{msg.text}</p>
                      {msg.summaryDraft && renderSummaryCard(msg.summaryDraft)}
                      {msg.showHumanCard && renderHumanCard()}
                    </div>

                    {/* Inline Product Photo Cards */}
                    {msg.productCards && msg.productCards.length > 0 && (
                      <div className="mt-2 w-full space-y-2">
                        {msg.productCards.map((prd) => renderProductCard(prd, true))}
                      </div>
                    )}

                    {/* Inline Service Photo Cards */}
                    {msg.serviceCards && msg.serviceCards.length > 0 && (
                      <div className="mt-2 w-full grid grid-cols-1 gap-2">
                        {msg.serviceCards.map((srv) => (
                          <div
                            key={srv.id}
                            className="rounded-xl overflow-hidden bg-[#0D1015] border border-[#C9A449]/25 p-2 flex items-center gap-2.5 hover:border-[#C9A449]/65 transition-colors"
                          >
                            <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-[#141414]">
                              <ServiceArtwork service={srv} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-serif font-semibold text-[#FAF8F5] truncate">
                                {srv.name}
                              </p>
                              <p className="text-[10px] text-[#A7ABB2]">
                                {srv.durationMin} min ·{' '}
                                <span className="font-mono font-semibold text-[#E2C675]">
                                  {formatBRL(getServiceEffectivePrice(srv))}
                                </span>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => startBookingWithService(srv)}
                              className="px-2.5 py-1.5 rounded-lg gold-btn-3d text-[10px] font-semibold shrink-0 cursor-pointer"
                            >
                              Agendar
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Inline Professional Photo Cards */}
                    {msg.proCards && msg.proCards.length > 0 && (
                      <div className="mt-2 w-full grid grid-cols-1 gap-2">
                        {msg.proCards.map((pro) => (
                          <div
                            key={pro.id}
                            className="rounded-xl bg-[#0D1015] border border-[#C9A449]/25 p-2 flex items-center gap-2.5 hover:border-[#C9A449]/65 transition-colors"
                          >
                            <PortraitAvatar name={pro.name} imageUrl={pro.imageUrl} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-serif font-semibold text-[#FAF8F5] truncate">
                                {pro.name}
                              </p>
                              <p className="text-[10px] text-[#C9A449] flex items-center gap-1.5 truncate">
                                <span className="truncate">{pro.roleTitle}</span>
                                <span className="inline-flex items-center gap-0.5 text-[#E2C675] shrink-0">
                                  <Star className="w-2.5 h-2.5 fill-[#C9A449] text-[#C9A449]" />
                                  {pro.rating.toFixed(1)}
                                </span>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => startBookingWithPro(pro)}
                              className="px-2.5 py-1.5 rounded-lg gold-btn-3d text-[10px] font-semibold shrink-0 cursor-pointer inline-flex items-center gap-1"
                            >
                              <Users className="w-3 h-3" /> Escolher
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.options && msg.options.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 max-w-[98%]">
                        {msg.options.map((opt, idx) => (
                          <button
                            key={`${msg.id}-opt-${idx}`}
                            type="button"
                            onClick={() => handleOptionClick(opt)}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-medium transition-colors cursor-pointer text-left ${
                              opt.variant === 'gold'
                                ? 'gold-btn-3d font-semibold'
                                : opt.variant === 'ghost'
                                ? 'border border-[#FAF8F5]/15 text-[#A7ABB2] hover:text-[#FAF8F5] bg-transparent'
                                : 'bg-[#14171E] border border-[#C9A449]/30 text-[#FAF8F5] hover:border-[#C9A449] hover:bg-[#1C2029]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Active Booking Context Strip */}
              {draft.serviceId && step !== 'done' && (
                <div className="px-3.5 py-1.5 bg-[#0F1217] border-t border-[#FAF8F5]/8 flex items-center gap-2 text-[10px] text-[#A7ABB2] overflow-x-auto shrink-0">
                  <User className="w-3 h-3 text-[#C9A449] shrink-0" />
                  <span className="truncate">
                    {activeServices.find((s) => s.id === draft.serviceId)?.name}
                    {draft.professionalId
                      ? ` · ${activePros.find((p) => p.id === draft.professionalId)?.name}`
                      : ''}
                    {draft.date ? ` · ${formatDateBR(draft.date).slice(0, 5)}` : ''}
                    {draft.time ? ` ${draft.time}` : ''}
                  </span>
                </div>
              )}

              {/* Message Input */}
              <form
                onSubmit={handleSubmit}
                className="p-2.5 bg-[#0E1116] border-t border-[#C9A449]/22 flex items-center gap-2 shrink-0"
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Pergunte sobre produtos, serviços ou horários..."
                  className="flex-1 min-w-0 rounded-xl bg-[#080A0C] border border-[#FAF8F5]/14 px-3 py-2 text-xs text-[#FAF8F5] placeholder:text-[#6E737D] focus:outline-none focus:border-[#C9A449] min-h-[40px]"
                />
                <button
                  type="submit"
                  disabled={!input.trim()}
                  aria-label="Enviar mensagem"
                  className="w-10 h-10 rounded-xl gold-btn-3d flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
};
