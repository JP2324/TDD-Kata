import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { getApiBaseUrl } from './api/client';
import { AdminRoute } from './components/AdminRoute';
import { ConfigErrorScreen } from './components/ConfigErrorScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GuestRoute } from './components/GuestRoute';
import { Navbar } from './components/Navbar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ToastContainer } from './components/ToastContainer';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AdminEventsPage } from './pages/AdminEventsPage';
import { EventsPage } from './pages/EventsPage';
import { LoginPage } from './pages/LoginPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterPage } from './pages/RegisterPage';

export function App() {
  if (!getApiBaseUrl()) {
    return <ConfigErrorScreen variableName="VITE_API_BASE_URL" />;
  }

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <div className="min-h-screen bg-neutral-50 text-neutral-900">
              <a
                href="#main-content"
                onClick={() => document.getElementById('main-content')?.focus()}
                className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-brand-700 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
              >
                Skip to main content
              </a>
              <Navbar />
              <main id="main-content" tabIndex={-1} className="focus:outline-none">
                <Routes>
                  <Route element={<ProtectedRoute />}>
                    <Route path="/" element={<EventsPage />} />
                    <Route path="/my-bookings" element={<MyBookingsPage />} />
                  </Route>
                  <Route element={<AdminRoute />}>
                    <Route path="/admin/events" element={<AdminEventsPage />} />
                  </Route>
                  <Route element={<GuestRoute />}>
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                  </Route>
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </main>
              <ToastContainer />
            </div>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
