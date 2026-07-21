const axios = require('./node_modules/axios');
require('./node_modules/dotenv').config({ path: './.env.local' });

async function getGroqOutput() {
  const supaUrl = process.env.SUPABASE_URL;
  const supaKey = process.env.SUPABASE_SERVICE_KEY;
  try {
    const res = await axios.get(
      `${supaUrl}/rest/v1/daily_content?date=eq.2026-07-20_iran-ataca-bases-en-_706`,
      { headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` } }
    );
    const data = res.data[0];
    console.log("Drive folder ID:", data.drive_folder_id);
    
    // Check files in drive folder
    const { google } = require('./node_modules/googleapis');
    const oauth2 = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET);
    oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
    const drive = google.drive({ version: 'v3', auth: oauth2 });

    if (data.drive_folder_id) {
        const filesRes = await drive.files.list({
          q: `'${data.drive_folder_id}' in parents`,
          fields: 'files(id,name)'
        });
        console.log('Files in Drive folder:', filesRes.data.files);
    } else {
        console.log('No Drive folder ID found for this post');
    }
  } catch (err) {
    console.error(err.message);
  }
}
getGroqOutput();
