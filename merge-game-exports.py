#!/usr/bin/env python3
"""Merge game exports into one CSV with a blank row between files."""

import argparse
import csv
from pathlib import Path
import re


STORES = ("steam", "epic", "gog", "ea", "ubisoft", "rockstar")
URL_HEADERS = {"Steam URL", "EA Help URL", "Rockstar URL", "URL"}
STEAM_EXPORT = re.compile(r"steam-games(?:\s*\(\d+\))?\.csv", re.IGNORECASE)


def find_exports(folder):
    files = sorted(folder.glob("*.csv"))
    return [
        path for store in STORES for path in files
        if re.fullmatch(rf"{store}-games(?:\s*\(\d+\))?\.csv", path.name, re.IGNORECASE)
        and path.is_file()
    ]


def read_export(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.reader(source, strict=True)
        header = [cell.strip() for cell in next(reader, [])]
        if "Title" not in header or "" in header or len(set(header)) != len(header):
            raise ValueError(f"{path}: expected unique, nonempty headers including Title")

        rows = []
        for row in reader:
            if not any(cell.strip() for cell in row):
                continue
            if len(row) != len(header):
                raise ValueError(f"{path}, line {reader.line_num}: expected {len(header)} columns, got {len(row)}")
            rows.append(dict(zip(header, row)))

    if "Store" not in header and STEAM_EXPORT.fullmatch(path.name):
        header.insert(1, "Store")
        for row in rows:
            row["Store"] = "Steam"
    if URL_HEADERS.intersection(header):
        url_columns = [name for name in header if name in URL_HEADERS]
        header = list(dict.fromkeys("URL" if name in URL_HEADERS else name for name in header))
        for row in rows:
            urls = (row.pop(name) for name in url_columns)
            row["URL"] = "\n".join(dict.fromkeys(url for url in urls if url.strip()))
    return header, rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", metavar="CSV", type=Path, nargs="*",
                        help="input files in the desired order (default: find exports in this folder)")
    parser.add_argument("-o", "--output", type=Path, default=Path("merged-games.csv"))
    args = parser.parse_args()

    try:
        output = args.output.expanduser().resolve()
        files = [path.expanduser().resolve() for path in args.files or find_exports(Path.cwd())]
        if output in files:
            raise ValueError("Choose an output filename different from the input files.")
        if not files:
            raise ValueError("No game exports found. Run this from the CSV folder or pass the files explicitly.")

        exports = [read_export(path) for path in files]
        headers = dict.fromkeys(name for header, _ in exports for name in header)
        first = [name for name in ("Title", "Store") if name in headers]
        fieldnames = first + [name for name in headers if name not in first]

        wrote_group = False
        with output.open("x", encoding="utf-8-sig", newline="") as destination:
            writer = csv.DictWriter(destination, fieldnames=fieldnames)
            writer.writeheader()
            for _, rows in exports:
                if not rows:
                    continue
                if wrote_group:
                    writer.writer.writerow([])
                writer.writerows(rows)
                wrote_group = True
        count = sum(len(rows) for _, rows in exports)
        print(f"Wrote {count} rows from {len(files)} CSV files to {output}")
    except FileExistsError:
        parser.exit(1, f"Merge failed: {output} already exists. Choose a different name with --output.\n")
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"Merge failed: {error}\n")


if __name__ == "__main__":
    main()
