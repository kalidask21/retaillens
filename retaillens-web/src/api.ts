export const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api/v1';
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(API + path, init);
  const body = await response.json();
  if (!response.ok)
    throw new ApiError(
      response.status,
      body.error?.code || 'REQUEST_FAILED',
      body.error?.message || 'Request failed',
    );
  return body;
}
export type Retailer = 'walmart' | 'amazon' | 'target';
export type Product = {
  id: string;
  name: string;
  retailer: Retailer;
  brand: string;
  category: string;
  department: string;
  priceCents: number;
  currency: string;
  imageUrl: string;
  productUrl: string | null;
  sourceType: 'synthetic' | 'authorized';
  schemaVersion?: 2;
  sourceAdapter?: 'mock-walmart-opd' | 'mock-amazon-creators' | 'mock-target-proposed';
  sourceContractVersion?: '0.1.0';
  inStock: boolean;
  description?: string;
  color?: string;
  updatedAt?: string;
  provider?: string;
  offerScope?: string;
  sourceCheckedAt?: string;
  sourceExpiresAt?: string;
};
export type Page = { items: Product[]; total: number; nextCursor: string | null; tookMs: number };
export type Preferences = {
  displayName: string;
  departments: string[];
  interests: string[];
  styles: string[];
  brands: string[];
  colors: string[];
  minPriceCents: number | null;
  maxPriceCents: number | null;
};
export type Profile = { id: string; revision: number; preferences: Preferences };
export const emptyPreferences: Preferences = {
  displayName: '',
  departments: [],
  interests: [],
  styles: [],
  brands: [],
  colors: [],
  minPriceCents: null,
  maxPriceCents: null,
};
export function uniqueProducts(pages: Page[]): Product[] {
  const seen = new Set<string>();
  return pages
    .flatMap((p) => p.items)
    .filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
}
