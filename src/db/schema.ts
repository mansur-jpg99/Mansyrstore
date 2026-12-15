import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  passwordHash: text('password_hash'),
  emailVerified: boolean('email_verified').notNull().default(false),
  verificationToken: text('verification_token'),
  resetToken: text('reset_token'),
  resetTokenExpires: timestamp('reset_token_expires'),
  role: text('role').notNull().default('customer'), // 'customer' | 'admin'
  avatarUrl: text('avatar_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => categories.id)
    .notNull(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  shortDesc: text('short_desc').notNull().default(''),
  description: text('description').notNull(),
  imageUrl: text('image_url').notNull().default(''),
  basePrice: integer('base_price').notNull(),
  originalPrice: integer('original_price'),
  durationsJson: text('durations_json').notNull(),
  warrantyInfo: text('warranty_info')
    .notNull()
    .default('Garansi penuh selama masa aktif langganan.'),
  accountType: text('account_type').notNull().default('Private'),
  packageLabel: text('package_label').notNull().default('1 Bulan'),
  termsOfUse: text('terms_of_use').notNull().default(''),
  deliveryType: text('delivery_type').notNull().default('auto'), // 'auto' | 'manual'
  isBestseller: boolean('is_bestseller').notNull().default(false),
  isNew: boolean('is_new').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  status: text('status').notNull().default('available'), // 'draft' | 'available' | 'out_of_stock'
  soldCount: integer('sold_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productInventory = pgTable('product_inventory', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  durationMonths: integer('duration_months').notNull().default(1),
  credentialPayload: text('credential_payload').notNull(),
  status: text('status').notNull().default('available'), // 'available' | 'reserved' | 'delivered'
  orderItemId: integer('order_item_id'),
  deliveredAt: timestamp('delivered_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vouchers = pgTable('vouchers', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull().default(''),
  discountType: text('discount_type').notNull().default('percent'), // 'percent' | 'fixed'
  discountValue: integer('discount_value').notNull(),
  minPurchase: integer('min_purchase').notNull().default(0),
  maxDiscount: integer('max_discount'),
  usageLimit: integer('usage_limit').notNull().default(100),
  usedCount: integer('used_count').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email').notNull(),
  customerPhone: text('customer_phone').notNull().default(''),
  subtotal: integer('subtotal').notNull(),
  discountAmount: integer('discount_amount').notNull().default(0),
  voucherCode: text('voucher_code'),
  totalAmount: integer('total_amount').notNull(),
  status: text('status').notNull().default('pending_payment'),
  paymentMethod: text('payment_method').notNull().default('midtrans_qris'),
  deliveryStatus: text('delivery_status').notNull().default('awaiting_payment'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  productName: text('product_name').notNull(),
  durationLabel: text('duration_label').notNull(),
  durationMonths: integer('duration_months').notNull().default(1),
  quantity: integer('quantity').notNull().default(1),
  unitPrice: integer('unit_price').notNull(),
  subtotal: integer('subtotal').notNull(),
  deliveredCredentials: text('delivered_credentials'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  provider: text('provider').notNull().default('midtrans'),
  externalRef: text('external_ref').notNull().unique(),
  paymentType: text('payment_type').notNull().default('qris'),
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('pending'),
  snapToken: text('snap_token'),
  snapRedirectUrl: text('snap_redirect_url'),
  vaNumber: text('va_number'),
  qrString: text('qr_string'),
  signatureVerified: boolean('signature_verified').notNull().default(false),
  rawWebhookJson: text('raw_webhook_json'),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  productName: text('product_name').notNull(),
  durationLabel: text('duration_label').notNull(),
  credentials: text('credentials').notNull(),
  status: text('status').notNull().default('active'),
  startsAt: timestamp('starts_at').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('order'),
  isRead: boolean('is_read').notNull().default(false),
  link: text('link').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminLogs = pgTable('admin_logs', {
  id: serial('id').primaryKey(),
  adminUserId: integer('admin_user_id')
    .references(() => users.id)
    .notNull(),
  adminEmail: text('admin_email').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull().default(''),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Multi-product Cart & WhatsApp Checkout Tables
export const carts = pgTable('carts', {
  id: serial('id').primaryKey(),
  sessionKey: text('session_key').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cartItems = pgTable('cart_items', {
  id: serial('id').primaryKey(),
  cartId: integer('cart_id')
    .references(() => carts.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  durationLabel: text('duration_label').notNull(),
  durationMonths: integer('duration_months').notNull().default(1),
  quantity: integer('quantity').notNull().default(1),
  unitPrice: integer('unit_price').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customerOrders = pgTable('customer_orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  sessionKey: text('session_key').notNull().default(''),
  customerName: text('customer_name').notNull(),
  customerWhatsapp: text('customer_whatsapp').notNull(),
  customerEmail: text('customer_email').notNull().default(''),
  notes: text('notes').notNull().default(''),
  totalAmount: integer('total_amount').notNull(),
  status: text('status').notNull().default('MENUNGGU PEMBAYARAN'),
  paymentMethod: text('payment_method').notNull().default('midtrans_snap'),
  midtransStatus: text('midtrans_status').notNull().default('pending'),
  snapToken: text('snap_token'),
  snapRedirectUrl: text('snap_redirect_url'),
  vaNumber: text('va_number'),
  qrString: text('qr_string'),
  signatureVerified: boolean('signature_verified').notNull().default(false),
  rawWebhookJson: text('raw_webhook_json'),
  idempotencyKey: text('idempotency_key'),
  paidAt: timestamp('paid_at'),
  whatsappOpened: boolean('whatsapp_opened').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customerOrderItems = pgTable('customer_order_items', {
  id: serial('id').primaryKey(),
  customerOrderId: integer('customer_order_id')
    .references(() => customerOrders.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  productName: text('product_name').notNull(),
  durationLabel: text('duration_label').notNull(),
  durationMonths: integer('duration_months').notNull().default(1),
  quantity: integer('quantity').notNull().default(1),
  unitPrice: integer('unit_price').notNull(),
  subtotal: integer('subtotal').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  inventory: many(productInventory),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  items: many(orderItems),
  payments: many(payments),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

export const cartsRelations = relations(carts, ({ many }) => ({
  items: many(cartItems),
}));

export const cartItemsRelations = relations(cartItems, ({ one }) => ({
  cart: one(carts, {
    fields: [cartItems.cartId],
    references: [carts.id],
  }),
  product: one(products, {
    fields: [cartItems.productId],
    references: [products.id],
  }),
}));

export const customerOrdersRelations = relations(customerOrders, ({ many }) => ({
  items: many(customerOrderItems),
}));

export const customerOrderItemsRelations = relations(customerOrderItems, ({ one }) => ({
  customerOrder: one(customerOrders, {
    fields: [customerOrderItems.customerOrderId],
    references: [customerOrders.id],
  }),
  product: one(products, {
    fields: [customerOrderItems.productId],
    references: [products.id],
  }),
}));
