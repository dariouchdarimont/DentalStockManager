@echo off
title DentalStockManager
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto sansnode

echo Version de Node :
node --version

if exist "node_modules" goto demarrer

echo.
echo Premier lancement : installation des composants, veuillez patienter...
call npm install
if errorlevel 1 goto erreurinstall

:demarrer
echo.
echo Demarrage de DentalStockManager...
echo Laissez cette fenetre OUVERTE pendant l'utilisation.
echo Pour arreter : fermez cette fenetre ou appuyez sur Ctrl+C.
echo.
start "" http://localhost:3000
node server.js

echo.
echo Le serveur s'est arrete. Si un message d'erreur est affiche ci-dessus,
echo copiez-le et envoyez-le pour diagnostic.
echo.
pause
exit /b 0

:sansnode
echo.
echo [ERREUR] Node.js n'est pas installe ou n'est pas detecte.
echo Installez Node.js depuis https://nodejs.org (version LTS),
echo redemarrez le PC, puis relancez ce fichier.
echo.
pause
exit /b 1

:erreurinstall
echo.
echo [ERREUR] L'installation a echoue. Copiez le message ci-dessus
echo et envoyez-le pour diagnostic.
echo.
pause
exit /b 1
