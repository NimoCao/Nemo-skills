#!/bin/sh

set -eu

default_workspace='/Users/gangzi/Documents/ChatGPT/X 2'
workspace_root="${XUNXUN_WORKSPACE_ROOT:-$default_workspace}"
backend_dir="$workspace_root/Backend"
ios_project="$workspace_root/iOS/XunXun.xcodeproj"
local_scheme="$ios_project/xcshareddata/xcschemes/XunXun Local.xcscheme"
private_staging_scheme="${XUNXUN_STAGING_SCHEME_PATH:-}"
if [ -z "$private_staging_scheme" ]; then
    private_staging_scheme=$(find "$ios_project/xcuserdata" \
        -path '*/xcschemes/XunXun Staging.xcscheme' \
        -type f -print 2>/dev/null | head -n 1)
fi
state_dir='/tmp/xunxun-development'
build_log="$state_dir/xcodebuild.log"
derived_data="$state_dir/DerivedData"
default_screenshot="$state_dir/simulator.png"
local_origin='http://127.0.0.1:8080'
bundle_id='com.xunxun.app.dev'
staging_bundle_id='com.xunxun.app.staging'

usage() {
    printf '%s\n' \
        'Usage: xunxun-dev.sh doctor-local|status|serve-local|verify-local|boot-simulator [device-name]|start-simulator|screenshot-simulator [path]|launch-staging-device [device-name]'
}

fail() {
    printf 'ERROR: %s\n' "$1" >&2
    exit 1
}

require_command() {
    command -v "$1" >/dev/null 2>&1 || fail "Missing required command: $1"
}

require_workspace() {
    [ -x "$backend_dir/run-local.sh" ] || fail "Missing executable: $backend_dir/run-local.sh"
    [ -d "$ios_project" ] || fail "Missing Xcode project: $ios_project"
    [ -f "$local_scheme" ] || fail "Missing shared local scheme: $local_scheme"
}

ensure_state_dir() {
    mkdir -p "$state_dir"
    chmod 700 "$state_dir"
}

scheme_value() {
    key=$1
    xmllint --xpath "string(//EnvironmentVariable[@key='$key']/@value)" "$local_scheme"
}

staging_scheme_value() {
    key=$1
    xmllint --xpath "string(//LaunchAction/EnvironmentVariables/EnvironmentVariable[@key='$key']/@value)" "$private_staging_scheme"
}

launch_staging_device() {
    require_command xmllint
    require_command xcrun
    [ -n "$private_staging_scheme" ] && [ -f "$private_staging_scheme" ] \
        || fail 'Missing private XunXun Staging Scheme'

    token_enabled=$(xmllint --xpath \
        "string(//LaunchAction/EnvironmentVariables/EnvironmentVariable[@key='XUNXUN_STAGING_ACCESS_TOKEN']/@isEnabled)" \
        "$private_staging_scheme")
    [ "$token_enabled" = 'YES' ] \
        || fail 'The private staging access token is not enabled'

    staging_token=$(staging_scheme_value 'XUNXUN_STAGING_ACCESS_TOKEN')
    token_bytes=$(printf '%s' "$staging_token" | LC_ALL=C wc -c | tr -d ' ')
    [ "$token_bytes" -ge 32 ] \
        || fail 'The private staging access token must be at least 32 bytes'

    device_name="${2:-${XUNXUN_DEVICE_NAME:-Nemo的iPhone}}"
    DEVICECTL_CHILD_XUNXUN_STAGING_ACCESS_TOKEN="$staging_token" \
        xcrun devicectl device process launch \
            --device "$device_name" \
            --terminate-existing \
            "$staging_bundle_id"
    printf "Staging App launched on '%s' and provisioned its 48-hour device-only lease. Re-run after expiry, token rotation, or server rejection.\n" "$device_name"
}

live_ok() {
    curl -fsS --max-time 2 "$local_origin/health/live" >/dev/null 2>&1
}

ready_ok() {
    curl -fsS --max-time 2 "$local_origin/health/ready" >/dev/null 2>&1
}

relay_contract_ok() {
    ensure_state_dir
    headers_file=$(mktemp "$state_dir/relay-headers.XXXXXX")
    status=$(curl -sS --max-time 8 \
        -D "$headers_file" \
        -o /dev/null \
        -w '%{http_code}' \
        -X POST "$local_origin/v1/ai/plan" \
        -H 'Content-Type: application/json' \
        --data '{}') || {
            rm -f "$headers_file"
            return 1
        }
    cache_control=$(tr -d '\r' <"$headers_file" \
        | awk 'tolower($1) == "cache-control:" {$1=""; print tolower($0)}' \
        | tail -n 1)
    rm -f "$headers_file"

    [ "$status" = '400' ] || return 1
    printf '%s' "$cache_control" | grep -q 'no-store'
}

route_status() {
    method=$1
    path=$2
    curl -sS --max-time 8 \
        -o /dev/null \
        -w '%{http_code}' \
        -X "$method" "$local_origin$path"
}

legacy_routes_absent() {
    [ "$(route_status GET /v1/hierarchy)" = '404' ] \
        && [ "$(route_status POST /v1/dev/bootstrap)" = '404' ]
}

show_port_owner() {
    if command -v lsof >/dev/null 2>&1; then
        lsof -nP -iTCP:8080 -sTCP:LISTEN || true
    fi
}

listener_pid() {
    command -v lsof >/dev/null 2>&1 || return 0
    lsof -t -iTCP:8080 -sTCP:LISTEN 2>/dev/null | head -n 1
}

ensure_listener_from_workspace() {
    command -v lsof >/dev/null 2>&1 || return 0
    pid=$(listener_pid)
    [ -n "$pid" ] || return 0
    listener_cwd=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null \
        | sed -n 's/^n//p' \
        | head -n 1)
    [ "$listener_cwd" = "$backend_dir" ] \
        || fail "Port 8080 listener PID $pid belongs to '$listener_cwd', not '$backend_dir'"
}

check_local_contract() {
    require_command curl
    require_command xmllint
    require_workspace
    scheme_origin=$(scheme_value 'XUNXUN_API_BASE_URL')
    [ "$scheme_origin" = "$local_origin" ] \
        || fail "XunXun Local points to '$scheme_origin', expected '$local_origin'"
    bootstrap_value=$(scheme_value 'XUNXUN_DEV_BOOTSTRAP_SECRET')
    [ -z "$bootstrap_value" ] \
        || fail 'XunXun Local still contains the removed development bootstrap secret'
}

verify_relay() {
    live_ok || fail 'Local AI relay is not live at http://127.0.0.1:8080'
    ready_ok || fail 'Local AI relay is live but not ready'
    ensure_listener_from_workspace
    relay_contract_ok \
        || fail 'Stateless /v1/ai/plan contract did not return a non-cacheable 400 for an invalid schema'
    legacy_routes_absent \
        || fail 'A legacy account or hierarchy route is still exposed in relay mode'
}

doctor_local() {
    require_command swift
    require_command xcodebuild
    require_command xcrun
    check_local_contract

    printf 'Workspace: %s\n' "$workspace_root"
    printf 'Scheme: XunXun Local (Debug)\n'
    printf 'Local data: Application Support (protected, no backup)\n'
    printf 'Optional AI relay origin: %s\n' "$local_origin"
    if live_ok; then
        printf 'AI relay live: yes\n'
    else
        printf 'AI relay live: no (local CRUD remains available)\n'
        show_port_owner
    fi
    if ready_ok; then
        printf 'AI relay ready: yes\n'
    else
        printf 'AI relay ready: no\n'
    fi
}

serve_local() {
    check_local_contract

    if live_ok || ready_ok; then
        fail 'Port 8080 already has a responding relay. Run verify-local instead of starting a second process.'
    fi
    if command -v lsof >/dev/null 2>&1 \
        && lsof -nP -iTCP:8080 -sTCP:LISTEN >/dev/null 2>&1; then
        show_port_owner >&2
        fail 'Port 8080 is occupied by another process'
    fi

    printf 'Starting the stateless XunXun AI relay in the foreground. Keep this process/session running.\n'
    cd "$backend_dir"
    exec ./run-local.sh
}

verify_local() {
    check_local_contract
    verify_relay
    printf 'Local relay is live, ready, stateless, and exposing only the AI planning contract. No provider request was made.\n'
}

booted_simulator_id() {
    xcrun simctl list devices booted \
        | sed -n 's/.*(\([0-9A-F][0-9A-F-]*\)) (Booted).*/\1/p' \
        | head -n 1
}

boot_simulator() {
    require_command jq
    require_command xcrun
    requested_name="${2:-${XUNXUN_SIMULATOR_NAME:-iPhone 17 Pro}}"

    existing_id=$(booted_simulator_id)
    if [ -n "$existing_id" ]; then
        printf 'Simulator already booted: %s\n' "$existing_id"
        return 0
    fi

    simulator_id=$(xcrun simctl list devices available -j | jq -r --arg name "$requested_name" '
        [.devices | to_entries[] | .key as $runtime | .value[]
         | select(.isAvailable == true and .name == $name)
         | {runtime: $runtime, udid: .udid}]
        | sort_by(.runtime) | last | .udid // empty
    ')
    [ -n "$simulator_id" ] \
        || fail "No available simulator named '$requested_name'"

    xcrun simctl boot "$simulator_id"
    open -a Simulator >/dev/null 2>&1 || true
    xcrun simctl bootstatus "$simulator_id" -b
    printf "Booted simulator '%s': %s\n" "$requested_name" "$simulator_id"
}

start_simulator() {
    require_command xcodebuild
    require_command xcrun
    check_local_contract

    relay_was_live='no'
    if live_ok || ready_ok; then
        verify_relay
        relay_was_live='yes'
    elif command -v lsof >/dev/null 2>&1 \
        && lsof -nP -iTCP:8080 -sTCP:LISTEN >/dev/null 2>&1; then
        show_port_owner >&2
        fail 'Port 8080 is occupied by an unhealthy process'
    fi

    simulator_id=$(booted_simulator_id)
    [ -n "$simulator_id" ] \
        || fail 'No simulator is booted. Run boot-simulator and retry.'

    ensure_state_dir
    if ! xcodebuild \
        -project "$ios_project" \
        -scheme 'XunXun Local' \
        -destination "platform=iOS Simulator,id=$simulator_id" \
        -derivedDataPath "$derived_data" \
        CODE_SIGNING_ALLOWED=NO \
        build >"$build_log" 2>&1; then
        tail -n 120 "$build_log" >&2
        fail 'Xcode build failed; see the build log above'
    fi

    app_path="$derived_data/Build/Products/Debug-iphonesimulator/XunXun.app"
    [ -d "$app_path" ] || fail "Built app not found at $app_path"

    xcrun simctl install "$simulator_id" "$app_path"
    xcrun simctl terminate "$simulator_id" "$bundle_id" >/dev/null 2>&1 || true
    SIMCTL_CHILD_XUNXUN_API_BASE_URL="$local_origin" \
        xcrun simctl launch "$simulator_id" "$bundle_id" >/dev/null

    # Let SwiftUI render its first stable frame before a following screenshot.
    sleep 2

    if [ "$relay_was_live" = 'yes' ]; then
        live_ok || fail 'Local AI relay stopped after App launch'
        ready_ok || fail 'Local AI relay became unready after App launch'
        printf 'Simulator App launched with a verified optional AI relay at %s\n' "$local_origin"
    else
        printf 'Simulator App launched in offline local-first mode. Start serve-local only when testing AI.\n'
    fi
}

screenshot_simulator() {
    require_command xcrun
    simulator_id=$(booted_simulator_id)
    [ -n "$simulator_id" ] || fail 'No simulator is booted'
    screenshot_path="${2:-$default_screenshot}"
    screenshot_parent=$(dirname "$screenshot_path")
    mkdir -p "$screenshot_parent"
    xcrun simctl io "$simulator_id" screenshot "$screenshot_path" >/dev/null
    printf 'Simulator screenshot: %s\n' "$screenshot_path"
}

status() {
    require_command curl
    printf 'Optional local AI relay: %s\n' "$local_origin"
    if live_ok; then printf 'Live: yes\n'; else printf 'Live: no (local CRUD remains available)\n'; fi
    if ready_ok; then printf 'Ready: yes\n'; else printf 'Ready: no\n'; fi
    show_port_owner
    if command -v xcrun >/dev/null 2>&1; then
        simulator_id=$(booted_simulator_id)
        if [ -n "$simulator_id" ]; then
            printf 'Booted simulator: %s\n' "$simulator_id"
        else
            printf 'Booted simulator: none\n'
        fi
    fi
}

command_name="${1:-}"
case "$command_name" in
    doctor-local) doctor_local ;;
    status) status ;;
    serve-local) serve_local ;;
    verify-local) verify_local ;;
    boot-simulator) boot_simulator "$@" ;;
    start-simulator) start_simulator ;;
    screenshot-simulator) screenshot_simulator "$@" ;;
    launch-staging-device) launch_staging_device "$@" ;;
    *) usage; exit 2 ;;
esac
