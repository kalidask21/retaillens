import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, within } from 'storybook/test';
import type { Product } from '../api';
import { ProductCard } from './ProductCard';

const product: Product = {
  id: 'storybook-shoes',
  name: 'Everyday running shoes',
  retailer: 'walmart',
  brand: 'Demo Athletics',
  category: 'shoes',
  department: 'sports',
  priceCents: 4999,
  currency: 'USD',
  imageUrl: '/images/shoes.svg',
  productUrl: null,
  sourceType: 'synthetic',
  inStock: true,
  description: 'Simulated lightweight running shoe. Educational catalog; not a real offer.',
  color: 'blue',
  updatedAt: '2026-01-01T00:00:00Z',
  schemaVersion: 2,
  sourceAdapter: 'mock-walmart-opd',
  sourceContractVersion: '0.1.0',
};
const meta = {
  title: 'Catalog/ProductCard',
  component: ProductCard,
  args: { product },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 300 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ProductCard>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Synthetic: Story = {};
export const OutOfStock: Story = { args: { product: { ...product, inStock: false } } };
export const LongName: Story = {
  args: {
    product: {
      ...product,
      name: 'Lightweight everyday running shoes with breathable mesh and extra cushioning for long-distance training',
    },
  },
};
export const ImageUnavailable: Story = {
  play: async ({ canvasElement }) => {
    fireEvent.error(within(canvasElement).getByRole('img', { name: product.name }));
    await expect(
      within(canvasElement).getByRole('img', { name: 'Image unavailable' }),
    ).toBeVisible();
  },
};

export const Walmart: Story = {};
export const Amazon: Story = {
  args: { product: { ...product, retailer: 'amazon', sourceAdapter: 'mock-amazon-creators' } },
};
export const Target: Story = {
  args: { product: { ...product, retailer: 'target', sourceAdapter: 'mock-target-proposed' } },
};
export const LegacyRecord: Story = {
  args: {
    product: {
      ...product,
      schemaVersion: undefined,
      sourceAdapter: undefined,
      sourceContractVersion: undefined,
    },
  },
};
