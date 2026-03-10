import {
  DynamoDBDocumentClient,
  QueryCommand,
  UpdateCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { Order, OrderStatus } from '../models/order';

export class DuplicateOrderError extends Error {
  constructor(cartId: string) {
    super(`An active order already exists for cart ${cartId}`);
    this.name = 'DuplicateOrderError';
  }
}

export class OrderRepository {
  private readonly tableName: string;

  constructor(
    private readonly client: DynamoDBDocumentClient,
    tableName = process.env.ORDERS_TABLE ?? 'Orders',
  ) {
    this.tableName = tableName;
  }

  async create(order: Order): Promise<void> {
    // Atomically write a cart-claim sentinel alongside the order.
    // The sentinel (orderId = CART_CLAIM#<cartId>) has no 'cartId' attribute,
    // so it is excluded from the cartId-index GSI and invisible to getByCartId.
    // Its presence blocks a second concurrent PENDING order for the same cart.
    // It is deleted when the order fails, allowing a fresh retry.
    try {
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: this.tableName,
                Item: { orderId: `CART_CLAIM#${order.cartId}` },
                ConditionExpression: 'attribute_not_exists(orderId)',
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: order,
                ConditionExpression: 'attribute_not_exists(orderId)',
              },
            },
          ],
        }),
      );
    } catch (err) {
      if (err instanceof TransactionCanceledException) {
        throw new DuplicateOrderError(order.cartId);
      }
      throw err;
    }
  }

  async getByCartId(cartId: string): Promise<Order | null> {
    // Only returns PENDING or COMPLETED orders.
    // FAILED orders are excluded: the caller should treat "only failed orders exist"
    // the same as "no order exists" and allow a new one to be created.
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'cartId-index',
        KeyConditionExpression: 'cartId = :cartId',
        FilterExpression: '#status <> :failed',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':cartId': cartId, ':failed': 'FAILED' },
        Limit: 1,
      }),
    );
    return (result.Items?.[0] as Order) ?? null;
  }

  async updateStatus(
    orderId: string,
    status: OrderStatus,
    updates?: { paymentId?: string; errorMessage?: string; cartId?: string },
  ): Promise<void> {
    const now = new Date().toISOString();
    const sets: string[] = ['#status = :status', 'updatedAt = :updatedAt'];
    const names: Record<string, string> = { '#status': 'status' };
    const values: Record<string, unknown> = { ':status': status, ':updatedAt': now };

    if (updates?.paymentId) {
      sets.push('paymentId = :paymentId');
      values[':paymentId'] = updates.paymentId;
    }
    if (updates?.errorMessage) {
      sets.push('errorMessage = :errorMessage');
      values[':errorMessage'] = updates.errorMessage;
    }

    if (status === 'FAILED' && updates?.cartId) {
      // Release the sentinel so a new order can be created for this cart on retry.
      // COMPLETED orders keep their sentinel — once complete, no new order is allowed.
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { orderId },
                UpdateExpression: `SET ${sets.join(', ')}`,
                ExpressionAttributeNames: names,
                ExpressionAttributeValues: values,
              },
            },
            {
              Delete: {
                TableName: this.tableName,
                Key: { orderId: `CART_CLAIM#${updates.cartId}` },
              },
            },
          ],
        }),
      );
    } else {
      await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { orderId },
          UpdateExpression: `SET ${sets.join(', ')}`,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
        }),
      );
    }
  }
}
