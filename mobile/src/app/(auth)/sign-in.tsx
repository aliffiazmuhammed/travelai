import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ApiError } from '@/api/client';
import { useSession } from '@/auth/SessionProvider';
import { AuthFooter, AuthNotice, AuthShell } from '@/components/auth/AuthShell';
import { radius, space } from '@/theme/tokens';
import { AppText, Button, InlineError, TextField } from '@/ui';

const EMAIL = /^\S+@\S+\.\S+$/;

type FieldErrors = {
  email?: string;
  password?: string;
};

export default function SignInScreen() {
  const { signIn, sessionExpired } = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string | string[] }>();
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function clearFieldError(field: keyof FieldErrors) {
    setFieldErrors((previous) =>
      previous[field] ? { ...previous, [field]: undefined } : previous
    );
  }

  async function submit() {
    if (submitting) return;

    const trimmedEmail = email.trim();
    const nextErrors: FieldErrors = {};
    if (!trimmedEmail) nextErrors.email = 'Enter your email address.';
    else if (!EMAIL.test(trimmedEmail)) {
      nextErrors.email = 'That email address looks incomplete.';
    }
    if (!password) nextErrors.password = 'Enter your password.';

    if (Object.keys(nextErrors).length > 0) {
      setError(null);
      setFieldErrors(nextErrors);
      requestAnimationFrame(() => {
        if (nextErrors.email) emailRef.current?.focus();
        else passwordRef.current?.focus();
      });
      return;
    }

    Keyboard.dismiss();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      await signIn(trimmedEmail, password, next);
    } catch (nextError) {
      setError(
        nextError instanceof ApiError
          ? nextError.message
          : 'Something went wrong. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  function openSignUp() {
    router.push({ pathname: '/sign-up', params: next ? { next } : {} });
  }

  return (
    <AuthShell
      title="Welcome back."
      subtitle="Your trips, your crew and the next slow morning are right where you left them."
      notice={
        sessionExpired ? (
          <AuthNotice icon="time-outline" compact>
            Your session timed out, so we signed you out. Sign in and your trips are right where
            you left them.
          </AuthNotice>
        ) : undefined
      }
      footer={
        <AuthFooter prompt="New to waytowalk?" action="Create an account" onPress={openSignUp} />
      }
    >
      <InlineError message={error} />
      <TextField
        ref={emailRef}
        label="Email"
        filled
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          clearFieldError('email');
        }}
        placeholder="you@example.com"
        error={fieldErrors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        label="Password"
        filled
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          clearFieldError('password');
        }}
        placeholder="Your password"
        error={fieldErrors.password}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Pressable
        accessibilityRole="link"
        hitSlop={8}
        onPress={() => router.push('/forgot-password')}
        style={styles.forgot}
      >
        <AppText variant="label" tone="primary">
          Forgot password?
        </AppText>
      </Pressable>
      <Button
        label="Sign in"
        size="lg"
        variant="primary"
        loading={submitting}
        onPress={submit}
        style={styles.submit}
      />
      <View style={styles.orDivider}>
        <View style={styles.dividerLine} />
        <View style={styles.orBadge}>
          <AppText variant="caption" tone="muted">or</AppText>
        </View>
        <View style={styles.dividerLine} />
      </View>
      <View style={styles.socialRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          onPress={() => setError('Google sign-in is available on web. Use your email and password on mobile.')}
          style={({ pressed }) => [styles.socialBtn, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="logo-google" size={18} color="#ea4335" />
          <AppText variant="label">Google</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Apple"
          onPress={() => setError('Apple sign-in is available on web. Use your email and password on mobile.')}
          style={({ pressed }) => [styles.socialBtn, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="logo-apple" size={18} color="#000000" />
          <AppText variant="label">Apple</AppText>
        </Pressable>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-end', marginTop: -4 },
  submit: { marginTop: space.sm },
  orDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: space.md,
    gap: space.sm,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  orBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#eb6646',
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialRow: {
    flexDirection: 'row',
    gap: space.md,
    marginBottom: space.sm,
  },
  socialBtn: {
    flex: 1,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.15)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    backgroundColor: '#ffffff',
  },
});
