import type { MeResponse } from '@bonusgo/shared';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from '@/auth/session';

export type StaffBusiness = MeResponse['memberships'][number];
export type StaffLocation = StaffBusiness['locations'][number];
type Choice = { businessId: string; locationId: string };

export type StaffContext = {
  /** Every business the user may stamp for. */
  businesses: StaffBusiness[];
  business: StaffBusiness | null;
  location: StaffLocation | null;
  choose(businessId: string, locationId: string): void;
  /** There is more than one place to stamp for and none is chosen yet. */
  needsChoice: boolean;
  /** More than one place exists, so the choice can be changed. */
  canChange: boolean;
  /** The stored choice is still being read. */
  loading: boolean;
};

/** Memberships the user can stamp for. Staff mode shows the scanner only when there is at least one. */
export function staffBusinesses(me: MeResponse | null): StaffBusiness[] {
  return me ? me.memberships.filter((membership) => membership.businessStatus === 'approved') : [];
}

const storageKey = (userId: string) => `bonusgo.staffChoice.${userId}`;

function resolve(businesses: StaffBusiness[], choice: Choice | null) {
  const business = businesses.find((b) => b.businessId === choice?.businessId);
  const location = business?.locations.find((l) => l.id === choice?.locationId);
  return business && location ? { business, location } : null;
}

async function readChoice(userId: string): Promise<Choice | null> {
  try {
    const parsed: unknown = JSON.parse((await SecureStore.getItemAsync(storageKey(userId))) ?? 'null');
    const { businessId, locationId } = (parsed ?? {}) as Partial<Choice>;
    return typeof businessId === 'string' && typeof locationId === 'string' ? { businessId, locationId } : null;
  } catch {
    return null;
  }
}

/**
 * Where the user is stamping: the business and location sent with every stamp. One business with
 * one location is used without asking; otherwise the choice is made once and kept on the device,
 * per user. A stored choice that is no longer offered (removed from staff, business suspended) is
 * dropped.
 */
export function useStaffContext(): StaffContext {
  const { me } = useSession();
  const userId = me?.user.id;
  const businesses = useMemo(() => staffBusinesses(me), [me]);
  const [stored, setStored] = useState<{ userId: string; choice: Choice | null } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    void readChoice(userId).then((choice) => {
      if (current) setStored({ userId, choice });
    });
    return () => {
      current = false;
    };
  }, [userId]);

  const loading = !userId || stored?.userId !== userId;
  const choice = loading ? null : (stored?.choice ?? null);
  const chosen = resolve(businesses, choice);
  const single = businesses.length === 1 && businesses[0].locations.length === 1;

  useEffect(() => {
    if (!userId || loading || !choice || chosen) return;
    setStored({ userId, choice: null });
    void SecureStore.deleteItemAsync(storageKey(userId)).catch(() => undefined);
  }, [userId, loading, choice, chosen]);

  const choose = useCallback(
    (businessId: string, locationId: string) => {
      const next = { businessId, locationId };
      if (!userId || !resolve(businesses, next)) return;
      setStored({ userId, choice: next });
      void SecureStore.setItemAsync(storageKey(userId), JSON.stringify(next)).catch(() => undefined);
    },
    [userId, businesses],
  );

  const active = chosen ?? (single ? { business: businesses[0], location: businesses[0].locations[0] } : null);
  return {
    businesses,
    business: active?.business ?? null,
    location: active?.location ?? null,
    choose,
    needsChoice: !loading && !active && businesses.length > 0,
    canChange: !single && businesses.length > 0,
    loading,
  };
}
