import { API_BASE_URL } from '@/config';
import { buildAccountDeletionRequestBody } from '@/lib/accountDeletion';
import type {
  AccountBackupState,
  PasswordWrap,
  SealedKey,
  TripKeyBackup,
} from '@/lib/chatKeyBackupCrypto';
import type {
  AccountDeletionRequest,
  ExploreFilters,
  ExplorePage,
  GalleryTravelerProfile,
  GalleryTrip,
  PublicEventDetail,
  PublicEventFilters,
  PublicEventsPage,
  EventInterestAcknowledgement,
  EventInterestInput,
  ProfileUpdateInput,
  Trip,
  TripInput,
  TripPublicationState,
  TripJoinRequest,
  JoinRequestState,
  BlockedAccount,
  ReportReason,
  ReportResult,
  ReportTargetType,
  User,
  ItineraryData,
  TripVersionsResponse,
  TripVersionDetails,
  TripFeedback,
  TripInsights,
  ActivityItem,
  RouteResult,
  RouteInput,
  CurrencyRateSnapshot,
  ExpenseInput,
  TripExpense,
  TripParticipant,
  TripFinance,
  TripPhoto,
  WeatherResponse,
  NearbyCategory,
  NearbyResponse,
  DayAlternative,
  WeatherRoutingResponse,
  TripRole,
  TripMember,
  TripInviteInfo,
  InvitePreview,
  TripComment,
  TripDecision,
  TripPoll,
  ChatKeysState,
  AssistantProposal,
  Agency,
  AgencyAuthSession,
  AgencyAsset,
  AgencyAssetKind,
  AgencyBranding,
  AgencyClient,
  AgencyHealth,
  AgencyDirectoryProfileInput,
  AgencyDirectoryProfilePayload,
  AgencyDirectoryProfileResponse,
  AgencyDirectoryFacetsResponse,
  AgencyDirectoryFilters,
  AgencyDirectoryPage,
  AgencyDirectoryPublicProfileResponse,
  AgencyDirectoryPackageResponse,
  AgencyEnquiry,
  AgencyEnquiryAcknowledgement,
  AgencyApplicationInput,
  AgencyConversation,
  AgencyEnquiryTripAccess,
  AgencyProposalSummary,
  AgencyEnquiryBulkInput,
  AgencyEnquiryBulkResult,
  AgencyEnquiryConversion,
  AgencyEnquiryFilters,
  AgencyEnquiryInput,
  AgencyEnquiryPage,
  AgencyEnquirySummary,
  AgencyEnquiryUpdateInput,
  AgencyEnquiryUpdateResult,
  AgencyEventInput,
  AgencyEventInterestBulkResponse,  AgencyEventInterestListResponse,
  AgencyEventInterestResponse,
  AgencyEventInterestStatus,
  AgencyEventListResponse,
  AgencyEventResponse,
  AgencyEventSummaryResponse,
  AgencyPackage,
  AgencyPackageCreateInput,
  AgencyPackageInput,
  AgencyPackageListResponse,
  AgencyPackageResponse,
  AgencyInvite,
  AgencyInvitePreview,
  AgencyInvitableRole,
  AgencyLoginContext,
  AgencyMember,
  AgencyOverviewSummary,
  AgencyQuote,
  AgencyQuoteInput,
  AgencyRole,
  AgencyTerms,
  AgencyExport,
  AgencyExportInput,
  AgencyExportPreview,
  AgencyPdfSlotMap,
  AgencyPdfTokenOption,
  AgencyTemplate,
  AgencyTemplateAssetSelection,
  AgencyTemplateAudience,
  AgencyTemplateLayout,
  AgencyTemplateListStatus,
  AgencyTemplateSource,
  AgencyTemplateVersion,
  AgencyTemplateVersionPreview,
  AgencyProposalAcceptResult,
  AgencyProposalDeclineResult,
  AgencyProposalLink,
  AgencyProposalView,
  AgencyAuditEntry,
  AgencyUsage,
  MyEnquirySummaryResponse,
  PlatformAuthSession,
  PlatformHealth,
  PlatformAccountDetail,
  PlatformAccountList,
  PlatformAccountQuery,
  PlatformAccountRow,
  PlatformAccountStatus,
  PlatformAdminList,
  PlatformOverview,
  PlatformAgencyDetail,
  PlatformAgencyApplicationApproval,
  PlatformAgencyApplicationList,
  PlatformAgencyApplicationQuery,
  PlatformAgencyApplicationRow,
  PlatformAgencyDirectoryMutation,
  PlatformAgencyInput,
  PlatformAgencyInviteResult,
  PlatformAgencyList,
  PlatformAgencyMemberInviteInput,
  PlatformAgencyQuery,
  PlatformAgencyRole,
  PlatformAgencyStatus,
  PlatformAuditList,
  PlatformAuditQuery,
  PlatformDeletionDecision,
  PlatformDeletionRequestFilter,
  PlatformDeletionRequestList,
  PlatformModerationAction,
  PlatformModerationList,
  PlatformModerationStatus,
  PlatformOwnerPreview,
  PlatformPlanTier,
  PlatformProvisionResult,
} from '@/types';

export interface StreamProgressEvent {
  stage: number;
  progress: number;
  message: string;
}

/** Builds the PA2 directory query string, dropping empty/default filters. */
function platformQueryString(params: PlatformAccountQuery): string {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.realm && params.realm !== 'all') search.set('realm', params.realm);
  if (params.status && params.status !== 'all') search.set('status', params.status);
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));
  const query = search.toString();
  return query ? `?${query}` : '';
}

/** PA4 agency directory filters. */
function agencyQueryString(params: PlatformAgencyQuery): string {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.status && params.status !== 'all') search.set('status', params.status);
  if (params.profile && params.profile !== 'all') {
    search.set('profile', params.profile);
  }
  if (params.planTierId && params.planTierId !== 'all') {
    search.set('planTierId', params.planTierId);
  }
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));
  const query = search.toString();
  return query ? `?${query}` : '';
}

/** PA4 audit viewer filters. */
function auditQueryString(params: PlatformAuditQuery): string {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.action) search.set('action', params.action);
  if (params.targetType) search.set('targetType', params.targetType);
  if (params.targetId) search.set('targetId', params.targetId);
  if (params.actorId) search.set('actorId', params.actorId);
  if (params.from) search.set('from', params.from);
  if (params.to) search.set('to', params.to);
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));
  const query = search.toString();
  return query ? `?${query}` : '';
}

/**
 * An error that keeps the server's status and structured fields around.
 * Milestone 6 uses `code === 'REV_CONFLICT'` for the optimistic-concurrency
 * flow (`docs/roadmap-milestone-6-collaboration.md` §3.6).
 */
/** Fields any failed JSON response may carry; each is checked before use. */
interface ApiErrorBody {
  details?: unknown;
  error?: unknown;
  message?: unknown;
  code?: unknown;
  currentRev?: unknown;
}

/** The parts of a trip-shaped payload that rev tracking reads. */
interface RevShape {
  _id?: unknown;
  rev?: unknown;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  /** The server-side rev at conflict time — safe to resume from after reload. */
  currentRev?: number;

  constructor(message: string, status: number, code?: string, currentRev?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.currentRev = currentRev;
  }
}

/** Account enroll/recover body; the wrappers are already sealed client-side. */
export interface KeyBackupMutation {
  v: 1;
  currentPassword: string;
  generation: string;
  expectedRevision: number;
  password: PasswordWrap;
  recovery: SealedKey;
}

export interface KeyBackupTripsPage {
  trips: { tripId: string; title: string }[];
  nextAfterTripId: string | null;
}

export interface KeyBackupEpochPage {
  currentEpoch: number | null;
  epochs: ChatKeysState[];
  nextBeforeEpoch: number | null;
}

export interface KeyBackupRowsPage {
  backups: TripKeyBackup[];
  nextBeforeEpoch: number | null;
}

const keyBackupPage = (beforeEpoch?: number) =>
  `?limit=25${beforeEpoch === undefined ? '' : `&beforeEpoch=${beforeEpoch}`}`;

class ApiClient {
  private baseUrl: string;

  /** CSRF token held in memory (never in localStorage — see csrf.middleware). */
  private csrfToken: string | null = null;

  /**
   * E4 — the last `rev` observed per trip, from any trip-shaped payload. The
   * rev-requiring mutations send it as `baseRev`; a 409 REV_CONFLICT means
   * someone else wrote first and the UI offers "Reload latest".
   */
  private tripRevs = new Map<string, number>();

  /** Records a fresher rev from any trip-shaped payload (`_id` + `rev`). */
  private noteRev(payload: unknown): void {
    if (Array.isArray(payload)) {
      payload.forEach((item) => this.noteRev(item));
      return;
    }
    if (typeof payload !== 'object' || payload === null) return;
    const shape = payload as RevShape & { trip?: RevShape | null };
    const trip = typeof shape.trip === 'object' && shape.trip !== null ? shape.trip : undefined;
    const id = shape._id ?? trip?._id;
    const rev =
      typeof shape.rev === 'number' ? shape.rev : typeof trip?.rev === 'number' ? trip.rev : undefined;
    if (id && typeof rev === 'number') {
      this.tripRevs.set(String(id), rev);
    }
  }

  /** Injects the client's best-known `baseRev` into a mutation body (E4). */
  private withBaseRev(tripId: string, body?: Record<string, unknown>): string {
    const rev = this.tripRevs.get(String(tripId));
    return JSON.stringify({ ...(body ?? {}), baseRev: rev });
  }

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  /**
   * Ensures a CSRF token is available for state-changing requests (backend
   * double-submit defense). The token comes from `GET /api/auth/csrf`, which
   * works cross-origin because the response body is CORS-protected.
   */
  private async ensureCsrf(): Promise<string | null> {
    if (this.csrfToken) return this.csrfToken;

    // Same-origin deployments can read the `csrf` cookie directly.
    try {
      const match = /(?:^|;\s*)csrf=([^;]+)/.exec(document.cookie || '');
      if (match?.[1]) {
        this.csrfToken = decodeURIComponent(match[1]);
        return this.csrfToken;
      }
    } catch {
      /* non-browser context — fall through to the endpoint */
    }

    try {
      const response = await fetch(`${this.baseUrl}/api/auth/csrf`, {
        credentials: 'include',
      });
      if (response.ok) {
        const data = (await response.json()) as { csrfToken?: string };
        if (data?.csrfToken) {
          this.csrfToken = data.csrfToken;
          return this.csrfToken;
        }
      }
    } catch {
      /* network hiccup — the backend will respond 403 with a friendly trigger */
    }

    return null;
  }

  /** Attaches the CSRF header to a mutable headers object for unsafe methods. */
  private async applyCsrf(method: string | undefined, headers: Record<string, string>) {
    if (!method || ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) return;
    const token = await this.ensureCsrf();
    if (token) headers['X-CSRF-Token'] = token;
  }

  /** Whether a 403 hints that the CSRF token must be refetched. */
  private static isCsrfRecovery(status: number, message: string): boolean {
    return status === 403 && /refresh/i.test(message);
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((options.headers as Record<string, string>) || {}),
    };
    await this.applyCsrf(options.method, headers);

    const config: RequestInit = {
      credentials: 'include',
      ...options,
      headers,
    };

    let response: Response;
    try {
      response = await fetch(url, config);
    } catch (error) {
      // A superseded read is not a connection failure: let the caller drop it.
      if (options.signal?.aborted) throw error;
      throw new Error(
        'Unable to connect to the server. Please check your internet connection or try again shortly.'
      );
    }

    let data: unknown = {};
    try {
      data = await response.json();
    } catch {
      if (!response.ok) {
        if (response.status === 429) {
          throw new Error('Too many requests. Please wait a moment and try again.');
        }
        if (response.status >= 500) {
          throw new Error('Our servers are temporarily unavailable. Please try again shortly.');
        }
        throw new Error('The server returned an unexpected response. Please try again.');
      }
      return {} as T;
    }

    if (!response.ok) {
      const body: ApiErrorBody = typeof data === 'object' && data !== null ? (data as ApiErrorBody) : {};
      const detailMsg =
        Array.isArray(body.details) && typeof body.details[0] === 'string' ? body.details[0] : '';
      const message =
        detailMsg ||
        (typeof body.error === 'string' ? body.error : '') ||
        (typeof body.message === 'string' ? body.message : '') ||
        (response.status >= 500
          ? 'Something went wrong on our end. Please try again in a few moments.'
          : 'Request could not be completed. Please try again.');
      // A CSRF refresh hint means our in-memory token went stale — drop it so
      // the caller's next attempt fetches a fresh one.
      if (ApiClient.isCsrfRecovery(response.status, message)) {
        this.csrfToken = null;
      }
      throw new ApiError(
        message,
        response.status,
        typeof body.code === 'string' ? body.code : undefined,
        typeof body.currentRev === 'number' ? body.currentRev : undefined
      );
    }

    // E4: rev tracking. Every trip-shaped payload carries `rev`; remember the
    // freshest one per trip so mutation methods can send `baseRev` without
    // every component having to thread it through.
    if (data && typeof data === 'object') {
      this.noteRev(data);
    }

    return data as T;
  }

  /**
   * Like `request`, but for `FormData` bodies. The browser must set the
   * multipart boundary itself, so no `Content-Type` header is added here.
   */
  private async requestForm<T>(endpoint: string, body: FormData): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;

    const headers: Record<string, string> = {};
    await this.applyCsrf('POST', headers);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers,
        body,
      });
    } catch {
      throw new Error(
        'Unable to connect to the server. Please check your internet connection or try again shortly.'
      );
    }

    let data: unknown = {};
    try {
      data = await response.json();
    } catch {
      if (!response.ok) {
        if (response.status === 413) {
          throw new Error('That file is too large to upload.');
        }
        if (response.status >= 500) {
          throw new Error('Our servers are temporarily unavailable. Please try again shortly.');
        }
        throw new Error('The server returned an unexpected response. Please try again.');
      }
      return {} as T;
    }

    if (!response.ok) {
      const payload = (data ?? {}) as { error?: string; message?: string };
      throw new Error(
        payload.error || payload.message || 'We could not upload that file. Please try again.'
      );
    }

    return data as T;
  }

  // Auth endpoints
  async getMe(): Promise<{ user: User }> {
    return this.request('/api/auth/me');
  }

  async signup(email: string, password: string): Promise<{ user: User }> {
    return this.request('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  async signin(email: string, password: string): Promise<{ user: User }> {
    return this.request('/api/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  async logout(): Promise<{ message: string }> {
    return this.request('/api/auth/logout', {
      method: 'POST',
    });
  }

  /** Always answers the same generic message, whether or not the account exists. */
  async requestPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
    return this.request('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
  }

  /**
   * Read-only reset-link preflight. Never consumes the token, so the reset page
   * can reject a dead link before rendering the form. A 400 means unusable.
   */
  async validatePasswordResetToken(token: string): Promise<{ success: boolean; valid: boolean }> {
    return this.request('/api/auth/reset-password/validate', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  }

  /** Redeems a reset link; the response also signs the personal realm in. */
  async resetPassword(token: string, password: string): Promise<{ user: User; message: string }> {
    return this.request('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    });
  }

  /**
   * C-08 / D-F: queues a deletion request for the support team. Nothing is
   * removed on click, and one open request per account is reused.
   */
  async requestAccountDeletion(reason?: string): Promise<{
    success: boolean;
    alreadyRequested: boolean;
    message: string;
    request: AccountDeletionRequest | null;
  }> {
    return this.request('/api/auth/account-deletion-request', {
      method: 'POST',
      body: JSON.stringify(buildAccountDeletionRequestBody(reason)),
    });
  }

  async getAccountDeletionRequest(): Promise<{
    success: boolean;
    request: AccountDeletionRequest | null;
  }> {
    return this.request('/api/auth/account-deletion-request');
  }

  // Profile (Milestone 7, F14; Milestone 8 G2 adds handle + bio)
  /** Saves only the fields present in `input`; empty strings clear them. */
  async updateProfile(input: ProfileUpdateInput): Promise<{ user: User }> {
    return this.request('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  /** Non-throwing live check for the traveler handle field. */
  async checkHandleAvailability(handle: string): Promise<{
    success: boolean;
    handle: string;
    available: boolean;
    reason?: 'invalid' | 'reserved' | 'taken';
  }> {
    return this.request(
      `/api/auth/profile/handle-available?handle=${encodeURIComponent(handle)}`
    );
  }

  /** Uploads a JPEG/PNG/WebP photo (server sniffs the bytes and caps the size). */
  async uploadAvatar(file: File): Promise<{ user: User }> {
    const form = new FormData();
    form.append('avatar', file);
    return this.requestForm('/api/auth/avatar', form);
  }

  /** Removes the profile photo, falling back to initials. */
  async removeAvatar(): Promise<{ user: User }> {
    return this.request('/api/auth/avatar', { method: 'DELETE' });
  }

  /**
   * Changes the password; the current one is re-checked server-side. Accounts
   * with chat backup must send the re-wrapped account key, otherwise the server
   * refuses with `KEY_BACKUP_UPDATE_REQUIRED` and the backup would be orphaned.
   * `keyBackup.changePassword` supplies that wrapper; this method is the raw
   * transport and the fallback for accounts with no backup enrollment.
   */
  async changePassword(
    currentPassword: string,
    newPassword: string,
    backup?: { generation: string; expectedRevision: number; password: PasswordWrap }
  ): Promise<{ message: string; token?: string }> {
    return this.request('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword, ...(backup ? { backup } : {}) }),
    });
  }

  // Password-assisted chat-key backup (personal realm only). The server stores
  // opaque wrappers and revision metadata; every wrapper is opened in this
  // browser by `lib/chatKeyBackupCrypto.ts`.
  async getKeyBackup(): Promise<{ backup: AccountBackupState }> {
    return this.request('/api/auth/key-backup', { cache: 'no-store' });
  }

  async enrollKeyBackup(input: KeyBackupMutation): Promise<{ backup: AccountBackupState }> {
    return this.request('/api/auth/key-backup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async recoverKeyBackup(input: KeyBackupMutation): Promise<{ backup: AccountBackupState }> {
    return this.request('/api/auth/key-backup/recover', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async getKeyBackupTrips(afterTripId?: string): Promise<KeyBackupTripsPage> {
    const suffix = afterTripId ? `&afterTripId=${encodeURIComponent(afterTripId)}` : '';
    return this.request(`/api/auth/key-backup/trips?limit=25${suffix}`, { cache: 'no-store' });
  }

  async getKeyBackupEpochs(tripId: string, beforeEpoch?: number): Promise<KeyBackupEpochPage> {
    return this.request(
      `/api/auth/key-backup/trips/${encodeURIComponent(tripId)}/epochs${keyBackupPage(beforeEpoch)}`,
      { cache: 'no-store' }
    );
  }

  async getKeyBackupRows(tripId: string, beforeEpoch?: number): Promise<KeyBackupRowsPage> {
    return this.request(
      `/api/auth/key-backup/trips/${encodeURIComponent(tripId)}/backups${keyBackupPage(beforeEpoch)}`,
      { cache: 'no-store' }
    );
  }

  async putKeyBackup(
    tripId: string,
    epoch: number,
    input: { v: 1; generation: string; expectedRowRevision: number; iv: string; ct: string }
  ): Promise<{ backup: TripKeyBackup }> {
    return this.request(
      `/api/auth/key-backup/trips/${encodeURIComponent(tripId)}/backups/${epoch}`,
      { method: 'PUT', body: JSON.stringify(input) }
    );
  }

  // Agency Workspace A1. The namespace 404s when the server feature flag is
  // off; the UI probes `/api/health` and never renders the shell in that case.
  async getHealth(): Promise<{ agency?: AgencyHealth; platform?: PlatformHealth }> {
    return this.request('/api/health');
  }

  // PA0 agency realm auth. Login resolves the tenant from the workspace slug,
  // then authenticates the tenant-scoped agency account. These calls use the
  // separate `agency_token` cookie and never touch the personal session.
  async getAgencyLoginContext(workspace: string): Promise<AgencyLoginContext> {
    return this.request(
      `/api/agency/auth/context?workspace=${encodeURIComponent(workspace.trim().toLowerCase())}`
    );
  }

  async signinAgency(
    workspace: string,
    email: string,
    password: string
  ): Promise<AgencyAuthSession> {
    return this.request('/api/agency/auth/signin', {
      method: 'POST',
      body: JSON.stringify({
        workspace: workspace.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        password,
      }),
    });
  }

  async getAgencyMe(): Promise<AgencyAuthSession> {
    return this.request('/api/agency/auth/me');
  }

  async logoutAgency(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/agency/auth/logout', { method: 'POST' });
  }

  async updateAgencyProfile(name: string): Promise<AgencyAuthSession> {
    return this.request('/api/agency/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  }

  async changeAgencyPassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> {
    return this.request('/api/agency/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }

  /** Agency accounts publish their own M7 chat identity keys. */
  async setAgencyChatKey(pubKey: string): Promise<{ success: boolean }> {
    return this.request('/api/agency/auth/chat-key', {
      method: 'PUT',
      body: JSON.stringify({ pubKey }),
    });
  }

  // PA1 platform realm auth. The namespace 404s while `PLATFORM_ADMIN_ENABLED`
  // is off; these calls use the separate `platform_token` cookie and never
  // touch the personal or agency sessions.
  async signinPlatform(email: string, password: string): Promise<PlatformAuthSession> {
    return this.request('/api/admin/auth/signin', {
      method: 'POST',
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password,
      }),
    });
  }

  async getPlatformMe(): Promise<PlatformAuthSession> {
    return this.request('/api/admin/auth/me');
  }

  async logoutPlatform(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/admin/auth/logout', { method: 'POST' });
  }

  async changePlatformPassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> {
    return this.request('/api/admin/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }

  // PA2 platform directory. Metadata only: no tenant/personal trip content is
  // ever returned by these endpoints.
  async getPlatformOverview(): Promise<PlatformOverview> {
    return this.request('/api/admin/overview');
  }

  async listPlatformAccounts(
    params: PlatformAccountQuery = {}
  ): Promise<PlatformAccountList> {
    return this.request(`/api/admin/accounts${platformQueryString(params)}`);
  }

  async getPlatformAccount(
    id: string
  ): Promise<{ success: boolean; account: PlatformAccountDetail }> {
    return this.request(`/api/admin/accounts/${encodeURIComponent(id)}`);
  }

  async updatePlatformAccountStatus(
    id: string,
    status: PlatformAccountStatus
  ): Promise<{ success: boolean; account: PlatformAccountRow; changed: boolean }> {
    return this.request(`/api/admin/accounts/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async resetPlatformAccountPassword(id: string): Promise<{
    success: boolean;
    message: string;
    temporaryPassword: string;
    email: string;
    workspace?: string;
    agencyName?: string;
  }> {
    return this.request(
      `/api/admin/accounts/${encodeURIComponent(id)}/reset-password`,
      { method: 'POST' }
    );
  }

  async listPlatformAdmins(
    params: PlatformAccountQuery = {}
  ): Promise<PlatformAdminList> {
    return this.request(
      `/api/admin/platform-accounts${platformQueryString({ ...params, realm: 'platform' })}`
    );
  }

  async createPlatformAdmin(input: {
    email: string;
    name?: string;
  }): Promise<{
    success: boolean;
    message: string;
    account: PlatformAccountRow;
    temporaryPassword: string;
  }> {
    return this.request('/api/admin/platform-accounts', {
      method: 'POST',
      body: JSON.stringify({
        email: input.email.trim().toLowerCase(),
        ...(input.name?.trim() ? { name: input.name.trim() } : {}),
      }),
    });
  }

  async updatePlatformAdmin(
    id: string,
    input: { status?: PlatformAccountStatus; name?: string | null }
  ): Promise<{ success: boolean; account: PlatformAccountRow; changed: boolean }> {
    return this.request(
      `/api/admin/platform-accounts/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
  }

  async getAgency(id: string): Promise<{ success: boolean; agency: Agency }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}`);
  }

  // PA3 agency provisioning. Plan limits and owner warnings are metadata only.
  async getAgencyPlanTiers(): Promise<{
    success: boolean;
    tiers: PlatformPlanTier[];
  }> {
    return this.request('/api/admin/agencies/plans');
  }

  async previewAgencyOwner(email: string): Promise<{
    success: boolean;
    preview: PlatformOwnerPreview;
  }> {
    return this.request(
      `/api/admin/agencies/owner-preview?email=${encodeURIComponent(email)}`
    );
  }

  async provisionAgency(
    input: PlatformAgencyInput
  ): Promise<PlatformProvisionResult> {
    return this.request('/api/admin/agencies', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // PA4 agency lifecycle, access operations and audit. Each mutation writes a
  // platform and a tenant audit row; tenant content is never returned.
  async listAdminAgencies(
    params: PlatformAgencyQuery = {}
  ): Promise<PlatformAgencyList> {
    return this.request(`/api/admin/agencies${agencyQueryString(params)}`);
  }

  async getAdminAgency(
    id: string
  ): Promise<{ success: boolean; agency: PlatformAgencyDetail }> {
    return this.request(`/api/admin/agencies/${encodeURIComponent(id)}`);
  }

  async updateAdminAgencyStatus(
    id: string,
    status: PlatformAgencyStatus
  ): Promise<{ success: boolean; agency: PlatformAgencyDetail; changed: boolean }> {
    return this.request(`/api/admin/agencies/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async updateAdminAgencyPlan(
    id: string,
    plan: {
      tierId: string;
      seats?: number;
      monthlyExports?: number;
      storageMb?: number;
    }
  ): Promise<{
    success: boolean;
    message: string;
    agency: PlatformAgencyDetail;
    previous: PlatformAgencyDetail['plan'];
  }> {
    return this.request(`/api/admin/agencies/${encodeURIComponent(id)}/plan`, {
      method: 'PATCH',
      body: JSON.stringify(plan),
    });
  }

  async inviteAdminAgencyMember(
    id: string,
    input: PlatformAgencyMemberInviteInput
  ): Promise<PlatformAgencyInviteResult> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/members/invite`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  }

  async updateAdminAgencyMemberRole(
    id: string,
    userId: string,
    role: PlatformAgencyRole
  ): Promise<{ success: boolean; agency: PlatformAgencyDetail }> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }
    );
  }

  async removeAdminAgencyMember(
    id: string,
    userId: string
  ): Promise<{ success: boolean; agency: PlatformAgencyDetail }> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  }

  async transferAdminAgencyOwner(
    id: string,
    userId: string,
    fromUserId?: string
  ): Promise<{ success: boolean; message: string; agency: PlatformAgencyDetail }> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}/transfer-owner`,
      {
        method: 'POST',
        body: JSON.stringify(fromUserId ? { fromUserId } : {}),
      }
    );
  }

  async resetAdminAgencyMemberPassword(
    id: string,
    userId: string
  ): Promise<{
    success: boolean;
    message: string;
    temporaryPassword: string;
    email: string;
    workspace?: string;
    agencyName?: string;
  }> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}/reset-password`,
      { method: 'POST' }
    );
  }

  // M9 D7 directory operations. Verification changes the public badge only;
  // hide/restore removes or returns a profile/package on every public surface.
  async verifyAdminAgencyProfile(
    id: string
  ): Promise<PlatformAgencyDirectoryMutation> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/directory/verify`,
      { method: 'POST' }
    );
  }

  async unverifyAdminAgencyProfile(
    id: string
  ): Promise<PlatformAgencyDirectoryMutation> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/directory/unverify`,
      { method: 'POST' }
    );
  }

  async hideAdminAgencyProfile(
    id: string,
    reason: string
  ): Promise<PlatformAgencyDirectoryMutation> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/directory/hide`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    );
  }

  async restoreAdminAgencyProfile(
    id: string
  ): Promise<PlatformAgencyDirectoryMutation> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/directory/restore`,
      { method: 'POST' }
    );
  }

  async hideAdminAgencyPackage(
    id: string,
    packageId: string,
    reason: string
  ): Promise<PlatformAgencyDirectoryMutation> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/directory/packages/${encodeURIComponent(packageId)}/hide`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    );
  }

  async restoreAdminAgencyPackage(
    id: string,
    packageId: string
  ): Promise<PlatformAgencyDirectoryMutation> {
    return this.request(
      `/api/admin/agencies/${encodeURIComponent(id)}/directory/packages/${encodeURIComponent(packageId)}/restore`,
      { method: 'POST' }
    );
  }

  async listAdminAudit(params: PlatformAuditQuery = {}): Promise<PlatformAuditList> {
    return this.request(`/api/admin/audit${auditQueryString(params)}`);
  }

  // G6 moderation console. Reported content only; every decision is audited.
  async listModerationQueue(
    status: PlatformModerationStatus = 'open',
    page = 1,
    limit = 25
  ): Promise<PlatformModerationList> {
    const query = new URLSearchParams({
      status,
      page: String(page),
      limit: String(limit),
    });
    return this.request(`/api/admin/reports?${query.toString()}`);
  }

  async hideReportedContent(
    targetType: 'trip' | 'profile' | 'agency_profile',
    targetId: string
  ): Promise<PlatformModerationAction> {
    return this.request(
      `/api/admin/reports/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}/hide`,
      { method: 'POST' }
    );
  }

  async dismissReportedContent(
    targetType: 'trip' | 'profile' | 'agency_profile',
    targetId: string
  ): Promise<PlatformModerationAction> {
    return this.request(
      `/api/admin/reports/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}/dismiss`,
      { method: 'POST' }
    );
  }

  // #38 account deletion queue. Completing erases the personal account.
  async listDeletionRequests(
    status: PlatformDeletionRequestFilter = 'all',
    page = 1,
    limit = 25
  ): Promise<PlatformDeletionRequestList> {
    const query = new URLSearchParams({ status, page: String(page), limit: String(limit) });
    return this.request(`/api/admin/deletion-requests?${query.toString()}`);
  }

  async completeDeletionRequest(id: string, note?: string): Promise<PlatformDeletionDecision> {
    const trimmed = note?.trim();
    return this.request(`/api/admin/deletion-requests/${encodeURIComponent(id)}/complete`, {
      method: 'POST',
      body: JSON.stringify(trimmed ? { note: trimmed } : {}),
    });
  }

  async rejectDeletionRequest(id: string, note: string): Promise<PlatformDeletionDecision> {
    return this.request(`/api/admin/deletion-requests/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ note: note.trim() }),
    });
  }

  // PA6 public agency applications. Approval provisions a real tenant, so the
  // one-time password comes back in the response and is never stored.
  async listAgencyApplications(
    params: PlatformAgencyApplicationQuery = {}
  ): Promise<PlatformAgencyApplicationList> {
    const query = new URLSearchParams();
    if (params.status && params.status !== 'pending') query.append('status', params.status);
    if (params.q?.trim()) query.append('q', params.q.trim());
    if (params.page) query.append('page', String(params.page));
    if (params.limit) query.append('limit', String(params.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/api/admin/applications${suffix}`);
  }

  async approveAgencyApplication(
    id: string
  ): Promise<PlatformAgencyApplicationApproval> {
    return this.request(
      `/api/admin/applications/${encodeURIComponent(id)}/approve`,
      { method: 'POST' }
    );
  }

  async rejectAgencyApplication(
    id: string,
    note?: string
  ): Promise<{ success: boolean; application: PlatformAgencyApplicationRow }> {
    return this.request(
      `/api/admin/applications/${encodeURIComponent(id)}/reject`,
      { method: 'POST', body: JSON.stringify(note?.trim() ? { note: note.trim() } : {}) }
    );
  }

  async updateAgency(
    id: string,
    payload: {
      name?: string;
      gstin?: string;
      branding?: Partial<AgencyBranding>;
      defaultTerms?: Partial<AgencyTerms>;
    }
  ): Promise<{ success: boolean; agency: Agency }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  /** A3: the tenant's private brand asset library. */
  async getAgencyAssets(
    id: string
  ): Promise<{ success: boolean; assets: AgencyAsset[] }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/assets`);
  }

  async uploadAgencyAsset(
    id: string,
    file: File,
    meta: { kind: AgencyAssetKind; fontFamily?: string; licenseNote?: string }
  ): Promise<{ success: boolean; asset: AgencyAsset; agency?: Agency }> {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', meta.kind);
    if (meta.fontFamily) form.append('fontFamily', meta.fontFamily);
    if (meta.licenseNote) form.append('licenseNote', meta.licenseNote);
    return this.requestForm(
      `/api/agency/${encodeURIComponent(id)}/assets`,
      form
    );
  }

  async deleteAgencyAsset(
    id: string,
    assetId: string
  ): Promise<{ success: boolean; asset: AgencyAsset; agency?: Agency }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/assets/${encodeURIComponent(assetId)}`,
      { method: 'DELETE' }
    );
  }

  /** M9 D2: the tenant's own public-directory profile + publish readiness. */
  async getAgencyDirectoryProfile(
    id: string
  ): Promise<AgencyDirectoryProfileResponse> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/profile`);
  }

  async saveAgencyDirectoryProfile(
    id: string,
    payload: AgencyDirectoryProfileInput
  ): Promise<AgencyDirectoryProfilePayload> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/profile`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async publishAgencyDirectoryProfile(
    id: string
  ): Promise<AgencyDirectoryProfilePayload> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/profile/publish`,
      { method: 'POST' }
    );
  }

  async unpublishAgencyDirectoryProfile(
    id: string
  ): Promise<AgencyDirectoryProfilePayload> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/profile/unpublish`,
      { method: 'POST' }
    );
  }

  /** M9 D4: the tenant's package snapshots (planners edit, admins publish). */
  async listAgencyPackages(id: string): Promise<AgencyPackageListResponse> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/packages`);
  }

  async createAgencyPackage(
    id: string,
    payload: AgencyPackageCreateInput
  ): Promise<AgencyPackageResponse> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/packages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateAgencyPackage(
    id: string,
    packageId: string,
    payload: AgencyPackageInput
  ): Promise<AgencyPackageResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/packages/${encodeURIComponent(packageId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  }

  async publishAgencyPackage(
    id: string,
    packageId: string
  ): Promise<AgencyPackageResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/packages/${encodeURIComponent(packageId)}/publish`,
      { method: 'POST' }
    );
  }

  async unpublishAgencyPackage(
    id: string,
    packageId: string
  ): Promise<AgencyPackageResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/packages/${encodeURIComponent(packageId)}/unpublish`,
      { method: 'POST' }
    );
  }

  async deleteAgencyPackage(
    id: string,
    packageId: string
  ): Promise<{ success: boolean; id: string }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/packages/${encodeURIComponent(packageId)}`,
      { method: 'DELETE' }
    );
  }

  /** M10 E2: the tenant's public event library and its interest rosters. */
  async listAgencyEvents(id: string): Promise<AgencyEventListResponse> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/events`);
  }

  /** The Events nav badge: one tenant-wide pending-interest count. */
  async getAgencyEventSummary(
    id: string
  ): Promise<AgencyEventSummaryResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/summary`
    );
  }

  async createAgencyEvent(
    id: string,
    payload: AgencyEventInput
  ): Promise<AgencyEventResponse> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/events`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateAgencyEvent(
    id: string,
    eventId: string,
    payload: AgencyEventInput
  ): Promise<AgencyEventResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  }

  async publishAgencyEvent(
    id: string,
    eventId: string
  ): Promise<AgencyEventResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/publish`,
      { method: 'POST' }
    );
  }

  async unpublishAgencyEvent(
    id: string,
    eventId: string
  ): Promise<AgencyEventResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/unpublish`,
      { method: 'POST' }
    );
  }

  async closeAgencyEvent(
    id: string,
    eventId: string
  ): Promise<AgencyEventResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/close`,
      { method: 'POST' }
    );
  }

  async reopenAgencyEvent(
    id: string,
    eventId: string
  ): Promise<AgencyEventResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/reopen`,
      { method: 'POST' }
    );
  }

  async deleteAgencyEvent(
    id: string,
    eventId: string
  ): Promise<{ success: boolean; id: string; message: string }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' }
    );
  }

  async listAgencyEventInterests(
    id: string,
    eventId: string,
    status?: AgencyEventInterestStatus
  ): Promise<AgencyEventInterestListResponse> {
    const suffix = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/interests${suffix}`
    );
  }

  async decideAgencyEventInterest(
    id: string,
    eventId: string,
    interestId: string,
    status: 'confirmed' | 'declined'
  ): Promise<AgencyEventInterestResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/interests/${encodeURIComponent(interestId)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    );
  }

  /** C-26: one capacity-aware decision for a roster selection. */
  async decideAgencyEventInterests(
    id: string,
    eventId: string,
    ids: string[],
    status: 'confirmed' | 'declined'
  ): Promise<AgencyEventInterestBulkResponse> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/interests/bulk`,
      { method: 'POST', body: JSON.stringify({ ids, status }) }
    );
  }

  /**
   * M9 D5: the tenant enquiry inbox. Workspace-addressed (no tenant id in the
   * path) because the signed-in agency session already names the tenant.
   */
  async getAgencyEnquiries(
    filters: AgencyEnquiryFilters = {}
  ): Promise<AgencyEnquiryPage> {
    const query = new URLSearchParams();
    if (filters.queue) query.append('queue', filters.queue);
    if (filters.status) query.append('status', filters.status);
    if (filters.q?.trim()) query.append('q', filters.q.trim());
    if (filters.owner && filters.owner !== 'all') query.append('owner', filters.owner);
    if (filters.sort && filters.sort !== 'newest') query.append('sort', filters.sort);
    if (filters.cursor) query.append('cursor', filters.cursor);
    if (filters.limit) query.append('limit', String(filters.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/api/agency/enquiries${suffix}`);
  }

  /** C-26 bulk triage; the response reports per-row failures and prior state. */
  async bulkUpdateAgencyEnquiries(
    payload: AgencyEnquiryBulkInput
  ): Promise<AgencyEnquiryBulkResult> {
    return this.request('/api/agency/enquiries/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getAgencyEnquiry(
    enquiryId: string
  ): Promise<{ success: boolean; enquiry: AgencyEnquiry }> {
    return this.request(
      `/api/agency/enquiries/${encodeURIComponent(enquiryId)}`
    );
  }

  async grantEnquiryTripAccess(enquiryId: string, role: 'viewer' | 'commenter') {
    return this.request<{ success: boolean; tripAccess: AgencyEnquiryTripAccess }>(
      `/api/agency/enquiries/${encodeURIComponent(enquiryId)}/trip-access`,
      { method: 'POST', body: JSON.stringify({ role }) }
    );
  }

  /** D6: dashboard counters for the inbox (rolling seven-day window). */
  async getAgencyEnquirySummary(): Promise<AgencyEnquirySummary> {
    return this.request('/api/agency/enquiries/summary');
  }

  /** D6: move status, claim or release a lead. */
  async updateAgencyEnquiry(
    enquiryId: string,
    payload: AgencyEnquiryUpdateInput
  ): Promise<AgencyEnquiryUpdateResult> {
    return this.request(
      `/api/agency/enquiries/${encodeURIComponent(enquiryId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  }

  /** D6: idempotent convert to a directory client. Status is left alone. */
  async convertAgencyEnquiry(
    enquiryId: string
  ): Promise<AgencyEnquiryConversion> {
    return this.request(
      `/api/agency/enquiries/${encodeURIComponent(enquiryId)}/convert`,
      { method: 'POST' }
    );
  }

  /** R5: open a trip for this lead (converts it first) and link it back. */
  async startAgencyEnquiryTrip(
    enquiryId: string
  ): Promise<{
    success: boolean;
    tripId: string;
    clientId: string | null;
    enquiry: AgencyEnquiry;
  }> {
    return this.request(
      `/api/agency/enquiries/${encodeURIComponent(enquiryId)}/trip`,
      { method: 'POST' }
    );
  }

  /** A4: the tenant's private client directory. */
  async getAgencyClients(
    id: string,
    search?: string
  ): Promise<{ success: boolean; clients: AgencyClient[] }> {
    const suffix = search?.trim()
      ? `?search=${encodeURIComponent(search.trim())}`
      : '';
    return this.request(`/api/agency/${encodeURIComponent(id)}/clients${suffix}`);
  }

  async createAgencyClient(
    id: string,
    payload: {
      name: string;
      email?: string;
      phone?: string;
      company?: string;
      notes?: string;
    }
  ): Promise<{ success: boolean; client: AgencyClient }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/clients`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateAgencyClient(
    id: string,
    clientId: string,
    payload: {
      name?: string;
      email?: string;
      phone?: string;
      company?: string;
      notes?: string;
    }
  ): Promise<{ success: boolean; client: AgencyClient }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/clients/${encodeURIComponent(clientId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  }

  async deleteAgencyClient(
    id: string,
    clientId: string
  ): Promise<{ success: boolean; client: AgencyClient; message: string }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/clients/${encodeURIComponent(clientId)}`,
      { method: 'DELETE' }
    );
  }

  /**
   * Uploaded branding files are private: an `<img src>` would lose the session
   * in cross-site deployments. Fetching with credentials and handing the UI an
   * object URL keeps the auth check on every byte. Only same-API asset paths
   * are accepted so a hostile branding value cannot redirect credentials.
   */
  async fetchAgencyAssetBlob(url: string): Promise<Blob> {
    const isAssetPath =
      url.startsWith('/api/agency/') &&
      url.includes('/assets/') &&
      !url.startsWith('//') &&
      !url.includes('\\');
    if (!isAssetPath) {
      throw new Error('That brand asset link is not valid.');
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${url}`, { credentials: 'include' });
    } catch {
      throw new Error('Unable to load that brand asset. Please try again shortly.');
    }

    if (!response.ok) {
      let message = 'We could not load that brand asset.';
      try {
        const data = await response.json();
        message = data?.error || data?.message || message;
      } catch {
        /* Binary or empty error body. */
      }
      throw new ApiError(message, response.status);
    }

    return response.blob();
  }

  async getAgencyMembers(
    id: string
  ): Promise<{ success: boolean; members: AgencyMember[] }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/members`);
  }

  /** A2: the tenant trip library (agency-wide visibility). */
  async getAgencyTrips(
    id: string,
    params?: {
      search?: string;
      status?: string;
      assignedTo?: string;
      archived?: boolean;
      startDateFrom?: string;
      page?: number;
      limit?: number;
    }
  ): Promise<{
    success: boolean;
    trips: Trip[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }> {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.status && params.status !== 'all') query.append('status', params.status);
    if (params?.assignedTo) query.append('assignedTo', params.assignedTo);
    if (params?.archived) query.append('archived', 'true');
    if (params?.startDateFrom) query.append('startDateFrom', params.startDateFrom);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/trips${suffix}`
    );
  }

  /** C-26: the Overview's counts and next rows, without the whole libraries. */
  async getAgencyOverview(): Promise<AgencyOverviewSummary> {
    return this.request('/api/agency/overview');
  }

  async createAgencyTrip(
    id: string,
    payload: {
      title: string;
      destination?: string;
      startEmpty?: boolean;
      startDate?: string;
      endDate?: string;
      assignedTo?: string;
    }
  ): Promise<{ success: boolean; trip: Trip }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/trips`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /** Owner/admin-only tenant trash. */
  async getAgencyTrip(agencyId: string, tripId: string): Promise<Trip> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}`
    );
  }

  async updateAgencyTrip(
    agencyId: string,
    tripId: string,
    payload: { assignedTo?: string | null; clientId?: string | null }
  ): Promise<{ success: boolean; trip: Trip }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  }

  /** A8: owner/admin operations surfaces. */
  async getAgencyUsage(
    id: string
  ): Promise<{ success: boolean; usage: AgencyUsage }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/usage`);
  }

  async getAgencyAudit(
    id: string,
    params?: { page?: number; limit?: number; action?: string }
  ): Promise<{
    success: boolean;
    entries: AgencyAuditEntry[];
    total: number;
    page: number;
    limit: number;
  }> {
    const query = new URLSearchParams();
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));
    if (params?.action) query.append('action', params.action);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/api/agency/${encodeURIComponent(id)}/audit${suffix}`);
  }

  /** A8: archive moves a trip to a read-only state (not the A2 trash). */
  async archiveAgencyTrip(
    agencyId: string,
    tripId: string
  ): Promise<{ success: boolean; message: string; trip: Trip }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/archive`,
      { method: 'POST' }
    );
  }

  async unarchiveAgencyTrip(
    agencyId: string,
    tripId: string
  ): Promise<{ success: boolean; message: string; trip: Trip }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/unarchive`,
      { method: 'POST' }
    );
  }

  /** A4: the latest quote version for an agency trip (null before the first save). */
  async getAgencyQuote(
    agencyId: string,
    tripId: string
  ): Promise<{ success: boolean; quote: AgencyQuote | null }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/quote`
    );
  }

  async getAgencyQuoteVersions(
    agencyId: string,
    tripId: string
  ): Promise<{ success: boolean; versions: AgencyQuote[] }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/quote/versions`
    );
  }

  /** Totals are always recomputed server-side; drafts are replaced in place. */
  async saveAgencyQuote(
    agencyId: string,
    tripId: string,
    payload: AgencyQuoteInput
  ): Promise<{ success: boolean; quote: AgencyQuote }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/quote`,
      { method: 'PUT', body: JSON.stringify(payload) }
    );
  }

  /**
   * Sending is also the share (M9 R9): the traveller's thread gets the quote
   * plus the itinerary as it stood. `proposal` is null when the client has no
   * traveller account to open it from.
   */
  async sendAgencyQuote(
    agencyId: string,
    tripId: string
  ): Promise<{
    success: boolean;
    quote: AgencyQuote;
    proposal: { id: string; created: boolean } | null;
    delivery: 'shared' | 'failed' | 'external';
  }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/quote/send`,
      { method: 'POST' }
    );
  }

  /** The quote panel's retry when the send-time share did not happen (R9). */
  async shareAgencyQuote(
    agencyId: string,
    tripId: string,
    quoteId?: string
  ): Promise<{ success: boolean; created: boolean; link: AgencyProposalLink }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/quote/share`,
      { method: 'POST', ...(quoteId ? { body: JSON.stringify({ quoteId }) } : {}) }
    );
  }

  /** Staff preview of an in-app proposal; reads like the traveller's screen. */
  async getAgencyProposalShare(
    agencyId: string,
    tripId: string,
    shareId: string
  ): Promise<{ success: boolean; proposal: AgencyProposalView }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/shares/${encodeURIComponent(shareId)}`
    );
  }

  async acceptAgencyQuote(
    agencyId: string,
    tripId: string
  ): Promise<{ success: boolean; quote: AgencyQuote }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/quote/accept`,
      { method: 'POST' }
    );
  }

  async cancelAgencyQuote(
    agencyId: string,
    tripId: string
  ): Promise<{ success: boolean; quote: AgencyQuote }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/quote/cancel`,
      { method: 'POST' }
    );
  }

  /** A5/A6: managed document templates. Internal templates need an admin. */
  async previewBuiltinProposalDesign(
    agencyId: string,
    design: Partial<AgencyBranding>
  ): Promise<{ success: boolean; html: string; pageCount: number }> {
    return this.request(`/api/agency/${encodeURIComponent(agencyId)}/templates/brochure-preview`, {
      method: 'POST',
      body: JSON.stringify(design),
    });
  }

  async getAgencyTemplates(
    id: string,
    params?: {
      audience?: AgencyTemplateAudience;
      status?: AgencyTemplateListStatus;
    }
  ): Promise<{ success: boolean; templates: AgencyTemplate[] }> {
    const query = new URLSearchParams();
    if (params?.audience) query.append('audience', params.audience);
    if (params?.status) query.append('status', params.status);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates${suffix}`
    );
  }

  /** A6c: upload a custom template as a draft (version 1). */
  async createAgencyTemplate(
    id: string,
    input: {
      file: File;
      name: string;
      description?: string;
      audience: AgencyTemplateAudience;
      assets?: AgencyTemplateAssetSelection;
    }
  ): Promise<{
    success: boolean;
    message?: string;
    template: AgencyTemplate;
    version: AgencyTemplateVersion;
  }> {
    const form = new FormData();
    form.append('file', input.file);
    form.append('name', input.name);
    form.append('audience', input.audience);
    if (input.description?.trim()) {
      form.append('description', input.description.trim());
    }
    if (input.assets) form.append('assets', JSON.stringify(input.assets));
    return this.requestForm(
      `/api/agency/${encodeURIComponent(id)}/templates`,
      form
    );
  }

  /**
   * A6f: upload a PDF design plus the slot map that binds TravelAI data onto
   * it. The server sanitises the PDF and validates the layout against the
   * real page geometry before storing anything.
   */
  async createAgencyPdfTemplate(
    id: string,
    input: {
      file: File;
      name: string;
      description?: string;
      audience: AgencyTemplateAudience;
      slotMap: AgencyPdfSlotMap;
      assets?: AgencyTemplateAssetSelection;
    }
  ): Promise<{
    success: boolean;
    message?: string;
    template: AgencyTemplate;
    version: AgencyTemplateVersion;
  }> {
    const form = new FormData();
    form.append('file', input.file);
    form.append('name', input.name);
    form.append('audience', input.audience);
    if (input.description?.trim()) {
      form.append('description', input.description.trim());
    }
    form.append('slotMap', JSON.stringify(input.slotMap));
    if (input.assets) form.append('assets', JSON.stringify(input.assets));
    return this.requestForm(
      `/api/agency/${encodeURIComponent(id)}/templates/pdf`,
      form
    );
  }

  /** The tokens a layout may bind for one audience. */
  async getAgencyPdfTokenCatalog(
    id: string,
    audience: AgencyTemplateAudience
  ): Promise<{
    success: boolean;
    audience: AgencyTemplateAudience;
    tokens: AgencyPdfTokenOption[];
  }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/pdf-tokens?audience=${encodeURIComponent(audience)}`
    );
  }

  async getAgencyTemplateLayout(
    id: string,
    templateId: string,
    version: number
  ): Promise<{ success: boolean; layout: AgencyTemplateLayout }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions/${encodeURIComponent(String(version))}/layout`
    );
  }

  /**
   * The pinned background PDF is private, so it is fetched with credentials
   * and handed to the mapper as a local blob rather than linked directly.
   */
  async fetchAgencyTemplateBackground(
    id: string,
    templateId: string,
    version: number
  ): Promise<Blob> {
    const url = `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions/${encodeURIComponent(String(version))}/background`;
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${url}`, {
        credentials: 'include',
      });
    } catch {
      throw new Error('Unable to load that PDF design. Please try again shortly.');
    }
    if (!response.ok) {
      let message = 'We could not load that PDF design.';
      try {
        const data = await response.json();
        message = data?.error || data?.message || message;
      } catch {
        /* Binary or empty error body. */
      }
      throw new ApiError(message, response.status);
    }
    return response.blob();
  }

  /** Saves an edited layout as the next immutable version of the template. */
  async saveAgencyTemplateLayout(
    id: string,
    templateId: string,
    payload: { baseVersion: number; slotMap: AgencyPdfSlotMap }
  ): Promise<{
    success: boolean;
    message?: string;
    template: AgencyTemplate;
    version: AgencyTemplateVersion;
  }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions/from-layout`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }

  /** Uploads the next immutable version; its audience comes from the template. */
  async addAgencyTemplateVersion(
    id: string,
    templateId: string,
    input: { file: File; assets?: AgencyTemplateAssetSelection }
  ): Promise<{
    success: boolean;
    message?: string;
    template: AgencyTemplate;
    version: AgencyTemplateVersion;
  }> {
    const form = new FormData();
    form.append('file', input.file);
    if (input.assets) form.append('assets', JSON.stringify(input.assets));
    return this.requestForm(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions`,
      form
    );
  }

  async getAgencyTemplateVersions(
    id: string,
    templateId: string
  ): Promise<{
    success: boolean;
    template: AgencyTemplate;
    versions: AgencyTemplateVersion[];
  }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions`
    );
  }

  /** A6d: the private source of one version, for the in-app editor. */
  async getAgencyTemplateSource(
    id: string,
    templateId: string,
    version: number
  ): Promise<{ success: boolean } & AgencyTemplateSource> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions/${encodeURIComponent(String(version))}/source`
    );
  }

  /** Saves edited HTML as the next immutable version; assets carry over. */
  async saveAgencyTemplateSource(
    id: string,
    templateId: string,
    payload: { baseVersion: number; source: string }
  ): Promise<{
    success: boolean;
    message?: string;
    template: AgencyTemplate;
    version: AgencyTemplateVersion;
  }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions/from-source`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }

  async previewAgencyTemplateVersion(
    id: string,
    templateId: string,
    version: number,
    payload: { tripId: string; quoteId?: string | null }
  ): Promise<{ success: boolean; preview: AgencyTemplateVersionPreview }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions/${encodeURIComponent(String(version))}/preview`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }

  async activateAgencyTemplateVersion(
    id: string,
    templateId: string,
    version: number
  ): Promise<{ success: boolean; message?: string; template: AgencyTemplate }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/versions/${encodeURIComponent(String(version))}/activate`,
      { method: 'POST' }
    );
  }

  async archiveAgencyTemplate(
    id: string,
    templateId: string
  ): Promise<{ success: boolean; message?: string; template: AgencyTemplate }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/archive`,
      { method: 'POST' }
    );
  }

  async setDefaultAgencyTemplate(
    id: string,
    templateId: string
  ): Promise<{ success: boolean; message?: string; template: AgencyTemplate }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}/default`,
      { method: 'POST' }
    );
  }

  async updateAgencyTemplate(
    id: string,
    templateId: string,
    payload: { name?: string; description?: string }
  ): Promise<{ success: boolean; template: AgencyTemplate }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/templates/${encodeURIComponent(templateId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  }

  async getAgencyExports(
    agencyId: string,
    tripId: string
  ): Promise<{ success: boolean; exports: AgencyExport[] }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/exports`
    );
  }

  async previewAgencyExport(
    agencyId: string,
    tripId: string,
    payload: AgencyExportInput
  ): Promise<{ success: boolean; preview: AgencyExportPreview }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/exports/preview`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }

  async createAgencyExport(
    agencyId: string,
    tripId: string,
    payload: AgencyExportInput
  ): Promise<{ success: boolean; message: string; export: AgencyExport }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/exports`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }

  async retryAgencyExport(
    agencyId: string,
    tripId: string,
    exportId: string
  ): Promise<{ success: boolean; message: string; export: AgencyExport }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/exports/${encodeURIComponent(exportId)}/retry`,
      { method: 'POST' }
    );
  }

  /**
   * Export links are signed and session-bound. Fetch with credentials instead
   * of handing the URL to an `<a href>`/`window.open`, which would drop the
   * session cookie in cross-site deployments.
   */
  async downloadAgencyExport(url: string): Promise<Blob> {
    const isExportPath =
      url.startsWith('/api/agency/') &&
      !url.startsWith('//') &&
      !url.includes('\\') &&
      /\/exports\/[^/?#]+\/download(?:\?[^#]*)?$/.test(url);
    if (!isExportPath) {
      throw new Error('That export link is not valid.');
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${url}`, { credentials: 'include' });
    } catch {
      throw new Error('Unable to download that export. Please try again shortly.');
    }

    if (!response.ok) {
      let message = 'We could not download that export.';
      try {
        const data = await response.json();
        message = data?.error || data?.message || message;
      } catch {
        /* Binary or empty error body. */
      }
      throw new ApiError(message, response.status);
    }

    return response.blob();
  }

  // Public proposal shares (A7). The token is the capability, so these are
  // unauthenticated; management endpoints sit behind the usual session.
  async getAgencyProposal(
    token: string
  ): Promise<{ success: boolean; proposal: AgencyProposalView }> {
    return this.request(
      `/api/agency/proposals/${encodeURIComponent(token)}`
    );
  }

  async acceptAgencyProposal(
    token: string
  ): Promise<{
    success: boolean;
    message: string;
    acceptance: AgencyProposalAcceptResult;
  }> {
    return this.request(
      `/api/agency/proposals/${encodeURIComponent(token)}/accept`,
      { method: 'POST' }
    );
  }

  /**
   * The public PDF route needs no session, so a plain anchor navigation
   * downloads it (Content-Disposition attachment). The link is safe to open
   * cross-origin and never embeds query state.
   */
  getAgencyProposalPdfUrl(token: string): string {
    return `${this.baseUrl}/api/agency/proposals/${encodeURIComponent(token)}/pdf`;
  }

  /**
   * PDF-design proposals render the pinned export itself. The token-only route
   * needs no session, and fetching it here keeps the document inside the app
   * shell instead of handing the URL to a PDF viewer plugin.
   */
  async getAgencyProposalPdfBlob(token: string): Promise<Blob> {
    let response: Response;
    try {
      response = await fetch(this.getAgencyProposalPdfUrl(token));
    } catch {
      throw new Error(
        'Unable to load this proposal document. Please try again shortly.'
      );
    }
    if (!response.ok) {
      throw new ApiError(
        'This proposal document could not be loaded.',
        response.status
      );
    }
    return response.blob();
  }

  async createAgencyProposalLink(
    agencyId: string,
    tripId: string,
    exportId: string,
    payload: { ttlDays?: number } = {}
  ): Promise<{ success: boolean; message: string; link: AgencyProposalLink; url: string }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/exports/${encodeURIComponent(exportId)}/share`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }

  async getAgencyProposalLinks(
    agencyId: string,
    tripId: string
  ): Promise<{ success: boolean; links: AgencyProposalLink[] }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/shares`
    );
  }

  async markAgencyProposalSentExternally(agencyId: string, tripId: string, shareId: string) {
    return this.request<{ success: boolean; link: AgencyProposalLink }>(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/shares/${encodeURIComponent(shareId)}/sent`,
      { method: 'POST' }
    );
  }

  async revokeAgencyProposalLink(
    agencyId: string,
    tripId: string,
    shareId: string
  ): Promise<{ success: boolean; message: string; link: AgencyProposalLink }> {
    return this.request(
      `/api/agency/${encodeURIComponent(agencyId)}/trips/${encodeURIComponent(tripId)}/shares/${encodeURIComponent(shareId)}`,
      { method: 'DELETE' }
    );
  }

  async changeAgencyMemberRole(
    id: string,
    userId: string,
    role: AgencyRole
  ): Promise<{ success: boolean; members: AgencyMember[] }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }
    );
  }

  async removeAgencyMember(
    id: string,
    userId: string
  ): Promise<{ success: boolean; members: AgencyMember[] }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  }

  async getAgencyInvites(
    id: string
  ): Promise<{ success: boolean; invites: AgencyInvite[] }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/invites`);
  }

  async createAgencyInvite(
    id: string,
    payload: {
      role: AgencyInvitableRole;
      kind?: 'link' | 'email';
      email?: string;
      maxUses?: number;
      ttlHours?: number;
    }
  ): Promise<{ success: boolean; invite: AgencyInvite; link: string }> {
    return this.request(`/api/agency/${encodeURIComponent(id)}/invites`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async revokeAgencyInvite(
    id: string,
    inviteId: string
  ): Promise<{ success: boolean; invite: AgencyInvite }> {
    return this.request(
      `/api/agency/${encodeURIComponent(id)}/invites/${encodeURIComponent(inviteId)}`,
      { method: 'DELETE' }
    );
  }

  async getAgencyInvitePreview(
    token: string
  ): Promise<{ success: boolean } & AgencyInvitePreview> {
    return this.request(`/api/agency/invites/${encodeURIComponent(token)}`);
  }

  /**
   * PA0 activation: the invite token authorizes creating (or signing into) an
   * agency account for that tenant. A password is always required so a
   * forwarded link cannot take over an existing account. Never attaches or
   * converts a personal account.
   */
  async acceptAgencyInvite(
    token: string,
    credentials: { email: string; password: string; name?: string }
  ): Promise<
    AgencyAuthSession & {
      alreadyMember: boolean;
      message: string;
    }
  > {
    return this.request(
      `/api/agency/invites/${encodeURIComponent(token)}/accept`,
      {
        method: 'POST',
        body: JSON.stringify({
          email: credentials.email.trim().toLowerCase(),
          password: credentials.password,
          ...(credentials.name?.trim() ? { name: credentials.name.trim() } : {}),
        }),
      }
    );
  }

  // Trip endpoints
  async generateItinerary(input: TripInput): Promise<Trip> {
    return this.request('/api/itinerary/generate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async generateItineraryStream(
    input: TripInput,
    callbacks: {
      onProgress: (data: StreamProgressEvent) => void;
      onComplete: (trip: Trip) => void;
      onError: (errorMessage: string) => void;
    },
    options: { signal?: AbortSignal; attemptId?: string } = {}
  ): Promise<void> {
    const { signal, attemptId } = options;
    const url = `${this.baseUrl}/api/itinerary/generate-stream`;
    const aborted = () => Boolean(signal?.aborted);
    let settled = false;

    try {
      const streamHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      // One key per submit→cancel→retry session so the retry cannot create a
      // second trip if the first request finished saving as we cancelled.
      if (attemptId) streamHeaders['x-generation-attempt'] = attemptId;
      await this.applyCsrf('POST', streamHeaders);
      if (aborted()) return;

      const response = await fetch(url, {
        method: 'POST',
        headers: streamHeaders,
        credentials: 'include',
        body: JSON.stringify(input),
        signal,
      });

      if (!response.ok) {
        let errMessage = 'Unable to begin itinerary generation. Please try again.';
        try {
          const errorData = await response.json();
          errMessage = errorData.error || errorData.message || errMessage;
        } catch {
          if (response.status === 429) {
            errMessage = 'Generation limit reached. Please wait a few minutes before trying again.';
          } else if (response.status >= 500) {
            errMessage = 'Our AI service is experiencing high traffic. Please try again shortly.';
          }
        }
        throw new Error(errMessage);
      }

      if (!response.body) {
        throw new Error('Unable to read streaming response from server.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      try {
        while (true) {
          if (aborted()) {
            await reader.cancel().catch(() => undefined);
            return;
          }

          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;

            const jsonText = trimmed.slice(5).trim();
            if (!jsonText) continue;

            try {
              const event = JSON.parse(jsonText);
              if (event.type === 'progress') {
                if (aborted()) return;
                callbacks.onProgress({
                  stage: event.stage || 1,
                  progress: event.progress || 10,
                  message: event.message || 'Crafting itinerary...',
                });
              } else if (event.type === 'complete') {
                if (aborted()) return;
                settled = true;
                callbacks.onComplete(event.trip);
                return;
              } else if (event.type === 'error') {
                if (aborted()) return;
                settled = true;
                const isTechnical =
                  event.message &&
                  (event.message.includes('GoogleGenerativeAI') ||
                    event.message.includes('API key') ||
                    event.message.includes('JSON') ||
                    event.message.includes('at position'));
                callbacks.onError(
                  isTechnical
                    ? 'We encountered an issue preparing your travel plan. Please try generating again.'
                    : event.message || 'Generation encountered an error. Please try again.'
                );
                return;
              }
            } catch (err) {
              console.warn('Unable to parse streaming chunk:', err);
            }
          }
        }
      } finally {
        if (aborted()) {
          await reader.cancel().catch(() => undefined);
        }
      }

      // The server ends without a terminal event only when the request was
      // cancelled or the connection died. Say so instead of leaving a spinner.
      if (!settled && !aborted()) {
        callbacks.onError(
          'The connection closed before your itinerary was ready. Nothing was saved — please try again.'
        );
      }
    } catch (err: unknown) {
      if (aborted() || (err instanceof Error && err.name === 'AbortError')) return;

      const message = err instanceof Error ? err.message : '';
      const isNetwork =
        message.includes('fetch') || message.includes('Network') || message.includes('connection');
      callbacks.onError(
        isNetwork
          ? 'Connection interrupted while generating your itinerary. Please check your internet connection and try again.'
          : message || 'Unable to complete itinerary generation. Please try again.'
      );
    }
  }

  getTravelStyle() {
    return this.request<{ style: import("../types/travelStyle").TravelStyle | null }>("/api/fellowships/me/style");
  }

  saveTravelStyle(style: import("../types/travelStyle").TravelStyle) {
    return this.request<{ style: import("../types/travelStyle").TravelStyle }>("/api/fellowships/me/style", {
      method: "PUT", body: JSON.stringify(style),
    });
  }

  fellowships(filters: Record<string, string>, page: number) {
    const params = new URLSearchParams({ ...filters, page: String(page) });
    type Card = Pick<import("../lib/fellowshipDraft").Idea, "title" | "introduction" | "destination" | "month" | "capacity" | "budget" | "pace" | "interests">
      & { id: string; handle: string; occupancy: number; reasons: string[]; matchScore?: number };
    return this.request<{ items: Card[]; hasMore: boolean; alternatives?: string[] }>("/api/fellowships?" + params);
  }

  invitation(id: string) {
    return this.request<import("../lib/fellowshipDraft").Idea & { handle: string; occupancy: number; travelStyle?: import("../types/travelStyle").VisibleStyle }>(
      '/api/fellowships/' + encodeURIComponent(id)
    );
  }

  setRecruitment(id: string, baseRev: number, action: "open" | "pause" | "close" | "renew") {
    return this.request<Pick<Trip, "recruitment" | "rev" | "invitationExpiresAt" | "renewalReminderAt">>(
      '/api/fellowships/' + encodeURIComponent(id) + '/recruitment',
      { method: 'POST', body: JSON.stringify({ baseRev, action }) }
    );
  }

  fellowshipConfig() {
    return this.request<{ enabled: boolean; recruitment: boolean; navigation: boolean; capacityLimit: number }>('/api/fellowships/config');
  }

  saveIdea(idea: import('../lib/fellowshipDraft').Idea, attempt: string, edit?: { id: string; baseRev: number }) {
    return this.request<{ id: string; rev: number }>(
      edit ? '/api/fellowships/' + encodeURIComponent(edit.id) : '/api/fellowships',
      { method: edit ? 'PATCH' : 'POST', body: JSON.stringify(edit ? { idea, baseRev: edit.baseRev } : { idea, attempt }) }
    );
  }

  async getTrips(params?: { search?: string; status?: string; scope?: 'owned' | 'shared' | 'all' }): Promise<Trip[]> {
    const query = new URLSearchParams({ ideas: '1' });
    if (params?.search) query.append('search', params.search);
    if (params?.status && params.status !== 'all') query.append('status', params.status);
    if (params?.scope) query.append('scope', params.scope);
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/api/itinerary${queryString}`);
  }

  async getTrip(id: string, includeIdeas = false): Promise<Trip> {
    return this.request(`/api/itinerary/${id}${includeIdeas ? '?ideas=1' : ''}`);
  }

  /** M7.7: deleted trips the caller still owns, newest deletion first. */
  async getDeletedTrips(): Promise<Trip[]> {
    return this.request('/api/itinerary/trash');
  }

  /** M7.7: recover a soft-deleted trip. Share links and invites stay revoked. */
  async restoreTrip(id: string): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/restore`, {
      method: 'POST',
    });
  }

  /** M7.7: permanently remove a deleted trip and its chat, polls and receipts. */
  async purgeTrip(id: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/itinerary/${id}/purge`, {
      method: 'DELETE',
    });
  }

  async updateTrip(
    id: string,
    updates: { title?: string; status?: string; tripDetails?: ItineraryData }
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}`, {
      method: 'PUT',
      // revMode 'required' (E4): the owner's metadata PUT must say which
      // version it was looking at.
      body: this.withBaseRev(id, updates),
    });
  }

  /**
   * M7.2: editor-ranked itinerary content save. Used by add / delete / rename
   * and TravelAI Apply, which cannot be expressed as one activity patch.
   * `title` and `status` stay on the owner-only `updateTrip` route.
   */
  async saveTripItinerary(id: string, tripDetails: ItineraryData, baseRev?: number): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/itinerary`, {
      method: 'PUT',
      body: baseRev === undefined
        ? this.withBaseRev(id, { tripDetails })
        : JSON.stringify({ tripDetails, baseRev }),
    });
  }

  /**
   * Phase 20: apply the first manual itinerary (blank or drafted) to an
   * existing fellowship or draft trip without replacing trip ID, members,
   * chat history, decisions, or visibility.
   */
  async applyManualPlan(
    id: string,
    payload: import('../lib/manualPlan').ManualPlanPayload,
    idea = false
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${encodeURIComponent(id)}/plan${idea ? '?ideas=1' : ''}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  /** Phase 27: private per-member journey confirmation & repeat idea creation. */
  getJourneyConfirmation(id: string) {
    return this.request<{
      confirmedCount: number;
      qualified: boolean;
      mine: { confirmed: boolean; note: string; confirmedAt: string } | null;
    }>(`/api/itinerary/${encodeURIComponent(id)}/journey-confirmation`);
  }

  saveJourneyConfirmation(id: string, input: { confirmed: boolean; note?: string }) {
    return this.request<{
      confirmedCount: number;
      qualified: boolean;
      mine: { confirmed: boolean; note: string; confirmedAt: string } | null;
    }>(`/api/itinerary/${encodeURIComponent(id)}/journey-confirmation`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  createRepeatIdea(id: string, attempt: string) {
    return this.request<{ id: string; rev: number }>(
      `/api/itinerary/${encodeURIComponent(id)}/repeat-idea`,
      { method: 'POST', body: JSON.stringify({ attempt }) }
    );
  }

  /** Phase 26: cancel a trip, closing recruitment while keeping members and balances intact. */
  async cancelTrip(
    id: string,
    baseRev: number,
    reason?: string,
    idea = false
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${encodeURIComponent(id)}/cancel${idea ? '?ideas=1' : ''}`, {
      method: 'POST',
      body: JSON.stringify({ baseRev, ...(reason?.trim() ? { reason: reason.trim() } : {}) }),
    });
  }

  /**
   * Phase 22: opt an existing private personal plan into fellowship recruitment
   * without publishing the itinerary or changing existing membership.
   */
  async enablePlanRecruitment(
    id: string,
    input: {
      baseRev: number;
      idea: import('../lib/fellowshipDraft').Idea;
      open: boolean;
    }
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${encodeURIComponent(id)}/fellowship/enable`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /**
   * Phase 21: generate an optional AI itinerary proposal from explicitly
   * selected inputs. Never mutates the trip or reads private chat/notes.
   */
  async previewAiPlan(
    id: string,
    input: import('../lib/manualPlan').AiProposalRequestInput,
    options: { idea?: boolean; signal?: AbortSignal } = {}
  ): Promise<{ success: boolean; proposal: import('../lib/manualPlan').AiProposal }> {
    return this.request(
      `/api/itinerary/${encodeURIComponent(id)}/plan/ai-preview${options.idea ? '?ideas=1' : ''}`,
      {
        method: 'POST',
        body: JSON.stringify(input),
        signal: options.signal,
      }
    );
  }

  async deleteTrip(id: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/itinerary/${id}`, {
      method: 'DELETE',
    });
  }

  async duplicateTrip(id: string): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/duplicate`, {
      method: 'POST',
    });
  }

  /**
   * Uploads a trip photo (multipart, editors only). Dimensions are the
   * downscaled size produced in the browser, stored so exports can lay out
   * without re-reading the bytes.
   */
  async uploadTripPhoto(
    tripId: string,
    photo: Blob,
    meta: { width?: number; height?: number } = {}
  ): Promise<{ success: boolean; media: TripPhoto }> {
    const form = new FormData();
    form.append('photo', photo, 'photo.jpg');
    if (meta.width) form.append('width', String(meta.width));
    if (meta.height) form.append('height', String(meta.height));
    return this.requestForm(`/api/itinerary/${tripId}/media`, form);
  }

  /** Deletes a trip photo. References to it vanish with `stripTripMediaRefs` only on copies. */
  async deleteTripPhoto(
    tripId: string,
    mediaId: string
  ): Promise<{ success: boolean }> {
    return this.request(`/api/itinerary/${tripId}/media/${mediaId}`, {
      method: 'DELETE',
    });
  }

  async shareTrip(id: string): Promise<{ success: boolean; shareId: string; message: string }> {
    return this.request(`/api/itinerary/${id}/share`, {
      method: 'POST',
    });
  }

  /** F7 (E5): revokes the public link — `isPublic` off + `shareId` cleared. */
  async revokeShare(id: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/itinerary/${id}/share`, {
      method: 'DELETE',
    });
  }

  async getSharedTrip(shareId: string): Promise<Trip> {
    return this.request(`/api/itinerary/shared/${shareId}`);
  }

  /** Milestone 8 G1/G2 — publish, update gallery copy, or unpublish (owner only). */
  async setTripPublication(
    id: string,
    payload: {
      published: boolean;
      hideExactDates?: boolean;
      summary?: string;
      tags?: string[];
    }
  ): Promise<{ success: boolean; publication: TripPublicationState }> {
    return this.request(`/api/itinerary/${id}/publish`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  /** Anonymous public profile: name, bio, avatar and published future trips. */
  async getTravelerProfile(
    handle: string
  ): Promise<{ success: boolean; traveler: GalleryTravelerProfile }> {
    return this.request(`/api/travelers/${encodeURIComponent(handle)}`);
  }

  /**
   * Milestone 8 G3 — anonymous gallery listing. Filters map 1:1 to the server
   * schema; `total` is the size of the whole filtered set (not the page), which
   * is what the nav threshold in `useGalleryEnabled` reads. `when` splits the
   * joinable trips from the copy-only ones.
   */
  async getExplore(
    filters: ExploreFilters = {},
    options: { signal?: AbortSignal } = {}
  ): Promise<{ success: boolean } & ExplorePage> {
    const query = new URLSearchParams();
    if (filters.q?.trim()) query.append('q', filters.q.trim());
    if (filters.duration) query.append('duration', filters.duration);
    if (filters.groupType?.trim()) query.append('groupType', filters.groupType.trim());
    if (filters.tag?.trim()) query.append('tags', filters.tag.trim());
    if (filters.when) query.append('when', filters.when);
    if (filters.page) query.append('page', String(filters.page));
    if (filters.limit) query.append('limit', String(filters.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/api/explore${suffix}`, { signal: options.signal });
  }

  /** One public trip page. 404 once unpublished, expired or deleted. */
  async getGalleryTrip(
    tripId: string
  ): Promise<{ success: boolean; trip: GalleryTrip }> {
    return this.request(`/api/explore/${encodeURIComponent(tripId)}`);
  }

  /**
   * M10 E1 — anonymous event listing, soonest start first. `agency` narrows it
   * to one agency page; an unpublished or unknown slug answers an empty page.
   */
  async getPublicEvents(
    filters: PublicEventFilters = {},
    options: { signal?: AbortSignal } = {}
  ): Promise<{ success: boolean } & PublicEventsPage> {
    const query = new URLSearchParams();
    if (filters.agency?.trim()) query.append('agency', filters.agency.trim());
    if (filters.cursor) query.append('cursor', filters.cursor);
    if (filters.limit) query.append('limit', String(filters.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/api/events${suffix}`, { signal: options.signal });
  }

  /** M10 E1 — one public event page; closed and finished events stay readable. */
  async getPublicEvent(
    eventId: string
  ): Promise<{ success: boolean; event: PublicEventDetail }> {
    return this.request(`/api/events/${encodeURIComponent(eventId)}`);
  }

  /**
   * M10 E2 — the guest's "I'm interested" write. No account is involved; a
   * second live interest for the same event answers 409 with a friendly note.
   */
  async submitEventInterest(
    eventId: string,
    payload: EventInterestInput
  ): Promise<{ success: boolean; interest: EventInterestAcknowledgement | null }> {
    return this.request(`/api/events/${encodeURIComponent(eventId)}/interest`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /**
   * PA6: the public "join as an agency" form. No account is created — a platform
   * admin reviews the request and provisioning happens on approval. The honeypot
   * field rides along so the server can drop bot submissions silently.
   */
  async submitAgencyApplication(
    payload: AgencyApplicationInput
  ): Promise<{
    success: boolean;
    message: string;
    submitted: boolean;
    statusToken?: string;
  }> {
    return this.request('/api/agency-applications', {
      method: 'POST',
      body: JSON.stringify({
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        email: payload.email.trim(),
        ...(payload.note?.trim() ? { note: payload.note.trim() } : {}),
        ...(payload.website ? { website: payload.website } : {}),
      }),
    });
  }

  /** Phase 30: private applicant-only status lookup using the issued capability token. */
  async getAgencyApplicationStatus(
    token: string
  ): Promise<{
    success: boolean;
    application: {
      name: string;
      email: string;
      phone: string;
      note: string;
      status: 'pending' | 'approved' | 'rejected';
      emailVerified: boolean;
      emailVerifiedAt?: string;
      needsCorrection: boolean;
      correctionNote?: string;
      correctionRequestedAt?: string;
      submittedAt: string;
      decidedAt?: string;
    };
  }> {
    return this.request(
      `/api/agency-applications/status/${encodeURIComponent(token.trim())}`
    );
  }

  /** Phase 34: request a fresh single-use mailbox verification email (tracking alone cannot verify email). */
  async resendAgencyEmailVerification(
    statusToken: string
  ): Promise<{
    success: boolean;
    message: string;
    sent: boolean;
    email: string;
    expiresAt: string;
  }> {
    return this.request(
      `/api/agency-applications/status/${encodeURIComponent(statusToken.trim())}/resend-verification`,
      { method: 'POST' }
    );
  }

  /** Phase 34: consume the separate single-use mailbox proof token sent via email. */
  async confirmAgencyEmailVerification(
    proofToken: string
  ): Promise<{
    success: boolean;
    message: string;
    application: {
      name: string;
      email: string;
      phone: string;
      note: string;
      status: 'pending' | 'approved' | 'rejected';
      emailVerified: boolean;
      emailVerifiedAt?: string;
      needsCorrection: boolean;
      correctionNote?: string;
      correctionRequestedAt?: string;
      submittedAt: string;
      decidedAt?: string;
    };
  }> {
    return this.request(
      `/api/agency-applications/verify-email/${encodeURIComponent(proofToken.trim())}`,
      { method: 'POST' }
    );
  }

  /** Phase 30/34: update pending application details; changing email resets verification and sends a fresh proof. */
  async updateAgencyApplication(
    token: string,
    payload: { name?: string; email?: string; phone?: string; note?: string }
  ): Promise<{
    success: boolean;
    message: string;
    application: {
      name: string;
      email: string;
      phone: string;
      note: string;
      status: 'pending' | 'approved' | 'rejected';
      emailVerified: boolean;
      emailVerifiedAt?: string;
      needsCorrection: boolean;
      correctionNote?: string;
      correctionRequestedAt?: string;
      submittedAt: string;
      decidedAt?: string;
      verificationResent?: boolean;
    };
  }> {
    return this.request(
      `/api/agency-applications/status/${encodeURIComponent(token.trim())}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  }

  /** Phase 31: read-only preflight for an approved partner activation link. */
  async previewAgencyActivation(token: string): Promise<{
    success: boolean;
    activation: {
      agencyName: string;
      workspace: string;
      email: string;
      expiresAt: string;
    };
  }> {
    return this.request(
      `/api/agency/auth/activate/${encodeURIComponent(token.trim())}`
    );
  }

  /** Phase 31: consume a single-use activation link and start an agency session. */
  async activateAgencyAccount(
    token: string,
    payload: { password: string; name?: string }
  ): Promise<AgencyAuthSession> {
    return this.request(
      `/api/agency/auth/activate/${encodeURIComponent(token.trim())}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  /** Phase 31: revoke prior unused links and issue a new activation link for an approved application. */
  async resendAgencyApplicationActivation(applicationId: string): Promise<{
    success: boolean;
    message: string;
    activation: {
      activationPath: string;
      expiresAt: string;
      workspace: string;
      email: string;
    };
  }> {
    return this.request(
      `/api/admin/applications/${encodeURIComponent(applicationId)}/resend-activation`,
      { method: 'POST' }
    );
  }

  /** Phase 32: preview the minimal shareable brief for a group trip (no roster/chat/logistics). */
  async getGroupAgencyBrief(tripId: string): Promise<{
    success: boolean;
    brief: {
      destination: string;
      durationDays: number | null;
      dateWindow: { start: string | null; end: string | null; flexible: boolean };
      partySize: number;
      travelStyle: string | null;
      excluded: string[];
    };
    previewMessage: string;
  }> {
    return this.request(`/api/itinerary/${encodeURIComponent(tripId)}/agency-brief`);
  }

  /** Phase 32: send the confirmed minimal brief to 1–3 published directory agencies. */
  async sendGroupHelpRequest(
    tripId: string,
    payload: {
      confirmShare: true;
      agencySlugs: string[];
      contactName: string;
      contactEmail: string;
      budgetBand?: 'under_25k' | '25k_50k' | '50k_1l' | 'above_1l' | 'not_sure';
      note?: string;
      includeDates?: boolean;
      includePartySize?: boolean;
    }
  ): Promise<{
    success: boolean;
    sent: Array<{ slug: string; enquiry: { id: string; status: string; createdAt: string | null } }>;
    failed: Array<{ slug: string; error: string }>;
  }> {
    return this.request(`/api/itinerary/${encodeURIComponent(tripId)}/agency-help`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /** M9 D3: anonymous agency directory listing. */
  async getAgencies(
    filters: AgencyDirectoryFilters = {}
  ): Promise<AgencyDirectoryPage> {
    const query = new URLSearchParams();
    if (filters.q?.trim()) query.append('q', filters.q.trim());
    if (filters.city?.trim()) query.append('city', filters.city.trim());
    if (filters.destination?.trim()) {
      query.append('destination', filters.destination.trim());
    }
    if (filters.specialty?.trim()) query.append('specialty', filters.specialty.trim());
    if (filters.language?.trim()) query.append('language', filters.language.trim());
    if (filters.cursor) query.append('cursor', filters.cursor);
    if (filters.limit) query.append('limit', String(filters.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/api/agencies${suffix}`);
  }

  /** M9 D3: filter chips with counts for the directory page. */
  async getAgencyFacets(): Promise<AgencyDirectoryFacetsResponse> {
    return this.request('/api/agencies/facets');
  }

  /** M9 D3: one published agency profile. 404 once unpublished or suspended. */
  async getPublicAgencyProfile(
    slug: string
  ): Promise<AgencyDirectoryPublicProfileResponse> {
    return this.request(`/api/agencies/${encodeURIComponent(slug)}`);
  }

  /**
   * One published package from the directory, with its price-free day-by-day
   * plan. The server re-checks the profile's public eligibility, so a draft,
   * hidden package or unpublished profile answers 404.
   */
  async getPublicAgencyPackage(
    slug: string,
    packageId: string
  ): Promise<AgencyDirectoryPackageResponse> {
    return this.request(
      `/api/agencies/${encodeURIComponent(slug)}/packages/${encodeURIComponent(packageId)}`
    );
  }

  /**
   * M9 D5: send an enquiry to a published agency. Anonymous by design — when the
   * visitor happens to be signed in the server also attributes the row to their
   * account, so it appears in `getMyEnquiries`. The response carries an id and
   * status only, never the contact details.
   */
  async submitAgencyEnquiry(
    slug: string,
    payload: AgencyEnquiryInput
  ): Promise<{ success: boolean; enquiry: AgencyEnquiryAcknowledgement }> {
    return this.request(
      `/api/agencies/${encodeURIComponent(slug)}/enquiries`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          phone: payload.phone?.trim() || undefined,
          startDate: payload.startDate || undefined,
          endDate: payload.endDate || undefined,
          flexible: payload.flexible === true,
          packageId: payload.packageId || undefined,
        }),
      }
    );
  }

  /** M9 D5: the signed-in traveller's own enquiry history. */
  async getMyEnquiries(
    filters: { cursor?: string; limit?: number } = {}
  ): Promise<AgencyEnquiryPage> {
    const query = new URLSearchParams();
    if (filters.cursor) query.append('cursor', filters.cursor);
    if (filters.limit) query.append('limit', String(filters.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/api/enquiries${suffix}`);
  }

  /**
   * M9 D8: the guest thread. The token is the capability, so no session is
   * required; the server returns the same conversation the profile page shows.
   */
  async getConversation(
    token: string
  ): Promise<{ success: boolean; conversation: AgencyConversation }> {
    return this.request(
      `/api/conversations/${encodeURIComponent(token)}`
    );
  }

  async sendConversationMessage(
    token: string,
    body: string
  ): Promise<{ success: boolean; conversation: AgencyConversation }> {
    return this.request(
      `/api/conversations/${encodeURIComponent(token)}/messages`,
      { method: 'POST', body: JSON.stringify({ body }) }
    );
  }

  /** The agency's live proposals for this thread, comparable in place. */
  async getConversationProposals(
    token: string
  ): Promise<{ success: boolean; proposals: AgencyProposalSummary[] }> {
    return this.request(
      `/api/conversations/${encodeURIComponent(token)}/proposals`
    );
  }

  async getConversationProposal(
    token: string,
    linkId: string
  ): Promise<{ success: boolean; proposal: AgencyProposalView }> {
    return this.request(
      `/api/conversations/${encodeURIComponent(token)}/proposals/${encodeURIComponent(linkId)}`
    );
  }

  getConversationProposalPdfUrl(token: string, linkId: string): string {
    return `${this.baseUrl}/api/conversations/${encodeURIComponent(
      token
    )}/proposals/${encodeURIComponent(linkId)}/pdf`;
  }

  async getConversationProposalPdfBlob(
    token: string,
    linkId: string
  ): Promise<Blob> {
    const response = await fetch(
      this.getConversationProposalPdfUrl(token, linkId)
    );
    if (!response.ok) {
      throw new ApiError('The proposal PDF could not be loaded.', response.status);
    }
    return response.blob();
  }

  /** M9 D8: the signed-in traveller's own thread (marks it read). */
  async getMyEnquiry(
    enquiryId: string
  ): Promise<{ success: boolean; conversation: AgencyConversation }> {
    return this.request(`/api/enquiries/${encodeURIComponent(enquiryId)}`);
  }

  async acceptEnquiryTripAccess(enquiryId: string) {
    return this.request<{
      success: boolean;
      tripAccess: Extract<AgencyEnquiryTripAccess, { status: 'joined' }>;
    }>(`/api/enquiries/${encodeURIComponent(enquiryId)}/trip-access/accept`, { method: 'POST' });
  }

  async sendMyEnquiryMessage(
    enquiryId: string,
    body: string
  ): Promise<{ success: boolean; conversation: AgencyConversation }> {
    return this.request(
      `/api/enquiries/${encodeURIComponent(enquiryId)}/messages`,
      { method: 'POST', body: JSON.stringify({ body }) }
    );
  }

  /** M9 D8: the agency's reply in the inbox sheet. */
  async sendAgencyEnquiryMessage(
    enquiryId: string,
    body: string
  ): Promise<{ success: boolean; conversation: AgencyConversation }> {
    return this.request(
      `/api/agency/enquiries/${encodeURIComponent(enquiryId)}/messages`,
      { method: 'POST', body: JSON.stringify({ body }) }
    );
  }

  /** M9 R1: unread replies and live proposals for the personal nav badges. */
  async getMyEnquirySummary(): Promise<MyEnquirySummaryResponse> {
    return this.request('/api/enquiries/summary');
  }

  /** M9 D8: every live proposal answering this account's own enquiries. */
  async getMyProposals(): Promise<{
    success: boolean;
    proposals: AgencyProposalSummary[];
  }> {
    return this.request('/api/proposals');
  }

  /** M9 R6: accept a proposal from the comparison instead of the token page. */
  async acceptMyProposal(
    linkId: string
  ): Promise<{ success: boolean; acceptance: AgencyProposalAcceptResult }> {
    return this.request(`/api/proposals/${encodeURIComponent(linkId)}/accept`, {
      method: 'POST',
    });
  }

  /** M9 R6: turn down this version; the conversation stays open. */
  async declineMyProposal(
    linkId: string
  ): Promise<{ success: boolean; decline: AgencyProposalDeclineResult }> {
    return this.request(`/api/proposals/${encodeURIComponent(linkId)}/decline`, {
      method: 'POST',
    });
  }

  /** The full pinned document for its owner; the token never leaves the link. */
  async getMyProposal(
    linkId: string
  ): Promise<{ success: boolean; proposal: AgencyProposalView }> {
    return this.request(`/api/proposals/${encodeURIComponent(linkId)}`);
  }

  getMyProposalPdfUrl(linkId: string): string {
    return `${this.baseUrl}/api/proposals/${encodeURIComponent(linkId)}/pdf`;
  }

  async getMyProposalPdfBlob(linkId: string): Promise<Blob> {
    let response: Response;
    try {
      response = await fetch(this.getMyProposalPdfUrl(linkId), {
        credentials: 'include',
      });
    } catch {
      throw new ApiError('Could not reach the server.', 0);
    }
    if (!response.ok) {
      let message = 'The proposal PDF could not be loaded.';
      try {
        const payload = await response.json();
        message = payload?.error || payload?.message || message;
      } catch {
        /* Binary or empty error body. */
      }
      throw new ApiError(message, response.status);
    }
    return response.blob();
  }

  /**
   * Milestone 8 G4 — copy a published trip into a fresh private draft owned by
   * the caller. The server reads only the public projection, records
   * `clonedFrom` attribution and caps clones at 10/day/account.
   */
  async cloneGalleryTrip(tripId: string): Promise<Trip> {
    return this.request(`/api/itinerary/${encodeURIComponent(tripId)}/clone`, {
      method: 'POST',
    });
  }

  /**
   * Milestone 8 G5 — ask the owner of a published trip to join. Approval grants
   * **commenter** only; the server enforces one pending request per trip and
   * 5 requests/day/account, and refuses blocked accounts.
   */
  async requestToJoinTrip(
    tripId: string,
    message?: string
  ): Promise<{ success: boolean; request: TripJoinRequest }> {
    return this.request(`/api/itinerary/${encodeURIComponent(tripId)}/join-request`, {
      method: 'POST',
      body: JSON.stringify({ message: message?.trim() || undefined }),
    });
  }

  sentIntroductions(page: number) {
    return this.request<{
      items: { tripId: string; title: string | null; request: TripJoinRequest; isMember: boolean }[];
      hasMore: boolean;
    }>("/api/fellowships/me/introductions?page=" + page);
  }

  /** My latest request for this trip plus membership flags. */
  async getJoinRequestState(
    tripId: string
  ): Promise<{ success: boolean } & JoinRequestState> {
    return this.request(`/api/itinerary/${encodeURIComponent(tripId)}/join-request`);
  }

  /** Withdraw my pending request. */
  async withdrawJoinRequest(
    tripId: string
  ): Promise<{ success: boolean; request: TripJoinRequest }> {
    return this.request(`/api/itinerary/${encodeURIComponent(tripId)}/join-request`, {
      method: 'DELETE',
    });
  }

  /** Owner queue (owner-only server-side). */
  async getJoinRequests(
    tripId: string, idea = false
  ): Promise<{ success: boolean; requests: TripJoinRequest[] }> {
    return this.request(`/api/itinerary/${encodeURIComponent(tripId)}/join-requests` + (idea ? '?ideas=1' : ''));
  }

  /** Owner approval — the server always adds a commenter, never an editor. */
  async approveJoinRequest(
    tripId: string,
    requestId: string, idea = false
  ): Promise<{ success: boolean; request: TripJoinRequest }> {
    return this.request(
      `/api/itinerary/${encodeURIComponent(tripId)}/join-requests/${encodeURIComponent(requestId)}/approve` + (idea ? '?ideas=1' : ''),
      { method: 'POST' }
    );
  }

  async declineJoinRequest(
    tripId: string,
    requestId: string, idea = false
  ): Promise<{ success: boolean; request: TripJoinRequest }> {
    return this.request(
      `/api/itinerary/${encodeURIComponent(tripId)}/join-requests/${encodeURIComponent(requestId)}/decline` + (idea ? '?ideas=1' : ''),
      { method: 'POST' }
    );
  }

  /** Block straight from the queue; the server also declines the request. */
  async blockJoinRequester(
    tripId: string,
    requestId: string, idea = false
  ): Promise<{ success: boolean; block: BlockedAccount }> {
    return this.request(
      `/api/itinerary/${encodeURIComponent(tripId)}/join-requests/${encodeURIComponent(requestId)}/block` + (idea ? '?ideas=1' : ''),
      { method: 'POST' }
    );
  }

  // Blocks (Milestone 8 G5) — personal account settings, not trip resources.
  blockHost(id: string, handle: string) {
    return this.request<{ success: boolean }>("/api/fellowships/" + encodeURIComponent(id) + "/block-host",
      { method: "POST", body: JSON.stringify({ handle }) });
  }

  async getBlocks(): Promise<{ success: boolean; blocks: BlockedAccount[] }> {
    return this.request('/api/blocks');
  }

  async blockUser(
    userId: string,
    reason?: string
  ): Promise<{ success: boolean; block: BlockedAccount }> {
    return this.request(`/api/blocks/${encodeURIComponent(userId)}`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason?.trim() || undefined }),
    });
  }

  async unblockUser(
    userId: string
  ): Promise<{ success: boolean; removed: boolean }> {
    return this.request(`/api/blocks/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  }

  /**
   * Milestone 8 G6 — report a published trip or traveler profile. Reporting is
   * an accountable personal action: the server requires a session, caps reports
   * at 10/day and stores one report per reporter+target.
   */
  async reportContent(input: {
    requestId?: string;
    targetType: ReportTargetType;
    targetId: string;
    reason: ReportReason;
    note?: string;
  }): Promise<ReportResult> {
    return this.request('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: input.targetType,
        targetId: input.targetId,
        requestId: input.requestId,
        reason: input.reason,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      }),
    });
  }

  // Collaboration (Milestone 6: members, invites, ownership)
  async getTripMembers(id: string, idea = false): Promise<{ success: boolean; members: TripMember[] }> {
    return this.request(`/api/itinerary/${id}/members` + (idea ? '?ideas=1' : ''));
  }

  async leaveTrip(id: string, idea = false): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/itinerary/${id}/members/me` + (idea ? '?ideas=1' : ''), { method: 'DELETE' });
  }

  async changeMemberRole(id: string, userId: string, role: TripRole): Promise<{ success: boolean; members: TripMember[] }> {
    return this.request(`/api/itinerary/${id}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  }

  async removeMember(id: string, userId: string, idea = false): Promise<{ success: boolean; members: TripMember[] }> {
    return this.request(`/api/itinerary/${id}/members/${userId}` + (idea ? '?ideas=1' : ''), { method: 'DELETE' });
  }

  async transferOwnership(id: string, toUserId: string): Promise<{ success: boolean; message: string; members: TripMember[] }> {
    return this.request(`/api/itinerary/${id}/transfer`, {
      method: 'POST',
      body: this.withBaseRev(id, { toUserId }),
    });
  }

  async createTripInvite(
    id: string,
    payload: { role: Exclude<TripRole, 'owner'>; kind?: 'link' | 'email'; email?: string; maxUses?: number; ttlHours?: number }
  ): Promise<{ success: boolean; invite: TripInviteInfo; link: string }> {
    return this.request(`/api/itinerary/${id}/invites`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getTripInvites(id: string): Promise<{ success: boolean; invites: TripInviteInfo[] }> {
    return this.request(`/api/itinerary/${id}/invites`);
  }

  async revokeTripInvite(id: string, inviteId: string): Promise<{ success: boolean; invite: TripInviteInfo }> {
    return this.request(`/api/itinerary/${id}/invites/${inviteId}`, { method: 'DELETE' });
  }

  async getInvitePreview(token: string): Promise<{ success: boolean } & InvitePreview> {
    return this.request(`/api/invites/${encodeURIComponent(token)}`);
  }

  async acceptInvite(
    token: string
  ): Promise<{ success: boolean; role: Exclude<TripRole, 'owner'>; alreadyMember: boolean; tripId: string; message: string }> {
    return this.request(`/api/invites/${encodeURIComponent(token)}/accept`, { method: 'POST' });
  }

  // Comments (Milestone 6, sprint F6a / F6b). No baseRev: comment writes never
  // touch the Trip document, so nothing here can trigger a REV_CONFLICT.
  async getTripComments(
    id: string,
    params?: { before?: string; limit?: number; idea?: boolean }
  ): Promise<{ success: boolean; comments: TripComment[]; nextCursor: string | null; dayCounts: Record<string, number> }> {
    const search = new URLSearchParams();
    if (params?.before) search.set('before', params.before);
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.idea) search.set('ideas', '1');
    const query = search.toString();
    return this.request(`/api/itinerary/${id}/comments${query ? `?${query}` : ''}`);
  }

  async addTripComment(
    id: string,
    payload: { body: string; day?: number; e2ee?: boolean; bot?: boolean },
    idea = false
  ): Promise<{ success: boolean; comment: TripComment }> {
    return this.request(`/api/itinerary/${id}/comments` + (idea ? '?ideas=1' : ''), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async editTripComment(
    id: string,
    commentId: string,
    body: string,
    e2ee?: boolean
  ): Promise<{ success: boolean; comment: TripComment }> {
    return this.request(`/api/itinerary/${id}/comments/${commentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ body, e2ee }),
    });
  }

  async removeTripComment(id: string, commentId: string): Promise<{ success: boolean; comment: TripComment }> {
    return this.request(`/api/itinerary/${id}/comments/${commentId}`, { method: 'DELETE' });
  }

  // Discussion extras (Milestone 7, F8a/F8b).
  /** The caller's read marker + unread count (server truth; seeds the FAB badge). */
  async getTripReadState(
    id: string, idea = false
  ): Promise<{ success: boolean; lastReadAt: string; unread: number }> {
    return this.request(`/api/itinerary/${id}/comments/read-state` + (idea ? '?ideas=1' : ''));
  }

  /** Marks the whole stream read up to now (flushed when a chat surface opens). */
  async markTripRead(id: string, idea = false): Promise<{ success: boolean; lastReadAt: string; unread: number }> {
    return this.request(`/api/itinerary/${id}/comments/read` + (idea ? "?ideas=1" : ""), { method: 'POST' });
  }

  /** F8a — best-effort "I'm composing" ping (decoration; errors swallowed). */
  async sendTypingPing(id: string): Promise<void> {
    try {
      await this.request(`/api/itinerary/${id}/events/typing`, { method: 'POST' });
    } catch {
      /* a dropped ping only skips one indicator blink — never worth surfacing */
    }
  }

  // Decisions (Milestone 7, F9). Snapshot records — no baseRev, like comments:
  // promote/unmark never touches the Trip document. Rank notes: PROMOTE is
  // author-or-owner (403 otherwise), UNMARK is promoter-or-owner.
  async getTripDecisions(id: string): Promise<{ success: boolean; decisions: TripDecision[] }> {
    return this.request(`/api/itinerary/${id}/decisions`);
  }

  async markCommentDecision(
    id: string,
    commentId: string
  ): Promise<{ success: boolean; decision: TripDecision }> {
    return this.request(`/api/itinerary/${id}/comments/${commentId}/decision`, {
      method: 'POST',
    });
  }

  async removeTripDecision(
    id: string,
    decisionId: string
  ): Promise<{ success: boolean; decision: TripDecision }> {
    return this.request(`/api/itinerary/${id}/decisions/${decisionId}`, { method: 'DELETE' });
  }

  /* ------------------------------------------------------------------------ */
  /*  Polls (Milestone 7, F13a). Every payload here is SEALED ciphertext — the  */
  /*  server validates shape and size only, and never counts a vote.            */
  /* ------------------------------------------------------------------------ */

  async getTripPolls(id: string, idea = false): Promise<{ success: boolean; polls: TripPoll[] }> {
    return this.request(`/api/itinerary/${id}/polls` + (idea ? "?ideas=1" : ""));
  }

  async createTripPoll(
    id: string,
    body: string, dateOptions?: string[]
  ): Promise<{ success: boolean; poll: TripPoll }> {
    return this.request(`/api/itinerary/${id}/polls` + (dateOptions ? "?ideas=1" : ""), {
      method: 'POST',
      body: JSON.stringify({ body, e2ee: true, dateOptions }),
    });
  }

  async voteTripPoll(
    id: string,
    pollId: string,
    choice: string, idea = false
  ): Promise<{ success: boolean; poll: TripPoll }> {
    return this.request(`/api/itinerary/${id}/polls/${pollId}/votes` + (idea ? "?ideas=1" : ""), {
      method: 'POST',
      body: JSON.stringify({ choice }),
    });
  }

  async closeTripPoll(
    id: string,
    pollId: string, idea = false
  ): Promise<{ success: boolean; poll: TripPoll }> {
    return this.request(`/api/itinerary/${id}/polls/${pollId}/close` + (idea ? "?ideas=1" : ""), { method: 'POST' });
  }

  confirmGroupDates(id: string, pollId: string, input: { start: string; end: string; salt: string; baseRev: number }) {
    return this.request("/api/itinerary/" + id + "/polls/" + pollId + "/confirm-dates?ideas=1", {
      method: "POST", body: JSON.stringify(input),
    });
  }

  async removeTripPoll(
    id: string,
    pollId: string
  ): Promise<{ success: boolean; poll: TripPoll }> {
    return this.request(`/api/itinerary/${id}/polls/${pollId}`, { method: 'DELETE' });
  }

  /* ------------------------------------------------------------------------ */
  /*  Chat keys (Milestone 7, F10) — the blind-carrier plumbing. Everything    */
  /*  here is opaque base64 the server stores verbatim.                        */
  /* ------------------------------------------------------------------------ */

  /** PUT /api/auth/chat-key — publish this browser's public key (idempotent). */
  async setMyChatKey(pubKey: string): Promise<{ success: boolean }> {
    return this.request('/api/auth/chat-key', {
      method: 'PUT',
      body: JSON.stringify({ pubKey }),
    });
  }

  async getTripChatKeys(tripId: string, idea = false): Promise<ChatKeysState> {
    return this.request(`/api/itinerary/${tripId}/chat/keys` + (idea ? "?ideas=1" : ""), { method: 'GET', cache: 'no-store' });
  }

  async putTripChatKeys(
    tripId: string,
    epoch: number,
    envelopes: Record<string, string>,
    idea = false
  ): Promise<ChatKeysState> {
    return this.request(`/api/itinerary/${tripId}/chat/keys` + (idea ? "?ideas=1" : ""), {
      method: 'PUT',
      body: JSON.stringify({ epoch, envelopes }),
    });
  }

  async addTripChatEnvelopes(
    tripId: string,
    expectedEpoch: number,
    envelopes: Record<string, string>,
    idea = false
  ): Promise<ChatKeysState> {
    return this.request(`/api/itinerary/${tripId}/chat/envelopes` + (idea ? "?ideas=1" : ""), {
      method: 'POST',
      body: JSON.stringify({ expectedEpoch, envelopes }),
    });
  }

  /**
   * POST /:id/chat/key-request (#40) — this member cannot read the chat yet.
   * The server emails the host once per key epoch. Safe to repeat.
   */
  async requestChatKeyShare(tripId: string, idea = false): Promise<{ success: boolean; waiting: boolean; hostEmailed: boolean }> {
    return this.request(`/api/itinerary/${tripId}/chat/key-request` + (idea ? "?ideas=1" : ""), {
      method: 'POST',
    });
  }

  /** GET /:id/chat/waiting (#40) — owner only: members waiting for the chat key. */
  async getChatKeyWaiting(tripId: string, idea = false): Promise<{ success: boolean; waiting: number }> {
    return this.request(`/api/itinerary/${tripId}/chat/waiting` + (idea ? "?ideas=1" : ""));
  }

  /**
   * POST /:id/chat/assistant (F12a) — one @TravelAI ask with client-fed
   * grounding. The reply comes back PLAINTEXT to this caller's browser ONLY;
   * the caller then encrypts it with the trip conversation key and posts it
   * through addTripComment as a bot:true row (the server stores no plaintext).
   * F12b: `proposal` carries ONE typed itinerary change (or null); F12f adds
   * `proposals` for a multi-edit set (0..3, empty when none). The client
   * envelope-wraps them into the bubble and a human applies them through the
   * normal save path.
   */
  async askAssistant(
    tripId: string,
    payload: { prompt: string; context?: Array<{ label: string; text: string }>; day?: number }
  ): Promise<{
    success: boolean;
    reply: string;
    proposal: AssistantProposal | null;
    proposals: AssistantProposal[];
    provider: string;
    cached: boolean;
  }> {
    return this.request(`/api/itinerary/${tripId}/chat/assistant`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /** E4b — keep the SSE presence entry alive (decoration only; errors ignored). */
  async sendPresenceHeartbeat(id: string, idea = false): Promise<void> {
    try {
      await this.request(`/api/itinerary/${id}/events/heartbeat` + (idea ? "?ideas=1" : ""), { method: 'POST' });
    } catch {
      /* presence is decoration — a missed heartbeat only freezes our own avatar */
    }
  }

  // Granular itinerary editing endpoints (Milestone 1)
  // These routes run with revMode 'required' (E4) — baseRev injected.
  async updateActivity(
    id: string,
    payload: { day: number; activityIndex: number; activity: ActivityItem }
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/activities`, {
      method: 'PUT',
      body: this.withBaseRev(id, payload),
    });
  }

  async reorderActivities(
    id: string,
    payload: { day: number; order: number[] }
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/activities/reorder`, {
      method: 'PUT',
      body: this.withBaseRev(id, payload),
    });
  }

  async moveTripDay(
    id: string,
    payload: { fromIndex: number; toIndex: number }
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/days/reorder`, {
      method: 'PUT',
      body: this.withBaseRev(id, payload),
    });
  }

  // Version history endpoints (Milestone 1)
  async getTripVersions(id: string): Promise<TripVersionsResponse> {
    return this.request(`/api/itinerary/${id}/versions`);
  }

  async getTripVersion(id: string, version: number): Promise<TripVersionDetails> {
    return this.request(`/api/itinerary/${id}/versions/${version}`);
  }

  async restoreTripVersion(
    id: string,
    version: number,
    note?: string
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/versions/${version}/restore`, {
      method: 'POST',
      body: this.withBaseRev(id, { note }),
    });
  }

  // Feedback & insights endpoints (Milestone 2: AI prompt improvements)
  async submitFeedback(
    id: string,
    payload: { rating: 'up' | 'down'; comment?: string }
  ): Promise<{ success: boolean; feedback: TripFeedback }> {
    return this.request(`/api/itinerary/${id}/feedback`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getTripInsights(): Promise<TripInsights> {
    return this.request('/api/itinerary/insights');
  }

  // Geo / distance endpoints (Milestone 4: Map & Geo)
  async getRoute(
    points: [number, number][],
    mode: 'walk' | 'bike' | 'drive' = 'drive'
  ): Promise<RouteResult> {
    return this.request('/api/geo/route', {
      method: 'POST',
      body: JSON.stringify({ points, mode }),
    });
  }

  // Expense ledger & travellers (Milestone 5: Budget & Financial)
  async getTripExpenses(id: string): Promise<{
    success: boolean;
    expenses: TripExpense[];
    participants: TripParticipant[];
    finance: TripFinance;
  }> {
    return this.request(`/api/itinerary/${id}/expenses`);
  }

  async addExpense(id: string, payload: ExpenseInput): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateExpense(
    id: string,
    expenseId: string,
    payload: Partial<ExpenseInput>
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/expenses/${expenseId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteExpense(id: string, expenseId: string): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/expenses/${expenseId}`, {
      method: 'DELETE',
    });
  }

  /** Uploads (or replaces) a receipt image/PDF for an expense (Milestone 5.5). */
  async uploadExpenseReceipt(id: string, expenseId: string, file: File): Promise<Trip> {
    const form = new FormData();
    form.append('receipt', file);
    return this.requestForm(`/api/itinerary/${id}/expenses/${expenseId}/receipt`, form);
  }

  /** Removes an expense's receipt (Milestone 5.5). */
  async deleteExpenseReceipt(id: string, expenseId: string): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/expenses/${expenseId}/receipt`, {
      method: 'DELETE',
    });
  }

  async updateParticipants(
    id: string,
    participants: { _id?: string; name: string; isMe?: boolean }[]
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/participants`, {
      method: 'PUT',
      // Whole-list replacement → revMode 'required' (E4).
      body: this.withBaseRev(id, { participants }),
    });
  }

  // Currency & rates (Milestone 5: Budget & Financial)
  async updateFinance(
    id: string,
    payload: { baseCurrency?: string; refresh?: boolean }
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/finance`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async getCurrencyRates(base: string, symbols?: string[]): Promise<CurrencyRateSnapshot> {
    const query = new URLSearchParams({ base });
    if (symbols?.length) query.append('symbols', symbols.join(','));
    return this.request(`/api/geo/currency/rates?${query.toString()}`);
  }

  // Weather advisories (Milestone 4: Map & Geo)
  async getWeather(
    lat: number,
    lng: number,
    start: string,
    end: string
  ): Promise<WeatherResponse> {
    const query = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      start,
      end,
    });
    return this.request(`/api/geo/weather?${query.toString()}`);
  }

  // Nearby search (Milestone 4: Map & Geo)
  async getNearby(
    lat: number,
    lng: number,
    category: NearbyCategory,
    radius?: number
  ): Promise<NearbyResponse> {
    const query = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      category,
    });
    if (radius) query.append('radius', String(radius));
    return this.request(`/api/geo/nearby?${query.toString()}`);
  }

  /** Asks the AI for a weather-aware replacement for a single day. */
  async suggestIndoorAlternative(id: string, day: number): Promise<DayAlternative> {
    return this.request(`/api/itinerary/${id}/days/${day}/indoor-alternative`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  /** Weather-aware routing analysis for a trip (Milestone 4.6). */
  async getWeatherRouting(id: string): Promise<WeatherRoutingResponse> {
    return this.request(`/api/itinerary/${id}/weather-routing`);
  }

  // User-drawn custom routes (Milestone 4: Map & Geo)
  async addRoute(id: string, payload: RouteInput): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/routes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateRoute(
    id: string,
    routeId: string,
    payload: Partial<RouteInput>
  ): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/routes/${routeId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteRoute(id: string, routeId: string): Promise<Trip> {
    return this.request(`/api/itinerary/${id}/routes/${routeId}`, {
      method: 'DELETE',
    });
  }
}

export const api = new ApiClient(API_BASE_URL);
