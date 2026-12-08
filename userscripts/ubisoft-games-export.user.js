// ==UserScript==
// @name         Ubisoft Games CSV Export
// @namespace    local.ubisoft-games-export
// @version      1.0.0
// @description  Export your Ubisoft Games Activity to CSV.
// @match        https://www.ubisoft.com/*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(() => {
    'use strict';

    const activityPath = /\/account\/games-activity\/?$/i;
    const activityUrl = 'https://www.ubisoft.com/en-gb/account/games-activity';
    const visible = element => element.getClientRects().length > 0
        && getComputedStyle(element).visibility === 'visible';
    const linesOf = element => (element.innerText || '').split(/\r?\n/)
        .map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    let exporting = false;

    function readGames() {
        const games = new Map();
        for (const label of document.querySelectorAll('span,p,div,dt,label')) {
            if (label.childElementCount || !visible(label)
                || label.textContent.trim().toLowerCase() !== 'played time') continue;

            for (let card = label.parentElement; card && card !== document.body; card = card.parentElement) {
                const lines = linesOf(card);
                const normalized = lines.map(line => line.toLowerCase());
                if (normalized.filter(line => line === 'played time').length > 1) break;
                const playtime = normalized.indexOf('played time');
                const lastPlayed = normalized.indexOf('last played');
                const platform = normalized.indexOf('platform');
                if (playtime < 1 || lastPlayed < 0 || platform < 0) continue;

                const title = card.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]')
                    ?.textContent.trim() || lines[playtime - 1];
                if (!title || !lines[platform + 1]) continue;
                const row = [title, 'Ubisoft', lines[platform + 1],
                    lines[playtime + 1] || '', lines[lastPlayed + 1] || ''];
                games.set(JSON.stringify([row[0], row[2]]), row);
                break;
            }
        }
        return games;
    }

    function seeMoreButton() {
        return [...document.querySelectorAll('button,[role="button"]')].find(button =>
            visible(button) && /^see more$/i.test(button.textContent.trim()));
    }

    function csvCell(value) {
        const safe = /^[=+@-]/.test(value) ? "'" + value : value;
        return '"' + safe.replaceAll('"', '""') + '"';
    }

    GM_registerMenuCommand('Open Ubisoft Games Activity page', () => location.assign(activityUrl));

    GM_registerMenuCommand('Export Ubisoft games', async () => {
        if (!activityPath.test(location.pathname)) {
            alert('Open Ubisoft Games Activity and sign in, then try again.');
            return;
        }
        if (exporting) return;
        exporting = true;
        const startingUrl = location.href;
        try {
            const games = readGames();
            for (let attempt = 0; seeMoreButton(); attempt++) {
                if (attempt >= 50) throw new Error('Ubisoft kept showing See more. Open the full list manually and retry.');
                const button = seeMoreButton();
                const previousSize = games.size;
                button.click();
                let grew = false;
                for (let poll = 0; poll < 40; poll++) {
                    await pause(250);
                    if (location.href !== startingUrl) throw new Error('The page changed during export.');
                    for (const [key, row] of readGames()) games.set(key, row);
                    if (games.size > previousSize) {
                        grew = true;
                        break;
                    }
                }
                if (!grew && seeMoreButton()) {
                    throw new Error('See more did not reveal any readable entries. Expand the page manually and retry.');
                }
            }
            if (!games.size) throw new Error('No readable game activity. Sign in and wait for the list to load.');

            const csv = [['Title', 'Store', 'Platform', 'Played Time', 'Last Played'], ...games.values()]
                .map(row => row.map(csvCell).join(',')).join('\r\n');
            const url = URL.createObjectURL(new Blob(['\uFEFF', csv, '\r\n'], {
                type: 'text/csv;charset=utf-8',
            }));
            const download = document.createElement('a');
            download.href = url;
            download.download = 'ubisoft-games.csv';
            document.body.append(download);
            download.click();
            download.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch (error) {
            alert(error.message);
        } finally {
            exporting = false;
        }
    });
})();
