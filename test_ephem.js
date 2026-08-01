require('dotenv').config({ path: '.env.local' });
const axios = require('axios');

async function test() {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;
  const calendarDate = '2026-07-30';

  let ephemTitle = '';
  let ephemEventText = '';
  const ephemRes = await axios.get(
    `${SUPABASE_URL}/rest/v1/ephemerides?display_date=eq.${calendarDate}&limit=1`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
  );
  if (ephemRes.data && ephemRes.data[0]) {
    const ephem = ephemRes.data[0];
    ephemTitle = `${ephem.historical_year || ''}: ${ephem.event}`.trim();
    ephemEventText = ephem.event;
  }
  
  console.log("ephemEventText:", ephemEventText.substring(0, 20));

  const dailyContentRes = await axios.get(
    `${SUPABASE_URL}/rest/v1/daily_content?date=ilike.${calendarDate}*`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
  );
  const generatedPosts = dailyContentRes.data || [];
  console.log("Generated Posts count:", generatedPosts.length);
  
  if (generatedPosts.length > 0) {
     console.log("First post ephemeris_text:", generatedPosts[0].ephemeris_text?.substring(0, 20));
  }
  
  const ephemGenerated = generatedPosts.some(p => p.ephemeris_text && ephemEventText && p.ephemeris_text.includes(ephemEventText.substring(0, 20)));
  console.log("ephemGenerated Result:", ephemGenerated);
}

test();
