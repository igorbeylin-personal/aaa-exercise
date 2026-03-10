import { CartItem } from '../models/cart';
import { OrderItem } from '../models/order';
import { ProductRepository } from '../repositories/productRepository';
import logger from '../utils/logger';

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PricingError';
  }
}

export interface PricingResult {
  items: OrderItem[];
  total: number;
}

export class PricingService {
  constructor(private readonly productRepo: ProductRepository) {}

  async calculatePrice(cartItems: CartItem[], cartId: string): Promise<PricingResult> {
    logger.info('Recalculating prices from data source', { cartId, itemCount: cartItems.length });

    const productIds = [...new Set(cartItems.map((i) => i.productId))];
    const products = await this.productRepo.getByIds(productIds);
    const productMap = new Map(products.map((p) => [p.productId, p]));

    const items: OrderItem[] = [];
    let total = 0;

    for (const cartItem of cartItems) {
      const product = productMap.get(cartItem.productId);
      if (!product) {
        throw new PricingError(`Product not found: ${cartItem.productId}`);
      }
      const subtotal = product.price * cartItem.quantity;
      items.push({
        productId: product.productId,
        name: product.name,
        quantity: cartItem.quantity,
        unitPrice: product.price,
        subtotal,
      });
      total += subtotal;
    }

    logger.info('Pricing complete', { cartId, total });
    return { items, total };
  }
}
