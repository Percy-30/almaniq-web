const pm2 = require('pm2');

pm2.connect(function(err) {
  if (err) {
    console.error(err);
    process.exit(2);
  }
  
  pm2.start('ecosystem.config.js', function(err, apps) {
    if (err) {
      console.error(err);
      return pm2.disconnect();
    }
    
    console.log('Servicios iniciados en PM2');
    pm2.disconnect();   // Disconnects from PM2
  });
});
