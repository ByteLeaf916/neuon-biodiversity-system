const readline = require('node:readline/promises');
const { emitKeypressEvents } = require('node:readline');
const { stdin, stdout } = require('node:process');
const { loadEnv } = require('../src/config/env');
const { createDatabase, stopDatabase } = require('../src/config/database');
const { defineModels } = require('../src/models');
const { createInitialAdmin } = require('../src/services/adminBootstrapService');

async function prompt(question) {
  const terminal = readline.createInterface({ input: stdin, output: stdout });
  try {
    return (await terminal.question(question)).trim();
  } finally {
    terminal.close();
  }
}

function promptHidden(question) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    return Promise.reject(new Error('Run this command in an interactive terminal to enter the password securely'));
  }

  return new Promise((resolve, reject) => {
    emitKeypressEvents(stdin);
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();

    let value = '';
    const finish = (error) => {
      stdin.removeListener('keypress', onKeypress);
      stdin.setRawMode(false);
      stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onKeypress = (character, key = {}) => {
      if (key.ctrl && key.name === 'c') {
        finish(new Error('Password entry cancelled'));
      } else if (key.name === 'return') {
        finish();
      } else if (key.name === 'backspace') {
        if (value.length > 0) value = value.slice(0, -1);
      } else if (character && !key.ctrl && !key.meta) {
        value += character;
      }
    };

    stdin.on('keypress', onKeypress);
  });
}

async function main() {
  const email = await prompt('Administrator email: ');
  const displayName = await prompt('Administrator display name: ');
  const password = await promptHidden('Administrator password (input hidden): ');
  const confirmation = await promptHidden('Confirm password (input hidden): ');

  if (password !== confirmation) {
    throw new Error('Passwords do not match');
  }

  const config = loadEnv();
  const database = createDatabase({ ...config.database, encryptionKey: config.encryptionKey });
  try {
    const { User, Role, AuditLog } = defineModels(database, { encryptionKey: config.encryptionKey });
    const user = await createInitialAdmin({
      sequelize: database,
      User,
      Role,
      AuditLog,
      email,
      displayName,
      password,
    });
    stdout.write(`Initial administrator created: ${user.email}\n`);
  } finally {
    await stopDatabase(database);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Could not create initial administrator: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { promptHidden };
