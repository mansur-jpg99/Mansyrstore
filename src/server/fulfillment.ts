import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  customerOrderItems,
  customerOrders,
  notifications,
  orderItems,
  orders,
  payments,
  productInventory,
  products,
  subscriptions,
  vouchers,
} from '../db/schema.ts';

export interface FulfillmentResult {
  alreadyProcessed: boolean;
  orderNumber: string;
  orderStatus: string;
  deliveryStatus: string;
}

export async function processVerifiedPayment(params: {
  orderNumber: string;
  transactionStatus: string;
  fraudStatus?: string;
  paymentType?: string;
  grossAmount: number;
  rawWebhookJson: string;
  signatureVerified: boolean;
}): Promise<FulfillmentResult> {
  return await db.transaction(async (tx) => {
    const orderRows = await tx
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, params.orderNumber))
      .limit(1);

    const order = orderRows[0];
    if (!order) {
      throw new Error('Pesanan tidak ditemukan.');
    }

    if (order.totalAmount !== params.grossAmount) {
      throw new Error('Nominal pembayaran tidak sesuai dengan total pesanan.');
    }

    const paymentRows = await tx
      .select()
      .from(payments)
      .where(eq(payments.orderId, order.id))
      .limit(1);
    const payment = paymentRows[0];
    if (!payment) {
      throw new Error('Data pembayaran tidak ditemukan.');
    }

    // Idempotency: prevent duplicate payment processing or double delivery
    if (
      order.status === 'paid' ||
      order.status === 'completed' ||
      payment.status === 'settlement' ||
      payment.status === 'capture'
    ) {
      return {
        alreadyProcessed: true,
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        deliveryStatus: order.deliveryStatus,
      };
    }

    const isSuccess =
      params.transactionStatus === 'settlement' ||
      (params.transactionStatus === 'capture' && params.fraudStatus !== 'challenge');

    const isFailed = ['deny', 'cancel', 'expire', 'failure'].includes(
      params.transactionStatus,
    );

    if (isFailed) {
      await tx
        .update(payments)
        .set({
          status: params.transactionStatus,
          signatureVerified: params.signatureVerified,
          rawWebhookJson: params.rawWebhookJson,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id));

      await tx
        .update(orders)
        .set({
          status: 'failed',
          deliveryStatus: 'cancelled',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));

      await tx.insert(notifications).values({
        userId: order.userId,
        title: `Pembayaran ${order.orderNumber} Gagal`,
        message: `Pembayaran Anda berstatus ${params.transactionStatus}. Silakan buat pesanan ulang apabila masih membutuhkan produk ini.`,
        type: 'payment',
        link: '/dashboard',
      });

      return {
        alreadyProcessed: false,
        orderNumber: order.orderNumber,
        orderStatus: 'failed',
        deliveryStatus: 'cancelled',
      };
    }

    if (!isSuccess) {
      await tx
        .update(payments)
        .set({
          status: params.transactionStatus,
          signatureVerified: params.signatureVerified,
          rawWebhookJson: params.rawWebhookJson,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id));

      return {
        alreadyProcessed: false,
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        deliveryStatus: order.deliveryStatus,
      };
    }

    // Payment verified! Mark payment settled first
    const now = new Date();
    await tx
      .update(payments)
      .set({
        status: params.transactionStatus,
        paymentType: params.paymentType || payment.paymentType,
        signatureVerified: params.signatureVerified,
        rawWebhookJson: params.rawWebhookJson,
        paidAt: now,
        updatedAt: now,
      })
      .where(eq(payments.id, payment.id));

    // Fetch all order items and deliver stock automatically where available
    const items = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));

    let allItemsDelivered = true;
    let anyItemDelivered = false;

    for (const item of items) {
      const productRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, item.productId))
        .limit(1);
      const product = productRows[0];

      if (!product || product.deliveryType !== 'auto') {
        allItemsDelivered = false;
        continue;
      }

      // Allocate available inventory matching product & duration (or fallback to any available for product)
      let stockRows = await tx
        .select()
        .from(productInventory)
        .where(
          and(
            eq(productInventory.productId, item.productId),
            eq(productInventory.durationMonths, item.durationMonths),
            eq(productInventory.status, 'available'),
          ),
        )
        .limit(item.quantity);

      if (stockRows.length < item.quantity) {
        const extraRows = await tx
          .select()
          .from(productInventory)
          .where(
            and(
              eq(productInventory.productId, item.productId),
              eq(productInventory.status, 'available'),
            ),
          )
          .limit(item.quantity - stockRows.length);
        const seenIds = new Set(stockRows.map((r) => r.id));
        for (const r of extraRows) {
          if (!seenIds.has(r.id)) stockRows.push(r);
        }
      }

      if (stockRows.length < item.quantity) {
        allItemsDelivered = false;
      }

      if (stockRows.length > 0) {
        anyItemDelivered = true;
        const allocatedIds = stockRows.map((s) => s.id);

        await tx
          .update(productInventory)
          .set({
            status: 'delivered',
            orderItemId: item.id,
            deliveredAt: now,
          })
          .where(inArray(productInventory.id, allocatedIds));

        const combinedCredentials = stockRows.map((s) => s.credentialPayload).join('\n---\n');

        await tx
          .update(orderItems)
          .set({
            deliveredCredentials: combinedCredentials,
          })
          .where(eq(orderItems.id, item.id));

        // Create active subscriptions for each allocated unit
        const expiresAt = new Date(now);
        expiresAt.setMonth(expiresAt.getMonth() + item.durationMonths);

        for (const stock of stockRows) {
          await tx.insert(subscriptions).values({
            userId: order.userId,
            orderId: order.id,
            productId: item.productId,
            productName: item.productName,
            durationLabel: item.durationLabel,
            credentials: stock.credentialPayload,
            status: 'active',
            startsAt: now,
            expiresAt,
          });
        }
      }

      await tx
        .update(products)
        .set({
          soldCount: sql`${products.soldCount} + ${item.quantity}`,
          updatedAt: now,
        })
        .where(eq(products.id, item.productId));
    }

    if (order.voucherCode) {
      await tx
        .update(vouchers)
        .set({
          usedCount: sql`${vouchers.usedCount} + 1`,
        })
        .where(eq(vouchers.code, order.voucherCode));
    }

    const finalOrderStatus = allItemsDelivered ? 'completed' : 'paid';
    const finalDeliveryStatus = allItemsDelivered
      ? 'delivered'
      : anyItemDelivered
        ? 'partial_stock'
        : 'pending_manual';

    await tx
      .update(orders)
      .set({
        status: finalOrderStatus,
        deliveryStatus: finalDeliveryStatus,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id));

    await tx.insert(notifications).values({
      userId: order.userId,
      title: allItemsDelivered
        ? `MansyrStoree · Produk ${order.orderNumber} Telah Dikirim`
        : `MansyrStoree · Pembayaran ${order.orderNumber} Terverifikasi`,
      message: allItemsDelivered
        ? `Pembayaran berhasil diverifikasi oleh sistem MansyrStoree dan akses produk digital Anda sudah tersedia di Dashboard Pelanggan.`
        : `Pembayaran terverifikasi di MansyrStoree. Pesanan sedang diproses oleh tim kami karena sebagian stok memerlukan aktivasi manual.`,
      type: allItemsDelivered ? 'delivery' : 'payment',
      link: '/dashboard',
    });

    return {
      alreadyProcessed: false,
      orderNumber: order.orderNumber,
      orderStatus: finalOrderStatus,
      deliveryStatus: finalDeliveryStatus,
    };
  });
}

export async function processVerifiedCustomerOrderPayment(params: {
  orderNumber: string;
  transactionStatus: string;
  fraudStatus?: string;
  paymentType?: string;
  grossAmount: number;
  rawWebhookJson: string;
  signatureVerified: boolean;
  mappedStatus: string;
}): Promise<FulfillmentResult> {
  return await db.transaction(async (tx) => {
    const orderRows = await tx
      .select()
      .from(customerOrders)
      .where(eq(customerOrders.orderNumber, params.orderNumber))
      .limit(1);

    const order = orderRows[0];
    if (!order) {
      throw new Error('Pesanan tidak ditemukan.');
    }

    if (order.totalAmount !== params.grossAmount) {
      throw new Error('Nominal pembayaran tidak sesuai dengan total pesanan.');
    }

    // Idempotency: never double-process an already paid order
    if (order.status === 'BERHASIL DIBAYAR') {
      return {
        alreadyProcessed: true,
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        deliveryStatus: 'paid',
      };
    }

    const now = new Date();
    const isPaid = params.mappedStatus === 'BERHASIL DIBAYAR';

    await tx
      .update(customerOrders)
      .set({
        status: params.mappedStatus,
        midtransStatus: params.transactionStatus,
        paymentMethod: params.paymentType || order.paymentMethod,
        signatureVerified: params.signatureVerified,
        rawWebhookJson: params.rawWebhookJson,
        paidAt: isPaid ? now : order.paidAt,
        updatedAt: now,
      })
      .where(eq(customerOrders.id, order.id));

    if (isPaid) {
      const items = await tx
        .select()
        .from(customerOrderItems)
        .where(eq(customerOrderItems.customerOrderId, order.id));

      for (const item of items) {
        await tx
          .update(products)
          .set({
            soldCount: sql`${products.soldCount} + ${item.quantity}`,
            updatedAt: now,
          })
          .where(eq(products.id, item.productId));
      }

      if (order.userId) {
        await tx.insert(notifications).values({
          userId: order.userId,
          title: `MansyrStoree · Pembayaran ${order.orderNumber} Berhasil`,
          message: `Pembayaran sebesar Rp${order.totalAmount.toLocaleString('id-ID')} melalui ${params.paymentType || order.paymentMethod} telah terverifikasi.`,
          type: 'payment',
          link: '/dashboard',
        });
      }
    }

    return {
      alreadyProcessed: false,
      orderNumber: order.orderNumber,
      orderStatus: params.mappedStatus,
      deliveryStatus: isPaid ? 'paid' : 'pending',
    };
  });
}
