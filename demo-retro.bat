@echo off
rem Demo "retro": la nostra citta vista dall alto in pixel-art, guida arcade, polizia
start "" "%LOCALAPPDATA%\Microsoft\WinGet\Packages\GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe\Godot_v4.7.2-stable_win64.exe" --path "%~dp0godot" res://scenes/retro.tscn
