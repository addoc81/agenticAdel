@echo off
REM Lance "Mon Patrimoine" : double-cliquez sur ce fichier.
cd /d "%~dp0"
title Mon Patrimoine

set "PY=python"
where py >nul 2>nul && set "PY=py -3"

if not exist ".venv\Scripts\python.exe" (
    echo Premiere installation : preparation de Python, 1 a 3 minutes...
    %PY% -m venv .venv
    if errorlevel 1 goto erreur_python
)

echo Verification des composants...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r requirements.txt
if errorlevel 1 goto erreur_installation

echo.
echo Mon Patrimoine s'ouvre dans votre navigateur.
echo Pour l'arreter : fermez cette fenetre noire.
echo.
".venv\Scripts\python.exe" -m streamlit run app.py
pause
exit /b 0

:erreur_python
echo.
echo ERREUR : Python est introuvable.
echo Installez Python 3.12 depuis https://www.python.org/downloads/
echo en cochant la case "Add python.exe to PATH", puis relancez ce fichier.
pause
exit /b 1

:erreur_installation
echo.
echo ERREUR : l'installation des composants a echoue.
echo Verifiez votre connexion Internet puis relancez ce fichier.
pause
exit /b 1
