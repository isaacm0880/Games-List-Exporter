// ==UserScript==
// @name         Steam Games CSV Export
// @namespace    local.steam-games-export
// @version      1.1.0
// @description  Export the Steam Community All Games list to CSV.
// @match        https://steamcommunity.com/*
// @match        https://store.steampowered.com/*
// @run-at       document-idle
// @grant        GM_registerMenuCommand
// ==/UserScript==

(() => {
    'use strict';

    const page = new URL(location.href);
    const exportHash = '#steam-games-export';
    const gamesPage = page.hostname === 'steamcommunity.com'
        && /^\/(?:(?:id|profiles)\/[^/]+|my)\/games\/?$/.test(page.pathname);
    const allGames = gamesPage && page.searchParams.get('tab') === 'all';
    const myGames = 'https://steamcommunity.com/my/games/?tab=all';

    GM_registerMenuCommand('Open my All Games page', () => location.assign(myGames));
    GM_registerMenuCommand('Export my Steam games (CSV)', () => location.assign(myGames + exportHash));

    if (!allGames) return;

    const button = document.createElement('button');
    const label = 'Export Steam games (CSV)';
    button.type = 'button';
    button.textContent = label;
    Object.assign(button.style, {
        position: 'fixed', right: '16px', bottom: '16px', zIndex: '10000',
        padding: '10px 14px', color: 'white', background: '#244b68',
        border: '1px solid #66c0f4', borderRadius: '6px', cursor: 'pointer',
    });
    document.body.append(button);

    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const storeLink = 'a[href^="https://store.steampowered.com/app/"]';
    const nameElement = '[class*="gameslistitems_GameName"]';

    function collectGames(games) {
        const list = document.querySelector('main, [role="main"]') || document;
        for (const element of list.querySelectorAll(nameElement + ', span > ' + storeLink)) {
            const name = element.textContent.trim();
            if (!name || element.closest('header, footer, nav')) continue;

            const link = element.closest('a[href]') || element.querySelector('a[href]');
            const match = link?.href.match(
                /^https:\/\/(?:store\.steampowered\.com\/app|steamcommunity\.com\/app|steamcommunity\.com\/stats)\/(\d+)(?=\/|[?#]|$)/
            );
            if (!match && !element.matches(nameElement)) continue;

            const appId = match?.[1] || '';
            const key = appId || name;
            games.set(key, [name, appId, appId ? 'https://store.steampowered.com/app/' + appId + '/' : '']);
        }
    }

    function csvCell(value) {
        // Prevent spreadsheet formulas from running when a title starts with an operator.
        const safe = /^[\s\uFEFF]*[=+@-]/.test(value) ? "'" + value : value;
        return '"' + safe.replaceAll('"', '""') + '"';
    }

    async function exportGames() {
        if (button.disabled) return;

        button.disabled = true;
        button.textContent = 'Reading Steam games…';
        const originalScroll = window.scrollY;
        const startingUrl = location.href;
        const games = new Map();

        try {
            let position = 0;
            let settled = 0;
            let previousHeight = 0;
            let previousCount = 0;

            while (settled < (games.size ? 12 : 67)) {
                if (location.href !== startingUrl) throw new Error('The Steam page changed during export.');

                window.scrollTo({ top: position, behavior: 'instant' });
                await pause(150);
                collectGames(games);

                const height = document.scrollingElement.scrollHeight;
                const bottom = Math.max(0, height - window.innerHeight);
                const atBottom = window.scrollY >= bottom - 2;
                settled = atBottom && height === previousHeight && games.size === previousCount
                    ? settled + 1 : 0;
                previousHeight = height;
                previousCount = games.size;
                position = atBottom ? bottom : window.scrollY + Math.max(1, window.innerHeight * 0.7);
                button.textContent = 'Reading Steam games… ' + games.size;
            }

            if (!games.size) {
                throw new Error('No games found. Sign in to Steam, wait for All Games to load, and try again.');
            }

            const namedWithId = new Set([...games.values()].filter(row => row[1]).map(row => row[0]));
            const rows = [...games.values()].filter(row => row[1] || !namedWithId.has(row[0]));
            const csv = [['Title', 'App ID', 'Steam URL'], ...rows]
                .map(row => row.map(csvCell).join(',')).join('\r\n');

            const file = URL.createObjectURL(new Blob(['\uFEFF', csv, '\r\n'], {
                type: 'text/csv;charset=utf-8',
            }));
            const download = document.createElement('a');
            download.href = file;
            download.download = 'steam-games.csv';
            document.body.append(download);
            download.click();
            download.remove();
            setTimeout(() => URL.revokeObjectURL(file), 30000);
            button.textContent = 'Exported ' + rows.length + ' games';
        } catch (error) {
            button.textContent = label;
            alert(error.message);
        } finally {
            window.scrollTo({ top: originalScroll, behavior: 'instant' });
            button.disabled = false;
        }
    }

    button.addEventListener('click', exportGames);
    if (page.hash === exportHash) {
        page.hash = '';
        history.replaceState(history.state, '', page.href);
        exportGames();
    }
})();
