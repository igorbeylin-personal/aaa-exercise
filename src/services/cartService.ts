import { Cart } from '../models/cart';
import { ProductRepository } from '../repositories/productRepository';
import logger from '../utils/logger';

export class CartValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CartValidationError';
  }
}

export class CartService {
  constructor(private readonly productRepo: ProductRepository) {}

  async validate(cart: Cart): Promise<void> {
    logger.info('Validating cart', { cartId: cart.cartId });

    if (!cart.cartId?.trim()) {
      throw new CartValidationError('Cart ID is required');
    }
    if (!cart.items || cart.items.length === 0) {
      throw new CartValidationError('Cart is empty');
    }
    for (const item of cart.items) {
      if (!item.productId?.trim()) {
        throw new CartValidationError('Each item must have a valid productId');
      }
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new CartValidationError(`Invalid quantity for product ${item.productId}`);
      }
    }
    if (!cart.paymentToken?.trim()) {
      throw new CartValidationError('Payment token is required');
    }

    // Verify all products exist in the data source
    const productIds = [...new Set(cart.items.map((i) => i.productId))];
    const products = await this.productRepo.getByIds(productIds);
    const foundIds = new Set(products.map((p) => p.productId));
    const missing = productIds.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      throw new CartValidationError(`Unknown product(s): ${missing.join(', ')}`);
    }

    logger.info('Cart is valid', { cartId: cart.cartId, itemCount: cart.items.length });
  }
}
