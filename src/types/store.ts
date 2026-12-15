export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string;
  role: 'customer' | 'admin' | string;
  emailVerified: boolean;
  avatarUrl: string;
}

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
}

export interface SelectedCheckoutItem {
  productId: number;
  slug: string;
  name: string;
  imageUrl: string;
  durationLabel: string;
  durationMonths: number;
  unitPrice: number;
  quantity: number;
  maxQuantity: number;
  warrantyInfo: string;
  accountType: string;
  deliveryType: string;
}

export interface OrderItemRecord {
  id: number;
  orderId: number;
  productId: number;
  productName: string;
  durationLabel: string;
  durationMonths: number;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  deliveredCredentials: string | null;
}

export interface PaymentRecord {
  id: number;
  orderId: number;
  provider: string;
  externalRef: string;
  paymentType: string;
  amount: number;
  status: string;
  snapToken: string | null;
  snapRedirectUrl: string | null;
  vaNumber: string | null;
  qrString: string | null;
  signatureVerified: boolean;
  paidAt: string | null;
}

export interface OrderRecord {
  id: number;
  orderNumber: string;
  userId: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  subtotal: number;
  discountAmount: number;
  voucherCode: string | null;
  totalAmount: number;
  status: string;
  paymentMethod: string;
  deliveryStatus: string;
  notes: string;
  createdAt: string;
  items: OrderItemRecord[];
  payment: PaymentRecord | null;
}

export interface SubscriptionRecord {
  id: number;
  userId: number;
  orderId: number;
  productId: number;
  productName: string;
  durationLabel: string;
  credentials: string;
  status: string;
  computedStatus: 'active' | 'expiring_soon' | 'expired';
  daysLeft: number;
  startsAt: string;
  expiresAt: string;
}

export interface NotificationRecord {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  link: string;
  createdAt: string;
}

export interface VoucherRecord {
  id: number;
  code: string;
  description: string;
  discountType: string;
  discountValue: number;
  minPurchase: number;
  maxDiscount: number | null;
  usageLimit: number;
  usedCount: number;
  isActive: boolean;
  expiresAt: string | null;
}

export interface InventoryRecord {
  id: number;
  productId: number;
  durationMonths: number;
  credentialPayload: string;
  status: string;
  orderItemId: number | null;
  deliveredAt: string | null;
  createdAt: string;
}

export interface AdminLogRecord {
  id: number;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface CustomerOrderItemRecord {
  id: number;
  customerOrderId: number;
  productId: number;
  productName: string;
  durationLabel: string;
  durationMonths: number;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  createdAt: string;
}

export interface CustomerOrderRecord {
  id: number;
  orderNumber: string;
  userId: number | null;
  sessionKey: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  notes: string;
  totalAmount: number;
  status: string;
  paymentMethod: string;
  midtransStatus: string;
  snapToken: string | null;
  snapRedirectUrl: string | null;
  vaNumber: string | null;
  qrString: string | null;
  signatureVerified: boolean;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: CustomerOrderItemRecord[];
}

export type PageRoute =
  | 'home'
  | 'catalog'
  | 'product'
  | 'checkout'
  | 'auth'
  | 'dashboard'
  | 'admin';
