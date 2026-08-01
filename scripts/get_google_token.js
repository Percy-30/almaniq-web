const { google } = require('googleapis');
const readline = require('readline');
require('dotenv').config({ path: require('path').join(__dirname, '../.env.local') });

const SCOPES = [
  'https://www.googleapis.com/auth/drive.file', 
  'https://www.googleapis.com/auth/drive.readonly'
];

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  'http://localhost:3000'
);

const url = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  scope: SCOPES,
  prompt: 'consent'
});

console.log('Autoriza a esta app visitando esta URL:');
console.log(url);
console.log('\n');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.question('El navegador te enviará a una página que dice "No se puede acceder a este sitio web" (localhost:3000).\nFíjate en la URL de esa página, copia SOLO el texto que está después de "code=" y pégalo aquí:\nCódigo: ', async (code) => {
  try {
    const decodedCode = decodeURIComponent(code.trim());
    const { tokens } = await oauth2Client.getToken(decodedCode);
    console.log('\n✅ AQUÍ TIENES TUS TOKENS. ¡Cópialos en tu archivo .env.local!\n');
    console.log('GOOGLE_REFRESH_TOKEN=' + tokens.refresh_token);
  } catch (err) {
    console.error('❌ Error al obtener el token:', err.message);
  }
  rl.close();
});