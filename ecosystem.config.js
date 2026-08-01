module.exports = {
  apps: [
    {
      name: 'almaniq-web',
      script: 'node_modules/next/dist/bin/next',
      interpreter: 'node',
      args: 'start -p 3001',
      cwd: './',
      watch: false,
      env: {
        NODE_ENV: 'production'
      }
    },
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
