#!/usr/bin/env bash
set -e

echo "[*] Verificando Node.js..."
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js no está instalado o no está en el PATH."
  echo "Instalá Node.js y volvé a correr este script."
  exit 1
fi

echo "[*] Instalando dependencias npm..."
npm install

echo "[*] Levantando servidor en http://localhost:3000 ..."
echo "   - Abrí esa URL en el navegador."
echo "   - Seguì las instrucciones de la página para pegar cookie / rfapiprofileid / rfauthtoken."
echo

npm start