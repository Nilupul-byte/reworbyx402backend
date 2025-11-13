// src/utils/twitter-client.ts
import { TwitterApi } from 'twitter-api-v2';

/**
 * Twitter API client wrapper for interacting with Twitter API v2
 */
class TwitterClient {
  private client: TwitterApi;
  private readOnlyClient: TwitterApi;
  private userId: string | null = null;
  private initializationPromise: Promise<void> | null = null;

  constructor() {
    // Check if all required environment variables are present
    const apiKey = process.env.TWITTER_API_KEY;
    const apiSecret = process.env.TWITTER_API_SECRET;
    const accessToken = process.env.TWITTER_ACCESS_TOKEN;
    const accessSecret = process.env.TWITTER_ACCESS_TOKEN_SECRET;
    const bearerToken = process.env.TWITTER_BEARER_TOKEN;

    if (!apiKey || !apiSecret || !accessToken || !accessSecret) {
      throw new Error('Missing Twitter API credentials in environment variables');
    }

    // Full access client (can read and write)
    this.client = new TwitterApi({
      appKey: apiKey,
      appSecret: apiSecret,
      accessToken: accessToken,
      accessSecret: accessSecret,
    });

    // Read-only client with bearer token (for fetching tweets)
    if (bearerToken) {
      this.readOnlyClient = new TwitterApi(bearerToken);
    } else {
      this.readOnlyClient = this.client;
    }

    // Initialize user ID asynchronously
    this.initializationPromise = this.initialize();
  }

  /**
   * Initialize the client by fetching the authenticated user's ID
   * This is required because Twitter API v2 doesn't support 'me' as a user ID parameter
   */
  private async initialize(): Promise<void> {
    try {
      const me = await this.client.v2.me();
      this.userId = me.data.id;
      console.log(`[TwitterClient] Initialized with user ID: ${this.userId} (@${me.data.username})`);
    } catch (error: any) {
      console.error('[TwitterClient] Failed to fetch authenticated user:', error);
      throw new Error(`Failed to initialize Twitter client: ${error.message}`);
    }
  }

  /**
   * Ensure the client is initialized before making API calls
   */
  private async ensureInitialized(): Promise<void> {
    if (this.initializationPromise) {
      await this.initializationPromise;
    }
    if (!this.userId) {
      throw new Error('Twitter client not initialized - user ID not available');
    }
  }

  /**
   * Reply to a tweet
   * @param tweetId - ID of the tweet to reply to
   * @param text - Reply text
   * @returns Tweet object
   */
  async replyToTweet(tweetId: string, text: string) {
    try {
      const tweet = await this.client.v2.reply(text, tweetId);
      return tweet.data;
    } catch (error: any) {
      console.error('Error replying to tweet:', error);
      throw new Error(`Failed to reply to tweet: ${error.message}`);
    }
  }

  /**
   * Get a tweet by ID
   * @param tweetId - Tweet ID
   * @returns Tweet object with full details
   */
  async getTweet(tweetId: string) {
    try {
      const tweet = await this.readOnlyClient.v2.singleTweet(tweetId, {
        expansions: ['author_id', 'referenced_tweets.id'],
        'tweet.fields': ['created_at', 'text', 'author_id', 'conversation_id'],
        'user.fields': ['username', 'name', 'profile_image_url'],
      });
      return tweet.data;
    } catch (error: any) {
      console.error('Error fetching tweet:', error);
      throw new Error(`Failed to fetch tweet: ${error.message}`);
    }
  }

  /**
   * Get user information by username
   * @param username - Twitter username (without @)
   * @returns User object
   */
  async getUserByUsername(username: string) {
    try {
      // Remove @ if present
      const cleanUsername = username.startsWith('@') ? username.slice(1) : username;
      const user = await this.readOnlyClient.v2.userByUsername(cleanUsername);
      return user.data;
    } catch (error: any) {
      console.error('Error fetching user:', error);
      throw new Error(`Failed to fetch user @${username}: ${error.message}`);
    }
  }

  /**
   * Get user information by user ID
   * @param userId - Twitter user ID
   * @returns User object
   */
  async getUserById(userId: string) {
    try {
      const user = await this.readOnlyClient.v2.user(userId);
      return user.data;
    } catch (error: any) {
      console.error('Error fetching user by ID:', error);
      throw new Error(`Failed to fetch user ID ${userId}: ${error.message}`);
    }
  }

  /**
   * Send a direct message to a user
   * @param userId - Recipient's Twitter user ID
   * @param text - Message text
   * @returns DM event object
   */
  async sendDirectMessage(userId: string, text: string) {
    try {
      const dm = await this.client.v2.sendDmToParticipant(userId, { text });
      return dm;
    } catch (error: any) {
      console.error('Error sending DM:', error);
      throw new Error(`Failed to send DM: ${error.message}`);
    }
  }

  /**
   * Get mentions timeline (tweets mentioning the authenticated user)
   * @param sinceId - Return results with an ID greater than this
   * @param maxResults - Maximum number of results (default: 10, max: 100)
   * @returns Array of tweets
   */
  async getMentions(sinceId?: string, maxResults: number = 10) {
    try {
      // Ensure client is initialized and we have the user ID
      await this.ensureInitialized();

      if (!this.userId) {
        throw new Error('User ID not available - client may not be initialized');
      }

      const mentions = await this.client.v2.userMentionTimeline(this.userId, {
        max_results: maxResults,
        since_id: sinceId,
        expansions: ['author_id', 'referenced_tweets.id'],
        'tweet.fields': ['created_at', 'text', 'author_id', 'conversation_id'],
        'user.fields': ['username', 'name'],
      });
      return mentions;
    } catch (error: any) {
      console.error('Error fetching mentions:', error);
      throw new Error(`Failed to fetch mentions: ${error.message}`);
    }
  }

  /**
   * Search for tweets mentioning a username
   * Uses Search API which has higher rate limits (450 req/15min on Free tier)
   * @param query - Search query (e.g., "@username")
   * @param sinceId - Return results with an ID greater than this
   * @param maxResults - Maximum number of results (default: 10, max: 100)
   * @returns Search results with tweets
   */
  async searchTweets(query: string, sinceId?: string, maxResults: number = 10) {
    try {
      await this.ensureInitialized();

      const searchResults = await this.readOnlyClient.v2.search(query, {
        max_results: maxResults,
        since_id: sinceId,
        expansions: ['author_id', 'referenced_tweets.id'],
        'tweet.fields': ['created_at', 'text', 'author_id', 'conversation_id'],
        'user.fields': ['username', 'name'],
      });

      return searchResults;
    } catch (error: any) {
      console.error('Error searching tweets:', error);
      throw new Error(`Failed to search tweets: ${error.message}`);
    }
  }

  /**
   * Get the authenticated user's username for search queries
   * @returns Username (e.g., "reworby")
   */
  async getAuthenticatedUsername(): Promise<string> {
    try {
      await this.ensureInitialized();
      const me = await this.client.v2.me();
      return me.data.username;
    } catch (error: any) {
      console.error('Error fetching authenticated username:', error);
      throw new Error(`Failed to fetch username: ${error.message}`);
    }
  }

  /**
   * Validate webhook CRC (Challenge Response Check)
   * Required by Twitter for webhook registration
   * @param crcToken - Challenge token from Twitter
   * @param consumerSecret - Twitter API Secret (for HMAC)
   * @returns Response token
   */
  static validateCRC(crcToken: string, consumerSecret: string): string {
    const crypto = require('crypto');
    const hmac = crypto.createHmac('sha256', consumerSecret);
    hmac.update(crcToken);
    return hmac.digest('base64');
  }
}

// Export singleton instance
export const twitterClient = new TwitterClient();
export default TwitterClient;
