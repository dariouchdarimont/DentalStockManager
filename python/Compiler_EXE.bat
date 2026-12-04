@echo off
title Compilation de DentalStockManager en EXE
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 goto sanspython

echo Installation des outils de compilation...
python -m pip install -r requirements.txt pyinstaller
if errorlevel 1 goto erreur

echo.
echo Compilation en cours (2 a 5 minutes, veuillez patienter)...
python -m PyInstaller --noconfirm --onefile --name DentalStockManager --add-data "public;public" app.py
if errorlevel 1 goto erreur

echo.
echo [OK] Compilation terminee.
echo L'executable se trouve dans : dist\DentalStockManager.exe
echo Il n'a plus besoin de Python : copiez-le ou vous voulez.
echo La base de donnees sera creee dans le dossier data a cote de l'exe.
echo.
echo Lancement de l'application...
start "" "dist\DentalStockManager.exe"
exit /b 0

:sanspython
echo.
echo [ERREUR] Python n'est pas installe ou n'est pas detecte.
echo Installez Python depuis https://www.python.org/downloads/ en cochant
echo "Add Python to PATH", redemarrez le PC, puis relancez ce fichier.
echo.
pause
exit /b 1

:erreur
echo.
echo [ERREUR] La compilation a echoue. Copiez le message ci-dessus
echo et envoyez-le pour diagnostic.
echo.
pause
exit /b 1
