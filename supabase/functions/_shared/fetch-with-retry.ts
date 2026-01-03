/**
 * Utility module for HTTP requests with retry logic and exponential backoff
 * OmniFlow v8.3.1 - Production Ready
 */

export interface FetchWithRetryOptions {
  maxRetries?: number;
  initialDelay?: number;
  maxDelay?: number;
  timeout?: number;
  retryOnStatusCodes?: number[];
}

const DEFAULT_OPTIONS: Required<FetchWithRetryOptions> = {
  maxRetries: 3,
  initialDelay: 1000,
  maxDelay: 10000,
  timeout: 30000,
  retryOnStatusCodes: [408, 429, 500, 502, 503, 504],
};

/**
 * Sleep for a specified number of milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Calculate delay with exponential backoff and jitter
 */
function calculateDelay(attempt: number, initialDelay: number, maxDelay: number): number {
  const exponentialDelay = initialDelay * Math.pow(2, attempt);
  const jitter = Math.random() * 0.3 * exponentialDelay; // 30% jitter
  return Math.min(exponentialDelay + jitter, maxDelay);
}

/**
 * Create an AbortController with timeout
 */
function createTimeoutController(timeout: number): { controller: AbortController; timeoutId: number } {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  return { controller, timeoutId };
}

/**
 * Fetch with automatic retry, exponential backoff, and timeout
 */
export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retryOptions: FetchWithRetryOptions = {}
): Promise<Response> {
  const config = { ...DEFAULT_OPTIONS, ...retryOptions };
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
    const { controller, timeoutId } = createTimeoutController(config.timeout);
    
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      // Check if we should retry based on status code
      if (!response.ok && config.retryOnStatusCodes.includes(response.status)) {
        if (attempt < config.maxRetries) {
          const delay = calculateDelay(attempt, config.initialDelay, config.maxDelay);
          console.log(`⚠️ Request failed with status ${response.status}, retrying in ${delay}ms (attempt ${attempt + 1}/${config.maxRetries})`);
          await sleep(delay);
          continue;
        }
      }

      return response;
    } catch (error: any) {
      clearTimeout(timeoutId);
      lastError = error;

      const isAbortError = error.name === 'AbortError';
      const isNetworkError = error.message?.includes('network') || error.message?.includes('fetch');

      if (isAbortError) {
        console.error(`⏱️ Request timeout after ${config.timeout}ms (attempt ${attempt + 1}/${config.maxRetries + 1})`);
      } else if (isNetworkError) {
        console.error(`🌐 Network error: ${error.message} (attempt ${attempt + 1}/${config.maxRetries + 1})`);
      } else {
        console.error(`❌ Request error: ${error.message} (attempt ${attempt + 1}/${config.maxRetries + 1})`);
      }

      if (attempt < config.maxRetries) {
        const delay = calculateDelay(attempt, config.initialDelay, config.maxDelay);
        console.log(`🔄 Retrying in ${delay}ms...`);
        await sleep(delay);
      }
    }
  }

  throw lastError || new Error('Request failed after all retries');
}

/**
 * Fetch JSON with retry and automatic parsing
 */
export async function fetchJsonWithRetry<T>(
  url: string,
  options: RequestInit = {},
  retryOptions: FetchWithRetryOptions = {}
): Promise<T> {
  const response = await fetchWithRetry(url, options, retryOptions);
  
  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown error');
    throw new Error(`HTTP ${response.status}: ${errorText}`);
  }

  return response.json();
}

/**
 * POST JSON with retry
 */
export async function postJsonWithRetry<T>(
  url: string,
  body: any,
  headers: Record<string, string> = {},
  retryOptions: FetchWithRetryOptions = {}
): Promise<T> {
  return fetchJsonWithRetry<T>(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
    },
    retryOptions
  );
}
