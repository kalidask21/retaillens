import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ApiError, request } from '../api';
import type { Page, Product, Profile, Retailer } from '../api';

export function useCatalogSearch(params: URLSearchParams, profileRevision?: number) {
  const results = useInfiniteQuery({
    queryKey: ['search', params.toString(), profileRevision],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      request<Page>(
        '/search?' + params + (pageParam ? '&cursor=' + encodeURIComponent(pageParam) : ''),
        { signal },
      ),
    getNextPageParam: (last) => last.nextCursor || undefined,
    retry: (count, e) => !(e instanceof ApiError && e.status < 500) && count < 2,
    staleTime: Infinity,
    gcTime: 0,
  });
  return results;
}

export function useCatalogSuggestions({
  q,
  retailer,
  personalized,
  profile,
  enabled,
}: {
  q: string;
  retailer: Retailer;
  personalized: boolean;
  profile: Profile | null;
  enabled: boolean;
}) {
  const suggestions = useQuery({
    queryKey: ['suggestions', q, retailer, personalized, profile?.revision, profile?.id],
    queryFn: ({ signal }) =>
      request<{ queries: string[]; products: Product[] }>(
        '/suggestions?' +
          new URLSearchParams({
            q,
            retailer,
            personalized: String(personalized),
            ...(profile && personalized ? { profileId: profile.id } : {}),
          }),
        { signal },
      ),
    enabled: enabled && q.length > 0,
    retry: 1,
  });
  return suggestions;
}
