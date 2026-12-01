const fs = require('node:fs/promises');
const path = require('node:path');
const { AppError } = require('../utils/appError');

function contentTypeForFilename(filename) {
  const extension = path.extname(filename).toLowerCase();
  if (extension === '.png') return 'image/png';
  if (extension === '.webp') return 'image/webp';
  return 'image/jpeg';
}

function createLocalStorage(directory) {
  return {
    async save(filename, buffer) {
      await fs.mkdir(directory, { recursive: true });
      await fs.writeFile(path.join(directory, filename), buffer, { flag: 'wx', mode: 0o600 });
    },
    async load(filename) {
      try {
        return {
          buffer: await fs.readFile(path.join(directory, filename)),
          contentType: contentTypeForFilename(filename),
        };
      } catch (error) {
        if (error.code === 'ENOENT') throw new AppError(404, 'NOT_FOUND', 'Image not found');
        throw error;
      }
    },
  };
}

function createS3Storage(config) {
  const { S3Client, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
  const client = new S3Client({
    region: config.region || 'auto',
    endpoint: config.endpoint || undefined,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  return {
    async save(filename, buffer, contentType) {
      await client.send(new PutObjectCommand({
        Bucket: config.bucket,
        Key: `uploads/${filename}`,
        Body: buffer,
        ContentType: contentType,
      }));
    },
    async load(filename) {
      try {
        const result = await client.send(new GetObjectCommand({
          Bucket: config.bucket,
          Key: `uploads/${filename}`,
        }));
        const chunks = [];
        for await (const chunk of result.Body) chunks.push(chunk);
        return {
          buffer: Buffer.concat(chunks),
          contentType: result.ContentType || contentTypeForFilename(filename),
        };
      } catch (error) {
        if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
          throw new AppError(404, 'NOT_FOUND', 'Image not found');
        }
        throw error;
      }
    },
  };
}

function createObjectStorage(config = {}, localDirectory = path.resolve(__dirname, '../../.local/uploads')) {
  if (config.driver !== 's3') return createLocalStorage(localDirectory);
  if (!config.s3?.bucket || !config.s3.accessKeyId || !config.s3.secretAccessKey) {
    throw new Error('S3 image storage requires S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY');
  }
  return createS3Storage(config.s3);
}

module.exports = { createObjectStorage, contentTypeForFilename };
