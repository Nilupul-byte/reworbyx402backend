// src/services/tweet-parser.ts

export interface ParsedTweetCommand {
  isValid: boolean;
  command?: 'send' | 'balance' | 'help';
  amount?: string;
  token?: 'ETH' | 'USDC';
  tokenAddress?: string;
  recipient?: string; // Twitter username without @
  recipientHandle?: string; // Full @username
  error?: string;
}

/**
 * Supported token addresses on Base mainnet
 */
const TOKEN_ADDRESSES = {
  USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  // ETH is native, no contract address needed
};

/**
 * Tweet Parser Service
 * Parses tweets mentioning @reworby and extracts commands
 */
export class TweetParserService {
  private botUsername: string;

  constructor(botUsername: string = '@reworby') {
    this.botUsername = botUsername;
  }

  /**
   * Parse a tweet and extract command information
   * @param tweetText - Full text of the tweet
   * @returns Parsed command object
   */
  parseTweet(tweetText: string): ParsedTweetCommand {
    // Clean and normalize the tweet text
    const cleanText = tweetText.trim().toLowerCase();

    // Check if tweet mentions the bot
    if (!cleanText.includes(this.botUsername.toLowerCase())) {
      return {
        isValid: false,
        error: 'Tweet does not mention the bot',
      };
    }

    // Check for 'help' command
    if (cleanText.includes('help')) {
      return {
        isValid: true,
        command: 'help',
      };
    }

    // Check for 'balance' command
    if (cleanText.includes('balance')) {
      return {
        isValid: true,
        command: 'balance',
      };
    }

    // Parse 'send' command
    // Format: @reworby send [amount] [token] to @username
    // Examples:
    //   - "@reworby send 0.01 ETH to @alice"
    //   - "@reworby send 5 USDC to @bob"
    //   - "Hey @reworby send 10 usdc to @charlie please!"

    const sendPattern = /send\s+([\d.]+)\s+(eth|usdc)\s+to\s+(@\w+)/i;
    const match = tweetText.match(sendPattern);

    if (!match) {
      return {
        isValid: false,
        error: 'Invalid command format. Use: @reworby send [amount] [token] to @username',
      };
    }

    const [, amountStr, tokenStr, recipientHandle] = match;

    // Validate amount
    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) {
      return {
        isValid: false,
        error: 'Invalid amount. Must be a positive number.',
      };
    }

    // Validate token
    const token = tokenStr.toUpperCase() as 'ETH' | 'USDC';
    if (!['ETH', 'USDC'].includes(token)) {
      return {
        isValid: false,
        error: 'Invalid token. Supported tokens: ETH, USDC',
      };
    }

    // Get token address (null for ETH as it's native)
    const tokenAddress = token === 'USDC' ? TOKEN_ADDRESSES.USDC : undefined;

    // Extract recipient username (remove @)
    const recipient = recipientHandle.substring(1).toLowerCase();

    // Validate recipient
    if (!recipient || recipient.length < 1) {
      return {
        isValid: false,
        error: 'Invalid recipient username',
      };
    }

    // Check if user is trying to send to themselves
    // (This will be checked later with actual Twitter IDs, but we can do a basic check here)
    // Note: We'll need the sender's username from the tweet metadata to do this properly

    return {
      isValid: true,
      command: 'send',
      amount: this.convertToWei(amount, token),
      token,
      tokenAddress,
      recipient,
      recipientHandle,
    };
  }

  /**
   * Convert amount to smallest unit (wei for ETH, smallest unit for USDC)
   * @param amount - Human-readable amount (e.g., 0.01 ETH)
   * @param token - Token type
   * @returns Amount in smallest unit as string
   */
  private convertToWei(amount: number, token: 'ETH' | 'USDC'): string {
    // ETH has 18 decimals, USDC has 6 decimals
    const decimals = token === 'ETH' ? 18 : 6;
    const multiplier = BigInt(10) ** BigInt(decimals);

    // Convert to smallest unit while avoiding floating point precision issues
    // First multiply by 10^decimals, then convert to BigInt
    const amountStr = amount.toFixed(decimals); // Ensure we have the right precision
    const [whole, fraction = ''] = amountStr.split('.');
    const fractionPadded = fraction.padEnd(decimals, '0');
    const amountInSmallestUnit = BigInt(whole + fractionPadded);

    return amountInSmallestUnit.toString();
  }

  /**
   * Convert from smallest unit back to human-readable format
   * @param amountWei - Amount in smallest unit (wei)
   * @param token - Token type
   * @returns Human-readable amount
   */
  convertFromWei(amountWei: string, token: 'ETH' | 'USDC'): string {
    const decimals = token === 'ETH' ? 18 : 6;
    const amount = BigInt(amountWei);
    const divisor = BigInt(10) ** BigInt(decimals);

    const whole = amount / divisor;
    const fraction = amount % divisor;

    // Format fraction with leading zeros
    const fractionStr = fraction.toString().padStart(decimals, '0');

    // Remove trailing zeros from fraction
    const trimmedFraction = fractionStr.replace(/0+$/, '');

    if (trimmedFraction) {
      return `${whole}.${trimmedFraction}`;
    }

    return whole.toString();
  }

  /**
   * Validate transaction limits
   * @param amountWei - Amount in wei
   * @param token - Token type
   * @param dailyLimit - Daily limit in wei
   * @param maxPerTx - Max per transaction in wei
   * @returns Validation result
   */
  validateLimits(
    amountWei: string,
    token: 'ETH' | 'USDC',
    dailyLimit: string,
    maxPerTx: string
  ): { isValid: boolean; error?: string } {
    const amount = BigInt(amountWei);
    const daily = BigInt(dailyLimit);
    const maxTx = BigInt(maxPerTx);

    if (amount > maxTx) {
      return {
        isValid: false,
        error: `Amount exceeds maximum per transaction (${this.convertFromWei(maxPerTx.toString(), token)} ${token})`,
      };
    }

    if (amount > daily) {
      return {
        isValid: false,
        error: `Amount exceeds daily limit (${this.convertFromWei(daily.toString(), token)} ${token})`,
      };
    }

    return { isValid: true };
  }

  /**
   * Generate help message
   * @returns Help text for users
   */
  getHelpMessage(): string {
    return `
🤖 Reworby Commands:

💸 Send crypto:
@reworby send [amount] [token] to @username
Example: @reworby send 0.01 ETH to @alice

💰 Check balance:
@reworby balance

❓ Show help:
@reworby help

Supported tokens: ETH, USDC
Network: Base (Ethereum L2)
    `.trim();
  }
}

// Export singleton instance
export const tweetParser = new TweetParserService('@reworby');
export default TweetParserService;
