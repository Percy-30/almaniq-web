const axios = require('./node_modules/axios');
require('./node_modules/dotenv').config({ path: './.env.local' });

async function getGroqOutput() {
  const supaUrl = process.env.SUPABASE_URL;
  const supaKey = process.env.SUPABASE_SERVICE_KEY;
  try {
    const res = await axios.get(
      `${supaUrl}/rest/v1/daily_content?date=eq.2026-07-20_el-20-de-julio-de-19_212`,
      { headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` } }
    );
    console.log(JSON.stringify(res.data, null, 2));
  } catch (err) {
    console.error(err.message);
  }
}
getGroqOutput();
