import type { MeResponse } from '@bonusgo/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export const ME_KEY = ['me'] as const;

export type Membership = MeResponse['memberships'][number];

/** The signed-in user; a 401 means nobody is signed in (the 401 handler redirects to /login). */
export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: () => api<MeResponse>('/me') });
}

/** Reads the cached user without fetching: for the header, which also shows on the login page. */
export function useCachedMe(): MeResponse | undefined {
  return useQuery({ queryKey: ME_KEY, queryFn: () => api<MeResponse>('/me'), enabled: false }).data;
}

export function ownerMemberships(me: MeResponse): Membership[] {
  return me.memberships.filter((m) => m.role === 'owner');
}
