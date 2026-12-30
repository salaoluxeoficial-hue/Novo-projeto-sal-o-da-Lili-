import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Clock, ShieldAlert } from 'lucide-react';
import { useApp } from './AppContext';
import { useSupabase } from './SupabaseContext';
import { GhostButton, GoldButton } from '../components/ui/Common';

const STORAGE_ACTIVITY_KEY = 'bs_last_activity_at';
const WARNING_BEFORE_MS = 60_000; // 1 minute before lock

type LockedPanelType = 'admin' | 'professional' | 'client' | null;

interface InactivityContextValue {
  resetActivity: () => void;
  timeoutMinutes: number;
}

const InactivityContext = createContext<InactivityContextValue | null>(null);

function readStoredActivity(): number {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_ACTIVITY_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  } catch {
    // Ignore storage issues
  }
  return Date.now();
}

function writeStoredActivity(ts: number): void {
  try {
    window.sessionStorage.setItem(STORAGE_ACTIVITY_KEY, String(ts));
  } catch {
    // Ignore storage issues
  }
}

export const InactivityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    settings,
    currentAdmin,
    currentPro,
    currentClient,
    logoutAdmin,
    logoutPro,
    logoutClient,
  } = useApp();
  const { session, signOut } = useSupabase();
  const location = useLocation();
  const navigate = useNavigate();

  const timeoutMinutes = Math.min(120, Math.max(2, Number(settings.idleTimeoutMinutes) || 15));
  const timeoutMs = timeoutMinutes * 60_000;

  const hasActiveSession = Boolean(currentAdmin || currentPro || currentClient || session);
  const lastActivityRef = useRef<number>(readStoredActivity());
  const [warningSeconds, setWarningSeconds] = useState<number | null>(null);
  const [lockedPanel, setLockedPanel] = useState<LockedPanelType>(null);

  const detectPanel = useCallback((): LockedPanelType => {
    if (currentAdmin || location.pathname.startsWith('/admin')) return 'admin';
    if (currentPro || location.pathname.startsWith('/profissional')) return 'professional';
    if (currentClient || location.pathname.startsWith('/perfil') || location.pathname.startsWith('/agendamento')) {
      return 'client';
    }
    return null;
  }, [currentAdmin, currentPro, currentClient, location.pathname]);

  const resetActivity = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    writeStoredActivity(now);
    setWarningSeconds(null);
  }, []);

  // Reset clock cleanly when a fresh session starts
  useEffect(() => {
    if (hasActiveSession && !lockedPanel) {
      resetActivity();
    } else if (!hasActiveSession) {
      setWarningSeconds(null);
    }
  }, [hasActiveSession, lockedPanel, resetActivity]);

  const triggerLock = useCallback(() => {
    const target = detectPanel() || 'client';
    setWarningSeconds(null);
    setLockedPanel(target);
    try {
      const key =
        target === 'admin'
          ? 'bs_last_route_admin'
          : target === 'professional'
          ? 'bs_last_route_pro'
          : 'bs_last_route_client';
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage issues
    }
    if (target === 'admin') logoutAdmin();
    else if (target === 'professional') logoutPro();
    else logoutClient();
    if (session) void signOut();
  }, [detectPanel, logoutAdmin, logoutPro, logoutClient, session, signOut]);

  useEffect(() => {
    if (!hasActiveSession || lockedPanel) return;

    let throttleAt = 0;
    const onUserActivity = () => {
      const now = Date.now();
      if (now - throttleAt < 1000) return;
      throttleAt = now;
      lastActivityRef.current = now;
      writeStoredActivity(now);
      setWarningSeconds((prev) => (prev !== null ? null : prev));
    };

    const checkTimeout = () => {
      const stored = readStoredActivity();
      if (stored > lastActivityRef.current) lastActivityRef.current = stored;
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = timeoutMs - elapsed;

      if (remaining <= 0) {
        triggerLock();
        return;
      }
      if (remaining <= WARNING_BEFORE_MS) {
        setWarningSeconds(Math.max(1, Math.ceil(remaining / 1000)));
      } else {
        setWarningSeconds((prev) => (prev !== null ? null : prev));
      }
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'];
    events.forEach((ev) => window.addEventListener(ev, onUserActivity, { passive: true }));

    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkTimeout();
    };
    window.addEventListener('focus', checkTimeout);
    document.addEventListener('visibilitychange', onVisibility);

    const interval = window.setInterval(checkTimeout, 5000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onUserActivity));
      window.removeEventListener('focus', checkTimeout);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [hasActiveSession, lockedPanel, timeoutMs, triggerLock]);

  const handleReauth = () => {
    const target = lockedPanel;
    setLockedPanel(null);
    resetActivity();
    if (target === 'admin') navigate('/admin/login', { replace: true });
    else if (target === 'professional') navigate('/profissional/login', { replace: true });
    else navigate('/entrar', { replace: true });
  };

  const handleReturnHome = () => {
    setLockedPanel(null);
    resetActivity();
    navigate('/inicio', { replace: true });
  };

  return (
    <InactivityContext.Provider value={{ resetActivity, timeoutMinutes }}>
      {children}

      {/* 1-minute warning modal */}
      {warningSeconds !== null && !lockedPanel && hasActiveSession && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4">
          <div className="surface-3d rounded-3xl p-6 max-w-sm w-full space-y-4 text-center border-[#C9A449]/50">
            <span className="w-12 h-12 rounded-2xl gold-icon-3d flex items-center justify-center mx-auto">
              <Clock className="w-6 h-6 text-[#080A0C]" />
            </span>
            <div className="space-y-1.5">
              <h3 className="text-lg font-serif text-[#FAF8F5]">Sessão prestes a bloquear</h3>
              <p className="text-xs text-[#C8CBD1] leading-relaxed">
                Por inatividade, seu painel será bloqueado em{' '}
                <strong className="font-mono text-[#E2C675]">{warningSeconds}s</strong>.
                Seus dados salvos serão preservados.
              </p>
            </div>
            <GoldButton fullWidth onClick={resetActivity}>
              Continuar conectado
            </GoldButton>
          </div>
        </div>
      )}

      {/* Lock screen after timeout */}
      {lockedPanel && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#080A0C]/95 backdrop-blur-md px-4">
          <div className="surface-3d rounded-3xl p-6 sm:p-8 max-w-sm w-full space-y-5 text-center border-[#C9A449]/55">
            <span className="w-14 h-14 rounded-2xl gold-icon-3d flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7 text-[#080A0C]" />
            </span>
            <div className="space-y-2">
              <h2 className="text-xl font-serif text-[#FAF8F5]">Painel bloqueado</h2>
              <p className="text-xs text-[#A7ABB2] leading-relaxed">
                Sua sessão foi encerrada após {timeoutMinutes} minutos sem atividade. Faça login novamente para continuar.
              </p>
            </div>
            <div className="space-y-2.5">
              <GoldButton fullWidth onClick={handleReauth}>
                Entrar novamente
              </GoldButton>
              <GhostButton size="sm" className="w-full" onClick={handleReturnHome}>
                Voltar à tela inicial
              </GhostButton>
            </div>
          </div>
        </div>
      )}
    </InactivityContext.Provider>
  );
};

export const useInactivity = (): InactivityContextValue => {
  const ctx = useContext(InactivityContext);
  if (!ctx) throw new Error('useInactivity must be used inside InactivityProvider');
  return ctx;
};
