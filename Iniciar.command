#!/bin/bash
cd "$(dirname "$0")/server"

if [ ! -d "node_modules" ]; then
  echo "Instalando dependencias por primera vez, esto puede tardar un minuto..."
  npm install
fi

echo "Iniciando el servidor..."
npm start &

sleep 3
open http://localhost:3000

wait
