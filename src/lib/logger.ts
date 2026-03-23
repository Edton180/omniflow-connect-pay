/**
 * Safe logging utility
 * In production: logs errors and warnings (sanitized, no sensitive data)
 * In development: logs everything
 */

const isDevelopment = import.meta.env.DEV;

/** Sanitize log arguments to remove sensitive data */
function sanitize(args: any[]): any[] {
  return args.map(arg => {
    if (typeof arg === 'string') {
      // Mask tokens, keys, passwords
      return arg
        .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/g, 'Bearer [REDACTED]')
        .replace(/(token|key|secret|password|auth)["']?\s*[:=]\s*["']?[^"'\s,}]+/gi, '$1=[REDACTED]');
    }
    if (typeof arg === 'object' && arg !== null) {
      const sanitized = { ...arg };
      const sensitiveKeys = ['token', 'secret', 'password', 'api_key', 'apiKey', 'auth_token', 'credentials', 'bot_token'];
      for (const key of Object.keys(sanitized)) {
        if (sensitiveKeys.some(sk => key.toLowerCase().includes(sk))) {
          sanitized[key] = '[REDACTED]';
        }
      }
      return sanitized;
    }
    return arg;
  });
}

export const logger = {
  log: (...args: any[]) => {
    if (isDevelopment) {
      console.log(...args);
    }
  },

  error: (...args: any[]) => {
    // Always log errors (sanitized in production)
    if (isDevelopment) {
      console.error(...args);
    } else {
      console.error(...sanitize(args));
    }
  },

  warn: (...args: any[]) => {
    if (isDevelopment) {
      console.warn(...args);
    } else {
      console.warn(...sanitize(args));
    }
  },

  info: (...args: any[]) => {
    if (isDevelopment) {
      console.info(...args);
    }
  },
};
