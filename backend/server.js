require('dotenv').config({ quiet: true });
const app = require('./index');

const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`EV Care API listening on ${HOST}:${PORT}`);
});
