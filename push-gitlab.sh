#!/usr/bin/env bash
# Pushes the current commit to GitLab, where frontend and backend live in separate repos:
#   stivs-front-end/    -> remote "gitlab"         (marlen/uisks-frontend)
#   temp-uisks-backend/ -> remote "gitlab-backend" (marlen/uisks-backend)
# A plain "git push" goes to GitHub (origin) with the whole monorepo instead.
set -euo pipefail
cd "$(dirname "$0")"

if [ -n "$(git status --porcelain -- stivs-front-end temp-uisks-backend)" ]; then
  echo "Есть незакоммиченные изменения в stivs-front-end/ или temp-uisks-backend/ — сначала закоммитьте их." >&2
  exit 1
fi

echo "Готовлю срезы..."
frontend=$(git subtree split --prefix=stivs-front-end HEAD)
backend=$(git subtree split --prefix=temp-uisks-backend HEAD)

echo "Бэкенд  -> uisks-backend  ($backend)"
git push gitlab-backend "$backend:refs/heads/main"

echo "Фронтенд -> uisks-frontend ($frontend)"
git push gitlab "$frontend:refs/heads/main"

echo "Готово: GitLab обновлён."
