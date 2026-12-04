@echo off
title DentalStockManager (Python)
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 goto sanspython

echo Version de Python :
python --version

python -c "import flask, openpyxl, qrcode" >nul 2>nul
if errorlevel 1 (
    echo Premier lancement : installation des composants, veuillez patienter...
    python -m pip install -r requirements.txt
    if errorlevel 1 goto erreurinstall
)

echo.
echo Demarrage de DentalStockManager (version Python)...
echo Laissez cette fenetre OUVERTE pendant l'utilisation.
echo Pour arreter : fermez cette fenetre ou appuyez sur Ctrl+C.
echo.
start "" http://localhost:3001
python app.py

echo.
echo Le serveur s'est arrete. Si un message d'erreur est affiche ci-dessus,
echo copiez-le et envoyez-le pour diagnostic.
echo.
pause
exit /b 0

:sanspython
echo.
echo [ERREUR] Python n'est pas installe ou n'est pas detecte.
echo Installez Python depuis https://www.python.org/downloads/ en cochant
echo "Add Python to PATH", redemarrez le PC, puis relancez ce fichier.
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
