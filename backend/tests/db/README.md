# Database tests

These tests start a real MongoDB in memory (mongodb-memory-server) and call the API with supertest.
They need the MongoDB binary, which is downloaded the first time. Run them on your own machine:

    npm install
    npm run test:db
