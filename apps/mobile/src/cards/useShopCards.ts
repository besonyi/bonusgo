import type { ShopCard } from '@bonusgo/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';

/** One card per business for the signed-in customer, in the order the API gives (ready rewards first). Keyed by user. */
export function useShopCards() {
  const { me } = useSession();
  const userId = me?.user.id;
  return useQuery({
    queryKey: ['me', 'shop-cards', userId],
    queryFn: () => api<ShopCard[]>('/me/shop-cards'),
    enabled: userId !== undefined,
  });
}
