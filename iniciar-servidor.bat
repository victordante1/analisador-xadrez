@echo off
rem Abre o Analisador de Partidas num servidor local (precisa do Python instalado).
cd /d "%~dp0"
start "" http://localhost:8000/
python -m http.server 8000
