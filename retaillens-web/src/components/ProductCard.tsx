import { useState } from 'react';
import type { Product } from '../api';
import { BrandMark } from '../RetailerSwitch';

export function ProductCard({ product: p }: { product: Product }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = failedUrl === p.imageUrl;
  const retailer = p.retailer[0].toUpperCase() + p.retailer.slice(1);
  const expiry = p.sourceExpiresAt ? Date.parse(p.sourceExpiresAt) : NaN;
  const expired = p.sourceType === 'authorized' && Number.isFinite(expiry) && expiry <= Date.now();
  const checked = p.sourceCheckedAt || p.updatedAt;
  const date = checked ? new Date(checked) : null;
  const updated =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : null;
  return (
    <article className="product" data-testid="product" data-id={p.id} data-retailer={p.retailer}>
      <div className="art">
        {failed ? (
          <span role="img" aria-label="Image unavailable">
            ◇
          </span>
        ) : (
          <img
            src={p.imageUrl}
            alt={p.name}
            loading="lazy"
            onError={() => setFailedUrl(p.imageUrl)}
          />
        )}
        <span className="source">
          {p.sourceType === 'synthetic' ? 'SIMULATED' : 'AUTHORIZED SOURCE'}
        </span>
      </div>
      <div className="product-meta">
        <span>{p.brand}</span>
        <span className="product-retailer">
          <BrandMark retailer={p.retailer} />
          {retailer}
        </span>
      </div>
      <h2>{p.name}</h2>
      <div className="price">
        <strong>
          {new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency }).format(
            p.priceCents / 100,
          )}
        </strong>
        <span>
          {expired ? 'Availability needs refresh' : p.inStock ? 'In stock' : 'Out of stock'}
          {p.sourceType === 'synthetic' ? ' · simulated' : ''}
        </span>
      </div>
      {p.sourceType === 'authorized' && !expired && p.productUrl?.startsWith('https://') ? (
        <a href={p.productUrl} target="_blank" rel="noopener noreferrer">
          View source ↗
        </a>
      ) : (
        <span className="offer-note">
          {p.sourceType === 'synthetic'
            ? 'Demo price · not a real offer'
            : 'Last observed price · verify with retailer'}
        </span>
      )}
      <details className="product-details">
        <summary>Product details</summary>
        {p.description && <p>{p.description}</p>}
        <dl>
          <div>
            <dt>Category</dt>
            <dd>{p.category}</dd>
          </div>
          <div>
            <dt>Department</dt>
            <dd>{p.department}</dd>
          </div>
          {p.color && (
            <div>
              <dt>Color</dt>
              <dd>{p.color}</dd>
            </div>
          )}
          <div>
            <dt>Source</dt>
            <dd>
              {p.sourceType === 'synthetic'
                ? `${retailer} demo catalog`
                : p.provider || 'Authorized feed'}
            </dd>
          </div>
          {p.offerScope && (
            <div>
              <dt>Offer scope</dt>
              <dd>{p.offerScope}</dd>
            </div>
          )}
          {updated && (
            <div>
              <dt>{p.sourceType === 'synthetic' ? 'Catalog date' : 'Last checked'}</dt>
              <dd>{updated}</dd>
            </div>
          )}
        </dl>
        {expired && (
          <p className="product-stale">
            Offer details have expired. A new retailer update is needed.
          </p>
        )}
      </details>
    </article>
  );
}
