import React from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAgency } from '@/context/AgencyContext';
import { useAgencyAuth } from '@/context/AgencyAuthContext';
import TripPlanner from '@/pages/TripPlanner';

/**
 * Agency trip creation inside the workspace shell.
 */
const AgencyTripPlanner: React.FC = () => {
  const { activeAgency, activeAgencyId, loading } = useAgency();
  const { user } = useAgencyAuth();

  if (loading && !activeAgency) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading agency workspace...
      </div>
    );
  }
  const role = activeAgency?.role;
  if (!activeAgencyId || !activeAgency || !user || !['owner', 'admin', 'planner'].some((allowed) => allowed === role)) {
    return <Navigate to="/agency/trips" replace />;
  }

  return (
    <TripPlanner
      agencyId={activeAgencyId}
      agencyName={activeAgency.name}
      agencyAccountId={user._id}
      embedded
    />
  );
};

export default AgencyTripPlanner;
