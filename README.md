# Checkout API

Serverless checkout API built with AWS Lambda (Node.js/TypeScript), DynamoDB, and API Gateway.

---

## POST /checkout

Validates a cart, recalculates prices from the product catalogue, creates an order, and captures payment.

### Request

**Content-Type:** `application/json`

| Field | Type | Required | Description |
|---|---|---|---|
| `cartId` | string | ✅ | Unique identifier for the cart |
| `items` | array | ✅ | Line items in the cart (must not be empty) |
| `items[].productId` | string | ✅ | ID of the product (must exist in the catalogue) |
| `items[].quantity` | integer | ✅ | Quantity to purchase (positive integer) |
| `paymentToken` | string | ✅ | Payment provider token (e.g. Stripe token) |

**Example:**
```json
{
  "cartId": "cart_abc123",
  "items": [
    { "productId": "prod_001", "quantity": 2 },
    { "productId": "prod_002", "quantity": 1 }
  ],
  "paymentToken": "tok_visa"
}
```

---

### Responses

#### 200 OK — Checkout successful

Returned when payment is captured successfully, or when the cart was already successfully checked out (idempotent re-submission).

```json
{
  "cartId": "cart_abc123",
  "items": [
    {
      "productId": "prod_001",
      "quantity": 2,
      "unitPrice": 10.00,
      "subtotal": 20.00
    },
    {
      "productId": "prod_002",
      "quantity": 1,
      "unitPrice": 25.00,
      "subtotal": 25.00
    }
  ],
  "total": 45.00
}
```

> Prices are in **dollars** (e.g. `10.00` = $10.00).

---

#### 400 Bad Request — Invalid request body

```json
{ "error": "INVALID_REQUEST", "message": "Request body must be valid JSON" }
```

#### 400 Bad Request — Cart validation failed

Returned when the cart is empty, a product ID is missing/invalid, quantity is not a positive integer, payment token is absent, or a product ID does not exist in the catalogue.

```json
{ "error": "CART_INVALID", "message": "Cart is empty" }
{ "error": "CART_INVALID", "message": "Unknown product(s): prod_999" }
```

#### 402 Payment Required — Payment declined

The order record was created but payment capture failed. The cart can be resubmitted with a new payment token — a fresh order will be created.

```json
{
  "error": "PAYMENT_FAILED",
  "message": "Card declined",
  "orderId": "d290f1ee-6c54-4b01-90e6-d701748f0851"
}
```

#### 409 Conflict — Cart already in processing

Another request for the same `cartId` is currently being processed. Retry after a short delay.

```json
{
  "error": "CART_IN_PROCESSING",
  "message": "This cart is already being processed. Please try again shortly."
}
```

#### 422 Unprocessable Entity — Pricing error

A product in the cart could not be priced (e.g. removed from the catalogue after validation).

```json
{ "error": "PRICING_ERROR", "message": "Product not found: prod_001" }
```

---

## Error Code Reference

| HTTP | `error` | Meaning |
|---|---|---|
| 400 | `INVALID_REQUEST` | Request body is missing or not valid JSON |
| 400 | `CART_INVALID` | Cart failed structural or product-existence validation |
| 402 | `PAYMENT_FAILED` | Payment provider declined or errored; cart can be resubmitted |
| 409 | `CART_IN_PROCESSING` | Concurrent checkout in progress for this cartId |
| 422 | `PRICING_ERROR` | Product pricing could not be resolved at checkout time |

---

## Deployment

Requires [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).

```bash
npm run build
sam deploy --guided
```
