import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import {
  blockFellowshipHost,
  fetchFellowship,
  reportFellowshipInvitation,
  type ReportReason,
} from '@/api/fellowships';
import {
  fetchJoinRequestState,
  requestToJoin,
  withdrawJoinRequest,
} from '@/api/joinRequests';
import { JoinSheet } from '@/components/JoinSheet';
import {
  formatFellowshipBudget,
  formatFellowshipOccupancy,
  resolveJoinReceipt,
} from '@/lib/fellowship';
import { formatMonth, formatPace } from '@/lib/format';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineError,
  Screen,
  Sheet,
  Skeleton,
  TextField,
} from '@/ui';

const REPORT_REASONS: readonly { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'scam', label: 'Scam or misleading' },
  { value: 'privacy', label: 'Private contact details' },
  { value: 'other', label: 'Other' },
];

export default function FellowshipDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const fellowshipId = Array.isArray(id) ? id[0] : id ?? '';
  const router = useRouter();
  const client = useQueryClient();
  const { palette } = useTheme();

  const [joinOpen, setJoinOpen] = useState(false);
  const [note, setNote] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('spam');
  const [reportNote, setReportNote] = useState('');
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const submittingRef = useRef(false);

  const detailQuery = useQuery({
    queryKey: ['fellowship', fellowshipId],
    queryFn: () => fetchFellowship(fellowshipId),
    enabled: Boolean(fellowshipId),
    retry: false,
  });

  const joinQuery = useQuery({
    queryKey: ['fellowship-join', fellowshipId],
    queryFn: () => fetchJoinRequestState(fellowshipId),
    enabled: Boolean(fellowshipId),
    retry: false,
  });

  const submitJoin = useMutation({
    mutationFn: (message: string) => requestToJoin(fellowshipId, message.trim() || undefined),
    onSuccess: () => {
      setJoinOpen(false);
      setNote('');
      setJoinError(null);
      void client.invalidateQueries({ queryKey: ['fellowship-join', fellowshipId] });
    },
    onError: (err) => {
      setJoinError(
        err instanceof ApiError ? err.message : 'Could not send your introduction. Please retry.'
      );
    },
    onSettled: () => {
      submittingRef.current = false;
    },
  });

  const withdraw = useMutation({
    mutationFn: () => withdrawJoinRequest(fellowshipId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['fellowship-join', fellowshipId] });
    },
  });

  const report = useMutation({
    mutationFn: () =>
      reportFellowshipInvitation({
        targetId: fellowshipId,
        reason: reportReason,
        note: reportNote,
      }),
    onSuccess: (res) => {
      setReportOpen(false);
      setReportNote('');
      setSafetyMessage(
        res.hidden
          ? 'Report submitted. This invitation has been hidden for review.'
          : 'Report submitted for review.'
      );
      if (res.hidden) {
        void client.invalidateQueries({ queryKey: ['fellowships'] });
      }
    },
    onError: (err) => {
      setSafetyMessage(
        err instanceof ApiError ? err.message : 'Could not submit your report. Please try again.'
      );
    },
  });

  const block = useMutation({
    mutationFn: () => blockFellowshipHost(fellowshipId, detailQuery.data?.handle ?? ''),
    onSuccess: () => {
      setBlockOpen(false);
      setBlocked(true);
      setSafetyMessage('Host blocked. You will not see each other’s invitations while signed in.');
      void client.invalidateQueries({ queryKey: ['fellowships'] });
    },
    onError: (err) => {
      setSafetyMessage(
        err instanceof ApiError ? err.message : 'Could not block this host. Please try again.'
      );
    },
  });

  const handleSend = () => {
    if (submittingRef.current || submitJoin.isPending) return;
    submittingRef.current = true;
    setJoinError(null);
    submitJoin.mutate(note);
  };

  if (detailQuery.isPending) {
    return (
      <Screen scroll contentContainerStyle={styles.container}>
        <Skeleton height={28} width="45%" />
        <Skeleton height={36} width="80%" />
        <Skeleton height={160} />
      </Screen>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <Screen scroll contentContainerStyle={styles.container}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backRow}>
          <Ionicons name="arrow-back" size={20} color={palette.foreground} />
          <AppText variant="label">Back</AppText>
        </Pressable>
        <EmptyState
          icon="compass-outline"
          title="Invitation unavailable"
          body="This fellowship may be paused, closed, or unavailable right now."
          action={{ label: 'Try again', onPress: () => void detailQuery.refetch() }}
        />
      </Screen>
    );
  }

  const detail = detailQuery.data;
  const joinState = joinQuery.data;
  const receipt = resolveJoinReceipt(joinState?.request);
  const canIntroduce =
    !blocked &&
    !joinState?.isOwner &&
    !joinState?.isMember &&
    joinState?.joinable !== false &&
    receipt.kind !== 'pending' &&
    receipt.kind !== 'approved';

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backRow}>
        <Ionicons name="arrow-back" size={20} color={palette.foreground} />
        <AppText variant="label">Back</AppText>
      </Pressable>

      <View style={styles.header}>
        <AppText variant="caption" tone="primary">
          {detail.destination} · {formatFellowshipOccupancy(detail.occupancy, detail.capacity)}
        </AppText>
        <AppText variant="display">{detail.title}</AppText>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/traveler/[handle]', params: { handle: detail.handle } })}
        >
          <AppText variant="caption" tone="muted">
            Hosted by @{detail.handle}
          </AppText>
        </Pressable>
      </View>

      <Card style={styles.card}>
        <AppText variant="body">{detail.introduction}</AppText>
        <View style={styles.metaGrid}>
          <AppText variant="caption" tone="muted">
            Dates: {detail.month ? formatMonth(detail.month) : 'Flexible dates'}
          </AppText>
          <AppText variant="caption" tone="muted">
            {formatFellowshipBudget(detail.budget)}
          </AppText>
          {detail.origin ? (
            <AppText variant="caption" tone="muted">From: {detail.origin}</AppText>
          ) : null}
          {detail.pace ? (
            <AppText variant="caption" tone="muted">Pace: {formatPace(detail.pace)}</AppText>
          ) : null}
          {detail.interests ? (
            <AppText variant="caption" tone="muted">Interests: {detail.interests}</AppText>
          ) : null}
          {detail.languages ? (
            <AppText variant="caption" tone="muted">Languages: {detail.languages}</AppText>
          ) : null}
          {detail.flexibleDetails ? (
            <AppText variant="caption" tone="muted">Flexible on: {detail.flexibleDetails}</AppText>
          ) : null}
        </View>
      </Card>

      {joinQuery.isError ? (
        <View style={styles.metaGrid}>
          <InlineError message="Could not load your introduction status." />
          <Button label="Retry" variant="secondary" size="sm" onPress={() => void joinQuery.refetch()} />
        </View>
      ) : null}

      {joinState?.isOwner ? (
        <Card style={styles.card}>
          <AppText variant="heading">You host this fellowship</AppText>
          <AppText variant="caption" tone="muted">
            Review introductions and manage recruitment from your trips.
          </AppText>
          <Button
            label="Open group"
            onPress={() => router.push({ pathname: '/my-trip/[id]', params: { id: fellowshipId } })}
          />
        </Card>
      ) : joinState?.isMember ? (
        <Card style={styles.card}>
          <AppText variant="heading">You’re part of this group</AppText>
          <Button
            label="Open group chat"
            onPress={() => router.push({ pathname: '/fellowships/chat/[id]', params: { id: fellowshipId } })}
          />
        </Card>
      ) : (
        <Card style={styles.card}>
          {receipt.kind !== 'none' ? (
            <View style={styles.receipt}>
              <AppText variant="heading">{receipt.label}</AppText>
              {joinState?.request?.message ? (
                <AppText variant="caption" tone="muted">
                  “{joinState.request.message}”
                </AppText>
              ) : null}
              {receipt.kind === 'pending' ? (
                <Button
                  label={withdraw.isPending ? 'Withdrawing…' : 'Withdraw introduction'}
                  variant="secondary"
                  loading={withdraw.isPending}
                  onPress={() => withdraw.mutate()}
                />
              ) : null}
            </View>
          ) : null}

          {canIntroduce ? (
            <Button
              label="Introduce yourself"
              onPress={() => {
                setJoinError(null);
                setJoinOpen(true);
              }}
            />
          ) : receipt.kind === 'none' && !blocked ? (
            <AppText variant="caption" tone="muted">
              This fellowship is not accepting introductions right now.
            </AppText>
          ) : null}
        </Card>
      )}

      {safetyMessage ? (
        <AppText variant="caption" tone="muted">
          {safetyMessage}
        </AppText>
      ) : null}

      {!joinState?.isOwner ? (
        <View style={styles.safetyRow}>
          <Button
            label="Report invitation"
            variant="ghost"
            size="sm"
            onPress={() => setReportOpen(true)}
          />
          <Button
            label={blocked ? 'Host blocked' : 'Block host'}
            variant="ghost"
            size="sm"
            disabled={blocked}
            onPress={() => setBlockOpen(true)}
          />
        </View>
      ) : null}

      <JoinSheet
        visible={joinOpen}
        hostName={`@${detail.handle}`}
        message={note}
        onChangeMessage={setNote}
        submitting={submitJoin.isPending}
        error={joinError}
        onClose={() => {
          if (!submitJoin.isPending) setJoinOpen(false);
        }}
        onSubmit={handleSend}
      />

      <Sheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report invitation"
        dismissLabel="Close report sheet"
        closeLabel="Close"
        footer={
          <Button
            label={report.isPending ? 'Sending…' : 'Submit report'}
            loading={report.isPending}
            onPress={() => report.mutate()}
          />
        }
      >
        <View style={styles.sheetBody}>
          <View style={styles.reasons}>
            {REPORT_REASONS.map((item) => {
              const selected = reportReason === item.value;
              return (
                <Pressable
                  key={item.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setReportReason(item.value)}
                  style={[
                    styles.reasonChip,
                    {
                      borderColor: selected ? palette.primary : palette.border,
                      backgroundColor: selected ? palette.muted : palette.card,
                    },
                  ]}
                >
                  <AppText variant="caption" tone={selected ? 'primary' : 'default'}>
                    {item.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <TextField
            label="Details (optional)"
            value={reportNote}
            onChangeText={setReportNote}
            maxLength={500}
            multiline
            placeholder="Share what looks unsafe or misleading."
          />
        </View>
      </Sheet>

      <Sheet
        visible={blockOpen}
        onClose={() => setBlockOpen(false)}
        title={`Block @${detail.handle}?`}
        dismissLabel="Cancel block"
        closeLabel="Close"
        footer={
          <Button
            label={block.isPending ? 'Blocking…' : 'Confirm block'}
            variant="danger"
            loading={block.isPending}
            onPress={() => block.mutate()}
          />
        }
      >
        <AppText variant="body" tone="muted">
          You will not see each other’s invitations while signed in, and pending introductions
          between you will close. Blocking does not remove either of you from existing shared
          groups.
        </AppText>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.lg, paddingBottom: space.xxl },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  header: { gap: space.xs },
  card: { gap: space.md },
  metaGrid: { gap: space.xs },
  receipt: { gap: space.sm },
  safetyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sheetBody: { gap: space.md },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  reasonChip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
});
