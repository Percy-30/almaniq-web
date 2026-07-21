const fs = require('fs');
const content = fs.readFileSync('scripts/bot/handlers/commands.js', 'utf8');
const lines = content.split('\n');
const commands = new Set();
lines.forEach(line => {
  const match1 = line.match(/if\s*\(\s*text\s*===\s*'(\/[a-zA-Z0-9_]+)'\s*\)/);
  if (match1) commands.add(match1[1]);
  const match2 = line.match(/if\s*\(\s*text\.startsWith\s*\(\s*'(\/[a-zA-Z0-9_]+)'\s*\)\s*\)/);
  if (match2) commands.add(match2[1]);
});
console.log(Array.from(commands).join('\n'));
