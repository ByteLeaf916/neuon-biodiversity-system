const { readEnv } = require('../src/config/env');
const { databaseOptions, createDatabase, startDatabase, stopDatabase } = require('../src/config/database');

test('future service secrets are not required for REST-only development', () => {
  const config = readEnv({});
  expect(config.database.enabled).toBe(false);
  expect(config.mqtt.enabled).toBe(false);
  expect(config.mqtt.topic).toBe('niah/devices/+/telemetry');
});

test.each([
  { PORT: 'not-a-port' }, { DB_ENABLED: 'yes' }, { MQTT_ENABLED: 'yes' },
  { CORS_ORIGIN: '*' }, { CORS_ORIGIN: 'http://localhost:5173/path' },
  { MQTT_CONNECT_TIMEOUT_MS: '-1' },
  { MQTT_RECONNECT_PERIOD_MS: '0' },
  { MQTT_ENABLED: 'true' },
])('invalid environment is rejected: %j', (env) => {
  expect(() => readEnv(env)).toThrow();
});

test('MQTT reconnect period defaults to one second and is configurable', () => {
  expect(readEnv({}).mqtt.reconnectPeriod).toBe(1000);
  expect(readEnv({ MQTT_RECONNECT_PERIOD_MS: '2500' }).mqtt.reconnectPeriod).toBe(2500);
});

test('MQTT TLS requires an explicit trusted CA file', () => {
  const common = {
    MQTT_ENABLED: 'true', DB_ENABLED: 'true', ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64url'),
    MQTT_URL: 'mqtts://broker.example.org:8883',
  };
  expect(() => readEnv(common)).toThrow(/MQTT_CA_FILE/);
  expect(readEnv({ ...common, MQTT_CA_FILE: '/synthetic/ca.crt' }).mqtt.caFile).toBe('/synthetic/ca.crt');
});

test('API rate limit has a secure default and is configurable for local environments', () => {
  expect(readEnv({}).rateLimit.apiLimit).toBe(100);
  expect(readEnv({ API_RATE_LIMIT: '1000' }).rateLimit.apiLimit).toBe(1000);
  expect(() => readEnv({ API_RATE_LIMIT: '0' })).toThrow();
});

test('hosted database TLS and S3-compatible storage are explicit and validated', () => {
  const config = readEnv({
    DB_SSL: 'true', IMAGE_STORAGE: 's3', S3_ENDPOINT: 'https://synthetic.r2.invalid',
    S3_BUCKET: 'synthetic-bucket', S3_ACCESS_KEY_ID: 'synthetic-access',
    S3_SECRET_ACCESS_KEY: 'synthetic-secret',
  });
  expect(config.database.ssl).toBe(true);
  expect(config.imageStorage.s3.bucket).toBe('synthetic-bucket');
  expect(databaseOptions({
    host: 'synthetic.invalid', port: 4000, name: 'test', username: 'test', password: 'test', ssl: true,
  }).dialectOptions.ssl).toEqual({ minVersion: 'TLSv1.2', rejectUnauthorized: true });
  expect(() => readEnv({ IMAGE_STORAGE: 's3' })).toThrow(/S3 image storage/);
  expect(() => readEnv({ IMAGE_STORAGE: 'unsupported' })).toThrow(/IMAGE_STORAGE/);
});

test('production requires a trusted proxy, HTTPS origins, JWT secret, and valid encryption key', () => {
  const key = Buffer.alloc(32, 4).toString('base64url');
  const base = {
    NODE_ENV: 'production',
    CORS_ORIGIN: 'https://app.example.org',
    TRUST_PROXY: '1',
    DB_ENABLED: 'true',
    JWT_SECRET: 'synthetic-production-test-secret-over-32-bytes',
    ENCRYPTION_KEY: key,
  };
  expect(readEnv(base).trustProxy).toBe(1);
  expect(() => readEnv({ ...base, TRUST_PROXY: '' })).toThrow(/TRUST_PROXY/);
  expect(() => readEnv({ ...base, CORS_ORIGIN: 'http://app.example.org' })).toThrow(/HTTPS/);
  expect(() => readEnv({ ...base, ENCRYPTION_KEY: 'invalid' })).toThrow(/ENCRYPTION_KEY/);
  expect(() => readEnv({ ...base, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
});

test('SMTP password reset settings must be complete and use HTTPS in production', () => {
  expect(() => readEnv({ SMTP_HOST: 'mail.example.org' })).toThrow(/configured together/);
  expect(() => readEnv({
    NODE_ENV: 'production',
    CORS_ORIGIN: 'https://app.example.org',
    TRUST_PROXY: '1',
    DB_ENABLED: 'true',
    JWT_SECRET: 'synthetic-production-test-secret-over-32-bytes',
    ENCRYPTION_KEY: Buffer.alloc(32, 4).toString('base64url'),
    SMTP_HOST: 'mail.example.org',
    SMTP_USER: 'test-user',
    SMTP_PASSWORD: 'synthetic-test-secret',
    SMTP_FROM: 'noreply@example.org',
    PASSWORD_RESET_URL: 'http://app.example.org/reset-password',
  })).toThrow(/HTTPS/);
});

test('database construction does not attempt a network connection', async () => {
  // Synthetic test-only values; authenticate is deliberately not called.
  const database = createDatabase({
    host: 'unused.invalid', port: 3306, name: 'unit_test',
    username: 'synthetic_user', password: 'synthetic_test_value',
  });
  expect(database.getDialect()).toBe('mysql');
  await stopDatabase(database);
});

test('explicit database initialization propagates connection failure', async () => {
  const database = { authenticate: jest.fn().mockRejectedValue(new Error('unavailable')) };
  await expect(startDatabase(database)).rejects.toThrow('unavailable');
});
