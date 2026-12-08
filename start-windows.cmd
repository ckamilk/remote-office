@echo off
rem Remote Office for Windows. Double click; the icon sits by the clock until you choose "Quit" there.
start "Remote Office" powershell.exe -NoProfile -STA -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File "%~dp0windows\tray.ps1"
