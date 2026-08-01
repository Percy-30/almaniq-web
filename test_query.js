const axios = require('axios');
require('dotenv').config({ path: '.env.local' });

async function run() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL + '/rest/v1/daily_content?date=ilike.2026-07-30*';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    const res = await axios.get(url, { headers: { apikey: key, Authorization: `Bearer ${key}` }});
    console.log(JSON.stringify(res.data.map(d => ({ date: d.date, text: d.ephemeris_text })), null, 2));
  } catch(e) {
    console.log("Error:", e.message);
  }
}
run();
