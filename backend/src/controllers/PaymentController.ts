import { Request, Response, NextFunction } from 'express';
import { PaymentService } from '../services/PaymentService';
import { ApiResponse } from '../utils/ApiResponse';
import { Logger } from '../utils/Logger';
import { CreatePaymentDto, PaymentStatusDto } from '../types/PaymentTypes';

export class PaymentController {
  private paymentService: PaymentService;
  private logger: Logger;

  constructor() {
    this.paymentService = new PaymentService();
    this.logger = new Logger('PaymentController');
  }

  /**
   * Create a new payment
   * POST /api/payments
   */
  public createPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const paymentData: CreatePaymentDto = req.body;
      const userId = req.user?.id;

      this.logger.info(`Creating payment for user: ${userId}`, { paymentData });

      const result = await this.paymentService.createPayment(paymentData, userId);

      res.status(201).json(
        ApiResponse.success('Payment created successfully', result)
      );
    } catch (error) {
      this.logger.error('Error creating payment', error);
      next(error);
    }
  };

  /**
   * Get payment by ID
   * GET /api/payments/:id
   */
  public getPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user?.id;

      this.logger.info(`Fetching payment: ${id} for user: ${userId}`);

      const payment = await this.paymentService.getPaymentById(id, userId);

      if (!payment) {
        res.status(404).json(
          ApiResponse.error('Payment not found')
        );
        return;
      }

      res.json(
        ApiResponse.success('Payment retrieved successfully', payment)
      );
    } catch (error) {
      this.logger.error('Error fetching payment', error);
      next(error);
    }
  };

  /**
   * Get payments for a user
   * GET /api/payments
   */
  public getUserPayments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { page = 1, limit = 10, status, startDate, endDate } = req.query;

      this.logger.info(`Fetching payments for user: ${userId}`, { page, limit, status, startDate, endDate });

      const filters = {
        status: status as string,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined
      };

      const pagination = {
        page: parseInt(page as string),
        limit: parseInt(limit as string)
      };

      const result = await this.paymentService.getUserPayments(userId, filters, pagination);

      res.json(
        ApiResponse.success('Payments retrieved successfully', result)
      );
    } catch (error) {
      this.logger.error('Error fetching user payments', error);
      next(error);
    }
  };

  /**
   * Update payment status
   * PATCH /api/payments/:id/status
   */
  public updatePaymentStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const statusData: PaymentStatusDto = req.body;
      const userId = req.user?.id;

      this.logger.info(`Updating payment status: ${id} for user: ${userId}`, { statusData });

      const result = await this.paymentService.updatePaymentStatus(id, statusData, userId);

      res.json(
        ApiResponse.success('Payment status updated successfully', result)
      );
    } catch (error) {
      this.logger.error('Error updating payment status', error);
      next(error);
    }
  };

  /**
   * Cancel payment
   * POST /api/payments/:id/cancel
   */
  public cancelPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user?.id;
      const { reason } = req.body;

      this.logger.info(`Cancelling payment: ${id} for user: ${userId}`, { reason });

      const result = await this.paymentService.cancelPayment(id, userId, reason);

      res.json(
        ApiResponse.success('Payment cancelled successfully', result)
      );
    } catch (error) {
      this.logger.error('Error cancelling payment', error);
      next(error);
    }
  };

  /**
   * Get payment statistics
   * GET /api/payments/stats
   */
  public getPaymentStats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { period = '30d' } = req.query;

      this.logger.info(`Fetching payment stats for user: ${userId}`, { period });

      const stats = await this.paymentService.getPaymentStats(userId, period as string);

      res.json(
        ApiResponse.success('Payment stats retrieved successfully', stats)
      );
    } catch (error) {
      this.logger.error('Error fetching payment stats', error);
      next(error);
    }
  };

  /**
   * Process refund
   * POST /api/payments/:id/refund
   */
  public processRefund = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { amount, reason } = req.body;
      const userId = req.user?.id;

      this.logger.info(`Processing refund for payment: ${id} for user: ${userId}`, { amount, reason });

      const result = await this.paymentService.processRefund(id, amount, reason, userId);

      res.json(
        ApiResponse.success('Refund processed successfully', result)
      );
    } catch (error) {
      this.logger.error('Error processing refund', error);
      next(error);
    }
  };

  /**
   * Webhook handler for Stellar payment confirmations
   * POST /api/payments/webhook
   */
  public handleStellarWebhook = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const webhookData = req.body;
      const signature = req.headers['x-stellar-signature'] as string;

      this.logger.info('Received Stellar webhook', { webhookData });

      // Verify webhook signature
      const isValid = await this.paymentService.verifyWebhookSignature(webhookData, signature);
      
      if (!isValid) {
        res.status(401).json(
          ApiResponse.error('Invalid webhook signature')
        );
        return;
      }

      await this.paymentService.processWebhook(webhookData);

      res.json(
        ApiResponse.success('Webhook processed successfully')
      );
    } catch (error) {
      this.logger.error('Error processing webhook', error);
      next(error);
    }
  };
}
