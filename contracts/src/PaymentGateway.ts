import {
  Contract,
  Address,
  U64,
  Bool,
  Vec,
  Symbol,
  Option,
  Result,
  Env
} from '@stellar/stellar-sdk';

/**
 * PayFlowX Payment Gateway Smart Contract
 * 
 * This contract handles core payment processing functionality on Stellar:
 * - One-time payments
 * - Multi-asset support
 * - Fee management
 * - Payment routing
 * - Merchant verification
 */
export class PaymentGateway extends Contract {
  /**
   * Initialize the payment gateway with configuration
   * @param admin - Admin address for contract management
   * @param feeRate - Fee rate in basis points (100 = 1%)
   * @param treasury - Treasury address for fee collection
   */
  initialize(admin: Address, feeRate: U64, treasury: Address): void {
    this.storage().set('admin', admin);
    this.storage().set('fee_rate', feeRate);
    this.storage().set('treasury', treasury);
    this.storage().set('is_paused', Bool(false));
    this.storage().set('merchant_count', U64(0));
  }

  /**
   * Register a new merchant
   * @param merchant - Merchant address
   * @param metadata - Merchant metadata (name, description, etc.)
   * @param minAmount - Minimum payment amount
   */
  registerMerchant(
    merchant: Address,
    metadata: Symbol,
    minAmount: U64
  ): Result<void, Symbol> {
    // Check if contract is paused
    if (this.isPaused()) {
      return Result.error(Symbol('contract_paused'));
    }

    // Check if merchant already exists
    if (this.isMerchantRegistered(merchant)) {
      return Result.error(Symbol('merchant_exists'));
    }

    // Register merchant
    const merchantKey = `merchant_${merchant.toString()}`;
    this.storage().set(merchantKey, {
      address: merchant,
      metadata,
      min_amount: minAmount,
      is_active: Bool(true),
      total_volume: U64(0),
      transaction_count: U64(0),
      created_at: this.env().ledger().timestamp()
    });

    // Update merchant count
    const currentCount = this.storage().get('merchant_count') as U64;
    this.storage().set('merchant_count', currentCount + U64(1));

    return Result.ok(undefined);
  }

  /**
   * Process a one-time payment
   * @param from - Payer address
   * @param to - Recipient merchant address
   * @param amount - Payment amount
   * @param asset - Asset type (XLM or custom token)
   * @param metadata - Payment metadata
   */
  processPayment(
    from: Address,
    to: Address,
    amount: U64,
    asset: Symbol,
    metadata: Symbol
  ): Result<U64, Symbol> {
    // Validate inputs
    const validation = this.validatePayment(from, to, amount, asset);
    if (validation.isErr()) {
      return validation;
    }

    // Calculate fees
    const feeAmount = this.calculateFee(amount);
    const netAmount = amount - feeAmount;

    // Get merchant info
    const merchantKey = `merchant_${to.toString()}`;
    const merchant = this.storage().get(merchantKey);
    if (!merchant) {
      return Result.error(Symbol('merchant_not_found'));
    }

    // Check minimum amount
    if (amount < merchant.min_amount) {
      return Result.error(Symbol('amount_below_minimum'));
    }

    // Process payment
    const paymentId = this.generatePaymentId();
    
    // Record transaction
    this.storage().set(`payment_${paymentId}`, {
      id: paymentId,
      from,
      to,
      amount,
      net_amount: netAmount,
      fee: feeAmount,
      asset,
      metadata,
      status: Symbol('completed'),
      created_at: this.env().ledger().timestamp()
    });

    // Update merchant stats
    this.updateMerchantStats(to, amount);

    // Transfer funds (this would be handled by Stellar's native transfer)
    // Note: Actual token transfers would be handled through Stellar's built-in functionality

    return Result.ok(paymentId);
  }

  /**
   * Validate payment parameters
   */
  private validatePayment(
    from: Address,
    to: Address,
    amount: U64,
    asset: Symbol
  ): Result<void, Symbol> {
    // Check if contract is paused
    if (this.isPaused()) {
      return Result.error(Symbol('contract_paused'));
    }

    // Validate amount
    if (amount <= U64(0)) {
      return Result.error(Symbol('invalid_amount'));
    }

    // Check if merchant exists and is active
    if (!this.isMerchantRegistered(to)) {
      return Result.error(Symbol('merchant_not_found'));
    }

    if (!this.isMerchantActive(to)) {
      return Result.error(Symbol('merchant_inactive'));
    }

    // Validate asset (if needed)
    const supportedAssets = this.getSupportedAssets();
    if (!supportedAssets.includes(asset)) {
      return Result.error(Symbol('unsupported_asset'));
    }

    return Result.ok(undefined);
  }

  /**
   * Calculate transaction fees
   */
  private calculateFee(amount: U64): U64 {
    const feeRate = this.storage().get('fee_rate') as U64;
    return (amount * feeRate) / U64(10000); // Convert basis points to decimal
  }

  /**
   * Update merchant statistics
   */
  private updateMerchantStats(merchant: Address, amount: U64): void {
    const merchantKey = `merchant_${merchant.toString()}`;
    const merchant = this.storage().get(merchantKey);
    
    if (merchant) {
      merchant.total_volume += amount;
      merchant.transaction_count += U64(1);
      this.storage().set(merchantKey, merchant);
    }
  }

  /**
   * Generate unique payment ID
   */
  private generatePaymentId(): U64 {
    const timestamp = this.env().ledger().timestamp();
    const random = this.env().prng().gen_range(U64(1000));
    return timestamp + random;
  }

  /**
   * Check if contract is paused
   */
  private isPaused(): Bool {
    return this.storage().get('is_paused') as Bool;
  }

  /**
   * Check if merchant is registered
   */
  private isMerchantRegistered(merchant: Address): Bool {
    const merchantKey = `merchant_${merchant.toString()}`;
    return this.storage().has(merchantKey);
  }

  /**
   * Check if merchant is active
   */
  private isMerchantActive(merchant: Address): Bool {
    const merchantKey = `merchant_${merchant.toString()}`;
    const merchant = this.storage().get(merchantKey);
    return merchant ? merchant.is_active : Bool(false);
  }

  /**
   * Get list of supported assets
   */
  private getSupportedAssets(): Vec<Symbol> {
    return this.storage().get('supported_assets') as Vec<Symbol> || [
      Symbol('XLM'),
      Symbol('USDC'),
      Symbol('EURT')
    ];
  }

  /**
   * Admin functions
   */

  /**
   * Pause/unpause the contract
   */
  setPaused(paused: Bool): Result<void, Symbol> {
    if (!this.isAdmin()) {
      return Result.error(Symbol('unauthorized'));
    }
    
    this.storage().set('is_paused', paused);
    return Result.ok(undefined);
  }

  /**
   * Update fee rate
   */
  updateFeeRate(newFeeRate: U64): Result<void, Symbol> {
    if (!this.isAdmin()) {
      return Result.error(Symbol('unauthorized'));
    }
    
    if (newFeeRate > U64(1000)) { // Max 10%
      return Result.error(Symbol('fee_too_high'));
    }
    
    this.storage().set('fee_rate', newFeeRate);
    return Result.ok(undefined);
  }

  /**
   * Add supported asset
   */
  addSupportedAsset(asset: Symbol): Result<void, Symbol> {
    if (!this.isAdmin()) {
      return Result.error(Symbol('unauthorized'));
    }
    
    const assets = this.getSupportedAssets();
    if (!assets.includes(asset)) {
      assets.push(asset);
      this.storage().set('supported_assets', assets);
    }
    
    return Result.ok(undefined);
  }

  /**
   * Deactivate merchant
   */
  deactivateMerchant(merchant: Address): Result<void, Symbol> {
    if (!this.isAdmin()) {
      return Result.error(Symbol('unauthorized'));
    }
    
    const merchantKey = `merchant_${merchant.toString()}`;
    const merchant = this.storage().get(merchantKey);
    if (merchant) {
      merchant.is_active = Bool(false);
      this.storage().set(merchantKey, merchant);
      return Result.ok(undefined);
    }
    
    return Result.error(Symbol('merchant_not_found'));
  }

  /**
   * Check if caller is admin
   */
  private isAdmin(): Bool {
    const admin = this.storage().get('admin') as Address;
    return admin.equals(this.env().current_contract_address());
  }

  /**
   * View functions
   */

  /**
   * Get merchant information
   */
  getMerchantInfo(merchant: Address): Option<any> {
    const merchantKey = `merchant_${merchant.toString()}`;
    return this.storage().get(merchantKey);
  }

  /**
   * Get payment information
   */
  getPaymentInfo(paymentId: U64): Option<any> {
    return this.storage().get(`payment_${paymentId}`);
  }

  /**
   * Get contract statistics
   */
  getContractStats(): any {
    return {
      merchant_count: this.storage().get('merchant_count') as U64,
      fee_rate: this.storage().get('fee_rate') as U64,
      is_paused: this.storage().get('is_paused') as Bool,
      treasury: this.storage().get('treasury') as Address
    };
  }
}
