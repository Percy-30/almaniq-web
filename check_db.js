const axios = require('./node_modules/axios');
require('./node_modules/dotenv').config({ path: './.env.local' });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;

async function check() {
  try {
    const res = await axios.get(
      `${SUPABASE_URL}/rest/v1/daily_content?status=neq.publicado_todo&order=created_at.asc`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
    );
    console.log(`Found ${res.data.length} items in daily_content:`);
    res.data.forEach((item, i) => {
      console.log(`[${i}] date: ${item.date}, created_at: ${item.created_at}, status: ${item.status}`);
    });
  } catch (err) {
    console.error('Error fetching data:', err.message);
  }
}

check();
