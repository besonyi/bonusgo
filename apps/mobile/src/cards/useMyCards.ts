import type { MyCard } from '@bonusgo/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';

/** The signed-in customer's cards, in the order the API gives (ready rewards first). Keyed by user. */
export function useMyCards() {
  const { me } = useSession();
  const userId = me?.user.id;
  return useQuery({
    queryKey: ['me', 'cards', userId],
    queryFn: () => api<MyCard[]>('/me/cards'),
    enabled: userId !== undefined,
  });
}
