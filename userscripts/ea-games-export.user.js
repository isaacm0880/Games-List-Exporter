// ==UserScript==
// @name         EA Help Games CSV Export
// @namespace    local.ea-games-export
// @version      1.1.1
// @description  Export the Your Games section on EA Help to CSV.
// @match        https://help.ea.com/*
// @match        https://www.ea.com/*
// @match        https://ea.com/*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(() => {
    'use strict';

    const clean = value => value.replace(/\s+/g, ' ').trim();
    const visible = element => element.getClientRects().length > 0
        && getComputedStyle(element).visibility === 'visible';
    const follows = (first, second) =>
        Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

    function csvCell(value) {
        const safe = /^[=+@-]/.test(value) ? "'" + value : value;
        return '"' + safe.replaceAll('"', '""') + '"';
    }

    GM_registerMenuCommand('Open EA Help games page', () => {
        location.assign('https://help.ea.com/en/games/');
    });

    if (location.hostname !== 'help.ea.com') return;

    GM_registerMenuCommand('Export EA games', () => {
        const labels = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"],p,span,div')]
            .filter(element => element.childElementCount === 0 && visible(element));

        const start = labels.find(element => clean(element.textContent) === 'Your Games');
        const end = start && labels.find(element =>
            clean(element.textContent) === 'Trending Games' && follows(start, element));

        if (!start || !end) {
            alert('Sign in to EA Help and open Help by Game, then try again.');
            return;
        }

        const games = new Map();

        function addGame(title, url = '') {
            title = clean(title);
            if (!title) return;
            const key = title.toLowerCase();
            if (!games.has(key) || url) games.set(key, [title, 'EA', url]);
        }

        // Read the title from the smallest tile container with one image.
        for (const img of document.querySelectorAll('img')) {
            if (!visible(img) || !follows(start, img) || !follows(img, end)) continue;

            for (let tile = img.parentElement; tile; tile = tile.parentElement) {
                if (!follows(start, tile) || !follows(tile, end)) break;
                if (tile.contains(end) || tile.querySelectorAll('img').length !== 1) break;

                const title = clean(tile.innerText || '');
                if (!title) continue;

                const link = tile.closest('a[href]') || tile.querySelector('a[href]');
                const url = link?.protocol === 'https:' ? link.origin + link.pathname : '';
                addGame(title, url);
                break;
            }
        }

        // Fall back to clickable game titles if EA renders tiles without images.
        if (!games.size) {
            for (const tile of document.querySelectorAll('a[href], button, [role="link"], [role="button"]')) {
                if (!visible(tile) || !follows(start, tile) || !follows(tile, end)) continue;
                if (tile.contains(end)) continue;
                addGame(tile.innerText || tile.getAttribute('aria-label') || '');
            }
        }

        if (!games.size) {
            alert('No game tiles found in Your Games.');
            return;
        }

        const csv = [['Title', 'Store', 'EA Help URL'], ...games.values()]
            .map(row => row.map(csvCell).join(',')).join('\r\n');

        const url = URL.createObjectURL(new Blob(['\uFEFF', csv, '\r\n'], {
            type: 'text/csv;charset=utf-8',
        }));
        const download = document.createElement('a');
        download.href = url;
        download.download = 'ea-games.csv';
        document.body.append(download);
        download.click();
        download.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
})();
