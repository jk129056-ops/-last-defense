#!/bin/zsh
set -eu
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=20?0:1)'; then
  print "請先從 https://nodejs.org/ 安裝 Node.js 長期支援版，再重新開啟這個檔案。"
  read -r "?按 Enter 關閉。"
  exit 1
fi
if [[ ! -f index.html || ! -f server.cjs || ! -f engine.cjs || ! -f store.cjs || ! -f league.cjs ]]; then
  print "找不到遊戲檔案。請解壓縮整個資料夾，將啟動檔和遊戲檔放在一起。"
  read -r "?按 Enter 關閉。"
  exit 1
fi
exec node server.cjs --open
