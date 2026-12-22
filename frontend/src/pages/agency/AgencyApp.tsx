import React from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AgencyProvider } from '@/context/AgencyContext';
import { useAgencyAuth } from '@/context/AgencyAuthContext';
import AgencyLayout from './AgencyLayout';
import AgencyPasswordChange from './AgencyPasswordChange';

/**
 * `/agency/*` gate (PA0).
 *
 * The backend feature flag is authoritative; while the probe is in flight we
 * show a neutral loader, and when it is off we never mount the shell or call
 * any agency API. Access requires an *agency* session — a personal session
 * alone is not enough. A provisioned owner with a temporary password must set
 * a new one before the tenant API becomes reachable.
 */
const AgencyApp: React.FC = () => {
  const { isAuthenticated, loading, mustChangePassword } = useAgencyAuth();

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-muted dark:bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking agency workspace...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/agency/login" replace />;
  }

  if (mustChangePassword) {
    return <AgencyPasswordChange forced />;
  }

  return (
    <AgencyProvider>
      <AgencyLayout />
    </AgencyProvider>
  );
};

export default AgencyApp;
