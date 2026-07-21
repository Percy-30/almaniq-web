require('dotenv').config({ path: '.env.local' });
const { runScout } = require('./scripts/bot/services/trend-scout');

async function test() {
  console.log('Testing runScout...');
  const count = await runScout();
  console.log('Done, count:', count);
}
test();
