import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate, useLocation, Navigate } from 'react-router-dom';
import {
  Home,
  Scissors,
  Calendar,
  Users,
  ShoppingBag,
  Tag,
  User,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Bell,
  LayoutDashboard,
  ClipboardCheck,
  Wallet,
  Target,
  Package,
  Boxes,
  Image as ImageIcon,
  GalleryHorizontal,
  DollarSign,
  CreditCard,
  BarChart3,
  Shield,
  Settings,
  Briefcase,
  Download,
  History,
  Heart,
  ArrowLeft,
  LogOut,
  CheckCircle2,
  Store,
  Share2,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePWA } from '../../context/PWAContext';
import { useSupabase } from '../../context/SupabaseContext';
import { canAccessPanel } from '../../lib/security';
import { BrandLogo, PortraitAvatar } from '../ui/LuxuryArtwork';

const LAST_ROUTE_KEYS = {
  client: 'bs_last_route_client',
  pro: 'bs_last_route_pro',
  admin: 'bs_last_route_admin',
} as const;

type PanelRouteKey = keyof typeof LAST_ROUTE_KEYS;

export function savePanelLastRoute(panel: PanelRouteKey, route: string): void {
  try {
    window.sessionStorage.setItem(LAST_ROUTE_KEYS[panel], route);
  } catch {
    // Ignore storage issues
  }
}

export function getPanelLastRoute(panel: PanelRouteKey, fallback: string): string {
  try {
    const saved = window.sessionStorage.getItem(LAST_ROUTE_KEYS[panel]);
    if (saved && saved.startsWith('/')) return saved;
  } catch {
    // Ignore storage issues
  }
  return fallback;
}

export function clearPanelLastRoute(panel: PanelRouteKey): void {
  try {
    window.sessionStorage.removeItem(LAST_ROUTE_KEYS[panel]);
  } catch {
    // Ignore storage issues
  }
}

interface NavEntry {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  dividerBefore?: boolean;
  onClick?: () => void;
  badge?: string;
}

const proNav: NavEntry[] = [
  { to: '/profissional', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/profissional/agenda', label: 'Minha agenda', icon: Calendar },
  { to: '/profissional/clientes', label: 'Clientes', icon: Users },
  { to: '/profissional/atendimentos', label: 'Atendimentos', icon: ClipboardCheck },
  { to: '/profissional/pedidos', label: 'Pedidos', icon: Package },
  { to: '/profissional/comissoes', label: 'Pagamentos', icon: Wallet },
  { to: '/profissional/metas', label: 'Metas', icon: Target },
  { to: '/profissional/notificacoes', label: 'Notificações', icon: Bell },
  { to: '/profissional/perfil', label: 'Meu perfil', icon: User },
];

const clientPanelNav: NavEntry[] = [
  { to: '/perfil?aba=geral', label: 'Visão geral', icon: User },
  { to: '/perfil?aba=agenda', label: 'Minha agenda', icon: Calendar },
  { to: '/perfil?aba=agendar', label: 'Agendar', icon: Plus },
  { to: '/perfil?aba=atendimentos', label: 'Atendimentos', icon: History },
  { to: '/perfil?aba=pedidos', label: 'Pedidos', icon: ShoppingBag },
  { to: '/perfil?aba=pagamentos', label: 'Pagamentos', icon: CreditCard },
  { to: '/perfil?aba=favoritos', label: 'Favoritos', icon: Heart },
  { to: '/perfil?aba=notificacoes', label: 'Notificações', icon: Bell },
  { to: '/perfil?aba=configuracoes', label: 'Configurações', icon: Settings },
];

const adminNav: NavEntry[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/agenda', label: 'Agenda geral', icon: Calendar },
  { to: '/admin/clientes', label: 'Clientes', icon: Users },
  { to: '/admin/profissionais', label: 'Profissionais', icon: Briefcase },
  { to: '/admin/servicos', label: 'Serviços', icon: Scissors },
  { to: '/admin/produtos', label: 'Produtos', icon: Package },
  { to: '/admin/lojinhas', label: 'Lojinhas', icon: Sparkles },
  { to: '/admin/estoque', label: 'Estoque', icon: Boxes },
  { to: '/admin/banners', label: 'Banners', icon: ImageIcon },
  { to: '/admin/galeria', label: 'Galeria', icon: GalleryHorizontal },
  { to: '/admin/financeiro', label: 'Financeiro', icon: DollarSign },
  { to: '/admin/pagamentos', label: 'Pagamentos', icon: CreditCard },
  { to: '/admin/promocoes', label: 'Promoções', icon: Tag },
  { to: '/admin/relatorios', label: 'Relatórios', icon: BarChart3 },
  { to: '/admin/usuarios', label: 'Usuários', icon: Shield },
  { to: '/admin/redes-sociais', label: 'Rede Social', icon: Share2 },
  { to: '/admin/configuracoes', label: 'Configurações', icon: Settings },
];

const isEntryActive = (entry: NavEntry, pathname: string, search: string): boolean => {
  if (entry.onClick) return false;
  if (entry.to.includes('?')) {
    const [targetPath, targetQuery] = entry.to.split('?');
    if (pathname !== targetPath) return false;
    const currentParams = new URLSearchParams(search);
    const targetParams = new URLSearchParams(targetQuery);
    const targetTab = targetParams.get('aba');
    const currentTab = currentParams.get('aba') || 'geral';
    return targetTab === currentTab;
  }
  if (entry.end) return pathname === entry.to;
  return pathname === entry.to || pathname.startsWith(`${entry.to}/`);
};

const SidebarNavContent: React.FC<{
  entries: NavEntry[];
  collapsed: boolean;
  areaLabel: string;
  onNavigate?: () => void;
  footer?: React.ReactNode;
}> = ({ entries, collapsed, areaLabel, onNavigate, footer }) => {
  const { settings } = useApp();
  const location = useLocation();

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className={`px-4 py-5 border-b border-[#C9A449]/18 flex flex-col items-center shrink-0 ${collapsed ? 'px-2' : 'pr-10 lg:pr-4'}`}>
        <BrandLogo
          size={collapsed ? 'sm' : 'md'}
          showText={!collapsed}
          logoDataUrl={settings.logoDataUrl}
          name={settings.name}
          tagline={areaLabel}
        />
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3.5 space-y-1.5">
        {entries.map((item) => {
          const Icon = item.icon;
          const active = isEntryActive(item, location.pathname, location.search);

          const inner = (
            <>
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                  active
                    ? 'gold-icon-3d text-[#080A0C]'
                    : 'bg-[#171A21] border border-[#C9A449]/28 text-[#C9A449]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </span>
              {!collapsed && (
                <span className="flex-1 min-w-0 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate">{item.label}</span>
                  {item.badge && (
                    <span className="text-[10px] font-semibold text-[#E2C675] shrink-0">
                      {item.badge}
                    </span>
                  )}
                </span>
              )}
            </>
          );

          const cls = `group w-full flex items-center gap-3 rounded-xl px-2.5 py-2 transition-all min-h-[44px] text-left cursor-pointer ${
            active
              ? 'surface-3d border-[#C9A449]/65 text-[#FAF8F5] shadow-[0_8px_20px_-8px_rgba(201,164,73,0.45)]'
              : 'text-[#B5B8BF] hover:text-[#FAF8F5] hover:bg-[#FAF8F5]/6 border border-transparent'
          } ${collapsed ? 'justify-center px-0' : ''}`;

          return (
            <React.Fragment key={item.to}>
              {item.dividerBefore && <div className="my-2.5 mx-2 h-px bg-[#C9A449]/15" />}
              {item.onClick ? (
                <button
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => {
                    onNavigate?.();
                    item.onClick?.();
                  }}
                  className={cls}
                >
                  {inner}
                </button>
              ) : (
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  className={cls}
                >
                  {inner}
                </NavLink>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {footer && (
        <div className="p-3 border-t border-[#C9A449]/15 space-y-1.5 shrink-0">
          {footer}
        </div>
      )}
    </div>
  );
};

interface ShellNavHelpers {
  closeDrawer: () => void;
  resetNav: () => void;
}

interface ShellBaseProps {
  area: 'public' | 'client-panel' | 'pro' | 'admin';
  title: string;
  entries: NavEntry[];
  areaLabel: string;
  topRight?: React.ReactNode;
  footer?: React.ReactNode | ((helpers: ShellNavHelpers) => React.ReactNode);
  bottomNav?: NavEntry[];
  children: React.ReactNode;
}

const ShellBase: React.FC<ShellBaseProps> = ({
  area,
  title,
  entries,
  areaLabel,
  topRight,
  footer,
  bottomNav,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    setDrawerOpen(false);
    setCollapsed(false);
  }, [area]);

  const helpers: ShellNavHelpers = {
    closeDrawer: () => setDrawerOpen(false),
    resetNav: () => {
      setDrawerOpen(false);
      setCollapsed(false);
    },
  };

  const resolvedFooter = typeof footer === 'function' ? footer(helpers) : footer;

  const currentLabel =
    entries.find((e) => isEntryActive(e, location.pathname, location.search))?.label || title;

  return (
    <div className="min-h-dvh flex bg-[#080A0C] text-[#FAF8F5] overflow-x-clip">
      {/* Desktop 3D Sidebar */}
      <aside
        className={`hidden lg:flex flex-col sticky top-0 h-dvh shrink-0 bg-gradient-to-b from-[#0E1116] via-[#090B0E] to-[#07080A] border-r border-[#C9A449]/20 shadow-[12px_0_32px_-20px_rgba(0,0,0,0.9)] transition-[width] duration-200 z-30 ${
          collapsed ? 'w-[76px]' : 'w-[258px]'
        }`}
      >
        <SidebarNavContent entries={entries} collapsed={collapsed} areaLabel={areaLabel} footer={resolvedFooter} />
        <button
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          className="absolute -right-3 top-20 w-6 h-6 rounded-full gold-icon-3d flex items-center justify-center cursor-pointer z-40"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
      </aside>

      {/* Mobile / Tablet Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-[282px] max-w-[85vw] h-dvh bg-gradient-to-b from-[#11141B] to-[#080A0C] border-r border-[#C9A449]/30 shadow-2xl z-10 flex flex-col">
            <button
              onClick={() => setDrawerOpen(false)}
              aria-label="Fechar menu"
              className="absolute top-4 right-3 w-9 h-9 rounded-xl border border-[#FAF8F5]/10 flex items-center justify-center text-[#A7ABB2] hover:text-[#FAF8F5] cursor-pointer z-20"
            >
              <X className="w-4 h-4" />
            </button>
            <SidebarNavContent
              entries={entries}
              collapsed={false}
              areaLabel={areaLabel}
              onNavigate={() => setDrawerOpen(false)}
              footer={resolvedFooter}
            />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col min-h-dvh">
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 bg-[#080A0C]/94 backdrop-blur-md border-b border-[#C9A449]/15 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menu"
              className="lg:hidden w-10 h-10 rounded-xl bg-[#13161C] border border-[#C9A449]/35 flex items-center justify-center text-[#E2C675] shrink-0 cursor-pointer hover:bg-[#1B1F27]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h1 className="text-base sm:text-lg font-serif font-semibold text-[#FAF8F5] truncate">
                {currentLabel}
              </h1>
              <span className="hidden md:inline text-[11px] text-[#C9A449]/90 whitespace-nowrap shrink-0">
                {areaLabel}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">{topRight}</div>
        </header>

        <main
          className={`flex-1 min-w-0 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 ${
            bottomNav
              ? 'pb-[calc(96px+env(safe-area-inset-bottom,0px))] lg:pb-12'
              : 'pb-[calc(28px+env(safe-area-inset-bottom,0px))] lg:pb-12'
          }`}
        >
          {children}
          {bottomNav && <div aria-hidden="true" className="h-4 shrink-0 lg:hidden" />}
        </main>

        {/* Mobile Bottom Navigation Bar — EXCLUSIVELY on public showcase */}
        {bottomNav && (
          <nav
            aria-label={`Navegação pública ${area}`}
            className="lg:hidden fixed bottom-0 left-0 right-0 z-30 min-h-[60px] pb-[env(safe-area-inset-bottom,0px)] bg-[#090B0E]/96 backdrop-blur-md border-t border-[#C9A449]/25 grid shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.85)]"
            style={{ gridTemplateColumns: `repeat(${bottomNav.length}, minmax(0, 1fr))` }}
          >
            {bottomNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 min-w-0 text-[10px] font-medium transition-colors ${
                      isActive ? 'text-[#E2C675]' : 'text-[#8E939C]'
                    }`
                  }
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="truncate max-w-full leading-tight">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
};


const AuthPendingScreen: React.FC = () => (
  <div className="min-h-screen bg-[#080A0C] text-[#FAF8F5] flex items-center justify-center p-6">
    <div className="text-center space-y-2">
      <div className="w-8 h-8 rounded-full border-2 border-[#C9A449]/30 border-t-[#C9A449] animate-spin mx-auto" />
      <p className="text-xs text-[#A7ABB2]">Verificando sessão...</p>
    </div>
  </div>
);

/**
 * PUBLIC SHOWCASE & STORE SHELL
 * Compact side menu strictly ordered:
 * 1. Início, 2. Loja, 3. Serviços, 4. Agendar, 5. Cliente,
 * 6. Profissional, 7. Painel ADM, 8. Rede Social, 9. PWA / Instalar aplicativo.
 * Mobile bottom bar appears ONLY here.
 */
export const ClientShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const { cartCount, notifications, currentClient, currentPro, currentAdmin } = useApp();
  const { session, profile, mfaCurrentLevel, mfaNextLevel } = useSupabase();
  const { isInstalled, openInstallModal } = usePWA();
  const unread = notifications.filter((n) => (n.audience === 'client' || n.audience === 'all') && !n.read).length;

  const mfaOk = !(mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2');
  const clientTarget =
    currentClient && session && profile?.is_active !== false && mfaOk
      ? getPanelLastRoute('client', '/perfil')
      : '/entrar';
  const proTarget =
    currentPro && session && profile?.is_active !== false && canAccessPanel(profile?.role, 'professional') && mfaOk
      ? getPanelLastRoute('pro', '/profissional')
      : '/profissional/login';
  const adminTarget =
    currentAdmin && session && profile?.is_active !== false && canAccessPanel(profile?.role, 'admin') && mfaOk
      ? getPanelLastRoute('admin', '/admin')
      : '/admin/login';

  const publicEntries: NavEntry[] = [
    { to: '/inicio', label: 'Início', icon: Home },
    { to: '/produtos', label: 'Loja', icon: Store },
    { to: '/achadinhos', label: 'Achadinhos', icon: Sparkles },
    { to: '/servicos', label: 'Serviços', icon: Scissors },
    { to: '/agendamento', label: 'Agendar', icon: Calendar },
    { to: clientTarget, label: 'Painel do Cliente', icon: User, dividerBefore: true },
    { to: proTarget, label: 'Painel Profissional', icon: Briefcase },
    { to: adminTarget, label: 'Painel ADM', icon: Shield },
    { to: '/redes-sociais', label: 'Rede Social', icon: Share2, dividerBefore: true },
    {
      to: '#pwa-install',
      label: isInstalled ? 'Aplicativo instalado' : 'Instalar aplicativo',
      icon: isInstalled ? CheckCircle2 : Download,
      onClick: openInstallModal,
      badge: isInstalled ? 'Ativo' : undefined,
    },
  ];

  return (
    <ShellBase
      key="public"
      area="public"
      title="Beleza & Estilo"
      areaLabel="Vitrine & Loja"
      entries={publicEntries}
      bottomNav={[
        { to: '/inicio', label: 'Início', icon: Home },
        { to: '/produtos', label: 'Loja', icon: Store },
        { to: '/servicos', label: 'Serviços', icon: Scissors },
        { to: '/agendamento', label: 'Agenda', icon: Calendar },
        { to: '/achadinhos', label: 'Achadinhos', icon: Sparkles },
      ]}
      topRight={
        <>
          <button
            onClick={() => navigate('/carrinho')}
            aria-label="Sacola de compras"
            className="relative w-10 h-10 rounded-xl bg-[#13161C] border border-[#FAF8F5]/10 hover:border-[#C9A449]/60 flex items-center justify-center text-[#FAF8F5] cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-[#C9A449] text-[#080A0C] text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                {cartCount}
              </span>
            )}
          </button>
          <button
            onClick={() => navigate('/notificacoes')}
            aria-label="Notificações"
            className="relative w-10 h-10 rounded-xl bg-[#13161C] border border-[#FAF8F5]/10 hover:border-[#C9A449]/60 flex items-center justify-center text-[#FAF8F5] cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-[#C9A449] text-[#080A0C] text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                {unread}
              </span>
            )}
          </button>
        </>
      }
      footer={
        <p className="text-[10px] text-[#6E737D] text-center">
          Beleza &amp; Estilo · Salão de Beleza
        </p>
      }
    >
      {children}
    </ShellBase>
  );
};

/**
 * ISOLATED CLIENT PANEL SHELL
 * Distinct actions: 'Voltar à tela inicial' (preserves session & route) and 'Sair' (ends session & clears route).
 */
export const ClientPanelShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentClient, notifications, loginClientSession, logoutClient } = useApp();
  const { session, profile, role, configured, loading, syncing, mfaCurrentLevel, mfaNextLevel, signOut } = useSupabase();
  const exitingToHomeRef = useRef(false);
  const unread = notifications.filter((n) => (n.audience === 'client' || n.audience === 'all') && !n.read).length;

  const mfaPending = Boolean(session && mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2');
  const hasVerifiedClientSession = Boolean(
    session &&
      profile &&
      profile.is_active !== false &&
      canAccessPanel(role, 'client') &&
      !mfaPending
  );

  useEffect(() => {
    if (hasVerifiedClientSession && !currentClient && session && profile && !exitingToHomeRef.current) {
      loginClientSession({
        id: session.user.id,
        name: profile.full_name || session.user.email || 'Cliente',
        email: session.user.email || '',
        phone: profile.phone || '',
      });
    }
  }, [hasVerifiedClientSession, currentClient, session, profile, loginClientSession]);

  useEffect(() => {
    if (currentClient && location.pathname.startsWith('/perfil')) {
      savePanelLastRoute('client', `${location.pathname}${location.search}`);
    }
  }, [currentClient, location.pathname, location.search]);

  if (exitingToHomeRef.current) return null;

  if (configured && (loading || syncing) && !hasVerifiedClientSession) {
    return <AuthPendingScreen />;
  }

  if (configured && !hasVerifiedClientSession) {
    return <Navigate to="/entrar" replace />;
  }

  if (!currentClient) {
    return configured && hasVerifiedClientSession ? <AuthPendingScreen /> : <Navigate to="/entrar" replace />;
  }

  const handleBackToHome = (helpers: ShellNavHelpers) => {
    if (currentClient && location.pathname.startsWith('/perfil')) {
      savePanelLastRoute('client', `${location.pathname}${location.search}`);
    }
    helpers.resetNav();
    navigate('/inicio');
  };

  const handleLogout = async (helpers: ShellNavHelpers) => {
    exitingToHomeRef.current = true;
    helpers.resetNav();
    clearPanelLastRoute('client');
    logoutClient();
    if (session) await signOut();
    navigate('/inicio', { replace: true });
  };

  return (
    <ShellBase
      key="client-panel"
      area="client-panel"
      title="Área do Cliente"
      areaLabel="Painel do Cliente"
      entries={clientPanelNav}
      topRight={
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/perfil?aba=notificacoes')}
            aria-label="Notificações do cliente"
            className="relative w-10 h-10 rounded-xl bg-[#13161C] border border-[#FAF8F5]/10 hover:border-[#C9A449]/60 flex items-center justify-center text-[#FAF8F5] cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-[#C9A449] text-[#080A0C] text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                {unread}
              </span>
            )}
          </button>
          {currentClient && (
            <div className="hidden sm:block text-right">
              <p className="text-xs font-semibold text-[#FAF8F5] leading-tight">{currentClient.name}</p>
              <p className="text-[11px] text-[#C9A449] leading-tight">{currentClient.loyaltyPoints} pts</p>
            </div>
          )}
          {currentClient && (
            <PortraitAvatar name={currentClient.name} imageUrl={currentClient.imageUrl} size="sm" />
          )}
        </div>
      }
      footer={(helpers) => (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => handleBackToHome(helpers)}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-[#E2C675] hover:text-[#FAF8F5] hover:bg-[#C9A449]/12 border border-[#C9A449]/30 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate font-medium">Voltar ao início</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout(helpers)}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-red-300 hover:text-red-200 hover:bg-red-500/12 border border-red-500/25 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="truncate font-medium">Sair</span>
          </button>
        </div>
      )}
    >
      {children}
    </ShellBase>
  );
};

/**
 * ISOLATED PROFESSIONAL SHELL
 * Distinct actions: 'Voltar à tela inicial' (preserves session & route) and 'Sair' (ends session & clears route).
 */
export const ProShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentPro, loginProSession, logoutPro, notifications } = useApp();
  const { session, profile, role, configured, loading, syncing, mfaCurrentLevel, mfaNextLevel, signOut } = useSupabase();
  const navigate = useNavigate();
  const location = useLocation();
  const exitingToHomeRef = useRef(false);

  const mfaPending = Boolean(session && mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2');
  const hasVerifiedProSession = Boolean(
    session &&
      profile &&
      profile.is_active !== false &&
      canAccessPanel(role, 'professional') &&
      !mfaPending
  );

  useEffect(() => {
    if (hasVerifiedProSession && !currentPro && session && profile && !exitingToHomeRef.current) {
      loginProSession({
        id: session.user.id,
        name: profile.full_name || session.user.email || 'Profissional',
        email: session.user.email || '',
        phone: profile.phone || '',
        roleTitle: role === 'admin' ? 'Administrador' : role === 'manager' ? 'Gerência' : 'Profissional',
      });
    }
  }, [hasVerifiedProSession, currentPro, session, profile, role, loginProSession]);

  useEffect(() => {
    if (currentPro && location.pathname.startsWith('/profissional') && location.pathname !== '/profissional/login') {
      savePanelLastRoute('pro', `${location.pathname}${location.search}`);
    }
  }, [currentPro, location.pathname, location.search]);

  if (exitingToHomeRef.current) return null;

  if (configured && (loading || syncing) && !hasVerifiedProSession) {
    return <AuthPendingScreen />;
  }

  if (mfaPending) {
    return <Navigate to="/profissional/login" replace />;
  }

  if (session && role && !canAccessPanel(role, 'professional')) {
    return <Navigate to="/inicio" replace />;
  }

  if (configured && !hasVerifiedProSession) {
    return <Navigate to="/profissional/login" replace />;
  }

  if (!currentPro) {
    return configured && hasVerifiedProSession ? <AuthPendingScreen /> : <Navigate to="/profissional/login" replace />;
  }

  const unread = notifications.filter((n) => (n.audience === 'pro' || n.audience === 'all') && !n.read).length;

  const handleBackToHome = (helpers: ShellNavHelpers) => {
    if (location.pathname.startsWith('/profissional') && location.pathname !== '/profissional/login') {
      savePanelLastRoute('pro', `${location.pathname}${location.search}`);
    }
    helpers.resetNav();
    navigate('/inicio');
  };

  const handleLogout = async (helpers: ShellNavHelpers) => {
    exitingToHomeRef.current = true;
    helpers.resetNav();
    clearPanelLastRoute('pro');
    logoutPro();
    if (session) await signOut();
    navigate('/inicio', { replace: true });
  };

  return (
    <ShellBase
      key="pro"
      area="pro"
      title="Área do Profissional"
      areaLabel="Área Profissional"
      entries={proNav}
      topRight={
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/profissional/notificacoes')}
            aria-label="Notificações"
            className="relative w-10 h-10 rounded-xl bg-[#13161C] border border-[#FAF8F5]/10 hover:border-[#C9A449]/60 flex items-center justify-center text-[#FAF8F5] cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-[#C9A449] text-[#080A0C] text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                {unread}
              </span>
            )}
          </button>
          <div className="hidden sm:block text-right">
            <p className="text-xs font-semibold text-[#FAF8F5] leading-tight">{currentPro.name}</p>
            <p className="text-[11px] text-[#A7ABB2] leading-tight">{currentPro.roleTitle}</p>
          </div>
          <PortraitAvatar name={currentPro.name} imageUrl={currentPro.imageUrl} size="sm" />
        </div>
      }
      footer={(helpers) => (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => handleBackToHome(helpers)}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-[#E2C675] hover:text-[#FAF8F5] hover:bg-[#C9A449]/12 border border-[#C9A449]/30 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate font-medium">Voltar ao início</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout(helpers)}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-red-300 hover:text-red-200 hover:bg-red-500/12 border border-red-500/25 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="truncate font-medium">Sair</span>
          </button>
        </div>
      )}
    >
      {children}
    </ShellBase>
  );
};

/**
 * ISOLATED ADMIN SHELL
 * Distinct actions: 'Voltar à tela inicial' (preserves session & route) and 'Sair' (real signOut & clears route).
 */
export const AdminShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentAdmin, loginAdminSession, logoutAdmin, notifications } = useApp();
  const { session, profile, role, configured, loading, syncing, mfaCurrentLevel, mfaNextLevel, signOut } = useSupabase();
  const navigate = useNavigate();
  const location = useLocation();
  const exitingToHomeRef = useRef(false);

  const mfaPending = Boolean(session && mfaNextLevel === 'aal2' && mfaCurrentLevel !== 'aal2');
  const hasVerifiedAdminSession = Boolean(
    session &&
      profile &&
      profile.is_active !== false &&
      canAccessPanel(role, 'admin') &&
      !mfaPending
  );

  useEffect(() => {
    if (hasVerifiedAdminSession && !currentAdmin && session && profile && !exitingToHomeRef.current) {
      loginAdminSession({
        id: session.user.id,
        name: profile.full_name || session.user.email || 'Administrador',
        email: session.user.email || '',
        adminRole: role === 'admin' ? 'Proprietário' : 'Gerente',
      });
    }
  }, [hasVerifiedAdminSession, currentAdmin, session, profile, role, loginAdminSession]);

  useEffect(() => {
    if (currentAdmin && location.pathname.startsWith('/admin') && location.pathname !== '/admin/login') {
      savePanelLastRoute('admin', `${location.pathname}${location.search}`);
    }
  }, [currentAdmin, location.pathname, location.search]);

  if (exitingToHomeRef.current) return null;

  if (configured && (loading || syncing) && !hasVerifiedAdminSession) {
    return <AuthPendingScreen />;
  }

  if (mfaPending) {
    return <Navigate to="/admin/login" replace />;
  }

  if (session && role && !canAccessPanel(role, 'admin')) {
    return <Navigate to="/inicio" replace />;
  }

  if (configured && !hasVerifiedAdminSession) {
    return <Navigate to="/admin/login" replace />;
  }

  if (!currentAdmin) {
    return configured && hasVerifiedAdminSession ? <AuthPendingScreen /> : <Navigate to="/admin/login" replace />;
  }

  const unread = notifications.filter((n) => (n.audience === 'admin' && !n.read)).length;

  const handleBackToHome = (helpers: ShellNavHelpers) => {
    if (location.pathname.startsWith('/admin') && location.pathname !== '/admin/login') {
      savePanelLastRoute('admin', `${location.pathname}${location.search}`);
    }
    helpers.resetNav();
    navigate('/inicio');
  };

  const handleLogout = async (helpers: ShellNavHelpers) => {
    exitingToHomeRef.current = true;
    helpers.resetNav();
    clearPanelLastRoute('admin');
    logoutAdmin();
    await signOut();
    navigate('/inicio', { replace: true });
  };

  return (
    <ShellBase
      key="admin"
      area="admin"
      title="Painel Administrativo"
      areaLabel="Administração"
      entries={adminNav}
      topRight={
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/admin/estoque')}
            title="Alertas administrativos"
            className="relative w-10 h-10 rounded-xl bg-[#13161C] border border-[#FAF8F5]/10 hover:border-[#C9A449]/60 flex items-center justify-center text-[#FAF8F5] cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-[#C9A449] text-[#080A0C] text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                {unread}
              </span>
            )}
          </button>
          <div className="hidden sm:block text-right">
            <p className="text-xs font-semibold text-[#FAF8F5] leading-tight">{currentAdmin.name}</p>
            <p className="text-[11px] text-[#E2C675] leading-tight">{currentAdmin.role}</p>
          </div>
          <PortraitAvatar name={currentAdmin.name} size="sm" />
        </div>
      }
      footer={(helpers) => (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => handleBackToHome(helpers)}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-[#E2C675] hover:text-[#FAF8F5] hover:bg-[#C9A449]/12 border border-[#C9A449]/30 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate font-medium">Voltar ao início</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout(helpers)}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-red-300 hover:text-red-200 hover:bg-red-500/12 border border-red-500/25 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="truncate font-medium">Sair</span>
          </button>
        </div>
      )}
    >
      {children}
    </ShellBase>
  );
};
