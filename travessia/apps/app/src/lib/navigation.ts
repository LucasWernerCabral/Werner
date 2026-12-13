import { router } from 'expo-router';
import type { UserProfile } from '@travessia/shared';

/** Depois de entrar ou criar conta: onboarding (se faltar) e volta para onde o usuário estava. */
export function continueAfterAuth(user: UserProfile, next?: string) {
  const target = next && next.startsWith('/') ? next : '/';
  if (!user.onboardingDone) router.replace(`/onboarding?next=${encodeURIComponent(target)}`);
  else router.replace(target);
}
