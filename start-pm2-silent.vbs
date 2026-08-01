Set WshShell = CreateObject("WScript.Shell")
WshShell.Run "cmd.exe /c pm2 start ecosystem.config.js", 0, False
