// src/services/twitter-reply.ts
import { twitterClient } from '../utils/twitter-client';
import { tweetParser } from './tweet-parser';
import type { TransactionResult } from './transaction-executor';

/**
 * Twitter Reply Service
 * Handles sending replies to tweets with transaction results
 */
export class TwitterReplyService {
  private readonly BASE_SCAN_URL = 'https://basescan.org/tx/';

  /**
   * Reply to a tweet with transaction success message
   */
  async replyWithSuccess(
    tweetId: string,
    txHash: string,
    amount: string,
    token: 'ETH' | 'USDC',
    recipient: string
  ): Promise<void> {
    try {
      const humanAmount = tweetParser.convertFromWei(amount, token);
      const explorerLink = `${this.BASE_SCAN_URL}${txHash}`;

      const replyText = `✅ Successfully sent ${humanAmount} ${token} to @${recipient}!\n\n🔗 View transaction: ${explorerLink}`;

      await twitterClient.replyToTweet(tweetId, replyText);
      console.log(`✅ Replied to tweet ${tweetId} with success message`);
    } catch (error) {
      console.error('Error replying with success:', error);
      throw error;
    }
  }

  /**
   * Reply to a tweet with transaction error message
   */
  async replyWithError(
    tweetId: string,
    error: string,
    errorCode?: string
  ): Promise<void> {
    try {
      let replyText = `❌ Transaction failed: ${error}`;

      // Add helpful hints based on error code
      if (errorCode === 'SENDER_NOT_FOUND' || errorCode === 'SENDER_NO_WALLET') {
        replyText += '\n\n💡 Sign in at tipstesting.netlify.app to create your wallet!';
      } else if (errorCode === 'BOT_DISABLED') {
        replyText += '\n\n💡 Enable the bot in your settings at tipstesting.netlify.app';
      } else if (errorCode === 'INSUFFICIENT_BALANCE') {
        replyText += '\n\n💡 Fund your wallet with ETH or USDC on Base network';
      } else if (errorCode === 'RATE_LIMIT_EXCEEDED') {
        replyText += '\n\n💡 Please wait before sending more transactions';
      } else if (errorCode === 'LIMIT_EXCEEDED') {
        replyText += '\n\n💡 You can adjust your limits in settings at tipstesting.netlify.app';
      }

      await twitterClient.replyToTweet(tweetId, replyText);
      console.log(`✅ Replied to tweet ${tweetId} with error message`);
    } catch (error) {
      console.error('Error replying with error:', error);
      throw error;
    }
  }

  /**
   * Reply with help message
   */
  async replyWithHelp(tweetId: string): Promise<void> {
    try {
      const helpText = tweetParser.getHelpMessage();
      await twitterClient.replyToTweet(tweetId, helpText);
      console.log(`✅ Replied to tweet ${tweetId} with help message`);
    } catch (error) {
      console.error('Error replying with help:', error);
      throw error;
    }
  }

  /**
   * Reply with balance information
   */
  async replyWithBalance(
    tweetId: string,
    ethBalance: string,
    usdcBalance: string,
    walletAddress: string
  ): Promise<void> {
    try {
      const ethFormatted = tweetParser.convertFromWei(ethBalance, 'ETH');
      const usdcFormatted = tweetParser.convertFromWei(usdcBalance, 'USDC');

      const replyText = `💰 Your Balance:\n\n` +
        `ETH: ${ethFormatted} ETH\n` +
        `USDC: ${usdcFormatted} USDC\n\n` +
        `🔗 Wallet: ${this.shortenAddress(walletAddress)}\n` +
        `📊 View on BaseScan: https://basescan.org/address/${walletAddress}`;

      await twitterClient.replyToTweet(tweetId, replyText);
      console.log(`✅ Replied to tweet ${tweetId} with balance`);
    } catch (error) {
      console.error('Error replying with balance:', error);
      throw error;
    }
  }

  /**
   * Reply with processing message (optional - for long transactions)
   */
  async replyWithProcessing(
    tweetId: string,
    amount: string,
    token: 'ETH' | 'USDC',
    recipient: string
  ): Promise<void> {
    try {
      const humanAmount = tweetParser.convertFromWei(amount, token);
      const replyText = `⏳ Processing your transaction: ${humanAmount} ${token} to @${recipient}\n\n` +
        `Please wait a moment...`;

      await twitterClient.replyToTweet(tweetId, replyText);
      console.log(`✅ Replied to tweet ${tweetId} with processing message`);
    } catch (error) {
      console.error('Error replying with processing:', error);
      // Don't throw - processing message is optional
    }
  }

  /**
   * Reply with generic message
   */
  async replyToTweet(tweetId: string, message: string): Promise<void> {
    try {
      await twitterClient.replyToTweet(tweetId, message);
      console.log(`✅ Replied to tweet ${tweetId}`);
    } catch (error) {
      console.error('Error replying to tweet:', error);
      throw error;
    }
  }

  /**
   * Handle transaction result and send appropriate reply
   */
  async handleTransactionResult(
    tweetId: string,
    result: TransactionResult,
    amount: string,
    token: 'ETH' | 'USDC',
    recipient: string
  ): Promise<void> {
    try {
      if (result.success && result.txHash) {
        await this.replyWithSuccess(tweetId, result.txHash, amount, token, recipient);
      } else {
        await this.replyWithError(
          tweetId,
          result.error || 'Unknown error',
          result.errorCode
        );
      }
    } catch (error) {
      console.error('Error handling transaction result:', error);
      // Log but don't throw - we don't want to fail the transaction just because reply failed
    }
  }

  /**
   * Shorten wallet address for display
   */
  private shortenAddress(address: string): string {
    if (address.length <= 10) return address;
    return `${address.substring(0, 6)}...${address.substring(address.length - 4)}`;
  }

  /**
   * Check if we should rate limit replies (to avoid spam)
   */
  async shouldRateLimit(userId: string): Promise<boolean> {
    // In a production app, you'd check reply rate limits here
    // For now, we'll just return false
    return false;
  }
}

// Export singleton instance
export const twitterReply = new TwitterReplyService();
export default TwitterReplyService;
