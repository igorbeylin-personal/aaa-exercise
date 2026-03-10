import { PricingService, PricingError } from '../src/services/pricingService';
import { ProductRepository } from '../src/repositories/productRepository';
import { Product } from '../src/models/product';
import { CartItem } from '../src/models/cart';

const mockProductRepo = {
  getByIds: jest.fn(),
} as unknown as ProductRepository;

const service = new PricingService(mockProductRepo);

const products: Product[] = [
  { productId: 'prod-1', name: 'Widget', price: 10.00 },
  { productId: 'prod-2', name: 'Gadget', price: 25.00 },
];

beforeEach(() => jest.clearAllMocks());

describe('PricingService.calculatePrice', () => {
  it('calculates total correctly using DB prices', async () => {
    (mockProductRepo.getByIds as jest.Mock).mockResolvedValue(products);

    const items: CartItem[] = [
      { productId: 'prod-1', quantity: 2 },
      { productId: 'prod-2', quantity: 1 },
    ];

    const result = await service.calculatePrice(items, 'cart-1');

    expect(result.total).toBe(45.00); // 2×10.00 + 1×25.00
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ productId: 'prod-1', subtotal: 20.00 });
    expect(result.items[1]).toMatchObject({ productId: 'prod-2', subtotal: 25.00 });
  });

  it('uses DB price regardless of what was in the cart request', async () => {
    // DB has price 9.99 — the caller has no say in the price
    (mockProductRepo.getByIds as jest.Mock).mockResolvedValue([
      { ...products[0], price: 9.99 },
    ]);

    const result = await service.calculatePrice([{ productId: 'prod-1', quantity: 1 }], 'cart-1');

    expect(result.total).toBe(9.99);
    expect(result.items[0].unitPrice).toBe(9.99);
  });

  it('throws PricingError when a product is not found', async () => {
    (mockProductRepo.getByIds as jest.Mock).mockResolvedValue([]);

    await expect(
      service.calculatePrice([{ productId: 'unknown', quantity: 1 }], 'cart-1'),
    ).rejects.toThrow(PricingError);
  });

  it('returns empty items and zero total for an empty cart array', async () => {
    (mockProductRepo.getByIds as jest.Mock).mockResolvedValue([]);

    const result = await service.calculatePrice([], 'cart-1');

    expect(result.total).toBe(0);
    expect(result.items).toHaveLength(0);
  });
});
