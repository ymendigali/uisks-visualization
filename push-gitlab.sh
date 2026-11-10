#!/usr/bin/env bash
# Pushes the current commit to GitLab, where frontend and backend live in separate repos:
#   stivs-front-end/    -> remote "gitlab"         (marlen/uisks-frontend)
#   temp-uisks-backend/ -> remote "gitlab-backend" (marlen/uisks-backend)
# A plain "git push" goes to GitHub (origin) with the whole monorepo instead.
#
# GitLab may have commits made outside this repo (e.g. .gitlab-ci.yml edited in the web UI).
# In that case the subtree is merged on top of GitLab's main: our files win, and files that
# exist only in GitLab are kept (unless we deleted them here), so nothing there is lost and the
# push stays fast-forward.
set -euo pipefail
cd "$(dirname "$0")"

if [ -n "$(git status --porcelain -- stivs-front-end temp-uisks-backend)" ]; then
  echo "Есть незакоммиченные изменения в stivs-front-end/ или temp-uisks-backend/ — сначала закоммитьте их." >&2
  exit 1
fi

push_subtree() {
  local prefix="$1" remote="$2" label="$3"
  echo "== $label: готовлю срез $prefix/"
  local split
  split=$(git subtree split --prefix="$prefix" HEAD 2>/dev/null)

  echo "== $label: получаю текущее состояние GitLab ($remote)"
  git fetch "$remote" main
  local current
  current=$(git rev-parse FETCH_HEAD)

  local target="$split"
  if git merge-base --is-ancestor "$current" "$split"; then
    echo "   GitLab не содержит чужих коммитов — обычный пуш."
  else
    echo "   В GitLab есть коммиты, которых нет здесь — делаю merge-коммит."
    # Start from our tree, then add files that exist only in GitLab (e.g. .gitlab-ci.yml).
    local index_file
    index_file=$(mktemp)
    GIT_INDEX_FILE="$index_file" git read-tree "$split"
    local ours_files deleted_files
    ours_files=$(git ls-tree -r --name-only "$split")
    # Files we removed ourselves must not come back from GitLab's copy.
    deleted_files=$(git log --format= --name-only --diff-filter=D "$split")
    while IFS=$'\t' read -r meta path; do
      if grep -qxF "$path" <<<"$deleted_files" && ! grep -qxF "$path" <<<"$ours_files"; then
        echo "   удаляю из GitLab (удалён здесь): $path"
      elif ! grep -qxF "$path" <<<"$ours_files"; then
        read -r mode _type blob <<<"$meta"
        echo "   сохраняю файл из GitLab: $path"
        GIT_INDEX_FILE="$index_file" git update-index --add --cacheinfo "$mode,$blob,$path"
      fi
    done < <(git ls-tree -r "$current")
    local tree
    tree=$(GIT_INDEX_FILE="$index_file" git write-tree)
    rm -f "$index_file"
    target=$(git commit-tree "$tree" -p "$current" -p "$split" -m "Merge monorepo $prefix ($(git rev-parse --short HEAD)) into GitLab main")
  fi

  echo "== $label: отправляю $target"
  git push "$remote" "$target:refs/heads/main"
}

push_subtree temp-uisks-backend gitlab-backend "Бэкенд  -> uisks-backend"
push_subtree stivs-front-end gitlab "Фронтенд -> uisks-frontend"

echo "Готово: GitLab обновлён."
