import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ProductCard } from './ProductCard';
import type { Product, Retailer } from '../api';
const product: Product = {
  id: 'mock',
  name: 'Mock shoe',
  brand: 'Demo',
  category: 'shoes',
  department: 'sports',
  color: 'blue',
  retailer: 'walmart',
  currency: 'USD',
  priceCents: 4999,
  imageUrl: '/images/shoes.svg',
  productUrl: null,
  sourceType: 'synthetic',
  schemaVersion: 2,
  sourceAdapter: 'mock-walmart-opd',
  sourceContractVersion: '0.1.0',
  inStock: true,
  updatedAt: '2026-01-01T00:00:00Z',
};
afterEach(cleanup);
for (const retailer of ['walmart', 'amazon', 'target'] as Retailer[]) {
  it(`shows ${retailer} schema-v2 product details without a real offer link`, () => {
    render(
      <ProductCard
        product={{
          ...product,
          retailer,
          sourceAdapter: (
            {
              walmart: 'mock-walmart-opd',
              amazon: 'mock-amazon-creators',
              target: 'mock-target-proposed',
            } as const
          )[retailer],
        }}
      />,
    );
    fireEvent.click(screen.getByText('Product details'));
    const label = retailer[0].toUpperCase() + retailer.slice(1);
    expect(screen.getByText(`${label} demo catalog`)).toBeInTheDocument();
    expect(screen.getByText('blue')).toBeInTheDocument();
    expect(screen.getByText('Jan 1, 2026')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
}
it('does not present expired authorized inventory or a stale offer link as current', () => {
  render(
    <ProductCard
      product={{
        ...product,
        sourceType: 'authorized',
        schemaVersion: undefined,
        sourceAdapter: undefined,
        sourceContractVersion: undefined,
        sourceExpiresAt: '2020-01-01T00:00:00Z',
        productUrl: 'https://products.example.invalid/mock',
      }}
    />,
  );
  expect(screen.getByText('Availability needs refresh')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /View source/ })).not.toBeInTheDocument();
});
