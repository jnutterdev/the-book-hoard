#!/usr/bin/env bash
#
# Updates The Book Hoard on its server: pull, install, build, migrate, restart.
#
#   On the server:           scripts/update-server.sh
#   From another computer:   scripts/update-server.sh SERVER
#
# SERVER is anything `ssh` accepts, like a name from ~/.ssh/config.
# Add --force to rebuild and restart even when there's nothing new.

# shellcheck disable=SC2329 # The EXIT trap calls clean_up, which ShellCheck can't see.
set -euo pipefail

readonly SERVICE="${BOOK_HOARD_SERVICE:-book-hoard}"
readonly PORT="${BOOK_HOARD_PORT:-3000}"
readonly COPIES_KEPT=5

DATA_DIR="${BOOK_HOARD_DATA_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/the-book-hoard}"
DATABASE="${DATABASE_PATH:-$DATA_DIR/book-hoard.db}"
COPIES_DIR="$DATA_DIR/before-updates"

force=false
app_stopped=false
build_saved=false
library_copy=""

step() { printf '\n==> %s\n' "$*"; }
fail() {
    printf '\nError: %s\n' "$*" >&2
    exit 1
}

usage() {
    sed -n '3,9s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"
}

# Pulling on the server first means the newest version of this script does the rest.
update_over_ssh() {
    local flag=""
    if $force; then flag=" --force"; fi
    step "Connecting to $1"
    # -t lets sudo ask for its password.
    exec ssh -t -- "$1" "cd ~/the-book-hoard && git pull --ff-only && exec scripts/update-server.sh$flag"
}

# Over SSH, Node and pnpm aren't on the PATH. Using the service's own Node also
# keeps better-sqlite3 built for the version that runs it.
find_tools() {
    local node
    node="$(systemctl show --property=ExecStart --value "$SERVICE" | grep -oE '/[^ ;]+/bin/node' | head -n 1 || true)"
    [[ -x "$node" ]] || fail "Couldn't find the Node that the $SERVICE service uses. Is the service set up on this computer?"
    PATH="$(dirname "$node"):${PNPM_HOME:-$HOME/.local/share/pnpm}/bin:${PNPM_HOME:-$HOME/.local/share/pnpm}:$PATH"
    export PATH

    local tool
    for tool in git pnpm curl flock sudo; do
        command -v "$tool" >/dev/null || fail "$tool isn't installed, or isn't on the PATH."
    done
}

check_checkout() {
    local branch
    branch="$(git branch --show-current)"
    [[ "$branch" == main ]] || fail "The server is on '${branch:-no branch}', not main."
    [[ -z "$(git status --porcelain --untracked-files=no)" ]] ||
        fail "There are uncommitted changes here. Run 'git status' on the server to see them."
}

answers() {
    curl --silent --fail --output /dev/null --max-time 5 "http://127.0.0.1:$PORT/library"
}

wait_until_up() {
    local _
    for _ in {1..30}; do
        if answers; then return 0; fi
        sleep 1
    done
    return 1
}

save_build() {
    rm -rf .next-previous
    if [[ -d .next ]]; then
        cp -a .next .next-previous
        build_saved=true
    fi
}

restore_build() {
    if $build_saved; then
        rm -rf .next
        mv .next-previous .next
        build_saved=false
    fi
}

# Only call this while the app is stopped. Recent changes can still be in the -wal file.
copy_library() {
    [[ -f "$DATABASE" ]] || return 0
    library_copy="$COPIES_DIR/$(date +%Y-%m-%d-%H%M%S)"
    mkdir -p "$library_copy"
    local suffix
    for suffix in "" -wal -shm; do
        if [[ -f "$DATABASE$suffix" ]]; then cp -p "$DATABASE$suffix" "$library_copy/"; fi
    done
}

remove_old_copies() {
    [[ -d "$COPIES_DIR" ]] || return 0
    local old
    find "$COPIES_DIR" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??-??????' | sort -r | tail -n +$((COPIES_KEPT + 1)) |
        while IFS= read -r old; do rm -rf "$old"; done
}

# Runs however the script ends, so a failure never leaves the app stopped or half built.
clean_up() {
    local status=$?
    trap - EXIT
    if [[ $status -ne 0 ]]; then
        if $build_saved; then
            printf '\nPutting the previous build back.\n' >&2
            restore_build || true
        fi
        if $app_stopped; then
            printf 'Starting the app again.\n' >&2
            if [[ -n "$library_copy" ]]; then printf 'The library from before this update is in: %s\n' "$library_copy" >&2; fi
            sudo systemctl start "$SERVICE" || printf "It didn't start. Run: sudo systemctl start %s\n" "$SERVICE" >&2
        fi
    fi
    exit "$status"
}

update_here() {
    cd "$(dirname "${BASH_SOURCE[0]}")/.."
    find_tools

    # The lock file sits in .git so it never shows up as a change.
    exec 9>.git/update-server.lock
    flock --nonblock 9 || fail "Another update is already running."

    check_checkout

    step "Getting the latest changes"
    git pull --ff-only
    local commit deployed=""
    commit="$(git rev-parse HEAD)"
    if [[ -f .git/update-server.deployed ]]; then deployed="$(cat .git/update-server.deployed)"; fi
    if [[ "$commit" == "$deployed" ]] && ! $force && answers; then
        step "Already up to date and running"
        git log -1 --format='%h %s'
        return 0
    fi

    # Asked for now, so the update doesn't stop halfway to wait for a password.
    sudo --validate

    trap clean_up EXIT

    step "Installing packages"
    pnpm install --frozen-lockfile

    step "Building (the app keeps running)"
    save_build
    pnpm build

    # Losing the connection from here on shouldn't leave the app stopped.
    trap '' HUP INT TERM

    step "Stopping the app and copying the library"
    app_stopped=true
    sudo systemctl stop "$SERVICE"
    copy_library

    step "Updating the database"
    pnpm db:migrate

    # The database now matches the new code, so from here the old build stays out of it.
    build_saved=false
    rm -rf .next-previous

    step "Starting the app"
    sudo systemctl start "$SERVICE"
    app_stopped=false
    trap - HUP INT TERM

    if ! wait_until_up; then
        systemctl status "$SERVICE" --no-pager --lines=20 || true
        fail "The app didn't answer within 30 seconds. Full log: sudo journalctl -u $SERVICE -n 60 --no-pager
The library from just before this update is in: ${library_copy:-nowhere, since there was no library yet}"
    fi

    printf '%s\n' "$commit" >.git/update-server.deployed
    remove_old_copies
    step "Done. Now running:"
    git log -1 --format='%h %s'
}

main() {
    local server=""
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --force) force=true ;;
            -h | --help)
                usage
                return 0
                ;;
            -*) fail "Unknown option: $1" ;;
            *)
                [[ -z "$server" ]] || fail "Give one server at a time."
                server="$1"
                ;;
        esac
        shift
    done

    if [[ -n "$server" ]]; then
        update_over_ssh "$server"
    else
        update_here
    fi
}

# Bash reads a script as it runs, and the pull can replace this file. Keeping
# everything in functions, with the exit on this line, means it's fully read first.
main "$@"; exit
