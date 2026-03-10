import { StubPaymentService, PaymentError } from '../src/services/paymentService';

const service = new StubPaymentService();

describe('StubPaymentService.capturePayment', () => {
  it('returns a paymentId for a valid token', async () => {
    const result = await service.capturePayment({
      token: 'tok_visa',
      amount: 2000,
      orderId: 'ord-1',
    });

    expect(result.status).toBe('succeeded');
    expect(result.paymentId).toMatch(/^pay_/);
  });

  it('throws PaymentError for a declined token', async () => {
    await expect(
      service.capturePayment({ token: 'tok_declined', amount: 2000, orderId: 'ord-1' }),
    ).rejects.toThrow(PaymentError);
  });
});
