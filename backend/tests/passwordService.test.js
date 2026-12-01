const { hashPassword, verifyPassword } = require('../src/services/passwordService');

describe('password service', () => {
  test('hashes passwords with bcrypt and verifies the original password', async () => {
    const password = 'synthetic-test-password';
    const passwordHash = await hashPassword(password);

    expect(passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(passwordHash).not.toBe(password);
    await expect(verifyPassword(password, passwordHash)).resolves.toBe(true);
  });

  test('does not verify a different password', async () => {
    const passwordHash = await hashPassword('synthetic-test-password');

    await expect(verifyPassword('different-password', passwordHash)).resolves.toBe(false);
  });

  test('rejects invalid inputs when hashing', async () => {
    await expect(hashPassword('')).rejects.toThrow('Password must be a non-empty string');
    await expect(hashPassword(null)).rejects.toThrow('Password must be a non-empty string');
  });

  test('rejects non-string inputs when verifying', async () => {
    await expect(verifyPassword(null, 'hash')).rejects.toThrow('Password and password hash must be strings');
    await expect(verifyPassword('password', null)).rejects.toThrow('Password and password hash must be strings');
  });
});
