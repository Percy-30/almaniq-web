const { google } = require('./node_modules/googleapis');
require('./node_modules/dotenv').config({ path: './.env.local' });
const { Readable } = require('stream');

async function testDriveUpload() {
  const oauth2 = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET);
  oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  const drive = google.drive({ version: 'v3', auth: oauth2 });

  const parentFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
  const fileName = 'test_upload_file.txt';
  const mimeType = 'text/plain';
  const buffer = Buffer.from('Este es un archivo de prueba', 'utf-8');

  try {
    const existingFiles = await drive.files.list({
      q: `'${parentFolderId}' in parents and name='${fileName}' and trashed=false`,
      fields: 'files(id)',
      spaces: 'drive',
      pageSize: 1,
    });
    
    console.log('Existing:', existingFiles.data);
    const existingFile = existingFiles.data.files?.[0];
    
    const stream = Readable.from(buffer);

    if (existingFile?.id) {
      console.log('Updating...');
      const response = await drive.files.update({
        fileId: existingFile.id,
        media: { mimeType, body: stream },
        fields: 'id, webViewLink',
      });
      console.log('Update success:', response.data);
    } else {
      console.log('Creating...');
      const response = await drive.files.create({
        requestBody: { name: fileName, parents: [parentFolderId] },
        media: { mimeType, body: stream },
        fields: 'id, webViewLink',
      });
      console.log('Create success:', response.data);
    }
  } catch (err) {
    console.error('Drive Error:', err);
  }
}

testDriveUpload();
