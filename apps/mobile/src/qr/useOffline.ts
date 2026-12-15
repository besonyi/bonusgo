import type { ShopCard } from '@bonusgo/shared';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/api/client';
import { useSession } from '@/auth/session';

/**
 * Whether the app last failed to reach the server: My cards' last load ended in a network error.
 * Reads that answer from the cache and never asks the server itself, so opening the code costs no call.
 */
export function useOffline(): boolean {
  const { me } = useSession();
  const cards = useQuery({
    queryKey: ['me', 'shop-cards', me?.user.id],
    queryFn: () => api<ShopCard[]>('/me/shop-cards'),
    enabled: false,
  });
  return cards.error instanceof ApiError && cards.error.code === 'network';
}
