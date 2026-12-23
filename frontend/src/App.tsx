import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AuthProvider } from "./context/UserContext";
import { PartnerRoute } from "./components/PartnerAccess";
import { PlatformAuthProvider } from "./context/PlatformAuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { RouteMeta } from "./components/RouteMeta";
import ProtectedRoute from "./components/ProtectedRoute";
import ErrorBoundary from "./components/ErrorBoundary";
import WaytowalkLoader from "./components/brand/WaytowalkLoader";
import { queryClient } from "./lib/queryClient";

// Lazy-loaded route pages for production code-splitting
const Landing = lazy(() => import("./pages/Landing"));
const Auth = lazy(() => import("./pages/Auth"));
const Terms = lazy(() => import("./pages/Terms"));
const Privacy = lazy(() => import("./pages/Privacy"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const TripPlanner = lazy(() => import("./pages/TripPlanner"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const SharedTrip = lazy(() => import("./pages/SharedTrip"));
const FellowshipChat = lazy(() => import("./pages/FellowshipChat"));
const Fellowships = lazy(() => import("./pages/Fellowships"));
const Invitation = lazy(() => import("./pages/Invitation"));
const FellowshipDraft = lazy(() => import("./pages/FellowshipDraft"));
const TravelerProfile = lazy(() => import("./pages/TravelerProfile"));
const Guidelines = lazy(() => import("./pages/Guidelines"));
const DesignSystem = lazy(() => import("./pages/DesignSystem"));
const Explore = lazy(() => import("./pages/Explore"));
const GalleryTrip = lazy(() => import("./pages/GalleryTrip"));
const EventDetail = lazy(() => import("./pages/EventDetail"));
const Agencies = lazy(() => import("./pages/Agencies"));
const AgencyApply = lazy(() => import("./pages/AgencyApply"));
const AgencyApplicationStatus = lazy(() => import("./pages/AgencyApplicationStatus"));
const AgencyVerifyEmail = lazy(() => import("./pages/AgencyVerifyEmail"));
const AgencyProfile = lazy(() => import("./pages/AgencyProfile"));
const ProposalShare = lazy(() => import("./pages/ProposalShare"));
const ConversationPage = lazy(() => import("./pages/ConversationPage"));
const Enquiries = lazy(() => import("./pages/Enquiries"));
const MyProposals = lazy(() => import("./pages/MyProposals"));
const InviteAccept = lazy(() => import("./pages/InviteAccept"));
const Profile = lazy(() => import("./pages/Profile"));
const AgencyApp = lazy(() => import("./pages/agency/AgencyApp"));
const AgencyLogin = lazy(() => import("./pages/agency/AgencyLogin"));
const AgencyOverview = lazy(() => import("./pages/agency/AgencyOverview"));
const AgencyOnboarding = lazy(() => import("./pages/agency/AgencyOnboarding"));
const AgencyTeam = lazy(() => import("./pages/agency/AgencyTeam"));
const AgencySettings = lazy(() => import("./pages/agency/AgencySettings"));
const AgencyClients = lazy(() => import("./pages/agency/AgencyClients"));
const AgencyEnquiries = lazy(() => import("./pages/agency/AgencyEnquiries"));
const AgencyTemplates = lazy(() => import("./pages/agency/AgencyTemplates"));
const AgencyTrips = lazy(() => import("./pages/agency/AgencyTrips"));
const AgencyEvents = lazy(() => import("./pages/agency/AgencyEvents"));
const AgencyTripPlanner = lazy(() => import("./pages/agency/AgencyTripPlanner"));
const AgencyOperations = lazy(() => import("./pages/agency/AgencyOperations"));
const AgencyInviteAccept = lazy(() => import("./pages/agency/AgencyInviteAccept"));
const AgencyActivate = lazy(() => import("./pages/agency/AgencyActivate"));
const AdminApp = lazy(() => import("./pages/admin/AdminApp"));
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminAccount = lazy(() => import("./pages/admin/AdminAccount"));
const AdminAccounts = lazy(() => import("./pages/admin/AdminAccounts"));
const AdminAgencies = lazy(() => import("./pages/admin/AdminAgencies"));
const AdminAgencyRecord = lazy(() => import("./pages/admin/AdminAgencyRecord"));
const AdminApplications = lazy(() => import("./pages/admin/AdminApplications"));
const AdminReports = lazy(() => import("./pages/admin/AdminReports"));
const AdminPlatformAdmins = lazy(() => import("./pages/admin/AdminPlatformAdmins"));
const AdminAudit = lazy(() => import("./pages/admin/AdminAudit"));
const NotFound = lazy(() => import("./pages/NotFound"));

const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <WaytowalkLoader />
  </div>
);

// The public homepage should never bootstrap a session or subscribe to user data.
function RouteSession({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return pathname === "/" ? children : <AuthProvider>{children}</AuthProvider>;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ErrorBoundary>
      <TooltipProvider>
        <BrowserRouter>
          <ThemeProvider>
            <Toaster />
            <RouteMeta />
            <RouteSession>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  <Route path="/" element={<Landing />} />
                  <Route path="/auth" element={<Auth />} />
                  <Route path="/fellowships" element={<Fellowships />} />
                  <Route path="/fellowships/:id" element={<Invitation />} />
                  <Route path="/fellowships/new" element={<FellowshipDraft />} />
                  <Route path="/fellowships/:id/chat" element={<ProtectedRoute><FellowshipChat /></ProtectedRoute>} />
                  <Route path="/fellowships/:id/plan" element={<ProtectedRoute><TripPlanner /></ProtectedRoute>} />
                  <Route path="/fellowships/:id/edit" element={<ProtectedRoute><FellowshipDraft /></ProtectedRoute>} />
                  {/* Phase 1B: public policies linked from sign-up consent. */}
                  <Route path="/terms" element={<Terms />} />
                  <Route path="/privacy" element={<Privacy />} />
                  {/* P1: self-service personal reset. Agency and platform
                      accounts are reset by their owner or an operator. */}
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password/:token" element={<ResetPassword />} />
                  <Route
                    path="/plan"
                    element={
                      <ProtectedRoute>
                        <TripPlanner />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/shared/:shareId" element={<SharedTrip />} />
                  {/* Milestone 8 G2: public traveler identity — no session needed. */}
                  <Route path="/travelers/:handle" element={<TravelerProfile />} />
                  <Route path="/guidelines" element={<Guidelines />} />
                  {/* Review surface for the shared primitives (C-13). */}
                  <Route path="/design" element={<DesignSystem />} />
                  {/* Milestone 8 G3: anonymous gallery. The nav entry waits for a
                      content threshold; these routes stay reachable by URL. */}
                  <Route path="/explore" element={<Explore />} />
                  {/* M10 E1: an agency event, reachable from Explore and the
                      agency page. Anonymous, with the interest form on the page. */}
                  <Route path="/explore/events/:eventId" element={<EventDetail />} />
                  <Route path="/explore/:tripId" element={<GalleryTrip />} />
                  {/* Milestone 9 D3: anonymous agency directory. The nav entry
                      waits for five published profiles; these routes do not. */}
                  <Route path="/agencies" element={<Agencies />} />
                  {/* PA6: public "join as an agency" form. Reviewed by a platform
                      admin; approval provisions the tenant, not this page. */}
                  <Route path="/agencies/apply" element={<AgencyApply />} />
                  <Route path="/agencies/apply/status/:token" element={<AgencyApplicationStatus />} />
                  <Route path="/agencies/verify-email/:token" element={<AgencyVerifyEmail />} />
                  <Route path="/agencies/:slug" element={<AgencyProfile />} />
                  <Route path="/proposal/:token" element={<ProposalShare />} />
                  {/* M9 D8: the guest's private thread. */}
                  <Route path="/conversation/:token" element={<ConversationPage />} />
                  <Route path="/invite/:token" element={<InviteAccept />} />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <Dashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <Profile />
                      </ProtectedRoute>
                    }
                  />
                  {/* M9 D8: a signed-in traveller's thread and comparison. */}
                  <Route
                    path="/enquiries"
                    element={
                      <ProtectedRoute>
                        <Enquiries />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/enquiry/:enquiryId"
                    element={
                      <ProtectedRoute>
                        <ConversationPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/proposals"
                    element={
                      <ProtectedRoute>
                        <MyProposals />
                      </ProtectedRoute>
                    }
                  />
                  {/* PA0: agency pages use the separate `agency_token` realm. A
                      personal session is never accepted as an agency session. */}
                  <Route
                    path="/agency/login"
                    element={
                      <PartnerRoute>
                        <AgencyLogin />
                      </PartnerRoute>
                    }
                  />
                  <Route
                    path="/agency/invite/:token"
                    element={
                      <PartnerRoute>
                        <AgencyInviteAccept />
                      </PartnerRoute>
                    }
                  />
                  <Route
                    path="/agency/activate/:token"
                    element={
                      <PartnerRoute>
                        <AgencyActivate />
                      </PartnerRoute>
                    }
                  />
                  <Route
                    path="/agency"
                    element={
                      <PartnerRoute>
                        <AgencyApp />
                      </PartnerRoute>
                    }
                  >
                    <Route index element={<AgencyOverview />} />
                    <Route path="onboarding" element={<AgencyOnboarding />} />
                    <Route path="trips" element={<AgencyTrips />} />
                    <Route path="trips/new" element={<AgencyTripPlanner />} />
                    <Route path="trips/:tripId" element={<AgencyTrips />} />
                    <Route path="events" element={<AgencyEvents />} />
                    <Route path="clients" element={<AgencyClients />} />
                    <Route path="enquiries" element={<AgencyEnquiries />} />
                    <Route path="templates" element={<AgencyTemplates />} />
                    <Route path="team" element={<AgencyTeam />} />
                    <Route path="operations" element={<AgencyOperations />} />
                    <Route path="settings" element={<AgencySettings />} />
                  </Route>
                  {/* PA1: the platform realm is a third, fully separate front
                      door. `/admin` never accepts a personal or agency session. */}
                  <Route
                    path="/admin/login"
                    element={
                      <PlatformAuthProvider>
                        <AdminLogin />
                      </PlatformAuthProvider>
                    }
                  />
                  <Route
                    path="/admin"
                    element={
                      <PlatformAuthProvider>
                        <AdminApp />
                      </PlatformAuthProvider>
                    }
                  >
                    <Route index element={<AdminOverview />} />
                    <Route path="account" element={<AdminAccount />} />
                    <Route path="accounts" element={<AdminAccounts />} />
                    <Route
                      path="agencies"
                      element={<AdminAgencies />}
                    />
                    <Route
                      path="agencies/:agencyId"
                      element={<AdminAgencyRecord />}
                    />
                    <Route path="applications" element={<AdminApplications />} />
                    <Route path="reports" element={<AdminReports />} />
                    <Route
                      path="audit"
                      element={<AdminAudit />}
                    />
                    <Route path="platform-admins" element={<AdminPlatformAdmins />} />
                  </Route>
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </RouteSession>
          </ThemeProvider>
        </BrowserRouter>
      </TooltipProvider>
    </ErrorBoundary>
  </QueryClientProvider>
);

export default App;
