/**
 * @fileoverview Point d'entrée principal de l'application React
 * 
 * Configure React, le routage, et l'état global
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GoogleOAuthProvider } from '@react-oauth/google';
import './presentation/styles/index.css';

// Stores
import { useAuthStore } from './app/store/authStore';
import { AuthStatus } from './shared/types/auth.types';

// Pages
import LoginPage from './presentation/pages/auth/LoginPage';
import RegisterPage from './presentation/pages/auth/RegisterPage';
import OAuthCallback from './presentation/pages/auth/OAuthCallback';

// Composants
import LoadingSpinner from './presentation/components/common/LoadingSpinner';

// Configuration React Query
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      gcTime: 10 * 60 * 1000, // 10 minutes
    },
  },
});

// Configuration Google OAuth
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || 'your-google-client-id';

/**
 * @component AuthInitializer
 * @description Centralize auth initialization at app level
 * @rationale Prevents double initialization from PublicRoute + ProtectedRoute
 */
const AuthInitializer: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { actions } = useAuthStore();
  const [isInitialized, setIsInitialized] = React.useState(false);

  React.useEffect(() => {
    actions.initializeAuth().finally(() => setIsInitialized(true));
  }, []); // Empty deps - run once only

  if (!isInitialized) {
    return <LoadingSpinner />;
  }

  return <>{children}</>;
};

/**
 * @component ProtectedRoute
 * @description Route guard for authenticated users only
 * @architecture Clean separation: only checks status, doesn't initialize
 
//COMMENTED OUT FOR NOW - NO PROTECTED ROUTES YET
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const status = useAuthStore(state => state.status);

  // Show loading during auth process
  if (status === AuthStatus.LOADING) {
    return <LoadingSpinner />;
  }

  // Redirect to login if not authenticated
  if (status !== AuthStatus.AUTHENTICATED) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};*/

/**
 * @component PublicRoute
 * @description Route guard that redirects authenticated users to /game
 * @architecture Clean separation: only checks status, doesn't initialize
 */
const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const status = useAuthStore(state => state.status);

  // Show loading during auth process
  if (status === AuthStatus.LOADING) {
    return <LoadingSpinner />;
  }

  // Redirect to game if already authenticated
  if (status === AuthStatus.AUTHENTICATED) {
    return <Navigate to="/game" replace />;
  }

  return <>{children}</>;
};

function App() {
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <QueryClientProvider client={queryClient}>
        <Router>
          <AuthInitializer>
            <div className="App">
              <Routes>
              {/* Routes publiques */}
              <Route
                path="/login"
                element={
                  <PublicRoute>
                    <LoginPage />
                  </PublicRoute>
                }
              />
              <Route
                path="/register"
                element={
                  <PublicRoute>
                    <RegisterPage />
                  </PublicRoute>
                }
              />

              {/* OAuth Callback - Route publique sans protection */}
              <Route
                path="/auth/callback/:provider"
                element={<OAuthCallback />}
              />

              {/* Routes protégées (exemples)
              <Route
                path="/rooms"
                element={
                  <ProtectedRoute>
                    <RoomSelectionPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/game/lobby/:roomId"
                element={
                  <ProtectedRoute>
                    <GameLobbyPage />
                  </ProtectedRoute>
                }
              />*/}

              {/* Route par défaut */}
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </div>
          </AuthInitializer>
        </Router>
      </QueryClientProvider>
    </GoogleOAuthProvider>
  );
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('Élément racine introuvable: #root');
}

createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

