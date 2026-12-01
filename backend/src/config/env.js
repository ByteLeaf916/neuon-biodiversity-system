const path = require('node:path');
const dotenv = require('dotenv');

function boolean(value, fallback, name) {
  if (value === undefined || value === '') return fallback;
  if (!['true', 'false'].includes(value)) throw new Error(`${name} must be true or false`);
  return value === 'true';
}

function integer(value, fallback, name, max = 65535) {
  const result = Number(value || fallback);
  if (!Number.isInteger(result) || result < 1 || result > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}`);
  }
  return result;
}

function validateEncryptionKey(value) {
  if (!value) return;
  const key = Buffer.from(value, 'base64url');
  if (key.length !== 32 || key.toString('base64url') !== value) {
    throw new Error('ENCRYPTION_KEY must be a base64url-encoded 32-byte key');
  }
}

// Pure parsing: importing this module never loads .env or connects to services.
function readEnv(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production');
  }
  const corsOrigins = (env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',').map((origin) => origin.trim());
  for (const origin of corsOrigins) {
    let parsed;
    try { parsed = new URL(origin); } catch { throw new Error('CORS_ORIGIN must contain HTTP(S) origins'); }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) {
      throw new Error('CORS_ORIGIN must contain exact HTTP(S) origins without paths');
    }
  }
  if (nodeEnv === 'production' && corsOrigins.some((origin) => !origin.startsWith('https://'))) {
    throw new Error('Production CORS_ORIGIN values must use HTTPS');
  }
  const trustProxy = env.TRUST_PROXY ? integer(env.TRUST_PROXY, 0, 'TRUST_PROXY', 10) : 0;
  if (nodeEnv === 'production' && trustProxy === 0) {
    throw new Error('Set TRUST_PROXY to the trusted reverse-proxy hop count in production');
  }
  validateEncryptionKey(env.ENCRYPTION_KEY);
  if (nodeEnv === 'production' && Buffer.byteLength(env.JWT_SECRET || '', 'utf8') < 32) {
    throw new Error('Production requires a JWT_SECRET of at least 32 bytes');
  }
  const smtpValues = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'];
  const smtpConfigured = smtpValues.some((name) => env[name]);
  if (smtpConfigured && smtpValues.some((name) => !env[name])) {
    throw new Error('SMTP_HOST, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM must be configured together');
  }
  const passwordResetUrl = env.PASSWORD_RESET_URL || '';
  if (passwordResetUrl) {
    let parsed;
    try { parsed = new URL(passwordResetUrl); } catch { throw new Error('PASSWORD_RESET_URL must be an absolute URL'); }
    if (!['http:', 'https:'].includes(parsed.protocol) || (nodeEnv === 'production' && parsed.protocol !== 'https:')) {
      throw new Error('PASSWORD_RESET_URL must use HTTPS in production');
    }
  }
  if (smtpConfigured && !passwordResetUrl) {
    throw new Error('PASSWORD_RESET_URL is required when SMTP is configured');
  }
  const aiServiceUrl = (env.AI_SERVICE_URL || '').replace(/\/$/, '');
  if (aiServiceUrl) {
    let parsed;
    try {
      parsed = new URL(aiServiceUrl);
    } catch {
      throw new Error('AI_SERVICE_URL must be an absolute URL');
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error('AI_SERVICE_URL must be an HTTP(S) origin without a path');
    }
  }
  const config = {
    nodeEnv,
    host: env.HOST || '127.0.0.1',
    port: integer(env.PORT, 3000, 'PORT'),
    corsOrigins,
    trustProxy,
    encryptionKey: env.ENCRYPTION_KEY || '',
    mail: {
      enabled: smtpConfigured && Boolean(passwordResetUrl),
      host: env.SMTP_HOST || '',
      port: integer(env.SMTP_PORT, 587, 'SMTP_PORT'),
      username: env.SMTP_USER || '',
      password: env.SMTP_PASSWORD || '',
      from: env.SMTP_FROM || '',
      passwordResetUrl,
    },
    rateLimit: {
      apiLimit: integer(env.API_RATE_LIMIT, 100, 'API_RATE_LIMIT'),
    },
    ai: {
      enabled: Boolean(aiServiceUrl),
      serviceUrl: aiServiceUrl,
      timeoutMs: integer(env.AI_TIMEOUT_MS, 15000, 'AI_TIMEOUT_MS', 120000),
    },
    auth: {
      jwtSecret: env.JWT_SECRET || '',
      jwtIssuer: env.JWT_ISSUER || 'neuon-biodiversity-api',
      jwtAudience: env.JWT_AUDIENCE || 'neuon-biodiversity-app',
    },
    database: {
      enabled: boolean(env.DB_ENABLED, false, 'DB_ENABLED'),
      host: env.DB_HOST || 'localhost',
      port: integer(env.DB_PORT, 3306, 'DB_PORT'),
      name: env.DB_NAME || 'biodiversity',
      username: env.DB_USER || '',
      password: env.DB_PASSWORD || '',
      ssl: boolean(env.DB_SSL, false, 'DB_SSL'),
    },
    imageStorage: {
      driver: env.IMAGE_STORAGE || 'local',
      s3: {
        endpoint: env.S3_ENDPOINT || '',
        region: env.S3_REGION || 'auto',
        bucket: env.S3_BUCKET || '',
        accessKeyId: env.S3_ACCESS_KEY_ID || '',
        secretAccessKey: env.S3_SECRET_ACCESS_KEY || '',
      },
    },
    mqtt: {
      enabled: boolean(env.MQTT_ENABLED, false, 'MQTT_ENABLED'),
      url: env.MQTT_URL || 'mqtt://localhost:1883',
      username: env.MQTT_USERNAME || undefined,
      password: env.MQTT_PASSWORD || undefined,
      caFile: env.MQTT_CA_FILE || undefined,
      topic: env.MQTT_TOPIC || 'niah/devices/+/telemetry',
      cameraTopic: env.MQTT_CAMERA_TOPIC || 'niah/devices/+/camera',
      connectTimeout: integer(env.MQTT_CONNECT_TIMEOUT_MS, 5000, 'MQTT_CONNECT_TIMEOUT_MS', 60000),
      reconnectPeriod: integer(env.MQTT_RECONNECT_PERIOD_MS, 1000, 'MQTT_RECONNECT_PERIOD_MS', 60000),
    },
  };
  if (config.nodeEnv === 'production' && !config.database.enabled) {
    throw new Error('DB_ENABLED=true is required in production');
  }
  if (config.database.enabled && !config.encryptionKey) {
    throw new Error('ENCRYPTION_KEY is required when DB_ENABLED=true');
  }
  if (config.mqtt.enabled && !config.database.enabled) {
    throw new Error('MQTT_ENABLED=true requires DB_ENABLED=true for telemetry persistence');
  }
  if (!['local', 's3'].includes(config.imageStorage.driver)) {
    throw new Error('IMAGE_STORAGE must be local or s3');
  }
  if (config.imageStorage.driver === 's3'
    && (!config.imageStorage.s3.bucket || !config.imageStorage.s3.accessKeyId
      || !config.imageStorage.s3.secretAccessKey)) {
    throw new Error('S3 image storage requires S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY');
  }
  if (config.mqtt.enabled && config.mqtt.url.startsWith('mqtts://') && !config.mqtt.caFile) {
    throw new Error('MQTT_CA_FILE is required when MQTT_URL uses mqtts://');
  }
  return config;
}

function loadEnv() {
  const result = dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
  if (result.error && result.error.code !== 'ENOENT') throw result.error;
  return readEnv();
}

module.exports = { readEnv, loadEnv };
