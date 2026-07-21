const { google } = require('./node_modules/googleapis');
require('./node_modules/dotenv').config({ path: './.env.local' });

async function checkDrive() {
  const oauth2 = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET);
  oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  const drive = google.drive({ version: 'v3', auth: oauth2 });

  const stateToday = '2026-07-20_el-20-de-julio-de-19_212';
  try {
    const folderSearch = await drive.files.list({
      q: `'${process.env.GOOGLE_DRIVE_FOLDER_ID}' in parents and name='${stateToday}' and mimeType='application/vnd.google-apps.folder'`,
      fields: 'files(id,name)'
    });
    const dayFolder = folderSearch.data.files[0];
    if (!dayFolder) {
      console.log('Folder not found');
      return;
    }
    
    const filesRes = await drive.files.list({
      q: `'${dayFolder.id}' in parents`,
      fields: 'files(id,name)'
    });
    console.log('Files in folder:', filesRes.data.files);
  } catch(e) {
    console.error(e.message);
  }
}

checkDrive();
