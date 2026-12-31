const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'BasFive Virtual Queue API',
    version: '1.0.0',
    description:
      'REST & WebSocket API for BasFive — Virtual Queue & Smart Slot Booking platform with PostgreSQL ACID transactions, idempotent deposits, BullMQ no-show timers, Redis caching, and shop-grounded RAG Q&A.',
  },
  servers: [{ url: 'http://localhost:5000', description: 'Local Docker API' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/health': {
      get: { summary: 'Health check (Postgres + Redis)', responses: { 200: { description: 'OK' } } },
    },
    '/api/auth/register': {
      post: { summary: 'Register customer or vendor account', responses: { 201: { description: 'Created' } } },
    },
    '/api/auth/login': {
      post: { summary: 'Login & receive 15m Access + 7d Refresh JWT', responses: { 200: { description: 'OK' } } },
    },
    '/api/auth/refresh': {
      post: { summary: 'Rotate refresh token & issue new access token', responses: { 200: { description: 'OK' } } },
    },
    '/api/shops': {
      get: {
        summary: 'Search shops (Redis cached + GIN full-text search + avg ratings)',
        parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }],
        responses: { 200: { description: 'List of shops' } },
      },
    },
    '/api/shops/{id}/queue': {
      get: { summary: 'Active FIFO queue for a shop', responses: { 200: { description: 'OK' } } },
    },
    '/api/shops/{id}/analytics': {
      get: { summary: 'Hourly wait-time analytics view', responses: { 200: { description: 'OK' } } },
    },
    '/api/shops/{id}/reviews': {
      get: { summary: 'Get ratings & reviews for a shop', responses: { 200: { description: 'OK' } } },
      post: {
        summary: 'Submit a 1-5 rating for a shop (CUSTOMER)',
        security: [{ bearerAuth: [] }],
        responses: { 201: { description: 'Review created' } },
      },
    },
    '/api/shops/{id}/ask': {
      post: { summary: 'RAG shop Q&A assistant', responses: { 200: { description: 'Grounded answer' } } },
    },
    '/api/tokens/book': {
      post: {
        summary: 'Book queue token (ACID tx + Idempotency-Key + optional scheduledSlot & items)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: { 201: { description: 'Token booked' }, 200: { description: 'Idempotent replay' } },
      },
    },
    '/api/tokens/{id}/cancel': {
      post: {
        summary: 'Cancel a WAITING token & issue full CANCEL_REFUND (CUSTOMER)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Cancelled & refunded' } },
      },
    },
    '/api/tokens/{id}/call': {
      post: {
        summary: 'Call next token & start 5-min BullMQ no-show timer (VENDOR)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Token called' } },
      },
    },
    '/api/tokens/{id}/checkin': {
      post: {
        summary: 'Check in customer, cancel BullMQ job & refund deposit (VENDOR)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Checked in & refunded' } },
      },
    },
    '/api/tokens/checkin-qr': {
      post: {
        summary: 'Verify signed HMAC-SHA256 QR pass & refund deposit (VENDOR)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'QR verified & refunded' } },
      },
    },
    '/api/tokens/{id}/extend': {
      post: {
        summary: 'Extend grace timer by +3 mins once per token (CUSTOMER)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Timer extended' } },
      },
    },
  },
};

module.exports = { openApiSpec };
