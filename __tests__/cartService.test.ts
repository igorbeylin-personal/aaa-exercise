import { CartService, CartValidationError } from '../src/services/cartService';
import { ProductRepository } from '../src/repositories/productRepository';
import { Cart } from '../src/models/cart';

const mockProductRepo = {
  getByIds: jest.fn(),
} as unknown as ProductRepository;

const service = new CartService(mockProductRepo);

const validCart: Cart = {
  cartId: 'cart-1',
  items: [{ productId: 'prod-1', quantity: 2 }],
  paymentToken: 'tok_visa',
};

beforeEach(() => {
  jest.clearAllMocks();
  // Default: all products exist
  (mockProductRepo.getByIds as jest.Mock).mockResolvedValue([
    { productId: 'prod-1', name: 'Widget', price: 10.00 },
  ]);
});

describe('CartService.validate', () => {
  it('passes for a valid cart with existing products', async () => {
    await expect(service.validate(validCart)).resolves.not.toThrow();
  });

  it('throws when cartId is missing', async () => {
    await expect(service.validate({ ...validCart, cartId: '' })).rejects.toThrow(CartValidationError);
  });

  it('throws when items array is empty', async () => {
    await expect(service.validate({ ...validCart, items: [] })).rejects.toThrow(CartValidationError);
  });

  it('throws when an item has no productId', async () => {
    await expect(
      service.validate({ ...validCart, items: [{ productId: '', quantity: 1 }] }),
    ).rejects.toThrow(CartValidationError);
  });

  it('throws when quantity is zero', async () => {
    await expect(
      service.validate({ ...validCart, items: [{ productId: 'prod-1', quantity: 0 }] }),
    ).rejects.toThrow(CartValidationError);
  });

  it('throws when quantity is negative', async () => {
    await expect(
      service.validate({ ...validCart, items: [{ productId: 'prod-1', quantity: -1 }] }),
    ).rejects.toThrow(CartValidationError);
  });

  it('throws when quantity is a float', async () => {
    await expect(
      service.validate({ ...validCart, items: [{ productId: 'prod-1', quantity: 1.5 }] }),
    ).rejects.toThrow(CartValidationError);
  });

  it('throws when paymentToken is missing', async () => {
    await expect(service.validate({ ...validCart, paymentToken: '' })).rejects.toThrow(CartValidationError);
  });

  it('throws when a product does not exist in the data source', async () => {
    (mockProductRepo.getByIds as jest.Mock).mockResolvedValue([]); // no products found

    await expect(service.validate(validCart)).rejects.toThrow(CartValidationError);
  });

  it('throws listing all missing products', async () => {
    (mockProductRepo.getByIds as jest.Mock).mockResolvedValue([]); // none found

    const cart: Cart = {
      ...validCart,
      items: [
        { productId: 'prod-x', quantity: 1 },
        { productId: 'prod-y', quantity: 1 },
      ],
    };

    await expect(service.validate(cart)).rejects.toThrow(/prod-x/);
  });
});
