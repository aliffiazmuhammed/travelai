import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import {
  fetchComments,
  markDiscussionRead,
  postComment,
} from '@/api/discussion';
import { fetchMyTrip } from '@/api/trips';
import { useSession } from '@/auth/SessionProvider';
import { WEB_URL } from '@/config';
import { useDiscussionCrypto } from '@/hooks/useDiscussionCrypto';
import { buildFellowshipWebUrl, formatAgreedDateLabel } from '@/lib/webHandoff';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { AppText, Button, Card, InlineError, Screen, Skeleton, TextField } from '@/ui';

export default function FellowshipChatScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const tripId = Array.isArray(id) ? id[0] : id ?? '';
  const { user } = useSession();
  const router = useRouter();
  const client = useQueryClient();
  const { palette } = useTheme();

  const tripQuery = useQuery({
    queryKey: ['my-trip', tripId],
    queryFn: () => fetchMyTrip(tripId, true),
    enabled: Boolean(tripId && user),
    retry: false,
    refetchInterval: 30_000,
  });

  const trip = tripQuery.data;
  const isIdea = Boolean(trip?.isIdeaDraft);
  const crypto = useDiscussionCrypto(
    tripId || undefined,
    user?._id,
    Boolean(trip && user && trip.role),
    isIdea
  );

  const commentsQuery = useQuery({
    queryKey: ['fellowship-comments', tripId, isIdea],
    queryFn: () => fetchComments(tripId, { idea: isIdea, limit: 50 }),
    enabled: Boolean(trip && user && trip.role),
    retry: false,
    refetchInterval: 10_000,
  });

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const rows = commentsQuery.data?.comments ? [...commentsQuery.data.comments].reverse() : [];

  useEffect(() => {
    if (commentsQuery.data?.comments?.length) {
      crypto.syncRows(commentsQuery.data.comments);
      void markDiscussionRead(tripId, undefined, isIdea).catch(() => {});
    }
  }, [commentsQuery.data, crypto.keyRevision, tripId, isIdea]);

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending || !crypto.canSend) return;
    setSending(true);
    setSendError(null);
    try {
      const fence = await crypto.captureSession();
      const payload = await crypto.encryptOutgoing(trimmed);
      if (!payload.e2ee) {
        throw new Error('Encryption is unavailable. Your message was not sent.');
      }
      await fence.check();
      const created = await postComment(tripId, payload, fence.sessionToken, isIdea);
      crypto.rememberPlaintext(created, trimmed);
      setText('');
      void client.invalidateQueries({ queryKey: ['fellowship-comments', tripId] });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Could not send message. Please retry.');
    } finally {
      setSending(false);
    }
  };

  if (tripQuery.isPending) {
    return (
      <Screen scroll contentContainerStyle={styles.container}>
        <Skeleton height={32} width="60%" />
        <Skeleton height={220} />
      </Screen>
    );
  }

  if (tripQuery.isError || !trip || !trip.role) {
    return (
      <Screen scroll contentContainerStyle={styles.container}>
        <Card style={styles.card}>
          <AppText variant="heading">Chat unavailable</AppText>
          <AppText variant="caption" tone="muted">
            Only current group members can open this conversation.
          </AppText>
          <Button label="Try again" variant="secondary" onPress={() => void tripQuery.refetch()} />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Screen scroll contentContainerStyle={styles.container}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backRow}>
          <Ionicons name="arrow-back" size={20} color={palette.foreground} />
          <AppText variant="label">Back</AppText>
        </Pressable>

        <View style={styles.header}>
          <AppText variant="caption" tone="primary">
            Group chat · {trip.members?.length ?? 1} travellers
          </AppText>
          <AppText variant="display">{trip.title || 'Fellowship'}</AppText>
          <AppText variant="caption" tone={trip.confirmedDatePolls?.length ? 'primary' : 'muted'}>
            {formatAgreedDateLabel(trip)}
          </AppText>
          <View style={styles.handoffRow}>
            <Button
              label="Date polls on web"
              variant="secondary"
              size="sm"
              onPress={() => {
                const url = buildFellowshipWebUrl(WEB_URL, tripId, 'chat');
                if (url) void Linking.openURL(url).catch(() => {});
              }}
            />
            {(trip.role === 'owner' || trip.role === 'editor') ? (
              <Button
                label="Plan on web"
                variant="secondary"
                size="sm"
                onPress={() => {
                  const url = buildFellowshipWebUrl(WEB_URL, tripId, 'plan');
                  if (url) void Linking.openURL(url).catch(() => {});
                }}
              />
            ) : null}
          </View>
        </View>

        {crypto.status === 'ready' ? (
          <AppText variant="caption" tone="muted">
            New messages are end-to-end encrypted.
          </AppText>
        ) : (
          <Card style={styles.card}>
            <AppText variant="caption" tone="muted">
              {crypto.status === 'keyless'
                ? 'Waiting for the group key. Ask a member who can read chat to open it.'
                : crypto.error || 'Setting up secure chat…'}
            </AppText>
            <Button label="Retry secure chat" variant="secondary" size="sm" onPress={crypto.retry} />
          </Card>
        )}

        {commentsQuery.isError ? (
          <InlineError message="Could not load messages." />
        ) : rows.length === 0 ? (
          <Card style={styles.card}>
            <AppText variant="heading">Say hello to your fellowship</AppText>
            <AppText variant="caption" tone="muted">
              Share which dates or pace work best for you.
            </AppText>
          </Card>
        ) : (
          <View style={styles.messages}>
            {rows.map((row) => (
              <View
                key={row._id}
                style={[
                  styles.bubble,
                  {
                    alignSelf: row.isYou ? 'flex-end' : 'flex-start',
                    backgroundColor: row.isYou ? palette.primary : palette.muted,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  style={{ color: row.isYou ? palette.primaryForeground : palette.mutedForeground }}
                >
                  {row.isYou ? 'You' : row.label}
                </AppText>
                <AppText
                  variant="body"
                  style={{ color: row.isYou ? palette.primaryForeground : palette.foreground }}
                >
                  {row.deletedAt
                    ? 'Message removed'
                    : crypto.plaintextOf(row) || 'Decrypting…'}
                </AppText>
              </View>
            ))}
          </View>
        )}

        {sendError ? <InlineError message={sendError} /> : null}

        {trip.role !== 'viewer' ? (
          <Card style={styles.card}>
            <TextField
              label="Message"
              value={text}
              onChangeText={setText}
              maxLength={2000}
              multiline
              placeholder="Write a message…"
            />
            <Button
              label={sending ? 'Sending…' : 'Send message'}
              loading={sending}
              disabled={!text.trim() || !crypto.canSend}
              onPress={() => void handleSend()}
            />
          </Card>
        ) : (
          <AppText variant="caption" tone="muted">
            You have read-only access.
          </AppText>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { gap: space.md, paddingBottom: space.xxl },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  header: { gap: space.xs },
  handoffRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, paddingTop: space.xs },
  card: { gap: space.sm },
  messages: { gap: space.sm },
  bubble: {
    maxWidth: '86%',
    padding: space.md,
    borderRadius: radius.lg,
    gap: 2,
  },
});
