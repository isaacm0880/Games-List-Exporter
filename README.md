# Games List Exporter

Export your Steam, GOG and Epic Games libraries to CSV on Linux and Windows with Python 3. GOG and Epic use the local library cache from Heroic Games Launcher, including uninstalled titles. Refresh your library in Heroic before exporting.

```bash
python3 games-library-export.py
```

Use the arrow keys and **Space** to check or uncheck each store. Select **Export selected stores** and press **Enter**. The exporter saves one CSV per selected store beside the script by default. Answer **y** to combine the stores into one CSV. Files with the same name are overwritten.

## Windows

In PowerShell, run these commands from the folder containing the script. The first command installs terminal menu support.

```powershell
py -m pip install windows-curses
py .\games-library-export.py
```

## Steam

Select **Find my SteamID64** to display the ID from your local Steam sign-in. The lookup supports native and Flatpak Steam on Linux and the Steam desktop client on Windows. When exporting, press **Enter** to use the detected ID or enter another one.

Select **Open Steam API key page** in the menu to open the Steam registration page in your browser. The export asks for your 17-digit SteamID64 and then your Steam Web API key. Both prompts hide what you type. Steam must make your Game Details accessible to the API. Keep your API key private.

## Command line

```bash
python3 games-library-export.py --help
python3 games-library-export.py --combined --output-dir ~/game-exports
python3 games-library-export.py --store steam --steam-id YOUR_STEAMID64
```

Use `--config-dir` if Heroic uses a custom directory or both native and Flatpak configurations exist.
