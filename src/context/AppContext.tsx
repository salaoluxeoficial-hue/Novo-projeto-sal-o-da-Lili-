import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  initialAdminUsers,
  initialAppointments,
  initialBanners,
  initialClients,
  initialCoupons,
  initialDayOffRequests,
  initialGallery,
  initialNotifications,
  initialOrders,
  initialPaymentMethods,
  initialProducts,
  initialProfessionals,
  initialServices,
  initialSettings,
  initialSocialNetworks,
  initialStockMovements,
  initialTimeBlocks,
  initialTransactions,
  getTodayISO,
} from '../data/seedData';
import {
  AdminUser,
  Appointment,
  BannerItem,
  CartItem,
  ClientItem,
  ClientOrder,
  DayOffRequest,
  FinancialTransaction,
  GalleryItem,
  NotificationItem,
  PaymentMethod,
  PaymentMethodConfig,
  ProductItem,
  Professional,
  PromotionCoupon,
  SalonSettings,
  ServiceItem,
  SocialNetworkItem,
  StockMovement,
  TimeBlock,
  ToastMessage,
} from '../types';
import { isSlotBlocked } from '../utils/scheduling';

const STORAGE_KEY = 'beleza_estilo_fase1_v2';

interface PersistedState {
  services: ServiceItem[];
  professionals: Professional[];
  clients: ClientItem[];
  appointments: Appointment[];
  products: ProductItem[];
  stockMovements: StockMovement[];
  orders: ClientOrder[];
  coupons: PromotionCoupon[];
  banners: BannerItem[];
  gallery: GalleryItem[];
  transactions: FinancialTransaction[];
  paymentMethods: PaymentMethodConfig[];
  dayOffRequests: DayOffRequest[];
  timeBlocks: TimeBlock[];
  notifications: NotificationItem[];
  adminUsers: AdminUser[];
  settings: SalonSettings;
  socialNetworks: SocialNetworkItem[];
  favoriteServiceIds: string[];
  favoriteProductIds: string[];
  favoriteProIds: string[];
}

const defaultPersisted: PersistedState = {
  services: initialServices,
  professionals: initialProfessionals,
  clients: initialClients,
  appointments: initialAppointments,
  products: initialProducts,
  stockMovements: initialStockMovements,
  orders: initialOrders,
  coupons: initialCoupons,
  banners: initialBanners,
  gallery: initialGallery,
  transactions: initialTransactions,
  paymentMethods: initialPaymentMethods,
  dayOffRequests: initialDayOffRequests,
  timeBlocks: initialTimeBlocks,
  notifications: initialNotifications,
  adminUsers: initialAdminUsers,
  settings: initialSettings,
  socialNetworks: initialSocialNetworks,
  favoriteServiceIds: ['srv-1', 'srv-4'],
  favoriteProductIds: ['prd-1'],
  favoriteProIds: ['pro-1'],
};

function backfillImages(saved: Partial<PersistedState>): PersistedState {
  const services = (saved.services || defaultPersisted.services).map((s) => {
    const seed = initialServices.find((x) => x.id === s.id);
    return !s.imageUrl && seed?.imageUrl ? { ...s, imageUrl: seed.imageUrl } : s;
  });
  const products = (saved.products || defaultPersisted.products).map((p) => {
    const seed = initialProducts.find((x) => x.id === p.id);
    return !p.imageUrl && seed?.imageUrl ? { ...p, imageUrl: seed.imageUrl } : p;
  });
  const professionals = (saved.professionals || defaultPersisted.professionals).map((p) => {
    const seed = initialProfessionals.find((x) => x.id === p.id);
    return !p.imageUrl && seed?.imageUrl ? { ...p, imageUrl: seed.imageUrl } : p;
  });
  const banners = (saved.banners || defaultPersisted.banners).map((b) => {
    const seed = initialBanners.find((x) => x.id === b.id);
    return !b.imageUrl && seed?.imageUrl ? { ...b, imageUrl: seed.imageUrl } : b;
  });
  const gallery = (saved.gallery || defaultPersisted.gallery).map((g) => {
    const seed = initialGallery.find((x) => x.id === g.id);
    return !g.dataUrl && !g.imageUrl && seed?.imageUrl ? { ...g, imageUrl: seed.imageUrl } : g;
  });
  const paymentMethods: PaymentMethodConfig[] = (saved.paymentMethods || defaultPersisted.paymentMethods).map((pm, idx) => ({
    ...pm,
    id: pm.id || `pm-legacy-${idx}-${pm.method.toLowerCase().replace(/\s+/g, '-')}`,
    usage: pm.usage || 'ambos',
    description: pm.description || '',
  }));
  const socialNetworks = Array.isArray(saved.socialNetworks)
    ? saved.socialNetworks
    : defaultPersisted.socialNetworks;
  const favoriteServiceIds = Array.isArray(saved.favoriteServiceIds)
    ? saved.favoriteServiceIds
    : defaultPersisted.favoriteServiceIds;
  const favoriteProductIds = Array.isArray(saved.favoriteProductIds)
    ? saved.favoriteProductIds
    : defaultPersisted.favoriteProductIds;
  const favoriteProIds = Array.isArray(saved.favoriteProIds)
    ? saved.favoriteProIds
    : defaultPersisted.favoriteProIds;
  return {
    ...defaultPersisted,
    ...saved,
    services,
    products,
    professionals,
    banners,
    gallery,
    paymentMethods,
    socialNetworks,
    favoriteServiceIds,
    favoriteProductIds,
    favoriteProIds,
  };
}

function isLegacySeedEmail(email?: string): boolean {
  const clean = (email || '').trim().toLowerCase();
  return clean.endsWith('@belezaestilo.com.br') || clean.endsWith('@email.com');
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('beleza_estilo_fase1_v1');
    if (!raw) return defaultPersisted;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const normalized = backfillImages(parsed);
    return {
      ...normalized,
      clients: (normalized.clients || []).filter((c) => !isLegacySeedEmail(c.email)),
      adminUsers: (normalized.adminUsers || []).filter((u) => !isLegacySeedEmail(u.email)),
    };
  } catch {
    return defaultPersisted;
  }
}

export interface AuthenticatedSessionUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  roleTitle?: string;
  adminRole?: AdminUser['role'];
}

interface AppContextValue extends PersistedState {
  // Auth state per independent area
  currentClientId: string | null;
  currentProId: string | null;
  currentAdminId: string | null;
  loginClient: (emailOrId?: string) => void;
  loginClientSession: (user: AuthenticatedSessionUser) => void;
  registerClient: (data: { name: string; email: string; phone: string }) => void;
  logoutClient: () => void;
  loginPro: (proId: string) => void;
  loginProSession: (user: AuthenticatedSessionUser) => void;
  logoutPro: () => void;
  loginAdmin: (adminId: string) => void;
  loginAdminSession: (user: AuthenticatedSessionUser) => void;
  logoutAdmin: () => void;

  // Cart
  cart: CartItem[];
  addToCart: (productId: string, qty?: number) => void;
  updateCartQty: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  checkoutCart: (paymentMethod: PaymentMethod, couponCode?: string) => ClientOrder | null;

  // Appointments
  createAppointment: (apt: Omit<Appointment, 'id'>) => Appointment | null;
  updateAppointment: (id: string, patch: Partial<Appointment>) => void;
  deleteAppointment: (id: string) => void;
  requestReschedule: (id: string, requestedDate: string, requestedTime: string, reason?: string) => boolean;
  respondReschedule: (id: string, decision: 'Aprovada' | 'Recusada') => boolean;

  // Clients
  createClient: (client: Omit<ClientItem, 'id' | 'totalSpent' | 'visits' | 'since'>) => void;
  updateClient: (id: string, patch: Partial<ClientItem>) => void;
  deleteClient: (id: string) => void;

  // Professionals
  createProfessional: (pro: Omit<Professional, 'id' | 'completedCount' | 'rating'>) => void;
  updateProfessional: (id: string, patch: Partial<Professional>) => void;
  deleteProfessional: (id: string) => void;

  // Services
  createService: (srv: Omit<ServiceItem, 'id'>) => void;
  updateService: (id: string, patch: Partial<ServiceItem>) => void;
  deleteService: (id: string) => void;

  // Products & Stock
  createProduct: (prd: Omit<ProductItem, 'id'>) => void;
  updateProduct: (id: string, patch: Partial<ProductItem>) => void;
  deleteProduct: (id: string) => void;
  adjustStock: (productId: string, type: 'Entrada' | 'Saída' | 'Ajuste', qty: number, reason: string) => void;

  // Banners & Gallery
  createBanner: (bnr: Omit<BannerItem, 'id'>) => void;
  updateBanner: (id: string, patch: Partial<BannerItem>) => void;
  deleteBanner: (id: string) => void;
  reorderBanner: (id: string, direction: 'up' | 'down') => void;
  addGalleryItems: (items: Omit<GalleryItem, 'id' | 'createdAt'>[]) => void;
  updateGalleryItem: (id: string, patch: Partial<GalleryItem>) => void;
  deleteGalleryItem: (id: string) => void;

  // Coupons
  createCoupon: (c: Omit<PromotionCoupon, 'id'>) => void;
  updateCoupon: (id: string, patch: Partial<PromotionCoupon>) => void;
  deleteCoupon: (id: string) => void;

  // Finance & Payments
  createTransaction: (tx: Omit<FinancialTransaction, 'id'>) => void;
  updateTransaction: (id: string, patch: Partial<FinancialTransaction>) => void;
  deleteTransaction: (id: string) => void;
  createPaymentMethod: (pm: Omit<PaymentMethodConfig, 'id'>) => void;
  updatePaymentMethod: (idOrMethod: string, patch: Partial<PaymentMethodConfig>) => void;
  deletePaymentMethod: (id: string) => void;

  // Social Networks
  createSocialNetwork: (item: Omit<SocialNetworkItem, 'id'>) => void;
  updateSocialNetwork: (id: string, patch: Partial<SocialNetworkItem>) => void;
  deleteSocialNetwork: (id: string) => void;
  reorderSocialNetwork: (id: string, direction: 'up' | 'down') => void;

  // Day offs & Time blocks
  createDayOffRequest: (req: Omit<DayOffRequest, 'id' | 'status' | 'createdAt'>) => void;
  updateDayOffStatus: (id: string, status: DayOffRequest['status']) => void;
  createTimeBlock: (blk: Omit<TimeBlock, 'id'>) => void;
  deleteTimeBlock: (id: string) => void;

  // Notifications
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (audience: 'client' | 'pro' | 'admin') => void;

  // Admin Users & Settings
  createAdminUser: (u: Omit<AdminUser, 'id' | 'lastAccess'>) => void;
  updateAdminUser: (id: string, patch: Partial<AdminUser>) => void;
  deleteAdminUser: (id: string) => void;
  updateSettings: (patch: Partial<SalonSettings>) => void;
  resetDemoData: () => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (title: string, description?: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;

  // Favorites
  toggleFavoriteService: (id: string) => void;
  toggleFavoriteProduct: (id: string) => void;
  toggleFavoritePro: (id: string) => void;

  // Computed helpers
  currentClient: ClientItem | undefined;
  currentPro: Professional | undefined;
  currentAdmin: AdminUser | undefined;
  cartCount: number;
}

const AppContext = createContext<AppContextValue | null>(null);

const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [currentClientId, setCurrentClientId] = useState<string | null>(null);
  const [currentProId, setCurrentProId] = useState<string | null>(null);
  const [currentAdminId, setCurrentAdminId] = useState<string | null>(null);
  const [authClient, setAuthClient] = useState<ClientItem | null>(null);
  const [authPro, setAuthPro] = useState<Professional | null>(null);
  const [authAdmin, setAuthAdmin] = useState<AdminUser | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota exceeded if user uploads very large images
    }
  }, [state]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'gold') => {
      const id = uid('tst');
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Auth handlers (strictly authenticated / no auto-visitor or demo fallbacks)
  const loginClientSession = useCallback((user: AuthenticatedSessionUser) => {
    const existing = state.clients.find(
      (c) => c.id === user.id || (user.email && c.email.toLowerCase() === user.email.toLowerCase())
    );
    const resolved: ClientItem = existing || {
      id: user.id,
      name: user.name || 'Cliente',
      email: user.email,
      phone: user.phone || '',
      birthDate: '',
      since: String(new Date().getFullYear()),
      loyaltyPoints: 0,
      preferences: '',
      notes: '',
      totalSpent: 0,
      visits: 0,
    };
    setAuthClient(resolved);
    setCurrentClientId(resolved.id);
    setAuthPro(null);
    setCurrentProId(null);
    setAuthAdmin(null);
    setCurrentAdminId(null);
  }, [state.clients]);

  const loginClient = useCallback(
    (emailOrId?: string) => {
      if (!emailOrId) return;
      const clean = emailOrId.trim().toLowerCase();
      const found = state.clients.find(
        (c) => c.id === emailOrId || (c.email && c.email.toLowerCase() === clean)
      );
      if (!found) return;
      setAuthClient(found);
      setCurrentClientId(found.id);
      setAuthPro(null);
      setCurrentProId(null);
      setAuthAdmin(null);
      setCurrentAdminId(null);
      pushToast('Bem-vinda de volta', `Sessão iniciada como ${found.name}.`, 'success');
    },
    [state.clients, pushToast]
  );

  const registerClient = useCallback(
    (data: { name: string; email: string; phone: string }) => {
      const newClient: ClientItem = {
        id: uid('cli'),
        name: data.name,
        email: data.email,
        phone: data.phone,
        birthDate: '',
        since: String(new Date().getFullYear()),
        loyaltyPoints: 50,
        preferences: '',
        notes: 'Cadastro realizado via aplicativo.',
        totalSpent: 0,
        visits: 0,
      };
      setState((prev) => ({ ...prev, clients: [newClient, ...prev.clients] }));
      setAuthClient(newClient);
      setCurrentClientId(newClient.id);
      setAuthPro(null);
      setCurrentProId(null);
      setAuthAdmin(null);
      setCurrentAdminId(null);
      pushToast('Conta criada com sucesso', 'Você ganhou 50 pontos de boas-vindas!', 'success');
    },
    [pushToast]
  );

  const logoutClient = useCallback(() => {
    setAuthClient(null);
    setCurrentClientId(null);
    pushToast('Sessão encerrada', 'Você saiu da Área do Cliente.', 'gold');
  }, [pushToast]);

  const loginProSession = useCallback(
    (user: AuthenticatedSessionUser) => {
      const existing = state.professionals.find(
        (p) =>
          p.id === user.id ||
          (user.email && p.email && p.email.toLowerCase() === user.email.toLowerCase())
      );
      const resolved: Professional = existing || {
        id: user.id,
        name: user.name || 'Profissional',
        email: user.email,
        roleTitle: user.roleTitle || 'Profissional',
        bio: '',
        specialties: [],
        serviceIds: [],
        workDays: ['Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
        workHours: '09:00 – 19:00',
        commissionRate: 0,
        monthlyGoal: 0,
        rating: 5,
        completedCount: 0,
        phone: user.phone || '',
        active: true,
      };
      setAuthPro(resolved);
      setCurrentProId(resolved.id);
      setAuthClient(null);
      setCurrentClientId(null);
      setAuthAdmin(null);
      setCurrentAdminId(null);
    },
    [state.professionals]
  );

  const loginPro = useCallback(
    (proId: string) => {
      const pro = state.professionals.find((p) => p.id === proId);
      if (!pro) return;
      setAuthPro(pro);
      setCurrentProId(pro.id);
      setAuthClient(null);
      setCurrentClientId(null);
      setAuthAdmin(null);
      setCurrentAdminId(null);
      pushToast('Portal do Profissional', `Olá, ${pro.name}.`, 'success');
    },
    [state.professionals, pushToast]
  );

  const logoutPro = useCallback(() => {
    setAuthPro(null);
    setCurrentProId(null);
    pushToast('Sessão profissional encerrada', undefined, 'gold');
  }, [pushToast]);

  const loginAdminSession = useCallback(
    (user: AuthenticatedSessionUser) => {
      const resolved: AdminUser = {
        id: user.id,
        name: user.name || 'Administrador',
        email: user.email,
        role: user.adminRole || 'Proprietário',
        active: true,
        lastAccess: 'Agora',
      };
      setAuthAdmin(resolved);
      setCurrentAdminId(resolved.id);
      setAuthClient(null);
      setCurrentClientId(null);
      setAuthPro(null);
      setCurrentProId(null);
    },
    []
  );

  const loginAdmin = useCallback(
    (adminId: string) => {
      const adm = state.adminUsers.find((u) => u.id === adminId);
      if (!adm) return;
      setAuthAdmin(adm);
      setCurrentAdminId(adm.id);
      setAuthClient(null);
      setCurrentClientId(null);
      setAuthPro(null);
      setCurrentProId(null);
      pushToast('Painel Administrativo', `Acesso concedido para ${adm.name}.`, 'success');
    },
    [state.adminUsers, pushToast]
  );

  const logoutAdmin = useCallback(() => {
    setAuthAdmin(null);
    setCurrentAdminId(null);
    pushToast('Sessão administrativa encerrada', undefined, 'gold');
  }, [pushToast]);

  // Cart
  const addToCart = useCallback(
    (productId: string, qty = 1) => {
      const product = state.products.find((p) => p.id === productId);
      if (!product) return;
      setCart((prev) => {
        const existing = prev.find((i) => i.productId === productId);
        if (existing) {
          return prev.map((i) =>
            i.productId === productId ? { ...i, quantity: Math.min(product.stock, i.quantity + qty) } : i
          );
        }
        return [...prev, { productId, quantity: Math.min(product.stock, qty) }];
      });
      pushToast('Adicionado ao carrinho', product.name, 'gold');
    },
    [state.products, pushToast]
  );

  const updateCartQty = useCallback((productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setCart((prev) => prev.map((i) => (i.productId === productId ? { ...i, quantity: qty } : i)));
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const checkoutCart = useCallback(
    (paymentMethod: PaymentMethod, couponCode?: string): ClientOrder | null => {
      if (cart.length === 0) return null;
      const items = cart
        .map((c) => {
          const p = state.products.find((pr) => pr.id === c.productId);
          return p ? { productId: p.id, name: p.name, quantity: c.quantity, price: p.salePrice } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const subtotal = items.reduce((acc, it) => acc + it.price * it.quantity, 0);
      let discount = 0;
      const coupon = state.coupons.find(
        (cp) => cp.active && cp.code.toUpperCase() === (couponCode || '').trim().toUpperCase()
      );
      if (coupon && subtotal >= coupon.minPurchase) {
        discount = coupon.discountType === 'percent' ? (subtotal * coupon.value) / 100 : coupon.value;
      }
      const total = Math.max(0, subtotal - discount);
      const order: ClientOrder = {
        id: `PED-${Math.floor(1050 + Math.random() * 8900)}`,
        clientId: currentClientId || 'cli-guest',
        date: getTodayISO(),
        items,
        subtotal,
        discount,
        total,
        paymentMethod,
        status: 'Confirmado',
        couponCode: coupon?.code,
      };

      setState((prev) => ({
        ...prev,
        orders: [order, ...prev.orders],
        products: prev.products.map((p) => {
          const bought = cart.find((c) => c.productId === p.id);
          return bought ? { ...p, stock: Math.max(0, p.stock - bought.quantity) } : p;
        }),
        transactions: [
          {
            id: uid('fin'),
            type: 'Entrada',
            category: 'Produtos',
            description: `Pedido loja ${order.id}`,
            amount: total,
            date: getTodayISO(),
            paymentMethod,
            status: paymentMethod === 'Pagamento online' ? 'Pendente' : 'Confirmado',
            accountType: 'Liquidado',
          },
          ...prev.transactions,
        ],
      }));
      setCart([]);
      pushToast('Pedido demonstrativo concluído', `Código ${order.id} registrado.`, 'success');
      return order;
    },
    [cart, currentClientId, state.coupons, state.products, pushToast]
  );

  // Appointments — single source of truth with conflict validation
  const createAppointment = useCallback(
    (apt: Omit<Appointment, 'id'>): Appointment | null => {
      if (isSlotBlocked(apt.time, apt.date, apt.professionalId, state.appointments, state.timeBlocks)) {
        pushToast(
          'Horário indisponível',
          `O horário ${apt.time} em ${apt.date} já está reservado ou bloqueado para este profissional.`,
          'warning'
        );
        return null;
      }
      const created: Appointment = { ...apt, id: uid('apt') };
      setState((prev) => ({
        ...prev,
        appointments: [created, ...prev.appointments],
        notifications: [
          {
            id: uid('not'),
            audience: 'pro',
            professionalId: created.professionalId,
            title: 'Novo agendamento',
            message: `${created.clientName} agendou ${created.serviceName} para ${created.date} às ${created.time}.`,
            date: 'Agora',
            read: false,
          },
          {
            id: uid('not'),
            audience: 'client',
            title: 'Agendamento registrado',
            message: `${created.serviceName} com ${created.professionalName} em ${created.date} às ${created.time}.`,
            date: 'Agora',
            read: false,
          },
          ...prev.notifications,
        ],
      }));
      pushToast('Agendamento confirmado', `${created.serviceName} às ${created.time}`, 'success');
      return created;
    },
    [state.appointments, state.timeBlocks, pushToast]
  );

  const updateAppointment = useCallback(
    (id: string, patch: Partial<Appointment>) => {
      setState((prev) => {
        const updated = prev.appointments.map((a) => (a.id === id ? { ...a, ...patch } : a));
        const target = prev.appointments.find((a) => a.id === id);
        let nextTransactions = prev.transactions;
        if (target && patch.status === 'Concluído' && target.status !== 'Concluído') {
          nextTransactions = [
            {
              id: uid('fin'),
              type: 'Entrada',
              category: 'Serviços',
              description: `${target.serviceName} — ${target.clientName}`,
              amount: patch.price ?? target.price,
              date: getTodayISO(),
              paymentMethod: patch.paymentMethod ?? target.paymentMethod,
              status: 'Confirmado',
              accountType: 'Liquidado',
            },
            ...prev.transactions,
          ];
        }
        return { ...prev, appointments: updated, transactions: nextTransactions };
      });
      pushToast('Agendamento atualizado', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteAppointment = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, appointments: prev.appointments.filter((a) => a.id !== id) }));
      pushToast('Agendamento removido', undefined, 'warning');
    },
    [pushToast]
  );

  const requestReschedule = useCallback(
    (id: string, requestedDate: string, requestedTime: string, reason?: string): boolean => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target) return false;
      if (isSlotBlocked(requestedTime, requestedDate, target.professionalId, state.appointments, state.timeBlocks, id)) {
        pushToast(
          'Horário indisponível',
          'Escolha outro horário livre na agenda do profissional.',
          'warning'
        );
        return false;
      }
      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? {
                ...a,
                rescheduleRequest: {
                  requestedDate,
                  requestedTime,
                  reason: reason?.trim() || undefined,
                  status: 'Pendente',
                  requestedAt: getTodayISO(),
                },
              }
            : a
        ),
        notifications: [
          {
            id: uid('not'),
            audience: 'pro',
            professionalId: target.professionalId,
            title: 'Solicitação de remarcação',
            message: `${target.clientName} solicitou remarcar ${target.serviceName} para ${requestedDate} às ${requestedTime}.`,
            date: 'Agora',
            read: false,
          },
          {
            id: uid('not'),
            audience: 'admin',
            title: 'Solicitação de remarcação',
            message: `${target.clientName} pediu alteração de ${target.serviceName} (${requestedDate} às ${requestedTime}).`,
            date: 'Agora',
            read: false,
          },
          ...prev.notifications,
        ],
      }));
      pushToast('Remarcação solicitada', `Pedido enviado para ${requestedDate} às ${requestedTime}.`, 'success');
      return true;
    },
    [state.appointments, state.timeBlocks, pushToast]
  );

  const respondReschedule = useCallback(
    (id: string, decision: 'Aprovada' | 'Recusada'): boolean => {
      const target = state.appointments.find((a) => a.id === id);
      if (!target || !target.rescheduleRequest) return false;
      const req = target.rescheduleRequest;
      if (
        decision === 'Aprovada' &&
        isSlotBlocked(req.requestedTime, req.requestedDate, target.professionalId, state.appointments, state.timeBlocks, id)
      ) {
        pushToast('Horário ocupado', 'O novo horário solicitado já não está mais livre.', 'warning');
        return false;
      }
      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? {
                ...a,
                date: decision === 'Aprovada' ? req.requestedDate : a.date,
                time: decision === 'Aprovada' ? req.requestedTime : a.time,
                status: decision === 'Aprovada' ? 'Confirmado' : a.status,
                rescheduleRequest: { ...req, status: decision },
              }
            : a
        ),
        notifications: [
          {
            id: uid('not'),
            audience: 'client',
            title: decision === 'Aprovada' ? 'Remarcação aprovada' : 'Remarcação recusada',
            message:
              decision === 'Aprovada'
                ? `${target.serviceName} foi remarcado para ${req.requestedDate} às ${req.requestedTime}.`
                : `O pedido de remarcação de ${target.serviceName} não pôde ser atendido.`,
            date: 'Agora',
            read: false,
          },
          ...prev.notifications,
        ],
      }));
      pushToast(
        decision === 'Aprovada' ? 'Remarcação aprovada' : 'Remarcação recusada',
        undefined,
        decision === 'Aprovada' ? 'success' : 'warning'
      );
      return true;
    },
    [state.appointments, state.timeBlocks, pushToast]
  );

  // Clients
  const createClient = useCallback(
    (client: Omit<ClientItem, 'id' | 'totalSpent' | 'visits' | 'since'>) => {
      const created: ClientItem = {
        ...client,
        id: uid('cli'),
        totalSpent: 0,
        visits: 0,
        since: String(new Date().getFullYear()),
      };
      setState((prev) => ({ ...prev, clients: [created, ...prev.clients] }));
      pushToast('Cliente cadastrada', created.name, 'success');
    },
    [pushToast]
  );

  const updateClient = useCallback(
    (id: string, patch: Partial<ClientItem>) => {
      setState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
      pushToast('Dados atualizados', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteClient = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, clients: prev.clients.filter((c) => c.id !== id) }));
      pushToast('Cliente removida', undefined, 'warning');
    },
    [pushToast]
  );

  // Professionals
  const createProfessional = useCallback(
    (pro: Omit<Professional, 'id' | 'completedCount' | 'rating'>) => {
      const created: Professional = { ...pro, id: uid('pro'), completedCount: 0, rating: 5.0 };
      setState((prev) => ({ ...prev, professionals: [...prev.professionals, created] }));
      pushToast('Profissional adicionado', created.name, 'success');
    },
    [pushToast]
  );

  const updateProfessional = useCallback(
    (id: string, patch: Partial<Professional>) => {
      setState((prev) => ({
        ...prev,
        professionals: prev.professionals.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      }));
      pushToast('Profissional atualizado', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteProfessional = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, professionals: prev.professionals.filter((p) => p.id !== id) }));
      pushToast('Profissional removido', undefined, 'warning');
    },
    [pushToast]
  );

  // Services
  const createService = useCallback(
    (srv: Omit<ServiceItem, 'id'>) => {
      const created: ServiceItem = { ...srv, id: uid('srv') };
      setState((prev) => ({ ...prev, services: [created, ...prev.services] }));
      pushToast('Serviço cadastrado', created.name, 'success');
    },
    [pushToast]
  );

  const updateService = useCallback(
    (id: string, patch: Partial<ServiceItem>) => {
      setState((prev) => ({
        ...prev,
        services: prev.services.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
      pushToast('Serviço atualizado', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteService = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, services: prev.services.filter((s) => s.id !== id) }));
      pushToast('Serviço excluído', undefined, 'warning');
    },
    [pushToast]
  );

  // Products & Stock
  const createProduct = useCallback(
    (prd: Omit<ProductItem, 'id'>) => {
      const created: ProductItem = { ...prd, id: uid('prd') };
      setState((prev) => ({ ...prev, products: [created, ...prev.products] }));
      pushToast('Produto cadastrado', created.name, 'success');
    },
    [pushToast]
  );

  const updateProduct = useCallback(
    (id: string, patch: Partial<ProductItem>) => {
      setState((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      }));
      pushToast('Produto atualizado', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteProduct = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, products: prev.products.filter((p) => p.id !== id) }));
      pushToast('Produto excluído', undefined, 'warning');
    },
    [pushToast]
  );

  const adjustStock = useCallback(
    (productId: string, type: 'Entrada' | 'Saída' | 'Ajuste', qty: number, reason: string) => {
      setState((prev) => {
        const target = prev.products.find((p) => p.id === productId);
        if (!target) return prev;
        const nextStock =
          type === 'Entrada' ? target.stock + qty : type === 'Saída' ? Math.max(0, target.stock - qty) : Math.max(0, qty);
        const mov: StockMovement = {
          id: uid('mov'),
          productId,
          productName: target.name,
          type,
          quantity: qty,
          reason,
          date: getTodayISO(),
          user: 'Administração',
        };
        return {
          ...prev,
          products: prev.products.map((p) => (p.id === productId ? { ...p, stock: nextStock } : p)),
          stockMovements: [mov, ...prev.stockMovements],
        };
      });
      pushToast('Estoque movimentado', `${type}: ${qty} un.`, 'success');
    },
    [pushToast]
  );

  // Banners & Gallery
  const createBanner = useCallback(
    (bnr: Omit<BannerItem, 'id'>) => {
      const created: BannerItem = { ...bnr, id: uid('bnr') };
      setState((prev) => ({ ...prev, banners: [...prev.banners, created] }));
      pushToast('Banner criado', created.title, 'success');
    },
    [pushToast]
  );

  const updateBanner = useCallback(
    (id: string, patch: Partial<BannerItem>) => {
      setState((prev) => ({
        ...prev,
        banners: prev.banners.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }));
      pushToast('Banner atualizado', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteBanner = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, banners: prev.banners.filter((b) => b.id !== id) }));
      pushToast('Banner excluído', undefined, 'warning');
    },
    [pushToast]
  );

  const reorderBanner = useCallback((id: string, direction: 'up' | 'down') => {
    setState((prev) => {
      const target = prev.banners.find((b) => b.id === id);
      if (!target) return prev;
      const targetSection = target.section || 'home';
      const others = prev.banners.filter((b) => (b.section || 'home') !== targetSection);
      const sameSection = prev.banners
        .filter((b) => (b.section || 'home') === targetSection)
        .sort((a, b) => a.order - b.order);
      const idx = sameSection.findIndex((b) => b.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sameSection.length) return prev;
      [sameSection[idx], sameSection[swapIdx]] = [sameSection[swapIdx], sameSection[idx]];
      return {
        ...prev,
        banners: [...others, ...sameSection.map((b, i) => ({ ...b, order: i + 1 }))],
      };
    });
  }, []);

  const addGalleryItems = useCallback(
    (items: Omit<GalleryItem, 'id' | 'createdAt'>[]) => {
      const created: GalleryItem[] = items.map((item) => ({
        ...item,
        id: uid('gal'),
        createdAt: getTodayISO(),
      }));
      setState((prev) => ({ ...prev, gallery: [...created, ...prev.gallery] }));
      pushToast(`${created.length} imagem(ns) adicionada(s)`, 'Galeria atualizada.', 'success');
    },
    [pushToast]
  );

  const updateGalleryItem = useCallback(
    (id: string, patch: Partial<GalleryItem>) => {
      setState((prev) => ({
        ...prev,
        gallery: prev.gallery.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      }));
      pushToast('Imagem atualizada', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteGalleryItem = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, gallery: prev.gallery.filter((g) => g.id !== id) }));
      pushToast('Imagem removida', undefined, 'warning');
    },
    [pushToast]
  );

  // Coupons
  const createCoupon = useCallback(
    (c: Omit<PromotionCoupon, 'id'>) => {
      setState((prev) => ({ ...prev, coupons: [{ ...c, id: uid('cpn') }, ...prev.coupons] }));
      pushToast('Promoção criada', c.code, 'success');
    },
    [pushToast]
  );

  const updateCoupon = useCallback(
    (id: string, patch: Partial<PromotionCoupon>) => {
      setState((prev) => ({
        ...prev,
        coupons: prev.coupons.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
      pushToast('Promoção atualizada', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteCoupon = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, coupons: prev.coupons.filter((c) => c.id !== id) }));
      pushToast('Promoção removida', undefined, 'warning');
    },
    [pushToast]
  );

  // Finance & Payments
  const createTransaction = useCallback(
    (tx: Omit<FinancialTransaction, 'id'>) => {
      setState((prev) => ({ ...prev, transactions: [{ ...tx, id: uid('fin') }, ...prev.transactions] }));
      pushToast('Lançamento registrado', tx.description, 'success');
    },
    [pushToast]
  );

  const updateTransaction = useCallback(
    (id: string, patch: Partial<FinancialTransaction>) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
      pushToast('Lançamento atualizado', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, transactions: prev.transactions.filter((t) => t.id !== id) }));
      pushToast('Lançamento excluído', undefined, 'warning');
    },
    [pushToast]
  );

  const createPaymentMethod = useCallback(
    (pm: Omit<PaymentMethodConfig, 'id'>) => {
      const created: PaymentMethodConfig = { ...pm, id: uid('pm') };
      setState((prev) => ({ ...prev, paymentMethods: [...prev.paymentMethods, created] }));
      pushToast('Forma de pagamento cadastrada', created.method, 'success');
    },
    [pushToast]
  );

  const updatePaymentMethod = useCallback(
    (idOrMethod: string, patch: Partial<PaymentMethodConfig>) => {
      setState((prev) => ({
        ...prev,
        paymentMethods: prev.paymentMethods.map((pm) =>
          pm.id === idOrMethod || pm.method === idOrMethod ? { ...pm, ...patch } : pm
        ),
      }));
      pushToast('Forma de pagamento atualizada', patch.method || undefined, 'gold');
    },
    [pushToast]
  );

  const deletePaymentMethod = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        paymentMethods: prev.paymentMethods.filter((pm) => pm.id !== id),
      }));
      pushToast('Forma de pagamento excluída', undefined, 'warning');
    },
    [pushToast]
  );

  const createSocialNetwork = useCallback(
    (item: Omit<SocialNetworkItem, 'id'>) => {
      const created: SocialNetworkItem = { ...item, id: uid('soc') };
      setState((prev) => ({ ...prev, socialNetworks: [...prev.socialNetworks, created] }));
      pushToast('Rede social cadastrada', created.name, 'success');
    },
    [pushToast]
  );

  const updateSocialNetwork = useCallback(
    (id: string, patch: Partial<SocialNetworkItem>) => {
      setState((prev) => ({
        ...prev,
        socialNetworks: prev.socialNetworks.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
      pushToast('Rede social atualizada', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteSocialNetwork = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        socialNetworks: prev.socialNetworks.filter((s) => s.id !== id),
      }));
      pushToast('Rede social excluída', undefined, 'warning');
    },
    [pushToast]
  );

  const reorderSocialNetwork = useCallback((id: string, direction: 'up' | 'down') => {
    setState((prev) => {
      const sorted = [...prev.socialNetworks].sort((a, b) => a.order - b.order);
      const idx = sorted.findIndex((s) => s.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return prev;
      [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];
      return {
        ...prev,
        socialNetworks: sorted.map((s, i) => ({ ...s, order: i + 1 })),
      };
    });
  }, []);

  // Day offs & Time blocks
  const createDayOffRequest = useCallback(
    (req: Omit<DayOffRequest, 'id' | 'status' | 'createdAt'>) => {
      const created: DayOffRequest = {
        ...req,
        id: uid('dof'),
        status: 'Pendente',
        createdAt: getTodayISO(),
      };
      setState((prev) => ({
        ...prev,
        dayOffRequests: [created, ...prev.dayOffRequests],
        notifications: [
          {
            id: uid('not'),
            audience: 'admin',
            title: 'Solicitação de folga',
            message: `${req.professionalName} solicitou folga para ${req.date}.`,
            date: 'Agora',
            read: false,
          },
          ...prev.notifications,
        ],
      }));
      pushToast('Solicitação enviada', 'Aguardando aprovação administrativa.', 'success');
    },
    [pushToast]
  );

  const updateDayOffStatus = useCallback(
    (id: string, status: DayOffRequest['status']) => {
      setState((prev) => ({
        ...prev,
        dayOffRequests: prev.dayOffRequests.map((r) => (r.id === id ? { ...r, status } : r)),
      }));
      pushToast(`Folga ${status.toLowerCase()}`, undefined, status === 'Aprovada' ? 'success' : 'warning');
    },
    [pushToast]
  );

  const createTimeBlock = useCallback(
    (blk: Omit<TimeBlock, 'id'>) => {
      setState((prev) => ({ ...prev, timeBlocks: [{ ...blk, id: uid('blk') }, ...prev.timeBlocks] }));
      pushToast('Horário bloqueado', `${blk.startTime} às ${blk.endTime}`, 'gold');
    },
    [pushToast]
  );

  const deleteTimeBlock = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, timeBlocks: prev.timeBlocks.filter((b) => b.id !== id) }));
      pushToast('Bloqueio removido', undefined, 'gold');
    },
    [pushToast]
  );

  // Notifications
  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const markAllNotificationsRead = useCallback((audience: 'client' | 'pro' | 'admin') => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.audience === audience || n.audience === 'all' ? { ...n, read: true } : n
      ),
    }));
  }, []);

  // Admin Users & Settings
  const createAdminUser = useCallback(
    (u: Omit<AdminUser, 'id' | 'lastAccess'>) => {
      setState((prev) => ({
        ...prev,
        adminUsers: [...prev.adminUsers, { ...u, id: uid('adm'), lastAccess: 'Nunca acessou' }],
      }));
      pushToast('Usuário criado', u.name, 'success');
    },
    [pushToast]
  );

  const updateAdminUser = useCallback(
    (id: string, patch: Partial<AdminUser>) => {
      setState((prev) => ({
        ...prev,
        adminUsers: prev.adminUsers.map((u) => (u.id === id ? { ...u, ...patch } : u)),
      }));
      pushToast('Permissões atualizadas', undefined, 'gold');
    },
    [pushToast]
  );

  const deleteAdminUser = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, adminUsers: prev.adminUsers.filter((u) => u.id !== id) }));
      pushToast('Usuário removido', undefined, 'warning');
    },
    [pushToast]
  );

  const updateSettings = useCallback(
    (patch: Partial<SalonSettings>) => {
      setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
      pushToast('Configurações salvas', 'Alterações aplicadas no aplicativo.', 'success');
    },
    [pushToast]
  );

  const resetDemoData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(defaultPersisted);
    setCart([]);
    pushToast('Dados demonstrativos restaurados', undefined, 'gold');
  }, [pushToast]);

  const toggleFavoriteService = useCallback(
    (id: string) => {
      setState((prev) => {
        const exists = prev.favoriteServiceIds.includes(id);
        const next = exists ? prev.favoriteServiceIds.filter((x) => x !== id) : [...prev.favoriteServiceIds, id];
        return { ...prev, favoriteServiceIds: next };
      });
      pushToast('Favoritos atualizados', undefined, 'gold');
    },
    [pushToast]
  );

  const toggleFavoriteProduct = useCallback(
    (id: string) => {
      setState((prev) => {
        const exists = prev.favoriteProductIds.includes(id);
        const next = exists ? prev.favoriteProductIds.filter((x) => x !== id) : [...prev.favoriteProductIds, id];
        return { ...prev, favoriteProductIds: next };
      });
      pushToast('Favoritos atualizados', undefined, 'gold');
    },
    [pushToast]
  );

  const toggleFavoritePro = useCallback(
    (id: string) => {
      setState((prev) => {
        const exists = prev.favoriteProIds.includes(id);
        const next = exists ? prev.favoriteProIds.filter((x) => x !== id) : [...prev.favoriteProIds, id];
        return { ...prev, favoriteProIds: next };
      });
      pushToast('Favoritos atualizados', undefined, 'gold');
    },
    [pushToast]
  );

  const currentClient =
    state.clients.find((c) => c.id === currentClientId) ||
    (authClient && authClient.id === currentClientId ? authClient : undefined);
  const currentPro =
    state.professionals.find((p) => p.id === currentProId) ||
    (authPro && authPro.id === currentProId ? authPro : undefined);
  const currentAdmin =
    state.adminUsers.find((u) => u.id === currentAdminId) ||
    (authAdmin && authAdmin.id === currentAdminId ? authAdmin : undefined);
  const cartCount = cart.reduce((acc, i) => acc + i.quantity, 0);

  return (
    <AppContext.Provider
      value={{
        ...state,
        currentClientId,
        currentProId,
        currentAdminId,
        loginClient,
        loginClientSession,
        registerClient,
        logoutClient,
        loginPro,
        loginProSession,
        logoutPro,
        loginAdmin,
        loginAdminSession,
        logoutAdmin,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        checkoutCart,
        createAppointment,
        updateAppointment,
        deleteAppointment,
        requestReschedule,
        respondReschedule,
        createClient,
        updateClient,
        deleteClient,
        createProfessional,
        updateProfessional,
        deleteProfessional,
        createService,
        updateService,
        deleteService,
        createProduct,
        updateProduct,
        deleteProduct,
        adjustStock,
        createBanner,
        updateBanner,
        deleteBanner,
        reorderBanner,
        addGalleryItems,
        updateGalleryItem,
        deleteGalleryItem,
        createCoupon,
        updateCoupon,
        deleteCoupon,
        createTransaction,
        updateTransaction,
        deleteTransaction,
        createPaymentMethod,
        updatePaymentMethod,
        deletePaymentMethod,
        createSocialNetwork,
        updateSocialNetwork,
        deleteSocialNetwork,
        reorderSocialNetwork,
        createDayOffRequest,
        updateDayOffStatus,
        createTimeBlock,
        deleteTimeBlock,
        markNotificationRead,
        markAllNotificationsRead,
        createAdminUser,
        updateAdminUser,
        deleteAdminUser,
        updateSettings,
        resetDemoData,
        toasts,
        pushToast,
        dismissToast,
        toggleFavoriteService,
        toggleFavoriteProduct,
        toggleFavoritePro,
        currentClient,
        currentPro,
        currentAdmin,
        cartCount,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
