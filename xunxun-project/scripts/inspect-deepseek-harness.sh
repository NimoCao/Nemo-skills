#!/bin/sh

set -eu

official_repository='https://github.com/deepseek-ai/deepseek-harness.git'
official_web='https://github.com/deepseek-ai/deepseek-harness'
audited_tag='dsh-v0.1.1-rc.2'
audited_commit='b150a551b8d465e31e418e1b2eaf5e79bbb7d28e'

fail() {
    printf 'ERROR: %s\n' "$1" >&2
    exit 1
}

command -v git >/dev/null 2>&1 || fail 'git is required'

remote_refs=$(git ls-remote "$official_repository" HEAD 'refs/heads/master' 'refs/tags/dsh-v*') \
    || fail 'Official DeepSeek Harness repository is unreachable; current-upstream design review is incomplete'

current_commit=$(printf '%s\n' "$remote_refs" \
    | awk '$2 == "HEAD" { print $1; exit }')
printf '%s' "$current_commit" | grep -Eq '^[0-9a-f]{40}$' \
    || fail 'Official DeepSeek Harness HEAD did not resolve to a 40-character commit'

master_commit=$(printf '%s\n' "$remote_refs" \
    | awk '$2 == "refs/heads/master" { print $1; exit }')
[ "$master_commit" = "$current_commit" ] \
    || fail 'Official DeepSeek Harness HEAD is not the master branch; inspect the repository before continuing'

current_tag=$(printf '%s\n' "$remote_refs" \
    | awk -v commit="$current_commit" '
        $1 == commit && $2 ~ /^refs\/tags\/dsh-v/ {
            ref = $2
            sub(/^refs\/tags\//, "", ref)
            sub(/\^\{\}$/, "", ref)
            print ref
            exit
        }
    ')

printf 'official_repository=%s\n' "$official_web"
printf 'current_branch=master\n'
printf 'current_commit=%s\n' "$current_commit"
if [ -n "$current_tag" ]; then
    printf 'current_tag=%s\n' "$current_tag"
else
    printf 'current_tag=none\n'
fi
printf 'audited_tag=%s\n' "$audited_tag"
printf 'audited_commit=%s\n' "$audited_commit"
printf 'raw_base=https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/%s\n' "$current_commit"
printf '%s\n' 'Next: read docs/architecture.md plus the relevant subsystem document and source at current_commit.'
