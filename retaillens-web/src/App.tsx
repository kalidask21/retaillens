import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, emptyPreferences, request, uniqueProducts } from './api';
import type { Page, Preferences, Product, Profile, Retailer } from './api';

function useDebounce<T>(value: T, delay: number) {
  const [result, setResult] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setResult(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return result;
}
function Card({ product: p }: { product: Product }) {
  const [failed, setFailed] = useState(false);
  return (
    <article className="product" data-testid="product" data-id={p.id} data-retailer={p.retailer}>
      <div className="art">
        {failed ? (
          <span role="img" aria-label="Image unavailable">
            ◇
          </span>
        ) : (
          <img src={p.imageUrl} alt={p.name} loading="lazy" onError={() => setFailed(true)} />
        )}
        <span className="source">
          {p.sourceType === 'synthetic' ? 'SIMULATED' : 'AUTHORIZED SOURCE'}
        </span>
      </div>
      <div className="product-meta">
        <span>{p.brand}</span>
        <span>{p.retailer}</span>
      </div>
      <h2>{p.name}</h2>
      <div className="price">
        <strong>
          {new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency }).format(
            p.priceCents / 100,
          )}
        </strong>
        <span>
          {p.inStock ? 'In stock' : 'Out of stock'}
          {p.sourceType === 'synthetic' ? ' · simulated' : ''}
        </span>
      </div>
      {p.sourceType === 'authorized' && p.productUrl?.startsWith('https://') ? (
        <a href={p.productUrl} target="_blank" rel="noopener noreferrer">
          View source ↗
        </a>
      ) : (
        <span className="offer-note">Demo price · not a real offer</span>
      )}
    </article>
  );
}
const profileId = () => {
  let id = localStorage.getItem('retaillens-profile-id');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('retaillens-profile-id', id);
  }
  return id;
};
export default function App() {
  const client = useQueryClient();
  const [retailer, setRetailer] = useState<Retailer>('walmart');
  const [input, setInput] = useState('');
  const q = useDebounce(input, 250);
  const [settings, setSettings] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [preferences, setPreferences] = useState<Preferences>(emptyPreferences);
  const [personalized, setPersonalized] = useState(true);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [inStock, setInStock] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [brand, setBrand] = useState('');
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const sentinel = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  // Controls are enabled only after baseline validation; default enabled for the delivered phase-1 build.
  const advanced = import.meta.env.VITE_BASELINE_ONLY !== 'true';
  useEffect(() => {
    const id = localStorage.getItem('retaillens-profile-id');
    if (id)
      request<Profile>('/profiles/' + id)
        .then((p) => {
          setProfile(p);
          setPreferences(p.preferences);
        })
        .catch((e) => {
          if (!(e instanceof ApiError && e.status === 404))
            setMessage('Saved preferences could not be loaded.');
        });
  }, []);
  const params = new URLSearchParams({
    q,
    retailer,
    personalized: String(personalized),
    limit: '24',
  });
  if (profile && personalized) params.set('profileId', profile.id);
  if (inStock) params.set('inStock', 'true');
  if (maxPrice) params.set('maxPriceCents', String(Math.round(Number(maxPrice) * 100)));
  if (brand) params.set('brand', brand);
  const key = ['search', params.toString(), profile?.revision];
  const results = useInfiniteQuery({
    queryKey: key,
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
    enabled: advanced && q.length > 0 && focused,
    retry: 1,
  });
  const items = uniqueProducts(results.data?.pages || []);
  const expired = results.error instanceof ApiError && results.error.code === 'CURSOR_EXPIRED';
  useEffect(() => {
    window.scrollTo({ top: 0 });
    setActive(-1);
  }, [q, retailer, personalized, profile?.revision, inStock, maxPrice, brand]);
  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          results.hasNextPage &&
          !results.isFetchingNextPage &&
          !results.isError
        )
          void results.fetchNextPage();
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [results.hasNextPage, results.isFetchingNextPage, results.isError, results.fetchNextPage]);
  useEffect(() => {
    if (settings) {
      drawer.current?.showModal();
    } else if (drawer.current?.open) {
      drawer.current.close();
      settingsButton.current?.focus();
    }
  }, [settings]);
  function choose(value: string) {
    setInput(value);
    setFocused(false);
    setActive(-1);
    searchInput.current?.focus();
  }
  async function save() {
    setBusy(true);
    try {
      const p = await request<Profile>('/profiles/' + profileId(), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preferences),
      });
      setProfile(p);
      setPreferences(p.preferences);
      setMessage('Demo preferences saved.');
      setSettings(false);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    setBusy(true);
    try {
      const id = localStorage.getItem('retaillens-profile-id');
      if (id) await request('/profiles/' + id, { method: 'DELETE' });
      localStorage.removeItem('retaillens-profile-id');
      setProfile(null);
      setPreferences(emptyPreferences);
      setMessage('Demo profile deleted.');
      setSettings(false);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const choices =
    focused && q === input.trim().toLowerCase() ? suggestions.data?.queries || [] : [];
  return (
    <div className="app" data-theme={retailer}>
      <header>
        <a className="wordmark" href="/" aria-label="RetailLens home">
          <span className="mark">◈</span> RetailLens<span className="lab">DISCOVERY LAB / 01</span>
        </a>
        <button ref={settingsButton} onClick={() => setSettings(true)} disabled={!advanced}>
          Preferences <span aria-hidden="true">☷</span>
        </button>
      </header>
      <main>
        <section className="intro">
          <div>
            <p className="eyebrow">THREE RETAILERS. ONE SEARCH LAB.</p>
            <h1>
              Find your next
              <br />
              <em>everyday discovery.</em>
            </h1>
            <p className="description">
              Explore a simulated catalog. Compare stores.
              <br />
              See how your preferences shape discovery.
            </p>
          </div>
          <aside className="lab-note">
            <span className="status-dot" /> PHASE 01<span>Lexical search</span>
            <small>
              Unofficial educational demo.
              <br />
              No retailer affiliation. All offers simulated.
            </small>
          </aside>
        </section>
        <nav className="retailers" aria-label="Choose retailer">
          {(['walmart', 'amazon', 'target'] as Retailer[]).map((r, i) => (
            <button
              key={r}
              aria-pressed={r === retailer}
              onClick={() => {
                setRetailer(r);
                setFocused(false);
              }}
            >
              <span className="retailer-number">0{i + 1}</span>
              {r[0].toUpperCase() + r.slice(1)}
              <span className="retailer-arrow">↗</span>
            </button>
          ))}
        </nav>
        <section className="search-bar" aria-label="Catalog search">
          <div className="search-wrap">
            <label htmlFor="search">SEARCH THE CATALOG</label>
            <div className="search-input">
              <span aria-hidden="true">⌕</span>
              <input
                ref={searchInput}
                id="search"
                placeholder="Try cilantro, running shoes, headphones…"
                value={input}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={choices.length > 0}
                aria-controls="suggestions"
                aria-activedescendant={active >= 0 ? `suggestion-${active}` : undefined}
                onChange={(e) => {
                  setInput(e.target.value);
                  setActive(-1);
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActive((v) => Math.min(v + 1, choices.length - 1));
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActive((v) => Math.max(v - 1, 0));
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (active >= 0 && choices[active]) choose(choices[active]);
                    else setFocused(false);
                  }
                  if (e.key === 'Escape') setFocused(false);
                }}
              />
              {input && (
                <button aria-label="Clear search" onClick={() => setInput('')}>
                  ×
                </button>
              )}
            </div>
            {choices.length > 0 && (
              <ul id="suggestions" role="listbox" aria-label="Search suggestions">
                {choices.map((s, i) => (
                  <li
                    key={s}
                    id={`suggestion-${i}`}
                    role="option"
                    aria-selected={active === i}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(s)}
                  >
                    {s}
                    <span>↗</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="result-count" aria-live="polite">
            <strong>{results.data?.pages[0]?.total.toLocaleString() ?? '—'}</strong>
            <span>matching records</span>
          </div>
        </section>
        <div className="filters">
          <label>
            <input
              type="checkbox"
              checked={inStock}
              onChange={(e) => setInStock(e.target.checked)}
            />{' '}
            In stock
          </label>
          <label>
            Max demo price ${' '}
            <input
              aria-label="Maximum price in dollars"
              type="number"
              min="0"
              step="1"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
            />
          </label>
          <label>
            Brand{' '}
            <select value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">All brands</option>
              {['Meadow Lab', 'Stride Lab', 'Cedar Lab', 'Orbit Lab', 'Everyday Lab'].map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <label className="personalization">
            <input
              type="checkbox"
              checked={personalized}
              onChange={(e) => setPersonalized(e.target.checked)}
              disabled={!advanced}
            />{' '}
            Personalization {profile && personalized ? 'on' : '· anonymous baseline'}
          </label>
        </div>
        {message && (
          <p className="notice" role="status">
            {message}
            <button aria-label="Dismiss notification" onClick={() => setMessage('')}>
              ×
            </button>
          </p>
        )}
        {results.isPending && (
          <div className="state" role="status">
            Searching the shelves…
          </div>
        )}
        {results.isError && (
          <div className="state" role="alert">
            <h2>{expired ? 'Search session expired' : results.error.message}</h2>
            <button
              onClick={() => {
                client.removeQueries({ queryKey: key, exact: true });
                void results.refetch();
                window.scrollTo({ top: 0 });
              }}
            >
              {expired ? 'Restart search' : 'Retry search'}
            </button>
          </div>
        )}
        {!results.isPending && !results.isError && items.length === 0 && (
          <div className="state">
            <h2>No discoveries yet.</h2>
            <p>Try a broader query or clear a filter.</p>
          </div>
        )}
        <section className="grid" aria-label="Products">
          {items.map((p) => (
            <Card key={p.id} product={p} />
          ))}
        </section>
        <div ref={sentinel} className="end" role="status">
          {results.isFetchingNextPage
            ? 'Loading more discoveries…'
            : items.length > 0 && !results.hasNextPage
              ? 'You’ve reached the end of these results.'
              : ''}
        </div>
      </main>
      <footer>
        <span>RetailLens / a search engineering lab</span>
        <span>Synthetic catalog · original illustrations · no checkout</span>
      </footer>
      <dialog
        ref={drawer}
        className="drawer"
        onCancel={() => setSettings(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSettings(false);
        }}
      >
        <div className="drawer-content">
          <div className="drawer-heading">
            <h2>Your preferences</h2>
            <button aria-label="Close preferences" onClick={() => setSettings(false)}>
              ×
            </button>
          </div>
          <p>
            Explicit choices gently influence relevant results. Saved locally to this demo’s
            PostgreSQL service. No account required.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label>
              Display name
              <input
                maxLength={80}
                value={preferences.displayName}
                onChange={(e) => setPreferences({ ...preferences, displayName: e.target.value })}
              />
            </label>
            {(['departments', 'interests', 'styles', 'brands', 'colors'] as const).map((field) => (
              <label key={field}>
                {field[0].toUpperCase() + field.slice(1)}
                <input
                  aria-label={field}
                  placeholder={
                    field === 'interests' ? 'running, yoga, cooking' : 'Comma-separated choices'
                  }
                  defaultValue={preferences[field].join(', ')}
                  key={field + String(profile?.revision ?? 0)}
                  onChange={(e) =>
                    setPreferences({
                      ...preferences,
                      [field]: e.target.value
                        .split(',')
                        .map((v) => v.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
            ))}
            <div className="price-fields">
              {(['minPriceCents', 'maxPriceCents'] as const).map((field, i) => (
                <label key={field}>
                  {i === 0 ? 'Minimum' : 'Maximum'} price ($)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={preferences[field] === null ? '' : preferences[field]! / 100}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        [field]:
                          e.target.value === '' ? null : Math.round(Number(e.target.value) * 100),
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <p className="hint">
              Example: departments “men”, interests “running”. Gender and date of birth are not
              collected.
            </p>
            <button className="primary" disabled={busy}>
              Save demo preferences
            </button>
            <button type="button" className="delete" disabled={busy} onClick={() => void reset()}>
              Reset & delete demo profile
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
