import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  createRepeatIdea,
  fetchJourneyConfirmation,
  saveJourneyConfirmation,
} from '@/api/fellowships';
import { space } from '@/theme/tokens';
import { AppText, Button, Card, InlineError, TextField } from '@/ui';

export function JourneyConfirmationSection({
  tripId,
  isOwner,
}: {
  tripId: string;
  isOwner: boolean;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const [confirmed, setConfirmed] = useState(true);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['journey-confirmation', tripId],
    queryFn: () => fetchJourneyConfirmation(tripId),
    retry: false,
  });

  useEffect(() => {
    if (query.data?.mine) {
      setConfirmed(query.data.mine.confirmed);
      setNote(query.data.mine.note ?? '');
    }
  }, [query.data?.mine]);

  const save = useMutation({
    mutationFn: () => saveJourneyConfirmation(tripId, { confirmed, note: note.trim() || undefined }),
    onSuccess: () => {
      setError(null);
      setNotice('Saved privately. Only you can see your memory note.');
      void client.invalidateQueries({ queryKey: ['journey-confirmation', tripId] });
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Could not save confirmation.');
    },
  });

  const repeat = useMutation({
    mutationFn: () => createRepeatIdea(tripId, Crypto.randomUUID()),
    onSuccess: (res) => {
      void client.invalidateQueries({ queryKey: ['my-trips'] });
      router.push({ pathname: '/my-trip/[id]', params: { id: res.id } });
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Could not create repeat idea.');
    },
  });

  return (
    <Card style={styles.card}>
      <AppText variant="heading">Record this journey privately</AppText>
      <AppText variant="caption" tone="muted">
        Voluntary and private — never turned into a public rating.
        {query.data?.confirmedCount ? ` ${query.data.confirmedCount} confirmed so far.` : ''}
      </AppText>
      <View style={styles.row}>
        <Button
          label="Yes, I went"
          size="sm"
          variant={confirmed ? 'primary' : 'secondary'}
          onPress={() => setConfirmed(true)}
        />
        <Button
          label="Didn’t go"
          size="sm"
          variant={!confirmed ? 'primary' : 'secondary'}
          onPress={() => setConfirmed(false)}
        />
      </View>
      <TextField
        label="Private memory (optional)"
        value={note}
        onChangeText={setNote}
        maxLength={500}
        multiline
        placeholder="Only you can see this note"
      />
      {notice ? <AppText variant="caption" tone="primary">{notice}</AppText> : null}
      {error ? <InlineError message={error} /> : null}
      <View style={styles.row}>
        <Button
          label={save.isPending ? 'Saving…' : 'Save privately'}
          size="sm"
          loading={save.isPending}
          onPress={() => save.mutate()}
        />
        {isOwner ? (
          <Button
            label={repeat.isPending ? 'Creating…' : 'Fresh repeat idea'}
            size="sm"
            variant="secondary"
            loading={repeat.isPending}
            onPress={() => repeat.mutate()}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
