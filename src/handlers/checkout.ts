import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { Cart } from '../models/cart';
import { CartService, CartValidationError } from '../services/cartService';
import { PricingService, PricingError } from '../services/pricingService';
import { OrderService } from '../services/orderService';
import { PaymentService, StubPaymentService, PaymentError } from '../services/paymentService';
import { ProductRepository } from '../repositories/productRepository';
import { OrderRepository, DuplicateOrderError } from '../repositories/orderRepository';
import logger from '../utils/logger';

export interface CheckoutDeps {
  cartService: CartService;
  pricingService: PricingService;
  orderService: OrderService;
  paymentService: PaymentService;
}

function respond(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function toCheckoutResponse(order: { cartId: string; items: { productId: string; quantity: number; unitPrice: number; subtotal: number }[]; total: number }) {
  return {
    cartId: order.cartId,
    items: order.items.map(({ productId, quantity, unitPrice, subtotal }) => ({
      productId,
      quantity,
      unitPrice,
      subtotal,
    })),
    total: order.total,
  };
}

export function createHandler(deps: CheckoutDeps) {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    const { cartService, pricingService, orderService, paymentService } = deps;

    logger.info('Checkout request received');

    // Parse request body
    let cart: Cart;
    try {
      if (!event.body) throw new Error('Missing body');
      cart = JSON.parse(event.body) as Cart;
    } catch {
      return respond(400, { error: 'INVALID_REQUEST', message: 'Request body must be valid JSON' });
    }

    // Step 1: Validate cart
    try {
      await cartService.validate(cart);
    } catch (err) {
      if (err instanceof CartValidationError) {
        return respond(400, { error: 'CART_INVALID', message: err.message });
      }
      throw err;
    }

    // Idempotency: return existing completed order without reprocessing
    const existingOrder = await orderService.getExistingOrder(cart.cartId);
    if (existingOrder?.status === 'COMPLETED') {
      logger.info('Returning existing completed order', { cartId: cart.cartId });
      return respond(200, toCheckoutResponse(existingOrder));
    }

    // Step 2: Recalculate prices from the data source (ignore any price in the request)
    let pricingResult;
    try {
      pricingResult = await pricingService.calculatePrice(cart.items, cart.cartId);
    } catch (err) {
      if (err instanceof PricingError) {
        return respond(422, { error: 'PRICING_ERROR', message: err.message });
      }
      throw err;
    }

    // Step 3: Create or retrieve order.
    // getExistingOrder only returns PENDING or COMPLETED orders; FAILED orders are
    // filtered out so a retry always produces a fresh order record.
    let order = existingOrder; // null or PENDING at this point
    if (!order) {
      try {
        order = await orderService.createOrder(
          cart.cartId,
          pricingResult.items,
          pricingResult.total,
        );
      } catch (err) {
        if (err instanceof DuplicateOrderError) {
          logger.warn('Cart is already being processed', { cartId: cart.cartId });
          return respond(409, {
            error: 'CART_IN_PROCESSING',
            message: 'This cart is already being processed. Please try again shortly.',
          });
        }
        throw err;
      }
    } else {
      logger.info('Processing existing pending order', { orderId: order.orderId });
    }

    // Step 4: Capture payment — only after the order record exists
    try {
      const paymentResult = await paymentService.capturePayment({
        token: cart.paymentToken,
        amount: order.total,
        orderId: order.orderId,
      });

      await orderService.markCompleted(order.orderId, paymentResult.paymentId);

      // Step 5: Return clear, repeatable response
      return respond(200, toCheckoutResponse(order));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Payment failed';
      await orderService.markFailed(order.orderId, order.cartId, message);

      if (err instanceof PaymentError) {
        return respond(402, { error: 'PAYMENT_FAILED', message, orderId: order.orderId });
      }
      throw err;
    }
  };
}

// Default Lambda handler — wired with real AWS dependencies
const dynamoClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const productRepo = new ProductRepository(dynamoClient);
const orderRepo = new OrderRepository(dynamoClient);

export const handler = createHandler({
  cartService: new CartService(productRepo),
  pricingService: new PricingService(productRepo),
  orderService: new OrderService(orderRepo),
  paymentService: new StubPaymentService(),
});
