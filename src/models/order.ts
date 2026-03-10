export type OrderStatus = 'PENDING' | 'COMPLETED' | 'FAILED';

export interface OrderItem {
  productId: string;
  name: string;
  quantity: number;
  /** Unit price in dollars */
  unitPrice: number;
  /** quantity * unitPrice, in dollars */
  subtotal: number;
}

export interface Order {
  orderId: string;
  cartId: string;
  items: OrderItem[];
  /** Total in dollars */
  total: number;
  status: OrderStatus;
  paymentId?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}
