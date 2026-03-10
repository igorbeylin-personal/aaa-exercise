import { DynamoDBDocumentClient, BatchGetCommand } from '@aws-sdk/lib-dynamodb';
import { Product } from '../models/product';

export class ProductRepository {
  private readonly tableName: string;

  constructor(
    private readonly client: DynamoDBDocumentClient,
    tableName = process.env.PRODUCTS_TABLE ?? 'Products',
  ) {
    this.tableName = tableName;
  }

  async getByIds(productIds: string[]): Promise<Product[]> {
    if (productIds.length === 0) return [];

    const result = await this.client.send(
      new BatchGetCommand({
        RequestItems: {
          [this.tableName]: {
            Keys: productIds.map((id) => ({ productId: id })),
          },
        },
      }),
    );

    return (result.Responses?.[this.tableName] ?? []) as Product[];
  }
}
