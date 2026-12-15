import type { RewardHistoryItem } from '@bonusgo/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';

/** The signed-in customer's redeemed rewards, newest first (the server sends the latest 20). Keyed by user. */
export function useRewardHistory() {
  const { me } = useSession();
  const userId = me?.user.id;
  return useQuery({
    queryKey: ['me', 'reward-history', userId],
    queryFn: () => api<RewardHistoryItem[]>('/me/rewards/history'),
    enabled: userId !== undefined,
  });
}
