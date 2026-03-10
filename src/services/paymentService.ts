import logger from '../utils/logger';

export class PaymentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentError';
  }
}

export interface PaymentResult {
  paymentId: string;
  status: 'succeeded';
}

export interface PaymentService {
  capturePayment(params: {
    token: string;
    amount: number;
    orderId: string;
    customerId?: string;
  }): Promise<PaymentResult>;
}

/**
 * Stub implementation — swap in a real provider (e.g. Stripe) here.
 * Use token 'tok_declined' to simulate a declined card in tests.
 */
export class StubPaymentService implements PaymentService {
  async capturePayment(params: {
    token: string;
    amount: number;
    orderId: string;
    customerId?: string;
  }): Promise<PaymentResult> {
    logger.info('Capturing payment', { orderId: params.orderId, amount: params.amount });

    if (params.token === 'tok_declined') {
      throw new PaymentError('Card declined');
    }

    const paymentId = `pay_${Date.now()}`;
    logger.info('Payment captured', { orderId: params.orderId, paymentId });
    return { paymentId, status: 'succeeded' };
  }
}
