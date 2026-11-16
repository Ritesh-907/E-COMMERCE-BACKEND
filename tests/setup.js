'use strict';

/**
 * tests/setup.js — Global Test Environment & In-Memory MongoDB Fixture
 * ======================================================================
 * Starts an in-memory MongoDB server instance for fast, isolated tests.
 * Runs before tests start, clears collections between tests, and shuts down cleanly.
 */

const path = require('path');
if (!process.env.npm_package_json) {
  process.env.npm_package_json = path.resolve(__dirname, '../package.json');
}

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key_at_least_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'test_jwt_refresh_secret_key_at_least_32_chars';
process.env.JWT_EXPIRE = '15m';
process.env.JWT_REFRESH_EXPIRE = '7d';
process.env.PORT = '5001';
process.env.GOOGLE_CLIENT_ID = 'test_google_client_id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test_google_client_secret';
process.env.STRIPE_SECRET_KEY = 'sk_test_mock_stripe_key';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_mock_webhook_secret';

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

let mongoServer;

beforeAll(async () => {
  // Start in-memory MongoDB
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();

  // Disconnect if already connected (e.g. from app module load)
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  await mongoose.connect(uri);
}, 60000);

afterEach(async () => {
  // Clear all collections between individual tests for isolation
  if (mongoose.connection.readyState === 1) {
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
  }
});
