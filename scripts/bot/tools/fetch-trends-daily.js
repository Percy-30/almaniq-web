const axios = require('axios');
const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.join(__dirname, '../../../.env.local') });

async function run() {
  console.log('Fetching trends...');
  try {
    const res = await axios.post(`${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/api/cron/fetch-trends`, {}, {
      headers: {
        Authorization: `Bearer ${process.env.CRON_SECRET}`
      }
    });
    console.log('Fetch trends result:', res.data);
    
    console.log('Curating trends...');
    const curateRes = await axios.post(`${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/api/cron/curate`, {}, {
      headers: {
        Authorization: `Bearer ${process.env.CRON_SECRET}`
      }
    });
    console.log('Curate result:', curateRes.data);
  } catch (err) {
    console.error('Error fetching trends:', err.response?.data || err.message);
  }
}

run();
