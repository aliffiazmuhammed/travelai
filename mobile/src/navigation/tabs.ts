import { router } from 'expo-router';

import type { NavTab } from '@/ui';

const TAB_HREF: Record<NavTab, '/' | '/trips' | '/profile'> = {
  explore: '/',
  trips: '/trips',
  profile: '/profile',
};

/** Navigate between shell tabs without stacking a new copy of each screen. */
export function goToTab(tab: NavTab): void {
  router.navigate(TAB_HREF[tab]);
}

export function goToCreate(): void {
  router.navigate('/create');
}

export function goToNewFellowship(): void {
  router.push('/fellowships/new');
}

export function goToFellowshipChat(id: string): void {
  router.push({ pathname: '/fellowships/chat/[id]', params: { id } });
}
