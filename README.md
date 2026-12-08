# Games List Exporter

Export game lists to CSV using a Python terminal app or a browser userscript.

| Method | Stores | Where to run it |
| --- | --- | --- |
| Python exporter | Steam, GOG, Epic Games | Terminal on Linux or Windows |
| Browser userscripts | Steam, EA Help, Rockstar, Ubisoft | Violentmonkey or a compatible userscript manager |

## Python exporter

The terminal app requires Python 3. GOG and Epic use the local library cache from Heroic Games Launcher, including uninstalled titles. Refresh your library in Heroic before exporting.

```bash
python3 games-library-export.py
```

Use the arrow keys and **Space** to check or uncheck each store. Select **Export selected stores** and press **Enter**. The exporter saves one CSV per selected store beside the script by default. Answer **y** to combine the stores into one CSV. Files with the same name are overwritten.

### Windows

In PowerShell, run these commands from the folder containing the script. The first command installs terminal menu support.

```powershell
py -m pip install windows-curses
py .\games-library-export.py
```

### Steam

**Prefer the [Steam browser userscript](#steam-browser-userscript)** if you want the list shown under **All Games** on your Steam profile. It may take longer because it scrolls through the page. The Python exporter uses Steam's faster `GetOwnedGames` API, which can return a narrower list. Family-shared copies are owned by the purchaser. The exporter requests played free games, but demos and some free titles may still differ between the two exports.

Select **Find my SteamID64** to display the ID from your local Steam sign-in. The lookup supports native and Flatpak Steam on Linux and the Steam desktop client on Windows. When exporting, press **Enter** to use the detected ID or enter another one.

Select **Open Steam API key page** in the menu to open the Steam registration page in your browser. The export asks for your 17-digit SteamID64 and then your Steam Web API key. Both prompts hide what you type. Steam must make your Game Details accessible to the API. Keep your API key private.

### Command line

```bash
python3 games-library-export.py --help
python3 games-library-export.py --combined --output-dir ~/game-exports
python3 games-library-export.py --store steam --steam-id YOUR_STEAMID64
```

Use `--config-dir` if Heroic uses a custom directory or both native and Flatpak configurations exist.


## Browser userscripts

Install a userscript manager such as Violentmonkey. Open one of the install links below and confirm the installation. If the browser displays the source, copy it into a new script in your userscript manager and save it. Browser exports use the browser's download settings.

### Steam browser userscript

1. [Install Steam Games CSV Export](https://raw.githubusercontent.com/isaacm0880/Games-List-Exporter/main/userscripts/steam-games-export.user.js).
2. Sign in to Steam in your browser and open a Steam Store or Steam Community page.
3. In the userscript manager menu, choose **Export my Steam games (CSV)**. The script opens your Steam Community **All Games** page and scrolls through it to download `steam-games.csv`. You can also start the export with the button on the All Games page.

The userscript uses your browser session and needs no Steam API key.

### EA Help

1. [Install EA Help Games CSV Export](https://raw.githubusercontent.com/isaacm0880/Games-List-Exporter/main/userscripts/ea-games-export.user.js).
2. On EA.com or EA Help, select **Open EA Help games page** in the userscript manager menu, or go directly to [EA Help Games](https://help.ea.com/en/games/). Sign in and open **Help by Game** so **Your Games** is visible.
3. In the userscript manager menu, choose **Export EA games** to download `ea-games.csv`.

The EA script exports the titles shown under **Your Games**. EA Help may display fewer titles than the EA app library, and any display limit is unverified.

### Rockstar

1. [Install Rockstar Games CSV Export](https://raw.githubusercontent.com/isaacm0880/Games-List-Exporter/main/userscripts/rockstar-games-export.user.js).
2. Sign in on Rockstar or Social Club and choose **Open Rockstar Games page** in the userscript manager menu. It opens the Games tab for the profile you’re viewing, or asks for a Rockstar profile link or nickname if you’re elsewhere on the site. If Rockstar redirects you to GTA Online, try pasting the full link to the profile that shows your games.
3. In the userscript manager menu, choose **Export Rockstar games** to download `rockstar-games.csv`.

The CSV uses the readable cards with **Last Played** entries under **Your Games**. It may miss titles that do not appear on your profile.

### Ubisoft

1. [Install Ubisoft Games CSV Export](https://raw.githubusercontent.com/isaacm0880/Games-List-Exporter/main/userscripts/ubisoft-games-export.user.js).
2. On Ubisoft’s website, choose **Open Ubisoft Games Activity page** in the userscript manager menu and sign in.
3. On the English Games Activity page, choose **Export Ubisoft games**. The script expands **See more** and downloads `ubisoft-games.csv`.

The export covers the Games Activity entries Ubisoft displays. Each row includes the title, platform, played time and last-played text. Games on multiple platforms get separate rows.

## Merge CSV exports

Run [`merge-game-exports.py`](merge-game-exports.py) from the folder containing your exported CSVs:

```bash
python3 /path/to/merge-game-exports.py
```

This creates `merged-games.csv` with one shared header and a blank row between files. Columns are matched by name, with Steam, EA Help and Rockstar links combined into one `URL` column. A field missing from the original export is left blank, and the Steam browser export gets `Steam` in the Store column. If both Steam exports are in the folder, both are included. You can select particular files and their order by passing them explicitly:

```bash
python3 /path/to/merge-game-exports.py steam-games.csv epic-games.csv ea-games.csv --output selected-games.csv
```
