// Netlify Function: runs the DealMind login/signup API. Netlify serves the pages in /public.
const serverless = require('serverless-http');
const { app } = require('../../app');
exports.handler = serverless(app);
