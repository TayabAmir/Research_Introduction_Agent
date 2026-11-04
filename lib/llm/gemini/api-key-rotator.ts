// lib/llm/gemini/api-key-rotator.ts

interface ApiKeyStatus {
  key: string;
  isActive: boolean;
  lastError?: Date;
  errorCount: number;
  lastSuccessfulCall?: Date;
  rateLimitResetTime?: Date;
}

class ApiKeyRotator {
  private keys: ApiKeyStatus[] = [];
  private currentIndex: number = 0;

  constructor(apiKeys: string[]) {
    this.keys = apiKeys.map(key => ({
      key,
      isActive: true,
      errorCount: 0,
    }));
    console.log(`🔑 Initialized with ${this.keys.length} API keys`);
  }

  /**
   * 🔧 FIXED: Get the CURRENT active API key (respects currentIndex)
   */
  getCurrentKey(): string {
    // Check if current key is active
    const currentKey = this.keys[this.currentIndex];
    
    // If current key's rate limit expired, reactivate it
    if (!currentKey.isActive && currentKey.rateLimitResetTime) {
      if (currentKey.rateLimitResetTime < new Date()) {
        console.log(`🔓 Key ${this.currentIndex + 1} rate limit expired, reactivating`);
        currentKey.isActive = true;
        currentKey.rateLimitResetTime = undefined;
        currentKey.errorCount = 0;
      }
    }
    
    // If current key is active, use it
    if (currentKey.isActive) {
      return currentKey.key;
    }
    
    // Current key inactive, find next active key
    console.warn(`⚠️ Current key ${this.currentIndex + 1} inactive, finding next...`);
    this.rotateToNextKey();
    
    // After rotation, return the new current key
    const newKey = this.keys[this.currentIndex];
    if (!newKey.isActive) {
      // All keys exhausted - force activate current one
      console.warn('⚠️ All keys exhausted, forcing activation');
      newKey.isActive = true;
      newKey.errorCount = 0;
      newKey.rateLimitResetTime = undefined;
    }
    
    return newKey.key;
  }

  /**
   * Mark current key as rate limited and rotate to next
   */
  markAsRateLimited(errorMessage?: string): void {
    const currentKey = this.keys[this.currentIndex];
    
    console.log(`🔴 Key ${this.currentIndex + 1}/${this.keys.length} RATE LIMITED`);
    
    currentKey.isActive = false;
    currentKey.lastError = new Date();
    currentKey.errorCount++;
    
    // Set reset time to 1 hour from now
    currentKey.rateLimitResetTime = new Date(Date.now() + 60 * 60 * 1000);
    
    console.log(`⏰ Key ${this.currentIndex + 1} will reset at ${currentKey.rateLimitResetTime.toLocaleTimeString()}`);
    
    // Move to next key
    this.rotateToNextKey();
    
    const status = this.getStatus();
    console.log(`✅ Rotated to Key ${status.index}/${status.total} (${status.activeCount} active remaining)`);
  }

  /**
   * Mark current key as successful
   */
  markAsSuccessful(): void {
    const currentKey = this.keys[this.currentIndex];
    currentKey.lastSuccessfulCall = new Date();
    currentKey.errorCount = 0;
    // Don't log success every time - too noisy
  }

  /**
   * 🔧 FIXED: Rotate to next available key
   */
  private rotateToNextKey(): void {
    const startIndex = this.currentIndex;
    let attempts = 0;
    const maxAttempts = this.keys.length;
    
    do {
      attempts++;
      this.currentIndex = (this.currentIndex + 1) % this.keys.length;
      
      // Check if this key's rate limit has expired
      const key = this.keys[this.currentIndex];
      if (key.rateLimitResetTime && key.rateLimitResetTime < new Date()) {
        console.log(`🔓 Key ${this.currentIndex + 1} rate limit expired, reactivating`);
        key.isActive = true;
        key.rateLimitResetTime = undefined;
        key.errorCount = 0;
      }
      
      if (key.isActive) {
        console.log(`✅ Found active key at index ${this.currentIndex + 1}`);
        return; // Found an active key
      }
      
      if (attempts >= maxAttempts) {
        console.warn(`⚠️ Cycled through all ${maxAttempts} keys, none active`);
        // Force activate current key as last resort
        key.isActive = true;
        key.errorCount = 0;
        key.rateLimitResetTime = undefined;
        return;
      }
      
    } while (this.currentIndex !== startIndex);
  }

  /**
   * Check if error is a rate limit error
   */
  isRateLimitError(error: any): boolean {
    const errorMessage = error?.message?.toLowerCase() || '';
    const errorString = String(error).toLowerCase();
    const errorStatus = error?.status || error?.statusCode;
    
    const isRateLimit = (
      errorStatus === 429 ||
      errorMessage.includes('quota') ||
      errorMessage.includes('rate limit') ||
      errorMessage.includes('too many requests') ||
      errorMessage.includes('resource exhausted') ||
      errorMessage.includes('429') ||
      errorString.includes('quota') ||
      errorString.includes('rate limit')
    );
    
    if (isRateLimit) {
      console.log('🔍 Detected rate limit error:', errorMessage.substring(0, 100));
    }
    
    return isRateLimit;
  }

  /**
   * Get status of all keys
   */
  getStatus(): { index: number; total: number; activeCount: number; details: string[] } {
    const activeCount = this.keys.filter(k => k.isActive).length;
    const details = this.keys.map((k, i) => {
      const status = k.isActive ? '✅' : '❌';
      const resetTime = k.rateLimitResetTime 
        ? ` (resets ${k.rateLimitResetTime.toLocaleTimeString()})` 
        : '';
      return `${status} Key ${i + 1}${resetTime}`;
    });
    
    return {
      index: this.currentIndex + 1,
      total: this.keys.length,
      activeCount,
      details,
    };
  }

  /**
   * Reset all keys (useful for testing or after waiting period)
   */
  resetAllKeys(): void {
    this.keys.forEach((key, i) => {
      key.isActive = true;
      key.errorCount = 0;
      key.lastError = undefined;
      key.rateLimitResetTime = undefined;
      console.log(`🔄 Reset Key ${i + 1}`);
    });
    this.currentIndex = 0;
    console.log('✅ All API keys reset to active state');
  }

  /**
   * Check and auto-reset expired rate limits
   */
  checkAndResetExpiredKeys(): void {
    const now = new Date();
    let resetCount = 0;
    
    this.keys.forEach((key, index) => {
      if (!key.isActive && key.rateLimitResetTime && key.rateLimitResetTime < now) {
        console.log(`🔓 Auto-resetting Key ${index + 1} (rate limit expired)`);
        key.isActive = true;
        key.rateLimitResetTime = undefined;
        key.errorCount = 0;
        resetCount++;
      }
    });
    
    if (resetCount > 0) {
      console.log(`✅ Auto-reset ${resetCount} key(s)`);
    }
  }

  /**
   * 🆕 Get detailed status report
   */
  getDetailedStatus(): string {
    const lines = [
      '\n════════════════════════════════════════',
      '       API KEY ROTATOR STATUS',
      '════════════════════════════════════════',
    ];
    
    this.keys.forEach((key, i) => {
      const isCurrent = i === this.currentIndex ? '👉' : '  ';
      const status = key.isActive ? '✅ ACTIVE' : '❌ RATE LIMITED';
      const calls = key.lastSuccessfulCall 
        ? `Last: ${key.lastSuccessfulCall.toLocaleTimeString()}` 
        : 'Never used';
      const reset = key.rateLimitResetTime 
        ? `Resets: ${key.rateLimitResetTime.toLocaleTimeString()}` 
        : '';
      
      lines.push(`${isCurrent} Key ${i + 1}: ${status}`);
      lines.push(`   ${calls}`);
      if (reset) lines.push(`   ${reset}`);
    });
    
    const activeCount = this.keys.filter(k => k.isActive).length;
    lines.push('════════════════════════════════════════');
    lines.push(`Active Keys: ${activeCount}/${this.keys.length}`);
    lines.push('════════════════════════════════════════\n');
    
    return lines.join('\n');
  }
}

// Singleton instance
let rotatorInstance: ApiKeyRotator | null = null;

export function getApiKeyRotator(): ApiKeyRotator {
  if (!rotatorInstance) {
    const keys = [
      process.env.GEMINI_API_KEY,
      process.env.GEMINI_API_KEY_2,
      process.env.GEMINI_API_KEY_3,
      process.env.GEMINI_API_KEY_4,
      process.env.GEMINI_API_KEY_5,
    ].filter(Boolean) as string[];

    if (keys.length === 0) {
      throw new Error('❌ No Gemini API keys found in environment variables');
    }

    console.log(`\n🚀 Initializing API Key Rotator with ${keys.length} keys`);
    rotatorInstance = new ApiKeyRotator(keys);
    console.log(rotatorInstance.getDetailedStatus());
  }

  // Auto-check for expired rate limits on each access
  rotatorInstance.checkAndResetExpiredKeys();

  return rotatorInstance;
}

export { ApiKeyRotator };
