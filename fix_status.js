const axios = require('axios');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env.local') });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

async function updateStatus(slug, status) {
  try {
    const res = await axios.patch(
      `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${slug}`,
      { status: status },
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
    );
    console.log(`Updated ${slug} to ${status}`);
  } catch (err) {
    console.error(`Failed to update ${slug}:`, err.response ? err.response.data : err.message);
  }
}

async function run() {
  await updateStatus('2026-07-31_anthropic-dice-que-s_098', 'publicado_todo');
}
run();
