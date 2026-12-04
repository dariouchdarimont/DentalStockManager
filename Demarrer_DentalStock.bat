@echo off
chcp 65001 >nul
title DentalStockManager
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo.
    echo [ERREUR] Node.js n'est pas installe ou n'est pas detecte.
    echo Installez Node.js depuis https://nodejs.org ^(version LTS^),
    echo redémarrez le PC, puis relancez ce fichier.
    echo.
    pause
    exit /b 1
)

echo Version de Node :
node --version

if not exist "node_modules" (
    echo.
    echo Premier lancement : installation des composants, veuillez patienter...
    call npm install
    if errorlevel 1 (
        echo.
        echo [ERREUR] L'installation a echoue. Copiez le message ci-dessus
        echo et envoyez-le pour diagnostic.
        echo.
        pause
        exit /b 1
    )
)

echo.
echo Demarrage de DentalStockManager...
echo Laissez cette fenetre OUVERTE pendant l'utilisation de l'application.
echo Pour arreter : fermez cette fenetre ou appuyez sur Ctrl+C.
echo.
start "" http://localhost:3000
node server.js

echo.
echo [INFO] Le serveur s'est arrete. Si un message d'erreur est affiche
echo ci-dessus, copiez-le et envoyez-le pour diagnostic.
echo.
pause
