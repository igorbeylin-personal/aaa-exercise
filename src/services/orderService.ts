import { v4 as uuidv4 } from 'uuid';
import { Order, OrderItem } from '../models/order';
import { OrderRepository } from '../repositories/orderRepository';
import logger from '../utils/logger';

export class OrderService {
  constructor(private readonly orderRepo: OrderRepository) {}

  async getExistingOrder(cartId: string): Promise<Order | null> {
    logger.info('Checking for existing order', { cartId });
    return this.orderRepo.getByCartId(cartId);
  }

  async createOrder(
    cartId: string,
    items: OrderItem[],
    total: number,
  ): Promise<Order> {
    const now = new Date().toISOString();
    const order: Order = {
      orderId: uuidv4(),
      cartId,
      items,
      total,
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };

    logger.info('Creating order', { orderId: order.orderId, cartId, total });
    await this.orderRepo.create(order);
    logger.info('Order created', { orderId: order.orderId });
    return order;
  }

  async markCompleted(orderId: string, paymentId: string): Promise<void> {
    logger.info('Marking order completed', { orderId, paymentId });
    await this.orderRepo.updateStatus(orderId, 'COMPLETED', { paymentId });
  }

  async markFailed(orderId: string, cartId: string, errorMessage: string): Promise<void> {
    logger.warn('Marking order failed', { orderId, cartId, errorMessage });
    await this.orderRepo.updateStatus(orderId, 'FAILED', { errorMessage, cartId });
  }
}
