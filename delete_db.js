const axios = require('./node_modules/axios');
require('./node_modules/dotenv').config({ path: './.env.local' });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;

async function run() {
  try {
    const slugToDelete = '2026-07-20_iran-ataca-bases-en-_156'; // Eliminamos el duplicado más reciente
    const res = await axios.delete(
      `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${slugToDelete}`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
    );
    console.log('Successfully deleted duplicate slug:', slugToDelete);
  } catch (err) {
    console.error('Error deleting duplicate:', err.message);
  }
}

run();
