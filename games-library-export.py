#!/usr/bin/env python3
"""Export GOG, Epic and optionally Steam libraries to CSV."""

import argparse
import csv
import getpass
import json
import os
import re
import sys
import webbrowser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

DEFAULT_OUTPUT = Path(__file__).resolve().parent

LIBRARIES = {
    "gog": ("GOG", "gog_library.json"),
    "epic": ("Epic Games", "legendary_library.json"),
}


def find_config():
    home = Path.home()
    native = Path(os.environ.get("XDG_CONFIG_HOME") or home / ".config") / "heroic"
    flatpak = home / ".var/app/com.heroicgameslauncher.hgl/config/heroic"
    roots = (native, flatpak)
    if sys.platform == "win32":
        roots = (Path(os.environ.get("APPDATA") or home / "AppData/Roaming") / "heroic",)
    candidates = [
        directory for directory in roots
        if any((directory / "store_cache" / filename).is_file()
               for _, filename in LIBRARIES.values())
    ]
    if len(candidates) > 1:
        paths = ", ".join(str(path) for path in candidates)
        raise ValueError(f"Found two Heroic profiles: {paths}. Pick one with --config-dir.")
    if not candidates:
        raise ValueError(
            f"No Heroic library caches found in {', '.join(map(str, roots))}. "
            "Refresh your library in Heroic or use --config-dir."
        )
    return candidates[0]


def read_library(config, store):
    label, filename = LIBRARIES[store]
    path = config / "store_cache" / filename
    if not path.is_file():
        raise ValueError(f"Missing {label} cache: {path}. Refresh your library in Heroic.")

    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if isinstance(data, dict):
        data = data.get("games", data.get("library"))
    if not isinstance(data, list):
        raise ValueError(f"Unrecognised library format in {path}")

    rows = {}
    for item in data:
        if not isinstance(item, dict):
            raise ValueError(f"Invalid game entry in {path}")
        title = item.get("title")
        app_id = item.get("app_name")
        if not isinstance(title, str) or not title.strip() or type(app_id) not in (str, int):
            raise ValueError(f"A game in {path} is missing its title or app ID")
        if not str(app_id).strip():
            raise ValueError(f"A game in {path} has an empty app ID")
        rows[str(app_id)] = (title.strip(), label, str(app_id))

    return sorted(rows.values(), key=lambda row: row[0].casefold())


def steam_rows(entries):
    rows = {}
    for title, app_id in entries:
        title = (title or "").strip()
        app_id = str(app_id or "").strip()
        if title:
            rows[app_id or title] = (title, "Steam", app_id)
    return sorted(rows.values(), key=lambda row: row[0].casefold())


def fetch_steam(steam_id):
    if not re.fullmatch(r"[0-9]{17}", steam_id):
        raise ValueError("--steam-id needs the 17-digit SteamID64.")
    key = (os.environ.get("STEAM_WEB_API_KEY") or getpass.getpass("Steam Web API key: ")).strip()
    if not re.fullmatch(r"[a-fA-F0-9]{32}", key):
        raise ValueError("Expected a 32-character Steam Web API key.")
    query = urlencode({
        "key": key, "steamid": steam_id,
        "include_appinfo": 1, "include_played_free_games": 1,
    })
    endpoint = "https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/"
    try:
        with urlopen(endpoint + "?" + query, timeout=30) as response:
            library = json.load(response).get("response", {})
    except HTTPError as error:
        raise ValueError(f"Steam returned HTTP {error.code}. Check your API key.") from None
    except (URLError, TimeoutError):
        raise ValueError("Could not reach the Steam Web API. Try again.") from None

    if library.get("game_count") == 0:
        return []
    games = library.get("games")
    if not isinstance(games, list):
        raise ValueError("Steam returned no library. Check Game Details visibility.")
    return steam_rows((game.get("name") or f"App {game['appid']}", game["appid"])
                      for game in games)


def csv_cell(value):
    # Keep titles that begin with spreadsheet operators as text.
    if value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def write_csv(path, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("Title", "Store", "App ID"))
        writer.writerows(tuple(map(csv_cell, row)) for row in rows)
    print(f"Wrote {len(rows)} entries to {path}")


def export_games(stores, separate, output, steam_id=None, config=None):
    libraries = {}
    if any(store in LIBRARIES for store in stores):
        config = config.expanduser() if config else find_config()
    for store in stores:
        libraries[store] = fetch_steam(steam_id) if store == "steam" else read_library(config, store)

    output = output.expanduser()
    output.mkdir(parents=True, exist_ok=True)
    if separate or len(libraries) == 1:
        for store, rows in libraries.items():
            write_csv(output / f"{store}-games.csv", rows)
    else:
        combined = [row for rows in libraries.values() for row in rows]
        combined.sort(key=lambda row: (row[0].casefold(), row[1]))
        filename = "games-library.csv" if "steam" in libraries else "heroic-games.csv"
        write_csv(output / filename, combined)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    layout = parser.add_mutually_exclusive_group()
    layout.add_argument("--separate", action="store_true", default=True, help="Write one CSV per store (default)")
    layout.add_argument("--combined", action="store_false", dest="separate", help="Write one combined CSV")
    parser.add_argument("--store", choices=("gog", "epic", "steam", "both"), default="both")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--config-dir", type=Path, help="Heroic configuration directory")
    parser.add_argument("--steam-id", help="Fetch games for a 17-digit SteamID64")
    args = parser.parse_args()

    if args.store == "steam" and not args.steam_id:
        parser.error("--store steam requires --steam-id")
    if args.store in ("gog", "epic") and args.steam_id:
        parser.error("Use --store steam or omit --store to include Steam")
    stores = list(LIBRARIES) if args.store == "both" else [args.store]
    if args.steam_id and "steam" not in stores:
        stores.append("steam")
    try:
        export_games(stores, args.separate, args.output_dir, args.steam_id, args.config_dir)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Export failed: {error}\n")


API_KEY_URL = "https://steamcommunity.com/dev/apikey"
EA_HELP_URL = "https://help.ea.com/en/games/"
STORE_CHOICES = (("steam", "Steam"), ("gog", "GOG"), ("epic", "Epic Games"))


def find_steam_id():
    home = Path.home()
    data = Path(os.environ.get("XDG_DATA_HOME") or home / ".local/share")
    roots = (home / ".steam/steam", data / "Steam",
             home / ".var/app/com.valvesoftware.Steam/.local/share/Steam")
    if sys.platform == "win32":
        import winreg

        program_files = os.environ.get("ProgramFiles(x86)") or os.environ.get("ProgramFiles")
        roots = (Path(program_files) / "Steam",) if program_files else ()
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
                steam_path, _ = winreg.QueryValueEx(key, "SteamPath")
            if steam_path:
                roots = (Path(steam_path),)
        except OSError:
            pass

    accounts, recent = set(), set()
    for root in roots:
        try:
            logins = (root / "config/loginusers.vdf").read_text(encoding="utf-8-sig")
        except (OSError, UnicodeError):
            continue
        for steam_id, fields in re.findall(r'"([0-9]{17})"\s*\{([^{}]*)\}', logins):
            accounts.add(steam_id)
            if re.search(r'"MostRecent"\s+"1"', fields, re.IGNORECASE):
                recent.add(steam_id)
    if len(recent) == 1:
        return next(iter(recent))
    if len(accounts) == 1:
        return next(iter(accounts))
    return None


def choose(screen, checked):
    import curses

    selected = 0
    message = ""
    while True:
        options = [f"[{'x' if store in checked else ' '}] {label}"
                   for store, label in STORE_CHOICES]
        options.extend((
            "[ Export selected stores ]",
            "[ Open Steam API key page ]",
            "[ Find my SteamID64 ]",
            "[ Open EA Help games page ]",
            "[ Quit ]",
        ))
        screen.erase()
        height, width = screen.getmaxyx()
        header = ["Games List Exporter", "Arrows to move, Space to check, Enter to activate"]
        header = header[:max(0, min(len(header), height - 3))]
        visible_rows = max(0, height - len(header) - 1)
        first = max(0, selected - visible_rows + 1)
        for index, line in enumerate(header):
            screen.addnstr(index, 0, line, max(0, width - 1))
        for index, label in enumerate(options[first:first + visible_rows], start=first):
            style = curses.A_REVERSE if index == selected else curses.A_NORMAL
            screen.addnstr(len(header) + index - first, 0, label, max(0, width - 1), style)
        if message:
            screen.addnstr(height - 1, 0, message, max(0, width - 1))
        screen.refresh()
        key = screen.getch()
        if key == curses.KEY_UP:
            selected = (selected - 1) % len(options)
        elif key == curses.KEY_DOWN:
            selected = (selected + 1) % len(options)
        elif key in (27, ord("q")):
            return "quit"
        elif key in (ord(" "), 10, 13, curses.KEY_ENTER):
            if selected < len(STORE_CHOICES):
                store = STORE_CHOICES[selected][0]
                checked.symmetric_difference_update({store})
                message = ""
            elif selected == 3:
                if checked:
                    return "export"
                message = "Select at least one store."
            elif selected == 4:
                return "browser"
            elif selected == 5:
                return "steam-id"
            elif selected == 6:
                return "ea-help"
            else:
                return "quit"


def run_tui():
    import curses

    checked = {"gog", "epic"}
    while True:
        action = curses.wrapper(choose, checked)
        if action == "quit":
            return
        if action == "steam-id":
            steam_id = find_steam_id()
            if steam_id:
                print(f"SteamID64: {steam_id}")
            else:
                print("Could not identify one local Steam account. Sign in to the Steam desktop app or enter your SteamID64 manually.")
            input("Press Enter to return to the menu.")
            continue
        if action in ("browser", "ea-help"):
            url = EA_HELP_URL if action == "ea-help" else API_KEY_URL
            if not webbrowser.open(url, new=2):
                print(f"Open this page in your browser: {url}")
                input("Press Enter to return to the menu.")
            continue

        steam_id = None
        if "steam" in checked:
            # Hide this input as well in case someone pastes the key into it.
            detected = find_steam_id()
            prompt = (f"SteamID64 [{detected}] (Enter to use, or type another): " if detected
                      else "17-digit SteamID64 (input hidden, Enter to cancel): ")
            steam_id = getpass.getpass(prompt).strip() or detected
            if not steam_id:
                continue
            if not re.fullmatch(r"[0-9]{17}", steam_id):
                print("Enter your 17-digit SteamID64 here. The API key is requested separately.")
                input("Press Enter to return to the menu.")
                continue

        combine = len(checked) > 1 and input("Combine stores into one CSV? [y/N] ").strip().lower() in ("y", "yes")
        stores = [store for store, _ in STORE_CHOICES if store in checked]
        try:
            export_games(stores, not combine, DEFAULT_OUTPUT, steam_id)
        except (OSError, ValueError) as error:
            print(f"Export failed: {error}")
        input("Press Enter to return to the menu.")


if __name__ == "__main__":
    if len(sys.argv) == 1 and sys.stdin.isatty() and sys.stdout.isatty():
        try:
            run_tui()
        except ImportError as error:
            if sys.platform != "win32" or error.name not in ("curses", "_curses"):
                raise
            sys.exit("Install terminal menu support with: py -m pip install windows-curses")
        except (KeyboardInterrupt, EOFError):
            pass
    else:
        main()
