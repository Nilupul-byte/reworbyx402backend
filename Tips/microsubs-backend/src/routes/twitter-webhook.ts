// src/routes/twitter-webhook.ts
import express from 'express';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import { tweetParser } from '../services/tweet-parser';
import { transactionExecutor } from '../services/transaction-executor';
import { twitterReply } from '../services/twitter-reply';
import { twitterClient } from '../utils/twitter-client';
// Using Search API polling for better rate limits (450 req/15min vs 1 req/15min)
import { twitterSearchPolling as twitterPolling } from '../services/twitter-search-polling';
import { createPublicClient, http } from 'viem';
import { base } from 'viem/chains';

const router = express.Router();
const prisma = new PrismaClient();

// USDC contract address on Base
const USDC_ADDRESS = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

// Create a public client for Base (for balance checks)
const publicClient = createPublicClient({
  chain: base,
  transport: http(),
});

/**
 * GET /api/twitter/webhook
 * Twitter CRC (Challenge Response Check) endpoint
 * Required by Twitter for webhook registration
 */
router.get('/webhook', (req, res) => {
  try {
    const crcToken = req.query.crc_token as string;

    if (!crcToken) {
      return res.status(400).json({ error: 'Missing crc_token parameter' });
    }

    const consumerSecret = process.env.TWITTER_API_SECRET;
    if (!consumerSecret) {
      return res.status(500).json({ error: 'Twitter API Secret not configured' });
    }

    // Create HMAC SHA-256 hash
    const hmac = crypto.createHmac('sha256', consumerSecret);
    hmac.update(crcToken);
    const responseToken = hmac.digest('base64');

    console.log('✅ CRC validation successful');

    res.json({
      response_token: `sha256=${responseToken}`,
    });
  } catch (error) {
    console.error('Error in CRC validation:', error);
    res.status(500).json({ error: 'CRC validation failed' });
  }
});

/**
 * POST /api/twitter/webhook
 * Receive webhook events from Twitter
 */
router.post('/webhook', async (req, res) => {
  try {
    // Immediately respond to Twitter (required within 3 seconds)
    res.status(200).send();

    const event = req.body;

    // Log the event for debugging
    console.log('📨 Received webhook event:', JSON.stringify(event, null, 2));

    // Handle different event types
    if (event.tweet_create_events) {
      // Process tweet mentions
      for (const tweet of event.tweet_create_events) {
        await handleTweetMention(tweet);
      }
    }

    // You can handle other event types here:
    // - direct_message_events
    // - favorite_events
    // - follow_events
    // etc.
  } catch (error) {
    console.error('Error processing webhook:', error);
    // Don't send error response - we already sent 200
  }
});

/**
 * Handle a tweet that mentions the bot
 */
async function handleTweetMention(tweet: any) {
  try {
    const tweetId = tweet.id_str;
    const tweetText = tweet.text;
    const authorId = tweet.user.id_str;
    const authorUsername = tweet.user.screen_name;

    console.log(`\n🐦 Processing tweet from @${authorUsername}:`);
    console.log(`   Tweet ID: ${tweetId}`);
    console.log(`   Text: ${tweetText}`);

    // Ignore retweets
    if (tweet.retweeted_status) {
      console.log('   ⏭️  Skipping retweet');
      return;
    }

    // Ignore tweets from the bot itself (prevent loops)
    const botUsername = process.env.TWITTER_BOT_USERNAME || 'reworby';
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
      await handleBalanceCommand(tweetId, authorId);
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
      const tweetId = tweet.id_str;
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
async function handleBalanceCommand(tweetId: string, authorId: string) {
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
 * POST /api/twitter/test-webhook
 * Test endpoint for manual testing (for development)
 */
router.post('/test-webhook', async (req, res) => {
  try {
    const { tweetText, authorUsername, authorId } = req.body;

    if (!tweetText || !authorUsername || !authorId) {
      return res.status(400).json({
        error: 'Missing required fields: tweetText, authorUsername, authorId',
      });
    }

    // Create a mock tweet object
    const mockTweet = {
      id_str: `test_${Date.now()}`,
      text: tweetText,
      user: {
        id_str: authorId,
        screen_name: authorUsername,
      },
    };

    // Process it
    await handleTweetMention(mockTweet);

    res.json({
      success: true,
      message: 'Test webhook processed',
    });
  } catch (error) {
    console.error('Error in test webhook:', error);
    res.status(500).json({
      error: 'Failed to process test webhook',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/twitter/status
 * Check Twitter bot status (polling and configuration)
 */
router.get('/status', async (req, res) => {
  try {
    const hasApiKey = !!process.env.TWITTER_API_KEY;
    const hasApiSecret = !!process.env.TWITTER_API_SECRET;
    const hasBearerToken = !!process.env.TWITTER_BEARER_TOKEN;
    const hasAccessToken = !!process.env.TWITTER_ACCESS_TOKEN;
    const hasAccessSecret = !!process.env.TWITTER_ACCESS_TOKEN_SECRET;

    const pollingStatus = twitterPolling.getStatus();

    res.json({
      status: 'online',
      mode: 'search-api-polling', // Using Search API (450 req/15min) for 2-min polling
      polling: {
        isRunning: pollingStatus.isRunning,
        pollIntervalSeconds: pollingStatus.pollIntervalSeconds,
        lastTweetId: pollingStatus.lastTweetId || 'none',
        searchQuery: pollingStatus.searchQuery || 'N/A',
      },
      configuration: {
        apiKey: hasApiKey,
        apiSecret: hasApiSecret,
        bearerToken: hasBearerToken,
        accessToken: hasAccessToken,
        accessSecret: hasAccessSecret,
      },
      ready: hasApiKey && hasApiSecret && hasBearerToken && hasAccessToken && hasAccessSecret && pollingStatus.isRunning,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to check status' });
  }
});

/**
 * GET /api/twitter/webhook/status
 * Legacy webhook status endpoint (kept for backward compatibility)
 */
router.get('/webhook/status', async (req, res) => {
  try {
    const hasApiKey = !!process.env.TWITTER_API_KEY;
    const hasApiSecret = !!process.env.TWITTER_API_SECRET;
    const hasBearerToken = !!process.env.TWITTER_BEARER_TOKEN;
    const hasAccessToken = !!process.env.TWITTER_ACCESS_TOKEN;
    const hasAccessSecret = !!process.env.TWITTER_ACCESS_TOKEN_SECRET;

    res.json({
      status: 'online',
      note: 'Using polling mode instead of webhooks (webhooks require Twitter Enterprise API)',
      mode: 'polling',
      configuration: {
        apiKey: hasApiKey,
        apiSecret: hasApiSecret,
        bearerToken: hasBearerToken,
        accessToken: hasAccessToken,
        accessSecret: hasAccessSecret,
      },
      webhookUrl: `${process.env.BACKEND_URL || 'https://micro-back-production.up.railway.app'}/api/twitter/webhook`,
      ready: hasApiKey && hasApiSecret && hasBearerToken && hasAccessToken && hasAccessSecret,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to check status' });
  }
});

export default router;
