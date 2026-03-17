import { 
  Server, 
  TransactionBuilder, 
  Networks, 
  Keypair, 
  Asset,
  Operation,
  Memo,
  MemoType
} from '@stellar/stellar-sdk';
import { Logger } from '../utils/Logger';
import { Database } from '../config/Database';
import { RedisClient } from '../config/Redis';
import { 
  CreatePaymentDto, 
  Payment, 
  PaymentStatus, 
  PaymentFilters,
  WebhookData 
} from '../types/PaymentTypes';
import { v4 as uuidv4 } from 'uuid';

export class PaymentService {
  private stellarServer: Server;
  private logger: Logger;
  private db: Database;
  private redis: RedisClient;

  constructor() {
    this.stellarServer = new Server(process.env.STELLAR_HORIZON_URL!);
    this.logger = new Logger('PaymentService');
    this.db = new Database();
    this.redis = new RedisClient();
  }

  /**
   * Create a new payment
   */
  public async createPayment(paymentData: CreatePaymentDto, userId: string): Promise<Payment> {
    try {
      const paymentId = uuidv4();
      const payment: Payment = {
        id: paymentId,
        userId,
        merchantId: paymentData.merchantId,
        amount: paymentData.amount,
        currency: paymentData.currency,
        status: PaymentStatus.PENDING,
        stellarTransactionId: null,
        metadata: paymentData.metadata || {},
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Save to database
      await this.db('payments').insert(payment);

      // Create Stellar transaction
      const stellarTx = await this.createStellarTransaction(payment);

      // Update payment with transaction details
      await this.db('payments')
        .where({ id: paymentId })
        .update({
          stellarTransactionId: stellarTx.id,
          stellarTransactionXdr: stellarTx.xdr,
          updatedAt: new Date()
        });

      this.logger.info(`Payment created: ${paymentId}`, { payment });

      return payment;
    } catch (error) {
      this.logger.error('Error creating payment', error);
      throw error;
    }
  }

  /**
   * Get payment by ID
   */
  public async getPaymentById(paymentId: string, userId?: string): Promise<Payment | null> {
    try {
      let query = this.db('payments').where({ id: paymentId });
      
      if (userId) {
        query = query.where({ userId });
      }

      const payment = await query.first();
      
      if (!payment) {
        return null;
      }

      // Check transaction status on Stellar if pending
      if (payment.status === PaymentStatus.PENDING && payment.stellarTransactionId) {
        const stellarStatus = await this.checkStellarTransactionStatus(payment.stellarTransactionId);
        
        if (stellarStatus !== payment.status) {
          await this.updatePaymentStatusInDB(paymentId, stellarStatus);
          payment.status = stellarStatus;
        }
      }

      return payment;
    } catch (error) {
      this.logger.error('Error fetching payment', error);
      throw error;
    }
  }

  /**
   * Get user payments with filters and pagination
   */
  public async getUserPayments(
    userId: string,
    filters: PaymentFilters,
    pagination: { page: number; limit: number }
  ): Promise<{ payments: Payment[]; total: number; page: number; limit: number }> {
    try {
      let query = this.db('payments').where({ userId });

      // Apply filters
      if (filters.status) {
        query = query.where({ status: filters.status });
      }

      if (filters.startDate) {
        query = query.where('createdAt', '>=', filters.startDate);
      }

      if (filters.endDate) {
        query = query.where('createdAt', '<=', filters.endDate);
      }

      // Get total count
      const total = await query.clone().count('* as count').first();

      // Apply pagination
      const offset = (pagination.page - 1) * pagination.limit;
      const payments = await query
        .orderBy('createdAt', 'desc')
        .limit(pagination.limit)
        .offset(offset);

      return {
        payments,
        total: parseInt(total.count),
        page: pagination.page,
        limit: pagination.limit
      };
    } catch (error) {
      this.logger.error('Error fetching user payments', error);
      throw error;
    }
  }

  /**
   * Update payment status
   */
  public async updatePaymentStatus(
    paymentId: string,
    statusData: { status: PaymentStatus; reason?: string },
    userId?: string
  ): Promise<Payment> {
    try {
      const payment = await this.getPaymentById(paymentId, userId);
      
      if (!payment) {
        throw new Error('Payment not found');
      }

      const updateData: Partial<Payment> = {
        status: statusData.status,
        updatedAt: new Date()
      };

      if (statusData.reason) {
        updateData.metadata = {
          ...payment.metadata,
          cancellationReason: statusData.reason
        };
      }

      await this.db('payments')
        .where({ id: paymentId })
        .update(updateData);

      const updatedPayment = await this.getPaymentById(paymentId, userId);
      
      this.logger.info(`Payment status updated: ${paymentId}`, { 
        oldStatus: payment.status,
        newStatus: statusData.status
      });

      return updatedPayment!;
    } catch (error) {
      this.logger.error('Error updating payment status', error);
      throw error;
    }
  }

  /**
   * Cancel payment
   */
  public async cancelPayment(paymentId: string, userId: string, reason?: string): Promise<Payment> {
    try {
      const payment = await this.getPaymentById(paymentId, userId);
      
      if (!payment) {
        throw new Error('Payment not found');
      }

      if (payment.status !== PaymentStatus.PENDING) {
        throw new Error('Payment cannot be cancelled');
      }

      return await this.updatePaymentStatus(paymentId, {
        status: PaymentStatus.CANCELLED,
        reason
      }, userId);
    } catch (error) {
      this.logger.error('Error cancelling payment', error);
      throw error;
    }
  }

  /**
   * Process refund
   */
  public async processRefund(
    paymentId: string,
    refundAmount: number,
    reason: string,
    userId: string
  ): Promise<Payment> {
    try {
      const payment = await this.getPaymentById(paymentId, userId);
      
      if (!payment) {
        throw new Error('Payment not found');
      }

      if (payment.status !== PaymentStatus.COMPLETED) {
        throw new Error('Only completed payments can be refunded');
      }

      if (refundAmount > payment.amount) {
        throw new Error('Refund amount cannot exceed payment amount');
      }

      // Create refund transaction on Stellar
      const refundTx = await this.createRefundTransaction(payment, refundAmount);

      // Create refund record
      const refundId = uuidv4();
      await this.db('refunds').insert({
        id: refundId,
        paymentId,
        amount: refundAmount,
        reason,
        stellarTransactionId: refundTx.id,
        status: PaymentStatus.PENDING,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      // Update payment metadata
      await this.db('payments')
        .where({ id: paymentId })
        .update({
          metadata: {
            ...payment.metadata,
            refundId,
            refundAmount,
            refundReason: reason
          },
          updatedAt: new Date()
        });

      const updatedPayment = await this.getPaymentById(paymentId, userId);
      
      this.logger.info(`Refund processed for payment: ${paymentId}`, { 
        refundAmount,
        reason
      });

      return updatedPayment!;
    } catch (error) {
      this.logger.error('Error processing refund', error);
      throw error;
    }
  }

  /**
   * Get payment statistics
   */
  public async getPaymentStats(userId: string, period: string): Promise<any> {
    try {
      const startDate = this.getStartDateFromPeriod(period);
      
      const stats = await this.db('payments')
        .where({ userId })
        .where('createdAt', '>=', startDate)
        .select(
          this.db.raw('COUNT(*) as totalPayments'),
          this.db.raw('SUM(CASE WHEN status = ? THEN amount ELSE 0 END) as totalAmount', [PaymentStatus.COMPLETED]),
          this.db.raw('SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as successfulPayments', [PaymentStatus.COMPLETED]),
          this.db.raw('SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as failedPayments', [PaymentStatus.FAILED]),
          this.db.raw('AVG(CASE WHEN status = ? THEN amount ELSE NULL END) as averageAmount', [PaymentStatus.COMPLETED])
        )
        .first();

      return {
        period,
        totalPayments: parseInt(stats.totalPayments),
        totalAmount: parseFloat(stats.totalAmount) || 0,
        successfulPayments: parseInt(stats.successfulPayments),
        failedPayments: parseInt(stats.failedPayments),
        averageAmount: parseFloat(stats.averageAmount) || 0,
        successRate: stats.totalPayments > 0 
          ? (stats.successfulPayments / stats.totalPayments) * 100 
          : 0
      };
    } catch (error) {
      this.logger.error('Error fetching payment stats', error);
      throw error;
    }
  }

  /**
   * Verify webhook signature
   */
  public async verifyWebhookSignature(data: any, signature: string): Promise<boolean> {
    try {
      // Implement signature verification logic
      // This would use Stellar's webhook signature verification
      const secret = process.env.STELLAR_WEBHOOK_SECRET!;
      
      // For now, return true as placeholder
      // In production, implement proper signature verification
      return true;
    } catch (error) {
      this.logger.error('Error verifying webhook signature', error);
      return false;
    }
  }

  /**
   * Process webhook from Stellar
   */
  public async processWebhook(webhookData: WebhookData): Promise<void> {
    try {
      const { transactionId, status, amount, memo } = webhookData;

      // Find payment by transaction ID or memo
      let payment = await this.db('payments')
        .where({ stellarTransactionId: transactionId })
        .first();

      if (!payment && memo) {
        payment = await this.db('payments')
          .whereRaw('metadata->>? = ?', ['memo', memo])
          .first();
      }

      if (!payment) {
        this.logger.warn('Payment not found for webhook', { transactionId, memo });
        return;
      }

      // Update payment status based on webhook data
      const newStatus = this.mapStellarStatusToPaymentStatus(status);
      await this.updatePaymentStatusInDB(payment.id, newStatus);

      this.logger.info(`Payment updated via webhook: ${payment.id}`, { 
        transactionId,
        status,
        newStatus
      });
    } catch (error) {
      this.logger.error('Error processing webhook', error);
      throw error;
    }
  }

  /**
   * Create Stellar transaction
   */
  private async createStellarTransaction(payment: Payment): Promise<{ id: string; xdr: string }> {
    try {
      // Get merchant and user accounts
      const merchantAccount = await this.getMerchantAccount(payment.merchantId);
      const userKeypair = Keypair.fromSecret(process.env.STELLAR_SECRET_KEY!);

      // Load user account
      const account = await this.stellarServer.loadAccount(userKeypair.publicKey());

      // Build transaction
      const transaction = new TransactionBuilder(account, {
        fee: await this.stellarServer.fetchBaseFee(),
        networkPassphrase: Networks.TESTNET // Use appropriate network
      })
        .addOperation(Operation.payment({
          destination: merchantAccount.address,
          asset: Asset.native(), // or custom asset
          amount: payment.amount.toString(),
          source: userKeypair.publicKey()
        }))
        .addMemo(Memo.text(`PayFlowX:${payment.id}`))
        .setTimeout(30)
        .build();

      // Sign transaction
      transaction.sign(userKeypair);

      // Submit transaction
      const result = await this.stellarServer.submitTransaction(transaction);

      return {
        id: result.hash,
        xdr: transaction.toXDR()
      };
    } catch (error) {
      this.logger.error('Error creating Stellar transaction', error);
      throw error;
    }
  }

  /**
   * Create refund transaction
   */
  private async createRefundTransaction(payment: Payment, refundAmount: number): Promise<{ id: string }> {
    try {
      // Implement refund transaction creation
      // This would create a transaction from merchant back to user
      const refundId = uuidv4();
      
      // Placeholder implementation
      return {
        id: refundId
      };
    } catch (error) {
      this.logger.error('Error creating refund transaction', error);
      throw error;
    }
  }

  /**
   * Check Stellar transaction status
   */
  private async checkStellarTransactionStatus(transactionId: string): Promise<PaymentStatus> {
    try {
      const transaction = await this.stellarServer.transactions().transaction(transactionId);
      
      if (transaction.successful) {
        return PaymentStatus.COMPLETED;
      } else {
        return PaymentStatus.FAILED;
      }
    } catch (error) {
      this.logger.error('Error checking transaction status', error);
      return PaymentStatus.FAILED;
    }
  }

  /**
   * Update payment status in database
   */
  private async updatePaymentStatusInDB(paymentId: string, status: PaymentStatus): Promise<void> {
    await this.db('payments')
      .where({ id: paymentId })
      .update({
        status,
        updatedAt: new Date()
      });
  }

  /**
   * Get merchant account information
   */
  private async getMerchantAccount(merchantId: string): Promise<{ address: string }> {
    try {
      const merchant = await this.db('merchants')
        .where({ id: merchantId })
        .first();

      if (!merchant) {
        throw new Error('Merchant not found');
      }

      return {
        address: merchant.stellarAddress
      };
    } catch (error) {
      this.logger.error('Error fetching merchant account', error);
      throw error;
    }
  }

  /**
   * Map Stellar status to payment status
   */
  private mapStellarStatusToPaymentStatus(stellarStatus: string): PaymentStatus {
    switch (stellarStatus.toLowerCase()) {
      case 'success':
      case 'completed':
        return PaymentStatus.COMPLETED;
      case 'failed':
      case 'error':
        return PaymentStatus.FAILED;
      case 'pending':
        return PaymentStatus.PENDING;
      default:
        return PaymentStatus.FAILED;
    }
  }

  /**
   * Get start date from period string
   */
  private getStartDateFromPeriod(period: string): Date {
    const now = new Date();
    
    switch (period) {
      case '7d':
        return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      case '30d':
        return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      case '90d':
        return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      case '1y':
        return new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
      default:
        return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }
  }
}
