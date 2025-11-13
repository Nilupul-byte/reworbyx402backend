// src/services/twitter-search-polling.ts
import { PrismaClient } from '@prisma/client';
import { tweetParser } from './tweet-parser';
import { transactionExecutor } from './transaction-executor';
import { twitterReply } from './twitter-reply';
import { twitterClient } from '../utils/twitter-client';
import { createPublicClient, http } from 'viem';
import { base } from 'viem/chains';

const prisma = new PrismaClient();

// USDC contract address on Base
const USDC_ADDRESS = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

// Create a public client for Base (for balance checks)
const publicClient = createPublicClient({
  chain: base,
  transport: http(),
});

/**
 * Twitter Search API Polling Service
 * Uses Twitter Search API for mentions (450 req/15min on Free tier!)
 * Much faster than mentions API (1 req/15min)
 * Can poll every 2 minutes instead of 20 minutes
 */
export class TwitterSearchPollingService {
  private isRunning = false;
  private pollingInterval: NodeJS.Timeout | null = null;
  private lastTweetId: string | null = null;
  private readonly POLL_INTERVAL_MS: number;
  private botUsername: string = '';

  constructor(pollIntervalSeconds: number = 120) { // Default: 2 minutes
    this.POLL_INTERVAL_MS = pollIntervalSeconds * 1000;
  }

  /**
   * Start polling for mentions using Search API
   */
  async start() {
    if (this.isRunning) {
      console.log('⚠️  Twitter search polling already running');
      return;
    }

    // Get bot username for search query
    try {
      this.botUsername = await twitterClient.getAuthenticatedUsername();
      console.log(`🚀 Starting Twitter Search API polling service (checking every ${this.POLL_INTERVAL_MS / 1000}s)`);
      console.log(`   Searching for mentions of @${this.botUsername}`);
    } catch (error) {
      console.error('❌ Failed to get bot username:', error);
      return;
    }

    this.isRunning = true;

    // Do initial poll
    await this.poll();

    // Set up recurring polling
    this.pollingInterval = setInterval(async () => {
      await this.poll();
    }, this.POLL_INTERVAL_MS);
  }

  /**
   * Stop polling
   */
  stop() {
    console.log('🛑 Stopping Twitter search polling service');
    this.isRunning = false;
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  /**
   * Poll for new mentions using Search API
   */
  private async poll() {
    try {
      console.log('\n🔎 Searching for new mentions...');

      // Build search query: @username
      const searchQuery = `@${this.botUsername}`;

      // Search for tweets mentioning the bot
      const searchResults = await twitterClient.searchTweets(
        searchQuery,
        this.lastTweetId || undefined,
        10 // Check last 10 tweets
      );

      // Check if results exist and have data
      const tweetsData = searchResults?.data?.data;
      if (!tweetsData || tweetsData.length === 0) {
        console.log('   No new mentions found');
        return;
      }

      console.log(`   Found ${tweetsData.length} new mention(s)`);

      // Process mentions in chronological order (oldest first)
      const tweets = [...tweetsData].reverse();

      for (const tweet of tweets) {
        await this.handleTweetMention(tweet, searchResults.includes?.users);

        // Update lastTweetId to the most recent tweet
        if (!this.lastTweetId || BigInt(tweet.id) > BigInt(this.lastTweetId)) {
          this.lastTweetId = tweet.id;
        }
      }
    } catch (error: any) {
      console.error('❌ Error searching Twitter:', error.message);

      // If rate limited, wait longer (shouldn't happen with Search API's 450 req/15min)
      if (error.code === 429) {
        console.log('⏱️  Rate limited, waiting 5 minutes...');
        await this.sleep(5 * 60 * 1000);
      }
    }
  }

  /**
   * Handle a tweet that mentions the bot
   * (Same logic as mentions polling - reused)
   */
  private async handleTweetMention(tweet: any, users?: any[]) {
    try {
      const tweetId = tweet.id;
      const tweetText = tweet.text;
      const authorId = tweet.author_id;

      // Get author info
      const author = users?.find((u: any) => u.id === authorId);
      const authorUsername = author?.username || 'unknown';

      console.log(`\n🐦 Processing tweet from @${authorUsername}:`);
      console.log(`   Tweet ID: ${tweetId}`);
      console.log(`   Text: ${tweetText}`);

      // Ignore retweets
      if (tweet.referenced_tweets?.some((ref: any) => ref.type === 'retweeted')) {
        console.log('   ⏭️  Skipping retweet');
        return;
      }

      // Ignore tweets from the bot itself (prevent loops)
      const botUsername = process.env.TWITTER_BOT_USERNAME || this.botUsername;
      if (authorUsername.toLowerCase() === botUsername.toLowerCase()) {
        console.log('   ⏭️  Skipping own tweet');
        return;
      }

      // Check if tweet already processed
      const existingTx = await prisma.botTransaction.findUnique({
        where: { tweetId },
      });

      if (existingTx) {
        console.log('   ⏭️  Tweet already processed');
        return;
      }

      // Parse the tweet
      const parsed = tweetParser.parseTweet(tweetText);

      console.log(`   📝 Parsed command:`, parsed);

      // Handle different commands
      if (!parsed.isValid) {
        console.log(`   ❌ Invalid command: ${parsed.error}`);
        await twitterReply.replyWithError(tweetId, parsed.error || 'Invalid command');
        return;
      }

      // Handle 'help' command
      if (parsed.command === 'help') {
        console.log('   ℹ️  Sending help message');
        await twitterReply.replyWithHelp(tweetId);
        return;
      }

      // Handle 'balance' command
      if (parsed.command === 'balance') {
        console.log('   💰 Checking balance');
        await this.handleBalanceCommand(tweetId, authorId);
        return;
      }

      // Handle 'send' command
      if (parsed.command === 'send') {
        console.log(`   💸 Processing send command: ${parsed.amount} ${parsed.token} to @${parsed.recipient}`);

        // Validate recipient exists
        if (!parsed.recipient) {
          await twitterReply.replyWithError(tweetId, 'Invalid recipient');
          return;
        }

        // Check if user is trying to send to themselves
        if (parsed.recipient.toLowerCase() === authorUsername.toLowerCase()) {
          await twitterReply.replyWithError(tweetId, "You can't send to yourself!");
          return;
        }

        // Execute the transaction
        const result = await transactionExecutor.executeTransaction({
          tweetId,
          tweetUrl: `https://twitter.com/${authorUsername}/status/${tweetId}`,
          fromUsername: authorUsername,
          fromTwitterId: authorId,
          toUsername: parsed.recipient,
          amount: parsed.amount!,
          token: parsed.token!,
          tokenAddress: parsed.tokenAddress,
        });

        console.log(`   📊 Transaction result:`, result);

        // Reply with result
        await twitterReply.handleTransactionResult(
          tweetId,
          result,
          parsed.amount!,
          parsed.token!,
          parsed.recipient
        );
      }
    } catch (error) {
      console.error('Error handling tweet mention:', error);
      // Try to reply with error
      try {
        const tweetId = tweet.id;
        await twitterReply.replyWithError(
          tweetId,
          'An error occurred processing your request. Please try again later.'
        );
      } catch (replyError) {
        console.error('Failed to send error reply:', replyError);
      }
    }
  }

  /**
   * Handle balance command
   */
  private async handleBalanceCommand(tweetId: string, authorId: string) {
    try {
      // Get user from database
      const user = await prisma.user.findUnique({
        where: { twitterId: authorId },
      });

      if (!user || !user.privyWalletAddress) {
        await twitterReply.replyWithError(
          tweetId,
          'You need to sign in first at tipstesting.netlify.app to create your wallet!',
          'SENDER_NO_WALLET'
        );
        return;
      }

      // Get ETH balance
      const ethBalance = await publicClient.getBalance({
        address: user.privyWalletAddress as `0x${string}`,
      });

      // Get USDC balance
      let usdcBalance = BigInt(0);
      try {
        const { readContract } = await import('viem/actions');
        usdcBalance = (await readContract(publicClient, {
          address: USDC_ADDRESS as `0x${string}`,
          abi: [
            {
              constant: true,
              inputs: [{ name: '_owner', type: 'address' }],
              name: 'balanceOf',
              outputs: [{ name: 'balance', type: 'uint256' }],
              type: 'function',
            },
          ],
          functionName: 'balanceOf',
          args: [user.privyWalletAddress as `0x${string}`],
        })) as bigint;
      } catch (error) {
        console.error('Error fetching USDC balance:', error);
      }

      // Reply with balance
      await twitterReply.replyWithBalance(
        tweetId,
        ethBalance.toString(),
        usdcBalance.toString(),
        user.privyWalletAddress
      );
    } catch (error) {
      console.error('Error handling balance command:', error);
      await twitterReply.replyWithError(tweetId, 'Failed to fetch balance. Please try again.');
    }
  }

  /**
   * Sleep helper
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get service status
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      lastTweetId: this.lastTweetId,
      pollIntervalSeconds: this.POLL_INTERVAL_MS / 1000,
      searchQuery: `@${this.botUsername}`,
      mode: 'search-api',
    };
  }
}

// Export singleton instance
// Search API Free tier: 450 requests per 15 minutes
// Polling every 2 minutes = 7.5 requests per 15 minutes
// That's 60x headroom! 🚀
export const twitterSearchPolling = new TwitterSearchPollingService(120); // Poll every 2 minutes
export default TwitterSearchPollingService;
