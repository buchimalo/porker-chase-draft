// js/archive.js — 過去のドラフト結果（前節の結果）
//
// Firebase は「いま進行中のドラフト」しか持たない（次回の準備でリセットするため）。
// 終わった回は data/archive/ に JSON として置き、このページがそれを読む。
// データベースを使わないので、リセットしても過去の結果は消えない。
(function () {
    'use strict';

    const D = window.Draft;
    const INDEX = 'data/archive/index.json';

    const state = {
        list: [],
        current: null,
        view: D.param('view2') === 'matrix' ? 'matrix' : 'grid'
    };

    function init() {
        D.applyDisplayModes();

        document.getElementById('view-toggle').addEventListener('click', e => {
            const btn = e.target.closest('button[data-view]');
            if (!btn) return;
            document.querySelectorAll('#view-toggle button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.view = btn.dataset.view;
            renderResults();
        });

        document.getElementById('btn-print').addEventListener('click', () => window.print());
        document.getElementById('btn-download-text').addEventListener('click', () => {
            if (!state.current) return;
            D.downloadResultsText(state.current.draft);
        });

        loadIndex();
    }

    function fail(message) {
        document.getElementById('results-container').innerHTML =
            '<div class="empty-state"><div class="big">—</div>' + D.esc(message) + '</div>';
    }

    function loadIndex() {
        fetch(INDEX, { cache: 'no-cache' })
            .then(res => {
                if (!res.ok) throw new Error('index.json が読めません (' + res.status + ')');
                return res.json();
            })
            .then(list => {
                state.list = Array.isArray(list) ? list.slice() : [];
                // 新しい回を先頭に
                state.list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
                renderPicker();
                if (!state.list.length) { fail('過去の結果がまだありません'); return; }

                const wanted = D.param('id');
                const pick = state.list.find(x => x.id === wanted) || state.list[0];
                loadSeason(pick.id);
            })
            .catch(err => {
                console.error(err);
                fail('過去の結果を読み込めませんでした');
            });
    }

    function renderPicker() {
        const box = document.getElementById('season-picker');
        box.innerHTML = '';
        if (state.list.length < 2) { box.classList.add('hide'); return; }
        box.classList.remove('hide');

        state.list.forEach(entry => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.dataset.id = entry.id;
            btn.textContent = entry.title || entry.date || entry.id;
            btn.addEventListener('click', () => loadSeason(entry.id));
            box.appendChild(btn);
        });
    }

    function markPicker(id) {
        document.querySelectorAll('#season-picker button').forEach(b => {
            b.classList.toggle('active', b.dataset.id === id);
        });
    }

    function loadSeason(id) {
        markPicker(id);
        fetch('data/archive/' + encodeURIComponent(id) + '.json', { cache: 'no-cache' })
            .then(res => {
                if (!res.ok) throw new Error(id + '.json が読めません (' + res.status + ')');
                return res.json();
            })
            .then(data => {
                state.current = data;
                document.getElementById('subtitle').textContent = data.title || data.date || id;
                renderResults();
                renderLotteryLog();
            })
            .catch(err => {
                console.error(err);
                fail('この回の結果を読み込めませんでした');
            });
    }

    function renderResults() {
        if (!state.current) return;
        const container = document.getElementById('results-container');
        const draft = state.current.draft || {};
        const settings = D.readSettings(draft);

        if (state.view === 'matrix') {
            D.renderResultsMatrix(container, draft.teams, draft.nominations, settings.totalRounds);
        } else {
            D.renderResultsGrid(container, draft.teams, draft.nominations, settings.totalRounds);
        }
    }

    function renderLotteryLog() {
        const panel = document.getElementById('lottery-panel');
        const box = document.getElementById('lottery-log');
        const lottery = (state.current && state.current.draft && state.current.draft.lottery) || {};
        const rows = [];

        Object.keys(lottery).forEach(roundKey => {
            const records = lottery[roundKey];
            if (!records) return;
            const round = parseInt(String(roundKey).replace('round', ''), 10) || 0;
            Object.keys(records).forEach(key => {
                const rec = records[key];
                if (rec && rec.playerName) rows.push({ round: round, rec: rec });
            });
        });

        if (!rows.length) { panel.classList.add('hide'); return; }
        panel.classList.remove('hide');
        rows.sort((a, b) => a.round - b.round);

        let body = '';
        let lastRound = null;
        rows.forEach(row => {
            const first = row.round !== lastRound;
            lastRound = row.round;
            const losers = Array.isArray(row.rec.loserTeamNames) ? row.rec.loserTeamNames : [];
            body += '<tr' + (first ? ' class="is-round-start"' : '') + '>' +
                '<td class="round-cell' + (first ? '' : ' is-repeat') + '">' + row.round + '巡目</td>' +
                '<td class="player-cell">' + D.esc(row.rec.playerName) + '</td>' +
                '<td><span class="tag tag-won">' + D.esc(row.rec.winnerTeamName || '') + '</span></td>' +
                '<td class="muted">' + losers.map(n => D.esc(n)).join(' / ') + '</td>' +
                '</tr>';
        });

        box.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr>' +
            '<th>巡目</th><th>対象選手</th><th>獲得</th><th>抽選負け</th>' +
            '</tr></thead><tbody>' + body + '</tbody></table></div>';
    }

    document.addEventListener('DOMContentLoaded', init);
})();
