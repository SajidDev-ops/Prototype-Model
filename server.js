// Runs DealMind on your computer or on Railway: node server.js
const { app, ready } = require('./app');
const PORT = process.env.PORT || 3000;
ready()
  .then(() => app.listen(PORT, () => console.log(`DealMind running at http://localhost:${PORT}`)))
  .catch(err => { console.error('Cannot connect to MySQL:', err.message, '\nCheck the database settings in .env.'); process.exit(1); });
