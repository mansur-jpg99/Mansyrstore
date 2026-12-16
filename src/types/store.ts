export interface ProductDuration {
  label: string;
  months: number;
  price: number;
  skuSuffix: string;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  description: string;
  imageUrl: string;
  sortOrder: number;
  isActive: boolean;
}

export type ProductStatus = 'draft' | 'available' | 'out_of_stock' | 'archived';

export interface Product {
  id: number;
  categoryId: number;
  slug: string;
  name: string;
  shortDesc: string;
  description: string;
  imageUrl: string;
  basePrice: number;
  originalPrice: number | null;
  durations: ProductDuration[];
  warrantyInfo: string;
  accountType: string;
  packageLabel: string;
  termsOfUse: string;
  deliveryType: 'auto' | 'manual' | string;
  isBestseller: boolean;
  isNew: boolean;
  isActive: boolean;
  status: ProductStatus;
  soldCount: number;
  stockByDuration: Record<number, number>;
  totalStock: number;
  availableStock?: number;
  purchaseUrl?: string;
}

export type PageRoute = 'home' | 'catalog' | 'product';
