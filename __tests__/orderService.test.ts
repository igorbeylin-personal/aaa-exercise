import { OrderService } from '../src/services/orderService';
import { OrderRepository, DuplicateOrderError } from '../src/repositories/orderRepository';
import { Order, OrderItem } from '../src/models/order';

const mockOrderRepo = {
  create: jest.fn(),
  getByCartId: jest.fn(),
  updateStatus: jest.fn(),
} as unknown as OrderRepository;

const service = new OrderService(mockOrderRepo);

const sampleItems: OrderItem[] = [
  { productId: 'prod-1', name: 'Widget', quantity: 2, unitPrice: 10.00, subtotal: 20.00 },
];

beforeEach(() => jest.clearAllMocks());

describe('OrderService', () => {
  describe('createOrder', () => {
    it('creates and returns an order with PENDING status', async () => {
      (mockOrderRepo.create as jest.Mock).mockResolvedValue(undefined);

      const order = await service.createOrder('cart-1', sampleItems, 20.00);

      expect(order.status).toBe('PENDING');
      expect(order.cartId).toBe('cart-1');
      expect(order.total).toBe(20.00);
      expect(order.orderId).toBeTruthy();
      expect(order.createdAt).toBeTruthy();
      expect(mockOrderRepo.create).toHaveBeenCalledWith(order);
    });

    it('propagates DuplicateOrderError when the repository rejects concurrent creation', async () => {
      (mockOrderRepo.create as jest.Mock).mockRejectedValue(new DuplicateOrderError('cart-1'));

      await expect(
        service.createOrder('cart-1', sampleItems, 20.00),
      ).rejects.toThrow(DuplicateOrderError);
    });
  });

  describe('getExistingOrder', () => {
    it('returns the order when found', async () => {
      const existing: Partial<Order> = { orderId: 'ord-1', cartId: 'cart-1', status: 'COMPLETED' };
      (mockOrderRepo.getByCartId as jest.Mock).mockResolvedValue(existing);

      const result = await service.getExistingOrder('cart-1');

      expect(result).toEqual(existing);
    });

    it('returns null when no order exists', async () => {
      (mockOrderRepo.getByCartId as jest.Mock).mockResolvedValue(null);

      const result = await service.getExistingOrder('cart-1');

      expect(result).toBeNull();
    });
  });

  describe('markCompleted', () => {
    it('calls updateStatus with COMPLETED and paymentId', async () => {
      (mockOrderRepo.updateStatus as jest.Mock).mockResolvedValue(undefined);

      await service.markCompleted('ord-1', 'pay_123');

      expect(mockOrderRepo.updateStatus).toHaveBeenCalledWith('ord-1', 'COMPLETED', {
        paymentId: 'pay_123',
      });
    });
  });

  describe('markFailed', () => {
    it('calls updateStatus with FAILED, cartId, and errorMessage', async () => {
      (mockOrderRepo.updateStatus as jest.Mock).mockResolvedValue(undefined);

      await service.markFailed('ord-1', 'cart-1', 'Card declined');

      expect(mockOrderRepo.updateStatus).toHaveBeenCalledWith('ord-1', 'FAILED', {
        errorMessage: 'Card declined',
        cartId: 'cart-1',
      });
    });
  });
});
