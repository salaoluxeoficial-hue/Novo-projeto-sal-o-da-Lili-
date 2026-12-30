import React, { Suspense, lazy } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { MiniStoreProvider } from './context/MiniStoreContext';
import { SupabaseProvider } from './context/SupabaseContext';
import { InactivityProvider } from './context/InactivityContext';
import { PWAProvider } from './context/PWAContext';
import { ToastContainer } from './components/ui/Common';
import { PWAInstallModal, OfflineIndicator } from './components/ui/PWAInstallModal';
import { ClientShell, ClientPanelShell, ProShell, AdminShell } from './components/layout/Shells';

// Entry
import { SplashPage } from './pages/client/SplashPage';

// Public & Client Area
import { HomePage } from './pages/client/HomePage';
import { ServicesPage, ServiceDetailPage } from './pages/client/ServicesPages';
import { ProfessionalsPage, ProfessionalDetailPage } from './pages/client/ProfessionalsPages';
import { BookingPage } from './pages/client/BookingPage';
import { ProductsPage, ProductDetailPage, CartPage } from './pages/client/ProductsPages';
import { MiniStoresDirectoryPage, MiniStoreDetailPage } from './pages/client/MiniStoresPages';
import { ClientProfileHub } from './pages/client/ClientProfileHub';
import {
  PromotionsPage,
  AuthClientPage,
  NotificationsPage,
  ContactPage,
} from './pages/client/ClientExtrasPages';
import { SocialPage } from './pages/client/SocialPage';

// Lazy-loaded Professional Portal (excluded from initial public bundle)
const ProLoginPage = lazy(() =>
  import('./pages/professional/ProLoginPage').then((m) => ({ default: m.ProLoginPage }))
);
const ProDashboardPage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProDashboardPage }))
);
const ProSchedulePage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProSchedulePage }))
);
const ProClientsPage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProClientsPage }))
);
const ProAttendancesPage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProAttendancesPage }))
);
const ProOrdersPage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProOrdersPage }))
);
const ProCommissionsPage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProCommissionsPage }))
);
const ProGoalsPage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProGoalsPage }))
);
const ProNotificationsPage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProNotificationsPage }))
);
const ProProfilePage = lazy(() =>
  import('./pages/professional/ProPortalPages').then((m) => ({ default: m.ProProfilePage }))
);

// Lazy-loaded Admin Panel (excluded from initial public bundle)
const AdminLoginPage = lazy(() =>
  import('./pages/admin/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardAgenda').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminAgendaPage = lazy(() =>
  import('./pages/admin/AdminDashboardAgenda').then((m) => ({ default: m.AdminAgendaPage }))
);
const AdminClientsPage = lazy(() =>
  import('./pages/admin/AdminPeopleServices').then((m) => ({ default: m.AdminClientsPage }))
);
const AdminProfessionalsPage = lazy(() =>
  import('./pages/admin/AdminPeopleServices').then((m) => ({ default: m.AdminProfessionalsPage }))
);
const AdminServicesPage = lazy(() =>
  import('./pages/admin/AdminPeopleServices').then((m) => ({ default: m.AdminServicesPage }))
);
const AdminProductsPage = lazy(() =>
  import('./pages/admin/AdminInventoryMedia').then((m) => ({ default: m.AdminProductsPage }))
);
const AdminStockPage = lazy(() =>
  import('./pages/admin/AdminInventoryMedia').then((m) => ({ default: m.AdminStockPage }))
);
const AdminBannersPage = lazy(() =>
  import('./pages/admin/AdminInventoryMedia').then((m) => ({ default: m.AdminBannersPage }))
);
const AdminGalleryPage = lazy(() =>
  import('./pages/admin/AdminInventoryMedia').then((m) => ({ default: m.AdminGalleryPage }))
);
const AdminFinancePage = lazy(() =>
  import('./pages/admin/AdminFinanceSettings').then((m) => ({ default: m.AdminFinancePage }))
);
const AdminPaymentsPage = lazy(() =>
  import('./pages/admin/AdminFinanceSettings').then((m) => ({ default: m.AdminPaymentsPage }))
);
const AdminPromotionsPage = lazy(() =>
  import('./pages/admin/AdminFinanceSettings').then((m) => ({ default: m.AdminPromotionsPage }))
);
const AdminReportsPage = lazy(() =>
  import('./pages/admin/AdminFinanceSettings').then((m) => ({ default: m.AdminReportsPage }))
);
const AdminUsersPage = lazy(() =>
  import('./pages/admin/AdminFinanceSettings').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminFinanceSettings').then((m) => ({ default: m.AdminSettingsPage }))
);
const AdminSocialPage = lazy(() =>
  import('./pages/admin/AdminSocialPage').then((m) => ({ default: m.AdminSocialPage }))
);
const AdminMiniStoresPage = lazy(() =>
  import('./pages/admin/AdminMiniStoresPage').then((m) => ({ default: m.AdminMiniStoresPage }))
);

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-[#080A0C] text-[#FAF8F5] flex items-center justify-center p-6">
    <div className="w-7 h-7 rounded-full border-2 border-[#C9A449]/30 border-t-[#C9A449] animate-spin" />
  </div>
);

const BookingRouteShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentClient } = useApp();
  return currentClient ? <ClientPanelShell>{children}</ClientPanelShell> : <ClientShell>{children}</ClientShell>;
};

export default function App() {
  return (
    <SupabaseProvider>
      <AppProvider>
        <MiniStoreProvider>
          <PWAProvider>
            <HashRouter>
              <InactivityProvider>
                <Suspense fallback={<RouteFallback />}>
                  <Routes>
                    {/* Opening Splash -> directly to public showcase */}
                    <Route path="/" element={<SplashPage />} />
                    <Route path="/acesso" element={<Navigate to="/inicio" replace />} />

                    {/* Public Showcase & Store Routes (only area with public mobile footer) */}
                    <Route path="/inicio" element={<ClientShell><HomePage /></ClientShell>} />
                    <Route path="/servicos" element={<ClientShell><ServicesPage /></ClientShell>} />
                    <Route path="/servicos/:id" element={<ClientShell><ServiceDetailPage /></ClientShell>} />
                    <Route path="/profissionais" element={<ClientShell><ProfessionalsPage /></ClientShell>} />
                    <Route path="/profissionais/:id" element={<ClientShell><ProfessionalDetailPage /></ClientShell>} />
                    <Route path="/produtos" element={<ClientShell><ProductsPage /></ClientShell>} />
                    <Route path="/produtos/:id" element={<ClientShell><ProductDetailPage /></ClientShell>} />
                    <Route path="/achadinhos" element={<ClientShell><MiniStoresDirectoryPage /></ClientShell>} />
                    <Route path="/achadinhos/:slug" element={<ClientShell><MiniStoreDetailPage /></ClientShell>} />
                    <Route path="/carrinho" element={<ClientShell><CartPage /></ClientShell>} />
                    <Route path="/promocoes" element={<ClientShell><PromotionsPage /></ClientShell>} />
                    <Route path="/notificacoes" element={<ClientShell><NotificationsPage /></ClientShell>} />
                    <Route path="/contato" element={<ClientShell><ContactPage /></ClientShell>} />
                    <Route path="/redes-sociais" element={<ClientShell><SocialPage /></ClientShell>} />

                    {/* Isolated Client Panel (NO public bottom bar, NO public store/services menu) */}
                    <Route path="/perfil" element={<ClientPanelShell><ClientProfileHub /></ClientPanelShell>} />
                    <Route path="/agendamento" element={<BookingRouteShell><BookingPage /></BookingRouteShell>} />
                    <Route path="/meus-horarios" element={<Navigate to="/perfil?aba=agenda" replace />} />
                    <Route path="/entrar" element={<AuthClientPage />} />

                    {/* Isolated Professional Portal (NO public bottom bar) */}
                    <Route path="/profissional/login" element={<ProLoginPage />} />
                    <Route path="/profissional" element={<ProShell><ProDashboardPage /></ProShell>} />
                    <Route path="/profissional/agenda" element={<ProShell><ProSchedulePage /></ProShell>} />
                    <Route path="/profissional/clientes" element={<ProShell><ProClientsPage /></ProShell>} />
                    <Route path="/profissional/atendimentos" element={<ProShell><ProAttendancesPage /></ProShell>} />
                    <Route path="/profissional/pedidos" element={<ProShell><ProOrdersPage /></ProShell>} />
                    <Route path="/profissional/comissoes" element={<ProShell><ProCommissionsPage /></ProShell>} />
                    <Route path="/profissional/metas" element={<ProShell><ProGoalsPage /></ProShell>} />
                    <Route path="/profissional/notificacoes" element={<ProShell><ProNotificationsPage /></ProShell>} />
                    <Route path="/profissional/perfil" element={<ProShell><ProProfilePage /></ProShell>} />

                    {/* Isolated Admin Panel (NO public bottom bar) */}
                    <Route path="/admin/login" element={<AdminLoginPage />} />
                    <Route path="/admin" element={<AdminShell><AdminDashboardPage /></AdminShell>} />
                    <Route path="/admin/agenda" element={<AdminShell><AdminAgendaPage /></AdminShell>} />
                    <Route path="/admin/clientes" element={<AdminShell><AdminClientsPage /></AdminShell>} />
                    <Route path="/admin/profissionais" element={<AdminShell><AdminProfessionalsPage /></AdminShell>} />
                    <Route path="/admin/servicos" element={<AdminShell><AdminServicesPage /></AdminShell>} />
                    <Route path="/admin/produtos" element={<AdminShell><AdminProductsPage /></AdminShell>} />
                    <Route path="/admin/lojinhas" element={<AdminShell><AdminMiniStoresPage /></AdminShell>} />
                    <Route path="/admin/estoque" element={<AdminShell><AdminStockPage /></AdminShell>} />
                    <Route path="/admin/banners" element={<AdminShell><AdminBannersPage /></AdminShell>} />
                    <Route path="/admin/galeria" element={<AdminShell><AdminGalleryPage /></AdminShell>} />
                    <Route path="/admin/financeiro" element={<AdminShell><AdminFinancePage /></AdminShell>} />
                    <Route path="/admin/pagamentos" element={<AdminShell><AdminPaymentsPage /></AdminShell>} />
                    <Route path="/admin/promocoes" element={<AdminShell><AdminPromotionsPage /></AdminShell>} />
                    <Route path="/admin/relatorios" element={<AdminShell><AdminReportsPage /></AdminShell>} />
                    <Route path="/admin/usuarios" element={<AdminShell><AdminUsersPage /></AdminShell>} />
                    <Route path="/admin/redes-sociais" element={<AdminShell><AdminSocialPage /></AdminShell>} />
                    <Route path="/admin/configuracoes" element={<AdminShell><AdminSettingsPage /></AdminShell>} />

                    {/* Fallback */}
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
                <ToastContainer />
                <PWAInstallModal />
                <OfflineIndicator />
              </InactivityProvider>
            </HashRouter>
          </PWAProvider>
        </MiniStoreProvider>
      </AppProvider>
    </SupabaseProvider>
  );
}
