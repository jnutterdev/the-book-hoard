#!/usr/bin/env bash
#
# Updates The Book Hoard on its server: pull, install, build, migrate, restart.
# Finds every hoard set up there, and updates them all together.
#
#   On the server:           scripts/update-server.sh
#   From another computer:   scripts/update-server.sh SERVER
#
# SERVER is anything `ssh` accepts, like a name from ~/.ssh/config.
# Add --force to rebuild and restart even when there's nothing new.

# shellcheck disable=SC2329 # The EXIT trap calls clean_up, which ShellCheck can't see.
set -euo pipefail

# Hoards are the systemd services with this name, or this name and a dash: book-hoard, book-hoard-sam.
readonly SERVICE="${BOOK_HOARD_SERVICE:-book-hoard}"
readonly COPIES_KEPT=5

# One entry per hoard, in the same order in each list.
services=()
ports=()
data_dirs=()
databases=()
copies=()

force=false
apps_stopped=false
build_saved=false
# How many libraries a migration has touched, so a failure puts those back.
migrations_started=0

step() { printf '\n==> %s\n' "$*"; }
fail() {
    printf '\nError: %s\n' "$*" >&2
    exit 1
}

usage() {
    sed -n '3,10s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"
}

# Pulling on the server first means the newest version of this script does the rest.
update_over_ssh() {
    local flag=""
    if $force; then flag=" --force"; fi
    step "Connecting to $1"
    # -t lets sudo ask for its password.
    exec ssh -t -- "$1" "cd ~/the-book-hoard && git pull --ff-only && exec scripts/update-server.sh$flag"
}

service_property() { systemctl show --property="$2" --value "$1"; }

service_node() { service_property "$1" ExecStart | grep -oE '/[^ ;]+/bin/node' | head -n 1 || true; }

# The last match, because Doppler has a -p option too, and it comes first.
service_port() {
    local port
    port="$(service_property "$1" ExecStart | grep -oE -- '(-p|--port)[ =][0-9]+' | tail -n 1 | grep -oE '[0-9]+' || true)"
    printf '%s\n' "${port:-3000}"
}

service_setting() { service_property "$1" Environment | tr ' ' '\n' | sed -n "s/^$2=//p" | tail -n 1; }

add_hoard() {
    local service="$1" port data_dir database i
    [[ "$(service_property "$service" WorkingDirectory)" -ef . ]] || fail "$service doesn't run from $PWD."
    # systemd puts quotes around settings that have spaces, which would cut the folder's name short here.
    [[ "$(service_property "$service" Environment)" != *\"* ]] || fail "$service has a setting with a space in it. Use a folder without spaces."

    port="$(service_port "$service")"
    data_dir="$(service_setting "$service" BOOK_HOARD_DATA_DIR)"
    data_dir="${data_dir:-${XDG_DATA_HOME:-$HOME/.local/share}/the-book-hoard}"
    database="$(service_setting "$service" DATABASE_PATH)"
    database="${database:-$data_dir/book-hoard.db}"

    for i in "${!services[@]}"; do
        [[ "$data_dir" != "${data_dirs[i]}" && "$database" != "${databases[i]}" ]] ||
            fail "$service and ${services[i]} use the same library. Give one its own BOOK_HOARD_DATA_DIR."
        [[ "$port" != "${ports[i]}" ]] || fail "$service and ${services[i]} use the same port, $port."
        [[ "$(service_node "$service")" == "$(service_node "${services[i]}")" ]] ||
            fail "$service and ${services[i]} use different versions of Node. Make them match."
    done

    services+=("$service")
    ports+=("$port")
    data_dirs+=("$data_dir")
    databases+=("$database")
    copies+=("")
}

find_hoards() {
    local found name
    found="$(systemctl list-unit-files --type=service --no-legend --plain "$SERVICE.service" "$SERVICE-*.service" | awk '{ print $1 }' || true)"
    # The main one goes first. A dash sorts before a dot, so it wouldn't on its own.
    for name in $(grep -Fx "$SERVICE.service" <<<"$found" || true) $(grep -Fxv "$SERVICE.service" <<<"$found" || true); do
        # Leaves out helpers with a similar name that don't run the app.
        if [[ "$(service_property "$name" ExecStart)" == *"next start"* ]]; then add_hoard "${name%.service}"; fi
    done
    [[ ${#services[@]} -gt 0 ]] || fail "Couldn't find a $SERVICE service that runs the app. Is it set up on this computer?"
}

# Over SSH, Node and pnpm aren't on the PATH. Using the service's own Node also
# keeps better-sqlite3 built for the version that runs it.
find_tools() {
    local node
    node="$(service_node "${services[0]}")"
    [[ -x "$node" ]] || fail "Couldn't find the Node that ${services[0]} uses."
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
    curl --silent --fail --output /dev/null --max-time 5 "http://127.0.0.1:$1/library"
}

all_answer() {
    local port
    for port in "${ports[@]}"; do answers "$port" || return 1; done
}

wait_until_up() {
    local _
    for _ in {1..30}; do
        if answers "$1"; then return 0; fi
        sleep 1
    done
    return 1
}

# Runs a command with one hoard's library, whatever this shell has set.
with_library() {
    local i="$1"
    shift
    BOOK_HOARD_DATA_DIR="${data_dirs[i]}" DATABASE_PATH="${databases[i]}" "$@"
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
    local i="$1" suffix copy
    local database="${databases[i]}"
    [[ -f "$database" ]] || return 0
    copy="${data_dirs[i]}/before-updates/$(date +%Y-%m-%d-%H%M%S)"
    mkdir -p "$copy"
    for suffix in "" -wal -shm; do
        if [[ -f "$database$suffix" ]]; then cp -p "$database$suffix" "$copy/"; fi
    done
    copies[i]="$copy"
}

# Every step returns on failure by itself, because `set -e` is off inside an `if`.
restore_library() {
    local i="$1" suffix copy name
    local database="${databases[i]}"
    copy="${copies[i]}"
    [[ -n "$copy" ]] || return 0
    name="$(basename "$database")"
    cp -p "$copy/$name" "$database.restoring" || return 1
    # A -wal file left from the migration must never be read with the older library.
    rm -f "$database-wal" "$database-shm" || return 1
    mv "$database.restoring" "$database" || return 1
    for suffix in -wal -shm; do
        if [[ -f "$copy/$name$suffix" ]]; then cp -p "$copy/$name$suffix" "$database$suffix" || return 1; fi
    done
}

remove_old_copies() {
    local folder="${data_dirs[$1]}/before-updates" old
    [[ -d "$folder" ]] || return 0
    find "$folder" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??-??????' | sort -r | tail -n +$((COPIES_KEPT + 1)) |
        while IFS= read -r old; do rm -rf "$old"; done
}

# Runs however the script ends, so a failure never leaves a hoard stopped or half updated.
clean_up() {
    local status=$? i
    trap - EXIT
    if [[ $status -ne 0 ]]; then
        local to_start=()
        for i in "${!services[@]}"; do
            if [[ $i -lt $migrations_started && -n "${copies[i]}" ]]; then
                printf '\nPutting the library for %s back.\n' "${services[i]}" >&2
                if ! restore_library "$i"; then
                    printf "That didn't work, so %s is staying stopped. Its library from before this update is in: %s\n" "${services[i]}" "${copies[i]}" >&2
                    continue
                fi
            fi
            to_start+=("${services[i]}")
        done
        if $build_saved; then
            printf '\nPutting the previous build back.\n' >&2
            restore_build || true
        fi
        if $apps_stopped && [[ ${#to_start[@]} -gt 0 ]]; then
            printf 'Starting again: %s\n' "${to_start[*]}" >&2
            sudo systemctl start "${to_start[@]}" || printf "That didn't work. Run: sudo systemctl start %s\n" "${to_start[*]}" >&2
        fi
    fi
    exit "$status"
}

update_here() {
    cd "$(dirname "${BASH_SOURCE[0]}")/.."
    find_hoards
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
    if [[ "$commit" == "$deployed" ]] && ! $force && all_answer; then
        step "Already up to date and running: ${services[*]}"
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
    with_library 0 pnpm build

    # Losing the connection from here on shouldn't leave the app stopped.
    trap '' HUP INT TERM

    local i
    step "Stopping ${services[*]}"
    apps_stopped=true
    sudo systemctl stop "${services[@]}"

    step "Copying each library"
    for i in "${!services[@]}"; do copy_library "$i"; done

    for i in "${!services[@]}"; do
        step "Updating the database for ${services[i]}"
        migrations_started=$((i + 1))
        with_library "$i" pnpm db:migrate
    done

    # Every database now matches the new code, so from here the old build stays out of it.
    migrations_started=0
    build_saved=false
    rm -rf .next-previous

    step "Starting ${services[*]}"
    sudo systemctl start "${services[@]}"
    apps_stopped=false
    trap - HUP INT TERM

    local down=()
    for i in "${!services[@]}"; do
        if wait_until_up "${ports[i]}"; then continue; fi
        down+=("${services[i]}")
        systemctl status "${services[i]}" --no-pager --lines=20 || true
        printf '\n%s has no answer after 30 seconds.\n' "${services[i]}" >&2
        printf 'Full log: sudo journalctl -u %s -n 60 --no-pager\n' "${services[i]}" >&2
        printf 'Its library from just before this update is in: %s\n' "${copies[i]:-nowhere, since there was no library yet}" >&2
    done
    [[ ${#down[@]} -eq 0 ]] || fail "The update is in, but this didn't start: ${down[*]}"

    printf '%s\n' "$commit" >.git/update-server.deployed
    for i in "${!services[@]}"; do remove_old_copies "$i"; done
    step "Done. Running for: ${services[*]}"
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
