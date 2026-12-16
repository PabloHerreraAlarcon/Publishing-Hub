import { useCallback, useState } from 'react';
import { BrowserRouter, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import { useTheme, type ThemeMode } from './hooks/useTheme';
import { ToastStack, type ToastMessage } from './components/Toast';
import { ManagerDashboardPage } from './pages/ManagerDashboardPage';
import { ClientPortalPage } from './pages/ClientPortalPage';
import { LoginPage } from './pages/LoginPage';
import { AuthProvider, useAuth } from './context/AuthContext';

function FullScreenSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex items-center gap-3 text-sm font-medium text-zinc-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-400 border-t-transparent" />
        Verificando sesión...
      </div>
    </div>
  );
}

function NoAccessScreen() {
  const { user, logout } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center px-4 text-center">
      <div className="surface-card max-w-md rounded-3xl p-8">
        <h1 className="font-display text-xl font-bold text-zinc-900 dark:text-zinc-100">
          Sin empresas asignadas todavía
        </h1>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          Tu cuenta ({user?.email}) está activa, pero aún no tiene una empresa vinculada. Pídele a tu Growth &amp; Content Manager que te asigne acceso.
        </p>
        <button
          type="button"
          onClick={() => logout()}
          className="btn-tactile mt-5 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}

function AppRoutes({
  theme,
  toggleTheme,
  pushToast,
}: {
  theme: ThemeMode;
  toggleTheme: () => void;
  pushToast: (type: ToastMessage['type'], text: string) => void;
}) {
  const { user, accessibleClients, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenSpinner />;

  const redirectParam = encodeURIComponent(location.pathname + location.search);

  return (
    <Routes>
      <Route
        path="/login"
        element={
          user ? (
            user.global_role === 'admin' || user.global_role === 'manager' ? (
              <Navigate to="/" replace />
            ) : accessibleClients.length > 0 ? (
              <Navigate to={`/c/${accessibleClients[0].share_token}`} replace />
            ) : (
              <Navigate to="/sin-acceso" replace />
            )
          ) : (
            <LoginPage theme={theme} onToggleTheme={toggleTheme} />
          )
        }
      />

      <Route
        path="/"
        element={
          !user ? (
            <Navigate to="/login" replace />
          ) : user.global_role === 'admin' || user.global_role === 'manager' ? (
            <ManagerDashboardPage
              theme={theme}
              onToggleTheme={toggleTheme}
              onToast={pushToast}
            />
          ) : accessibleClients.length > 0 ? (
            <Navigate to={`/c/${accessibleClients[0].share_token}`} replace />
          ) : (
            <Navigate to="/sin-acceso" replace />
          )
        }
      />

      <Route
        path="/c/:shareToken"
        element={
          !user ? (
            <Navigate to={`/login?redirect=${redirectParam}`} replace />
          ) : (
            <ClientPortalPage
              theme={theme}
              onToggleTheme={toggleTheme}
              onToast={pushToast}
            />
          )
        }
      />

      <Route
        path="/sin-acceso"
        element={!user ? <Navigate to="/login" replace /> : <NoAccessScreen />}
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (type: ToastMessage['type'], text: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
      setTimeout(() => dismissToast(id), 3600);
    },
    [dismissToast]
  );

  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes theme={theme} toggleTheme={toggleTheme} pushToast={pushToast} />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
