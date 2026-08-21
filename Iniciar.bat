@echo off
title DIVINA VANIDAD BS - Iniciando...
cd /d "%~dp0server"

if not exist node_modules (
    echo Instalando dependencias por primera vez, esto puede tardar un minuto...
    call npm install
)

echo Iniciando el servidor...
start "Servidor DIVINA VANIDAD BS - no cierres esta ventana" cmd /k "npm start"

timeout /t 3 /nobreak >nul
start "" http://localhost:3000

exit
