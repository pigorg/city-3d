@echo off
rem Editor delle mappe: disegna isole, strade, ferrovia, pista ed edifici dall'alto, poi "Costruisci" e "Gioca"
cd /d "%~dp0"
start "" http://localhost:8765
node tools\editor\server.mjs
