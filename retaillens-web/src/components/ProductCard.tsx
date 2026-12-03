import { useState } from 'react';
import type { Product } from '../api';

export function ProductCard({ product: p }: { product: Product }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = failedUrl === p.imageUrl;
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
