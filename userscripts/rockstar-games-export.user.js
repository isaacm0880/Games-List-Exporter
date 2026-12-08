// ==UserScript==
// @name         Rockstar Games CSV Export
// @namespace    local.rockstar-games-export
// @version      1.1.1
// @description  Export the games shown on a Rockstar profile to CSV.
// @match        https://socialclub.rockstargames.com/*
// @match        https://www.rockstargames.com/*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(() => {
    'use strict';

    const clean = value => (value || '').replace(/\s+/g, ' ').trim();
    const playedLabel = /^Last\s+Played\s*:\s*/i;
    const visible = element => element.getClientRects().length > 0
        && getComputedStyle(element).visibility === 'visible';

    function csvCell(value) {
        const safe = /^[=+@-]/.test(value) ? "'" + value : value;
        return '"' + safe.replaceAll('"', '""') + '"';
    }

    function findTitle(card, cover, link) {
        for (const value of [
            card.querySelector('h2,h3,h4,[role="heading"]')?.textContent,
            cover.alt,
            cover.title,
            link?.getAttribute('aria-label'),
            link?.title,
        ]) {
            const title = clean(value);
            if (title && !/^(game|cover|image|box art|view game)$/i.test(title)) {
                return title;
            }
        }

        // Some cards only have cover art. Recognise common GTA URLs and asset names.
        const sources = [link?.pathname, cover.currentSrc, cover.src];
        for (const source of sources) {
            if (!source) continue;
            if (/(?:^|[\/_.-])gta(?:iv|4)(?=$|[\/_.?-])/i.test(source)) {
                return 'Grand Theft Auto IV';
            }
            if (/(?:^|[\/_.-])gta(?:v|5)(?=$|[\/_.?-])/i.test(source)) {
                return 'Grand Theft Auto V';
            }
        }

        return '';
    }

    function gameFromMarker(marker, section) {
        for (let card = marker.parentElement; card && card !== section; card = card.parentElement) {
            const covers = [...card.querySelectorAll('img')].filter(image =>
                visible(image) && image.getBoundingClientRect().height >= 100);
            if (covers.length > 1) return null;
            if (!covers.length) continue;

            const cover = covers[0];
            const link = cover.closest('a[href]') || card.querySelector('a[href]');
            const title = findTitle(card, cover, link);
            if (!title) return null;

            const url = link?.protocol === 'https:' ? link.origin + link.pathname : '';
            const lastPlayed = clean(marker.textContent).replace(playedLabel, '');
            return [title, 'Rockstar', lastPlayed, url];
        }
        return null;
    }

    function profileGamesUrl(url) {
        const allowedHosts = ['socialclub.rockstargames.com', 'www.rockstargames.com'];
        const profile = url.pathname.match(/^\/member\/([^/]+)(?:\/|$)/i);
        if (url.protocol !== 'https:' || !allowedHosts.includes(url.host) || !profile) return '';
        return url.origin + '/member/' + profile[1] + '/games';
    }

    GM_registerMenuCommand('Open Rockstar Games page', () => {
        let destination = profileGamesUrl(new URL(location.href));
        if (!destination) {
            const input = prompt('Paste your Rockstar profile link or enter your Rockstar nickname (shown on your profile):')?.trim();
            if (!input) return;
            if (/^[a-z0-9_.-]+$/i.test(input) && input !== '.' && input !== '..') {
                destination = 'https://socialclub.rockstargames.com/member/' + input + '/games';
            } else {
                try {
                    destination = profileGamesUrl(new URL(input));
                } catch {
                    destination = '';
                }
            }
        }
        if (!destination) {
            alert('Enter a Rockstar nickname or an HTTPS Rockstar profile link containing /member/.');
            return;
        }
        location.assign(destination);
    });

    GM_registerMenuCommand('Export Rockstar games', () => {
        if (!/^\/member\/[^/]+\/games\/?$/i.test(location.pathname)) {
            alert('Open the Games tab on your Rockstar profile, then try again.');
            return;
        }

        const heading = [...document.querySelectorAll('h1,h2,h3,h4,[role="heading"],div,span,p')]
            .find(element => element.childElementCount === 0
                && visible(element) && clean(element.textContent) === 'Your Games');

        if (!heading) {
            alert('Open your Rockstar profile’s Games tab, then try again.');
            return;
        }

        const markerSelector = 'div,span,p,time';
        let section = heading.parentElement;
        let markers = [];

        while (section && section !== document.body) {
            markers = [...section.querySelectorAll(markerSelector)].filter(element =>
                visible(element)
                && playedLabel.test(clean(element.textContent))
                && ![...element.children].some(child =>
                    playedLabel.test(clean(child.textContent))));
            if (markers.length) break;
            section = section.parentElement;
        }

        const games = new Map();
        for (const marker of markers) {
            const row = gameFromMarker(marker, section);
            if (row) games.set(row[0].toLowerCase(), row);
        }

        if (!games.size) {
            alert('No readable game cards found. Make sure Your Games has loaded.');
            return;
        }

        const csv = [['Title', 'Store', 'Last Played', 'Rockstar URL'], ...games.values()]
            .map(row => row.map(csvCell).join(',')).join('\r\n');

        const url = URL.createObjectURL(new Blob(['\uFEFF', csv, '\r\n'], {
            type: 'text/csv;charset=utf-8',
        }));
        const download = document.createElement('a');
        download.href = url;
        download.download = 'rockstar-games.csv';
        document.body.append(download);
        download.click();
        download.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);

        if (games.size < markers.length) {
            alert(`Exported ${games.size} titles from ${markers.length} Last Played entries. Check the CSV for missing titles.`);
        }
    });
})();
