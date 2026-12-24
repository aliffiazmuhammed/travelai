import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import {
  fetchFellowshipConfig,
  setFellowshipRecruitment,
} from '@/api/fellowships';
import {
  approveJoinRequest,
  blockJoinRequester,
  declineJoinRequest,
  fetchJoinQueue,
  fetchTripMembers,
  leaveTrip,
  removeMember,
} from '@/api/people';
import type { MyTripDetail } from '@/api/trips';
import { useSession } from '@/auth/SessionProvider';
import { WEB_URL } from '@/config';
import { formatFellowshipBudget, formatFellowshipOccupancy } from '@/lib/fellowship';
import { buildFellowshipWebUrl, formatAgreedDateLabel } from '@/lib/webHandoff';
import { formatMonth } from '@/lib/format';
import { goToFellowshipChat } from '@/navigation/tabs';
import { space } from '@/theme/tokens';
import { AppText, Button, Card, InlineError } from '@/ui';

export function FellowshipGroupCard({ trip, compact = false }: { trip: MyTripDetail; compact?: boolean }) {
  const { user } = useSession();
  const router = useRouter();
  const client = useQueryClient();
  const isIdea = Boolean(trip.isIdeaDraft);
  const isOwner = trip.role === 'owner';
  const canEdit = isOwner || trip.role === 'editor';
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(!compact);

  const openWebSurface = async (surface: 'plan' | 'chat') => {
    const url = buildFellowshipWebUrl(WEB_URL, trip._id, surface);
    if (!url) {
      setError('Could not build a valid web link for this group.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      setError('Could not open the browser on this device.');
    }
  };

  const configQuery = useQuery({
    queryKey: ['fellowship', 'config'],
    queryFn: fetchFellowshipConfig,
    retry: false,
  });

  const membersQuery = useQuery({
    queryKey: ['fellowship-members', trip._id, isIdea],
    queryFn: () => fetchTripMembers(trip._id, isIdea),
    enabled: Boolean(trip.role),
    retry: false,
  });

  const queueQuery = useQuery({
    queryKey: ['fellowship-queue', trip._id, isIdea],
    queryFn: () => fetchJoinQueue(trip._id, isIdea),
    enabled: isOwner,
    retry: false,
  });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['my-trip', trip._id] });
    void client.invalidateQueries({ queryKey: ['my-trips'] });
    void client.invalidateQueries({ queryKey: ['fellowship-members', trip._id] });
    void client.invalidateQueries({ queryKey: ['fellowship-queue', trip._id] });
  };

  const recruitmentMutation = useMutation({
    mutationFn: (action: 'open' | 'pause' | 'renew' | 'close') => {
      if (!trip.rev) throw new Error('Refresh this group before changing recruitment.');
      return setFellowshipRecruitment(trip._id, trip.rev, action);
    },
    onSuccess: (res) => {
      setError(null);
      setNotice(`Invitation is now ${res.recruitment}.`);
      refresh();
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Could not update recruitment.');
      refresh();
    },
  });

  const decideMutation = useMutation({
    mutationFn: async (input: { id: string; decision: 'approve' | 'decline' | 'block' }) => {
      if (input.decision === 'approve') return approveJoinRequest(trip._id, input.id, isIdea);
      if (input.decision === 'decline') return declineJoinRequest(trip._id, input.id, isIdea);
      return blockJoinRequester(trip._id, input.id, isIdea);
    },
    onSuccess: (_res, vars) => {
      setError(null);
      setNotice(
        vars.decision === 'approve'
          ? 'Traveller accepted as a commenter.'
          : vars.decision === 'decline'
            ? 'Introduction declined.'
            : 'Traveller blocked and introduction closed.'
      );
      refresh();
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Could not save decision. Refreshing occupancy.');
      refresh();
    },
  });

  const removeMutation = useMutation({
    mutationFn: (targetUserId: string) => removeMember(trip._id, targetUserId, isIdea),
    onSuccess: () => {
      setError(null);
      setNotice('Member removed. Current members must rotate the chat key before sending.');
      refresh();
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Could not remove member.');
      refresh();
    },
  });

  const leaveMutation = useMutation({
    mutationFn: () => leaveTrip(trip._id, isIdea),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['my-trips'] });
      router.replace('/trips');
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Could not leave this group.');
    },
  });

  const idea = trip.fellowship;
  const members = membersQuery.data ?? [];
  const occupancy = members.length || trip.members?.length || 1;
  const capacity = idea?.capacity ?? occupancy;
  const open = trip.recruitment === 'open';
  const paused = trip.recruitment === 'paused';
  const closed = trip.recruitment === 'closed';
  const recruitmentEnabled = Boolean(configQuery.data?.recruitment);

  return (
    <View style={styles.root}>
      <Card style={styles.card}>
        <AppText variant="caption" tone="primary">
          Fellowship · {formatFellowshipOccupancy(occupancy, capacity)}
        </AppText>
        <AppText variant="title">{trip.title || 'Private fellowship'}</AppText>
        <AppText variant="caption" tone={trip.confirmedDatePolls?.length ? 'primary' : 'muted'}>
          {formatAgreedDateLabel(trip)}
        </AppText>
        {idea && expanded ? (
          <View style={styles.meta}>
            <AppText variant="caption" tone="muted">
              {idea.destination} · {idea.month ? formatMonth(idea.month) : 'Flexible dates'}
            </AppText>
            <AppText variant="body">{idea.introduction}</AppText>
            <AppText variant="caption" tone="muted">
              {formatFellowshipBudget(idea.budget)}
            </AppText>
          </View>
        ) : !idea ? (
          <AppText variant="caption" tone="muted">
            No itinerary yet. Dates, budget and route are still open.
          </AppText>
        ) : null}

        <View style={styles.actions}>
          <Button label="Open group chat" size="sm" onPress={() => goToFellowshipChat(trip._id)} />
          {canEdit ? (
            <Button
              label={isIdea ? 'Create plan on web' : 'Plan on web'}
              variant="secondary"
              size="sm"
              onPress={() => void openWebSurface('plan')}
            />
          ) : (
            <Button
              label="Dates on web"
              variant="secondary"
              size="sm"
              onPress={() => void openWebSurface('chat')}
            />
          )}
          {compact ? (
            <Button
              label={expanded ? 'Hide group controls' : 'Manage group'}
              variant="ghost"
              size="sm"
              onPress={() => setExpanded((prev) => !prev)}
            />
          ) : null}
        </View>

        {expanded && isOwner && idea && configQuery.data?.enabled && !open ? (
          <Button
            label="Edit idea"
            variant="secondary"
            onPress={() => router.push({ pathname: '/fellowships/new', params: { edit: trip._id } })}
          />
        ) : null}
      </Card>

      {notice ? (
        <AppText variant="caption" tone="primary">
          {notice}
        </AppText>
      ) : null}
      {error ? <InlineError message={error} /> : null}

      {expanded && isOwner && idea ? (
        <Card style={styles.card}>
          <AppText variant="heading">
            {closed
              ? 'Invitation closed'
              : paused
                ? 'Invitation paused'
                : open
                  ? 'Open to travellers'
                  : 'Ready to recruit'}
          </AppText>
          <View style={styles.actions}>
            {recruitmentEnabled && !open ? (
              <Button
                label={closed ? 'Reopen invitation' : 'Publish invitation'}
                size="sm"
                loading={recruitmentMutation.isPending}
                onPress={() => recruitmentMutation.mutate('open')}
              />
            ) : null}
            {recruitmentEnabled && open && !idea.month ? (
              <Button
                label="Renew"
                variant="secondary"
                size="sm"
                onPress={() => recruitmentMutation.mutate('renew')}
              />
            ) : null}
            {open ? (
              <Button
                label="Pause"
                variant="secondary"
                size="sm"
                onPress={() => recruitmentMutation.mutate('pause')}
              />
            ) : null}
            {open || paused ? (
              <Button
                label="Close"
                variant="danger"
                size="sm"
                onPress={() =>
                  Alert.alert(
                    'Close invitation?',
                    'Pending requests will end. Existing members keep access to the group.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Close invitation',
                        style: 'destructive',
                        onPress: () => recruitmentMutation.mutate('close'),
                      },
                    ]
                  )
                }
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      {expanded && isOwner && idea ? (
        <Card style={styles.card}>
          <AppText variant="heading">Introductions ({queueQuery.data?.length ?? 0})</AppText>
          {queueQuery.isError ? (
            <Button label="Retry queue" variant="secondary" size="sm" onPress={() => void queueQuery.refetch()} />
          ) : (queueQuery.data ?? []).length === 0 ? (
            <AppText variant="caption" tone="muted">
              No introductions waiting right now.
            </AppText>
          ) : (
            (queueQuery.data ?? []).map((req) => (
              <View key={req._id} style={styles.row}>
                <AppText variant="label">
                  {req.requester?.label || 'Traveller'}
                  {req.requester?.handle ? ` · @${req.requester.handle}` : ''}
                </AppText>
                {req.message ? <AppText variant="caption">{req.message}</AppText> : null}
                <View style={styles.actions}>
                  <Button
                    label="Accept"
                    size="sm"
                    disabled={!open || occupancy >= capacity || decideMutation.isPending}
                    onPress={() => decideMutation.mutate({ id: req._id, decision: 'approve' })}
                  />
                  <Button
                    label="Decline"
                    variant="secondary"
                    size="sm"
                    disabled={decideMutation.isPending}
                    onPress={() => decideMutation.mutate({ id: req._id, decision: 'decline' })}
                  />
                  <Button
                    label="Block"
                    variant="danger"
                    size="sm"
                    disabled={decideMutation.isPending}
                    onPress={() => decideMutation.mutate({ id: req._id, decision: 'block' })}
                  />
                </View>
              </View>
            ))
          )}
        </Card>
      ) : null}

      {expanded ? (
      <Card style={styles.card}>
        <AppText variant="heading">Members ({occupancy})</AppText>
        {members.map((member) => {
          const isMe = member.userId === user?._id;
          return (
            <View key={member.userId} style={styles.memberRow}>
              <AppText variant="caption">
                {isMe ? 'You' : member.label} · {member.role}
              </AppText>
              {member.role !== 'owner' && isOwner ? (
                <Button
                  label="Remove"
                  variant="danger"
                  size="sm"
                  onPress={() =>
                    Alert.alert(
                      `Remove ${member.label}?`,
                      'They will lose future access. Existing expense history stays intact.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Remove',
                          style: 'destructive',
                          onPress: () => removeMutation.mutate(member.userId),
                        },
                      ]
                    )
                  }
                />
              ) : null}
              {member.role !== 'owner' && isMe ? (
                <Button
                  label="Leave"
                  variant="secondary"
                  size="sm"
                  onPress={() =>
                    Alert.alert(
                      'Leave this fellowship?',
                      'You will lose access to chat and private trip details. Check any balances first.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Leave group',
                          style: 'destructive',
                          onPress: () => leaveMutation.mutate(),
                        },
                      ]
                    )
                  }
                />
              ) : null}
            </View>
          );
        })}
        {isOwner ? (
          <AppText variant="caption" tone="muted">
            As host, close recruitment to stop new introductions. Ownership transfer is unavailable.
          </AppText>
        ) : null}
      </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  card: { gap: space.sm },
  meta: { gap: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  row: { gap: space.xs, paddingTop: space.xs, borderTopWidth: 1, borderTopColor: 'rgba(127,140,134,0.2)' },
  memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
