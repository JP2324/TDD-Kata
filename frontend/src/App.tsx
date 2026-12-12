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
import { AdminEventsPlaceholderPage } from './pages/AdminEventsPlaceholderPage';
import { EventsPage } from './pages/EventsPage';
import { LoginPage } from './pages/LoginPage';
import { MyBookingsPlaceholderPage } from './pages/MyBookingsPlaceholderPage';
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
              <Navbar />
              <Routes>
                <Route element={<ProtectedRoute />}>
                  <Route path="/" element={<EventsPage />} />
                  <Route path="/my-bookings" element={<MyBookingsPlaceholderPage />} />
                </Route>
                <Route element={<AdminRoute />}>
                  <Route path="/admin/events" element={<AdminEventsPlaceholderPage />} />
                </Route>
                <Route element={<GuestRoute />}>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                </Route>
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
              <ToastContainer />
            </div>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
