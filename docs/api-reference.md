# PayFlowX API Reference

## Overview

PayFlowX provides a comprehensive RESTful API for payment processing, subscription management, and analytics. This document details all available endpoints, request/response formats, and authentication requirements.

## Base URL

- **Development**: `https://api-testnet.payflowx.io/v1`
- **Production**: `https://api.payflowx.io/v1`

## Authentication

All API requests require authentication using JWT tokens.

### Header Format
```
Authorization: Bearer <your-jwt-token>
Content-Type: application/json
```

### Getting a Token
```http
POST /auth/login
{
  "email": "user@example.com",
  "password": "your-password"
}
```

## Payment Endpoints

### Create Payment
Initiate a new payment transaction.

```http
POST /payments
```

**Request Body:**
```json
{
  "merchantId": "merchant_123",
  "amount": 100.50,
  "currency": "XLM",
  "customerEmail": "customer@example.com",
  "metadata": {
    "orderId": "order_456",
    "description": "Product purchase"
  },
  "redirectUrl": "https://your-site.com/payment-success",
  "webhookUrl": "https://your-site.com/webhook"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "paymentId": "pay_789",
    "status": "pending",
    "stellarTransactionId": "tx_abc123",
    "paymentUrl": "https://payflowx.io/pay/pay_789",
    "expiresAt": "2024-01-01T12:00:00Z",
    "createdAt": "2024-01-01T11:00:00Z"
  }
}
```

### Get Payment Details
Retrieve details of a specific payment.

```http
GET /payments/{paymentId}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "pay_789",
    "merchantId": "merchant_123",
    "amount": 100.50,
    "currency": "XLM",
    "status": "completed",
    "stellarTransactionId": "tx_abc123",
    "customerEmail": "customer@example.com",
    "metadata": {
      "orderId": "order_456"
    },
    "createdAt": "2024-01-01T11:00:00Z",
    "completedAt": "2024-01-01T11:05:00Z"
  }
}
```

### List Payments
Get a paginated list of payments for a merchant.

```http
GET /payments?merchantId={merchantId}&page={page}&limit={limit}&status={status}
```

**Query Parameters:**
- `merchantId` (string, required): Merchant identifier
- `page` (integer, optional): Page number (default: 1)
- `limit` (integer, optional): Items per page (default: 10, max: 100)
- `status` (string, optional): Filter by payment status
- `startDate` (string, optional): Filter by start date (ISO 8601)
- `endDate` (string, optional): Filter by end date (ISO 8601)

**Response:**
```json
{
  "success": true,
  "data": {
    "payments": [
      {
        "id": "pay_789",
        "amount": 100.50,
        "currency": "XLM",
        "status": "completed",
        "createdAt": "2024-01-01T11:00:00Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 25,
      "totalPages": 3
    }
  }
}
```

### Cancel Payment
Cancel a pending payment.

```http
POST /payments/{paymentId}/cancel
```

**Request Body:**
```json
{
  "reason": "Customer requested cancellation"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "pay_789",
    "status": "cancelled",
    "cancelledAt": "2024-01-01T11:30:00Z",
    "reason": "Customer requested cancellation"
  }
}
```

### Process Refund
Initiate a refund for a completed payment.

```http
POST /payments/{paymentId}/refund
```

**Request Body:**
```json
{
  "amount": 50.25,
  "reason": "Product returned"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "refundId": "refund_456",
    "paymentId": "pay_789",
    "amount": 50.25,
    "status": "pending",
    "createdAt": "2024-01-01T12:00:00Z"
  }
}
```

## Subscription Endpoints

### Create Subscription Plan
Create a new subscription plan.

```http
POST /subscriptions/plans
```

**Request Body:**
```json
{
  "name": "Pro Plan",
  "description": "Professional features",
  "amount": 29.99,
  "currency": "USDC",
  "billingCycle": "monthly",
  "trialPeriod": 14,
  "gracePeriod": 7,
  "metadata": {
    "features": ["feature1", "feature2"]
  }
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "planId": "plan_123",
    "name": "Pro Plan",
    "amount": 29.99,
    "currency": "USDC",
    "billingCycle": "monthly",
    "trialPeriod": 14,
    "gracePeriod": 7,
    "isActive": true,
    "createdAt": "2024-01-01T10:00:00Z"
  }
}
```

### Subscribe Customer
Subscribe a customer to a plan.

```http
POST /subscriptions
```

**Request Body:**
```json
{
  "planId": "plan_123",
  "customerEmail": "customer@example.com",
  "paymentMethod": "stellar_account",
  "metadata": {
    "customerId": "cust_456"
  }
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "subscriptionId": "sub_789",
    "planId": "plan_123",
    "customerEmail": "customer@example.com",
    "status": "trial",
    "currentPeriodStart": "2024-01-01T00:00:00Z",
    "currentPeriodEnd": "2024-01-15T00:00:00Z",
    "trialEnd": "2024-01-15T00:00:00Z",
    "createdAt": "2024-01-01T10:00:00Z"
  }
}
```

### Get Subscription Details
Retrieve subscription information.

```http
GET /subscriptions/{subscriptionId}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "sub_789",
    "planId": "plan_123",
    "customerEmail": "customer@example.com",
    "status": "active",
    "currentPeriodStart": "2024-01-15T00:00:00Z",
    "currentPeriodEnd": "2024-02-15T00:00:00Z",
    "cancelAtPeriodEnd": false,
    "nextBillingAt": "2024-02-15T00:00:00Z",
    "createdAt": "2024-01-01T10:00:00Z"
  }
}
```

### Cancel Subscription
Cancel a subscription.

```http
POST /subscriptions/{subscriptionId}/cancel
```

**Request Body:**
```json
{
  "immediate": false,
  "reason": "No longer needed"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "sub_789",
    "status": "cancelled",
    "cancelledAt": "2024-02-15T00:00:00Z",
    "reason": "No longer needed"
  }
}
```

### Update Subscription
Update subscription details.

```http
PATCH /subscriptions/{subscriptionId}
```

**Request Body:**
```json
{
  "planId": "plan_124",
  "paymentMethod": "new_payment_method"
}
```

## Merchant Endpoints

### Register Merchant
Register a new merchant account.

```http
POST /merchants
```

**Request Body:**
```json
{
  "businessName": "Acme Corp",
  "email": "business@acme.com",
  "website": "https://acme.com",
  "stellarAddress": "GABC...",
  "businessType": "corporate",
  "metadata": {
    "industry": "technology",
    "description": "Software development"
  }
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "merchantId": "merchant_123",
    "businessName": "Acme Corp",
    "email": "business@acme.com",
    "status": "pending_verification",
    "stellarAddress": "GABC...",
    "createdAt": "2024-01-01T09:00:00Z"
  }
}
```

### Get Merchant Details
Retrieve merchant information.

```http
GET /merchants/{merchantId}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "merchant_123",
    "businessName": "Acme Corp",
    "email": "business@acme.com",
    "website": "https://acme.com",
    "status": "verified",
    "totalVolume": 15000.00,
    "transactionCount": 250,
    "createdAt": "2024-01-01T09:00:00Z"
  }
}
```

## Analytics Endpoints

### Get Payment Statistics
Retrieve payment analytics.

```http
GET /analytics/payments?merchantId={merchantId}&period={period}
```

**Query Parameters:**
- `merchantId` (string, required): Merchant identifier
- `period` (string, optional): Time period (7d, 30d, 90d, 1y)

**Response:**
```json
{
  "success": true,
  "data": {
    "period": "30d",
    "totalPayments": 150,
    "totalVolume": 25000.00,
    "successfulPayments": 145,
    "failedPayments": 5,
    "averageAmount": 166.67,
    "successRate": 96.67,
    "dailyStats": [
      {
        "date": "2024-01-01",
        "payments": 5,
        "volume": 850.00
      }
    ]
  }
}
```

### Get Subscription Metrics
Retrieve subscription analytics.

```http
GET /analytics/subscriptions?merchantId={merchantId}&period={period}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "period": "30d",
    "totalSubscriptions": 500,
    "activeSubscriptions": 450,
    "newSubscriptions": 25,
    "cancelledSubscriptions": 10,
    "churnRate": 2.0,
    "monthlyRecurringRevenue": 15000.00,
    "planBreakdown": [
      {
        "planId": "plan_123",
        "planName": "Pro Plan",
        "subscribers": 300,
        "revenue": 9000.00
      }
    ]
  }
}
```

## Webhook Endpoints

### Webhook Types

#### Payment Completed
```json
{
  "type": "payment.completed",
  "data": {
    "paymentId": "pay_789",
    "merchantId": "merchant_123",
    "amount": 100.50,
    "currency": "XLM",
    "status": "completed",
    "stellarTransactionId": "tx_abc123",
    "completedAt": "2024-01-01T11:05:00Z"
  },
  "timestamp": "2024-01-01T11:05:00Z"
}
```

#### Payment Failed
```json
{
  "type": "payment.failed",
  "data": {
    "paymentId": "pay_789",
    "merchantId": "merchant_123",
    "amount": 100.50,
    "currency": "XLM",
    "status": "failed",
    "error": "Insufficient funds",
    "failedAt": "2024-01-01T11:05:00Z"
  },
  "timestamp": "2024-01-01T11:05:00Z"
}
```

#### Subscription Created
```json
{
  "type": "subscription.created",
  "data": {
    "subscriptionId": "sub_789",
    "planId": "plan_123",
    "customerEmail": "customer@example.com",
    "status": "trial",
    "createdAt": "2024-01-01T10:00:00Z"
  },
  "timestamp": "2024-01-01T10:00:00Z"
}
```

#### Subscription Billing
```json
{
  "type": "subscription.billing",
  "data": {
    "subscriptionId": "sub_789",
    "planId": "plan_123",
    "amount": 29.99,
    "currency": "USDC",
    "status": "completed",
    "billedAt": "2024-01-15T00:00:00Z"
  },
  "timestamp": "2024-01-15T00:00:00Z"
}
```

### Webhook Verification

All webhook requests include a signature header for verification:

```
X-PayFlowX-Signature: sha256=abc123...
```

**Verification Example (Node.js):**
```javascript
const crypto = require('crypto');

function verifyWebhook(payload, signature, secret) {
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(`sha256=${expectedSignature}`)
  );
}
```

## Error Responses

All API errors follow a consistent format:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_REQUEST",
    "message": "Invalid request parameters",
    "details": {
      "field": "amount",
      "reason": "Amount must be greater than 0"
    }
  }
}
```

### Common Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `INVALID_REQUEST` | 400 | Request validation failed |
| `UNAUTHORIZED` | 401 | Authentication required |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `CONFLICT` | 409 | Resource conflict |
| `RATE_LIMITED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Internal server error |
| `SERVICE_UNAVAILABLE` | 503 | Service temporarily unavailable |

## Rate Limiting

API requests are rate-limited to ensure fair usage:

- **Standard Tier**: 100 requests per minute
- **Premium Tier**: 1000 requests per minute
- **Enterprise Tier**: 10,000 requests per minute

Rate limit headers are included in responses:
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1640995200
```

## SDKs

Official SDKs are available for:
- JavaScript/TypeScript
- Python
- Go
- PHP
- Ruby

## Support

For API support:
- Documentation: https://docs.payflowx.io
- Email: api-support@payflowx.io
- Status Page: https://status.payflowx.io
