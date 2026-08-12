module.exports = {
  apps: [
    {
      name: 'almaniq-telegram-bot',
      script: './scripts/telegram-meta-ai-bot.js',
      cwd: './',
      watch: false,
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'development'
      },
      error_file: './bot_err.log',
      out_file: './bot.log'
    }
  ]
};
