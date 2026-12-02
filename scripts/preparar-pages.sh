#!/bin/sh
# Prepara somente os recursos públicos em um diretório novo.
set -eu
destino=${1:?Informe um diretório de saída novo}
mkdir -- "$destino"
cp index.html app.js styles.css config.js sw.js manifest.webmanifest apple-touch-icon.png "$destino/"
cp -R icons vendor "$destino/"
