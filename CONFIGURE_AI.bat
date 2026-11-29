@echo off
cd /d "%~dp0"
if not exist .env copy .env.example .env >nul
 echo Set LLM_PROVIDER=openai and OPENAI_API_KEY to your own key, or configure Ollama. Save and close Notepad.
notepad .env
