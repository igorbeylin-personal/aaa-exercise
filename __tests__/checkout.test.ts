import { APIGatewayProxyEvent } from 'aws-lambda';
import { createHandler } from '../src/handlers/checkout';
import { CartService, CartValidationError } from '../src/services/cartService';
import { PricingService } from '../src/services/pricingService';
import { OrderService } from '../src/services/orderService';
import { PaymentService, PaymentError } from '../src/services/paymentService';
import { DuplicateOrderError } from '../src/repositories/orderRepository';
import { Order } from '../src/models/order';

const mockCartService = { validate: jest.fn() } as unknown as CartService;
const mockPricingService = { calculatePrice: jest.fn() } as unknown as PricingService;
const mockOrderService = {
  getExistingOrder: jest.fn(),
  createOrder: jest.fn(),
  markCompleted: jest.fn(),
  markFailed: jest.fn(),
} as unknown as OrderService;
const mockPaymentService = { capturePayment: jest.fn() } as unknown as PaymentService;

const handler = createHandler({
  cartService: mockCartService,
  pricingService: mockPricingService,
  orderService: mockOrderService,
  paymentService: mockPaymentService,
});

function makeEvent(body: unknown): APIGatewayProxyEvent {
  return { body: JSON.stringify(body) } as APIGatewayProxyEvent;
}

const validCart = {
  cartId: 'cart-1',
  items: [{ productId: 'prod-1', quantity: 1 }],
  paymentToken: 'tok_visa',
};

const sampleOrder: Order = {
  orderId: 'ord-1',
  cartId: 'cart-1',
  items: [{ productId: 'prod-1', name: 'Widget', quantity: 1, unitPrice: 10.00, subtotal: 10.00 }],
  total: 10.00,
  status: 'PENDING',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

beforeEach(() => jest.clearAllMocks());

describe('POST /checkout handler', () => {
  it('returns 400 for invalid JSON body', async () => {
    const event = { body: 'not-json' } as APIGatewayProxyEvent;
    const res = await handler(event);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe('INVALID_REQUEST');
  });

  it('returns 400 when cart validation fails', async () => {
    (mockCartService.validate as jest.Mock).mockImplementation(() => {
      throw new CartValidationError('Cart is empty');
    });
    const res = await handler(makeEvent(validCart));
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe('CART_INVALID');
  });

  it('returns existing completed order without reprocessing (idempotency)', async () => {
    (mockCartService.validate as jest.Mock).mockReturnValue(undefined);
    (mockOrderService.getExistingOrder as jest.Mock).mockResolvedValue({
      ...sampleOrder,
      status: 'COMPLETED',
    });

    const res = await handler(makeEvent(validCart));

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).cartId).toBe('cart-1');
    expect(mockPricingService.calculatePrice).not.toHaveBeenCalled();
    expect(mockOrderService.createOrder).not.toHaveBeenCalled();
  });

  it('completes a new checkout end-to-end', async () => {
    (mockCartService.validate as jest.Mock).mockReturnValue(undefined);
    (mockOrderService.getExistingOrder as jest.Mock).mockResolvedValue(null);
    (mockPricingService.calculatePrice as jest.Mock).mockResolvedValue({
      items: sampleOrder.items,
      total: 10.00,
    });
    (mockOrderService.createOrder as jest.Mock).mockResolvedValue(sampleOrder);
    (mockPaymentService.capturePayment as jest.Mock).mockResolvedValue({
      paymentId: 'pay_123',
      status: 'succeeded',
    });
    (mockOrderService.markCompleted as jest.Mock).mockResolvedValue(undefined);

    const res = await handler(makeEvent(validCart));

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.cartId).toBe('cart-1');
    expect(body.total).toBe(10.00);
    expect(mockOrderService.createOrder).toHaveBeenCalledTimes(1);
    expect(mockOrderService.markCompleted).toHaveBeenCalledWith('ord-1', 'pay_123');
  });

  it('returns 402 and marks order failed on payment decline', async () => {
    (mockCartService.validate as jest.Mock).mockReturnValue(undefined);
    (mockOrderService.getExistingOrder as jest.Mock).mockResolvedValue(null);
    (mockPricingService.calculatePrice as jest.Mock).mockResolvedValue({
      items: sampleOrder.items,
      total: 10.00,
    });
    (mockOrderService.createOrder as jest.Mock).mockResolvedValue(sampleOrder);
    (mockPaymentService.capturePayment as jest.Mock).mockRejectedValue(
      new PaymentError('Card declined'),
    );
    (mockOrderService.markFailed as jest.Mock).mockResolvedValue(undefined);

    const res = await handler(makeEvent(validCart));

    expect(res.statusCode).toBe(402);
    expect(JSON.parse(res.body).error).toBe('PAYMENT_FAILED');
    expect(mockOrderService.markFailed).toHaveBeenCalledWith('ord-1', 'cart-1', 'Card declined');
  });

  it('returns 409 when cart is already being processed by a concurrent request', async () => {
    (mockCartService.validate as jest.Mock).mockResolvedValue(undefined);
    (mockOrderService.getExistingOrder as jest.Mock).mockResolvedValue(null);
    (mockPricingService.calculatePrice as jest.Mock).mockResolvedValue({
      items: sampleOrder.items,
      total: 10.00,
    });
    (mockOrderService.createOrder as jest.Mock).mockRejectedValue(
      new DuplicateOrderError('cart-1'),
    );

    const res = await handler(makeEvent(validCart));

    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body).error).toBe('CART_IN_PROCESSING');
    expect(mockOrderService.markCompleted).not.toHaveBeenCalled();
  });

  it('creates a new order after a previous failure (does not reuse failed order)', async () => {
    // FAILED orders are filtered out by the repository, so getExistingOrder returns null.
    // The handler must create a fresh order rather than retrying on the failed one.
    (mockCartService.validate as jest.Mock).mockReturnValue(undefined);
    (mockOrderService.getExistingOrder as jest.Mock).mockResolvedValue(null);
    (mockPricingService.calculatePrice as jest.Mock).mockResolvedValue({
      items: sampleOrder.items,
      total: 10.00,
    });
    (mockOrderService.createOrder as jest.Mock).mockResolvedValue(sampleOrder);
    (mockPaymentService.capturePayment as jest.Mock).mockResolvedValue({
      paymentId: 'pay_456',
      status: 'succeeded',
    });
    (mockOrderService.markCompleted as jest.Mock).mockResolvedValue(undefined);

    const res = await handler(makeEvent(validCart));

    expect(res.statusCode).toBe(200);
    expect(mockOrderService.createOrder).toHaveBeenCalledTimes(1);
    expect(mockOrderService.markCompleted).toHaveBeenCalledWith('ord-1', 'pay_456');
  });
});
