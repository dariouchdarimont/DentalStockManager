@echo off
chcp 65001 >nul
title DentalStockManager
cd /d "%~dp0"

if not exist "node_modules" (
    echo Premier lancement : installation des composants, veuillez patienter...
    call npm install
)

echo Demarrage de DentalStockManager...
start "" http://localhost:3000
node server.js
