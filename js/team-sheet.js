// js/team-sheet.js — 各チームの指名シート
(function () {
    'use strict';

    const D = window.Draft;
    const db = D.db;
    const STORAGE_KEY = 'pcd.teamId';

    const state = {
        teamId: null,
        teams: {},
        nominations: {},
        currentRound: 1,
        settings: { totalRounds: D.DEFAULT_ROUNDS, hidePicks: false, revealed: {} },
        players: '',
        roulette: '',
        fromUrl: false,
        prevRecord: null
    };

    let poolFilter = '';
    let pendingConfirmName = '';
    let lastRound = null;

    /* ---------- 初期化 ---------- */

    function init() {
        D.applyDisplayModes();
        const urlTeam = D.param('team');
        state.fromUrl = !!urlTeam;
        state.teamId = urlTeam || safeStorageGet(STORAGE_KEY);
        bindEvents();
        loadPrevRecord();
        D.watchLive();

        db.ref('draft').on('value', snapshot => {
            const data = snapshot.val() || {};
            state.teams = data.teams || {};
            state.nominations = data.nominations || {};
            state.currentRound = data.currentRound || 1;
            state.settings = D.readSettings(data);
            state.players = data.players || '';
            state.roulette = data.roulette || '';

            // チームIDが不正なら選択画面に戻す
            if (state.teamId && !state.teams[state.teamId]) {
                state.teamId = null;
                state.fromUrl = false;
            }

            render();
        }, error => {
            console.error('データ取得エラー:', error);
            D.toast('データを取得できませんでした', 'danger', 6000);
        });
    }

    function bindEvents() {
        document.getElementById('btn-submit').addEventListener('click', submitNomination);
        document.getElementById('btn-tentative').addEventListener('click', submitTentative);
        document.getElementById('btn-confirm').addEventListener('click', confirmNomination);
        document.getElementById('btn-show-results').addEventListener('click', showResults);
        document.getElementById('btn-switch-team').addEventListener('click', () => {
            state.teamId = null;
            safeStorageRemove(STORAGE_KEY);
            render();
        });

        document.getElementById('pool-search').addEventListener('input', e => {
            poolFilter = D.normalizeName(e.target.value);
            renderPool();
        });

        const nameInput = document.getElementById('player-name');
        nameInput.addEventListener('input', () => {
            renderWarnings();
            renderPool();
        });
        nameInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') submitNomination();
        });
    }

    /* ---------- 描画 ---------- */

    function render() {
        const picker = document.getElementById('team-picker');
        const main = document.getElementById('sheet-main');

        if (!state.teamId) {
            picker.classList.remove('hide');
            main.classList.add('hide');
            document.getElementById('team-name').textContent = 'チーム選択';
            document.getElementById('btn-switch-team').classList.add('hide');
            renderTeamChoices();
            return;
        }

        picker.classList.add('hide');
        main.classList.remove('hide');
        // URLでチームが指定されている場合は切替不要（誤操作防止）
        document.getElementById('btn-switch-team').classList.toggle('hide', state.fromUrl);

        const team = state.teams[state.teamId];
        document.getElementById('team-name').textContent = (team && team.name) || state.teamId;
        const mark = document.getElementById('team-mark');
        const icon = D.iconUrl(team && team.icon);
        mark.style.background = D.teamColor(state.teamId);
        mark.style.backgroundImage = icon ? 'url("' + icon + '")' : '';
        mark.style.backgroundSize = 'cover';
        mark.style.backgroundPosition = 'center';
        document.getElementById('current-round').textContent = state.currentRound;

        // 巡目が変わったら入力欄をリセット
        if (lastRound !== null && lastRound !== state.currentRound) {
            document.getElementById('player-name').value = '';
            poolFilter = '';
            document.getElementById('pool-search').value = '';
            D.toast('第' + state.currentRound + '巡目が始まりました', 'info');
        }
        lastRound = state.currentRound;

        renderStatus();
        renderPool();
        renderWarnings();
        renderHistory();
    }

    function renderTeamChoices() {
        const box = document.getElementById('team-choices');
        const teams = D.teamList(state.teams);
        box.innerHTML = '';

        if (!teams.length) {
            box.innerHTML = '<p class="muted">チームが登録されていません</p>';
            return;
        }

        teams.forEach(team => {
            const btn = document.createElement('button');
            btn.className = 'btn2';
            btn.style.borderColor = team.color;
            btn.innerHTML = D.avatarHtml(team) + D.esc(team.name);
            btn.addEventListener('click', () => {
                state.teamId = team.id;
                safeStorageSet(STORAGE_KEY, team.id);
                render();
            });
            box.appendChild(btn);
        });
    }

    function myNomination() {
        return D.roundData(state.nominations, state.currentRound)[state.teamId] || null;
    }

    function renderStatus() {
        const box = document.getElementById('sheet-status');
        const icon = document.getElementById('status-icon');
        const title = document.getElementById('status-title');
        const detail = document.getElementById('status-detail');
        const submitBtn = document.getElementById('btn-submit');
        const tentBtn = document.getElementById('btn-tentative');
        const note = document.getElementById('submit-note');

        const nom = myNomination();
        box.className = 'sheet-status';
        submitBtn.disabled = false;
        tentBtn.disabled = false;
        tentBtn.classList.remove('hide');

        if (nom && D.isLost(nom)) {
            box.classList.add('state-redo');
            icon.textContent = '!';
            title.textContent = '抽選負け — 再指名してください';
            detail.textContent = D.isRouletteName(nom.playerName)
                ? '「' + nom.playerName + '」が他チームと重複し、抽選に負けました。別の枠か選手を指名してください。'
                : '「' + nom.playerName + '」は他チームが獲得しました。別の選手を指名してください。';
            submitBtn.textContent = '確定して送信';
            note.textContent = '「仮で出す」で様子を見てから確定できます。';

        } else if (nom && D.isRouletteWaiting(nom)) {
            // ルーレットで送信済み。進行役が回すのを待っている
            box.classList.add('state-tentative');
            icon.textContent = '·';
            title.textContent = nom.playerName + ' で送信済み — 抽選待ち';
            detail.textContent = '進行役がルーレットを回します。止まった選手をそのまま獲得します。';
            submitBtn.disabled = true;
            tentBtn.disabled = true;
            submitBtn.textContent = '送信済み';
            note.textContent = '訂正が必要な場合は進行役に「指名の取り消し」を依頼してください。';

        } else if (nom && D.isActive(nom)) {
            // 確定済み。もう変更できない
            box.classList.add('state-locked');
            icon.textContent = '✓';
            title.textContent = '確定：' + nom.playerName;
            detail.textContent = D.isRoulette(nom)
                ? 'ルーレットで獲得しました。変更はできません。'
                : 'この巡の指名は確定しました。変更はできません。';
            submitBtn.disabled = true;
            tentBtn.disabled = true;
            submitBtn.textContent = '確定済み';
            note.textContent = '訂正が必要な場合は進行役に「指名の取り消し」を依頼してください。';

        } else if (nom && D.isTentative(nom)) {
            box.classList.add('state-tentative');
            icon.textContent = '·';
            title.textContent = '仮出し中：' + nom.playerName;
            detail.textContent = '盤面に表示されています。まだ確定していないので何度でも変更できます。';
            submitBtn.textContent = 'この内容で確定する';
            note.textContent = '別の選手に差し替える場合は、選び直してもう一度「仮で出す」を押してください。';

        } else {
            box.classList.add('state-waiting');
            icon.textContent = '·';
            title.textContent = '第' + state.currentRound + '巡目の指名';
            const order = D.orderedTeams(D.teamList(state.teams), state.currentRound);
            const index = order.findIndex(t => t.id === state.teamId);
            detail.textContent = index >= 0 ? 'この巡のあなたの指名順は ' + (index + 1) + ' 番手です' : '';
            submitBtn.textContent = '確定して送信';
            note.textContent = '「仮で出す」は盤面に表示されますが、何度でも変更できます。「確定して送信」を押すと変更できなくなります。';
        }
    }

    // 過去の巡で確定済み＝再指名できない選手
    function takenBefore() {
        return D.takenPlayers(state.nominations, state.settings.totalRounds, { beforeRound: state.currentRound });
    }

    /**
     * その巡の「提出フェーズ」番号。
     * 0 = 最初の同時提出、1 = 1回目の再指名（1回抽選に負けた）、2 = 2回目 …
     * 同じフェーズのチーム同士は被せられる（重複すればポーカー抽選）。
     */
    function phaseOf(nomination) {
        if (!nomination) return 0;
        const lost = (nomination.attempts && nomination.attempts.length) || 0;
        return lost + (D.isLost(nomination) ? 1 : 0);
    }

    // これから自分が出す指名のフェーズ
    function myPhase() {
        const nom = myNomination();
        // 進行役に指名を取り消された場合、その巡が一度完了していれば確定済みは全部ロックする
        if (!nom) return D.isAllIn(state.settings, state.currentRound) ? Infinity : 0;
        return phaseOf(nom);
    }

    // 今の巡で他チームが確定済みの選手 → { name: チーム名, phase: 提出フェーズ }
    function othersNow() {
        const map = new Map();
        if (state.settings.hidePicks && !D.isRevealed(state.settings, state.currentRound)) return map;

        const round = D.roundData(state.nominations, state.currentRound);
        Object.entries(round).forEach(([teamId, nom]) => {
            if (teamId === state.teamId || !D.isActive(nom)) return;
            const team = state.teams[teamId];
            map.set(D.normalizeName(nom.playerName), {
                name: (team && team.name) || teamId,
                phase: phaseOf(nom)
            });
        });
        return map;
    }

    // ルーレット枠を番号順に並べる（リストの並び順に依存しないように）
    function rouletteSlots(pool) {
        return pool.filter(D.isRouletteName)
            .sort((a, b) => D.rouletteSlotIndex(a) - D.rouletteSlotIndex(b));
    }

    /* ---------- 前回のドラフトで指名した選手 ---------- */

    // data/archive/ の最新の回を読む。Firebase は触らない
    function loadPrevRecord() {
        fetch('data/archive/index.json', { cache: 'no-store' })
            .then(res => res.ok ? res.json() : [])
            .then(list => {
                if (!Array.isArray(list) || !list.length) return null;
                const latest = list.slice()
                    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
                    .pop();
                return fetch('data/archive/' + latest.id + '.json', { cache: 'no-store' })
                    .then(res => res.ok ? res.json() : null);
            })
            .then(rec => {
                if (!rec || !rec.draft) return;
                state.prevRecord = rec;
                renderPool();
            })
            .catch(() => { /* 過去の結果が無くても指名はできる。黙って諦める */ });
    }

    // いまの監督が前回指名した選手。見つからなければ null
    function prevPicks() {
        const rec = state.prevRecord;
        const me = state.teams[state.teamId];
        if (!rec || !me || !me.name) return null;

        const past = rec.draft || {};
        const pastTeams = past.teams || {};
        // チームIDは回ごとに別人に割り当てられる。監督名で突き合わせる
        const myKey = Object.keys(pastTeams).find(id =>
            D.normalizeName(pastTeams[id].name || '') === D.normalizeName(me.name));
        if (!myKey) return null;

        const names = new Set();
        Object.keys(past.nominations || {}).forEach(round => {
            const nom = past.nominations[round][myKey];
            if (nom && nom.status === 'confirmed' && nom.playerName) {
                names.add(D.normalizeName(nom.playerName));
            }
        });
        return names.size ? names : null;
    }

    // ロック判定に使う情報をまとめて作る
    function lockContext() {
        const pool = D.playerPool({ players: state.players });
        // 全巡ぶんの使用済み（当選したルーレット枠もここに入る）
        const used = D.takenPlayers(state.nominations, state.settings.totalRounds);
        // この巡を送信済みなら、もう選び直せない。同じ巡の指名はすべて「確定済」として見せる
        const mine = myNomination();
        const done = D.isActive(mine);
        return {
            taken: takenBefore(),
            others: othersNow(),
            phase: done ? Infinity : myPhase(),
            mine: done ? D.normalizeName(mine.playerName) : null,
            used: used,
            nextSlot: rouletteSlots(pool).find(name => !used.has(D.normalizeName(name))) || null
        };
    }

    // その名前が選べない理由。選べるなら null
    function lockReason(name, ctx) {
        const key = D.normalizeName(name);

        const before = ctx.taken.get(key);
        if (before) return { text: before.round + '巡目で指名済' };

        if (ctx.mine && key === ctx.mine) return { text: 'この巡で指名済' };

        // ルーレット枠は番号順に1つずつ。①を消費するまで②以降は選べない
        if (D.isRouletteName(name) && key !== D.normalizeName(ctx.nextSlot || '')) {
            if (ctx.used.has(key)) return { text: '使用済み' };
            return { text: ctx.nextSlot + ' の後に使えます', later: true };
        }

        // 前のフェーズで確定した指名は取れない。
        // 同じフェーズ（＝一緒に再指名している相手）には被せられる
        const held = ctx.others.get(key);
        if (held && held.phase < ctx.phase) return { text: held.name + ' が確定済' };

        return null;
    }

    function renderPool() {
        const pool = D.playerPool({ players: state.players });
        const block = document.getElementById('pool-block');
        const box = document.getElementById('player-pool');
        const count = document.getElementById('pool-count');

        if (!pool.length) {
            block.classList.add('hide');
            count.textContent = '';
            return;
        }
        block.classList.remove('hide');

        const ctx = lockContext();
        const prev = prevPicks();
        const current = D.normalizeName(document.getElementById('player-name').value);
        const isLocked = name => !!lockReason(name, ctx);

        // 「残り」は、まだ押さえられていない数。ボードの「残り選手」と同じ
        // 数え方にする（自分が選べるかどうかとは別）
        const claimed = D.claimedNames(state.nominations, state.settings.totalRounds);
        const remaining = pool.filter(name => !claimed.has(D.normalizeName(name)));
        count.textContent = '残り ' + remaining.length + ' / ' + pool.length + ' 名';

        const matched = pool.filter(name => !poolFilter || D.normalizeName(name).indexOf(poolFilter) !== -1);
        // 指名済みは末尾にまとめる（選べる選手を先に見せる）
        const shown = matched.filter(n => !isLocked(n)).concat(matched.filter(n => isLocked(n)));
        box.innerHTML = '';

        if (!shown.length) {
            box.innerHTML = '<p class="pool-empty">該当する選手がいません</p>';
            return;
        }

        shown.forEach(name => {
            const key = D.normalizeName(name);
            const locked = lockReason(name, ctx);
            const rl = D.isRouletteName(name);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pool-chip';
            // ルーレット枠は選べる／選べないに関わらず枠線で見分けられるようにする
            if (rl) btn.classList.add('is-roulette-slot');

            if (locked) {
                btn.classList.add('taken');
                if (locked.later) btn.classList.add('is-slot-later');
                btn.disabled = true;
                btn.title = locked.text;
                btn.innerHTML = D.esc(name) +
                    '<span class="by">' + D.esc(locked.text) + '</span>';
            } else {
                if (key === current) btn.classList.add('selected');
                // 前回指名した選手は選べる。目印だけ出す
                if (prev && prev.has(key)) {
                    btn.classList.add('is-prev-pick');
                    btn.title = '前回のドラフトで指名した選手です';
                }
                const rival = ctx.others.get(key) && ctx.others.get(key).name;
                btn.innerHTML = D.esc(name) +
                    (rival ? '<span class="by">VS ' + D.esc(rival) + '</span>' : '');
                btn.addEventListener('click', () => {
                    document.getElementById('player-name').value = name;
                    renderPool();
                    renderWarnings();
                });
            }

            box.appendChild(btn);
        });
    }

    // 入力中の選手についての注意書き
    function collectWarnings(name) {
        const warnings = [];
        const key = D.normalizeName(name);
        if (!key) return warnings;

        const taken = takenBefore().get(key);
        if (taken) {
            warnings.push({
                type: 'danger',
                text: 'この選手は' + taken.round + '巡目ですでに指名されています（原則として再指名不可）'
            });
        }

        const held = othersNow().get(key);
        if (held) {
            warnings.push(held.phase < myPhase()
                ? { type: 'danger', text: 'この選手は今の巡で ' + held.name + ' が確定済みです（指名できません）' }
                : { type: 'warn', text: held.name + ' が同じ選手を指名中です。このまま指名すると抽選になります' });
        }

        const pool = D.playerPool({ players: state.players });
        if (pool.length && !pool.some(p => D.normalizeName(p) === key)) {
            warnings.push({ type: 'info', text: '候補選手リストにない名前です。入力ミスにご注意ください' });
        }

        if (D.isRouletteName(name)) {
            const ctx = lockContext();
            if (key !== D.normalizeName(ctx.nextSlot || '')) {
                warnings.push({
                    type: 'danger',
                    text: ctx.used.has(key)
                        ? 'この枠はすでに使用済みです（指名できません）'
                        : 'ルーレット枠は番号順に1つずつです。' + ctx.nextSlot + ' を消費してから指名できます'
                });
            }
            const items = rouletteItems();
            warnings.push({
                type: 'warn',
                text: 'ルーレット枠です。選手は選べません — 進行役が回して止まった1名を獲得します' +
                    (items.length ? '（出目：' + items.join('・') + '）' : '')
            });
        }

        return warnings;
    }

    function warningHtml(warnings) {
        if (!warnings.length) return '';
        const cls = { danger: 'is-danger', warn: 'is-warn', info: 'is-info' };
        return '<div class="notice-list">' +
            warnings.map(w =>
                '<p class="notice ' + (cls[w.type] || '') + '">' + D.esc(w.text) + '</p>'
            ).join('') + '</div>';
    }

    function renderWarnings() {
        const name = document.getElementById('player-name').value.trim();
        document.getElementById('warning-box').innerHTML = warningHtml(collectWarnings(name));
    }

    function renderHistory() {
        const box = document.getElementById('team-history');
        box.innerHTML = '';
        let any = false;

        for (let r = 1; r <= state.settings.totalRounds; r++) {
            const nom = D.roundData(state.nominations, r)[state.teamId];
            const li = document.createElement('li');

            if (nom && nom.playerName) {
                any = true;
                const lost = D.isLost(nom);
                li.innerHTML = '<span class="rd">' + r + '巡</span><span class="nm">' +
                    (lost ? '<s>' + D.esc(nom.playerName) + '</s> <span class="tag tag-lost">抽選負け</span>'
                        : D.esc(nom.playerName)) + '</span>';
            } else {
                li.className = 'pending';
                li.innerHTML = '<span class="rd">' + r + '巡</span><span class="nm">—</span>';
            }
            box.appendChild(li);
        }

        if (!any) {
            box.innerHTML = '<li class="pending"><span class="nm">まだ指名がありません</span></li>';
        }
    }

    /* ---------- 送信 ---------- */

    // 指名を書き込む。tentative なら仮出し、そうでなければ確定
    /* ---------- ルーレット指名 ---------- */

    function rouletteItems() {
        return D.rouletteAvailable({
            nominations: state.nominations,
            roulette: state.roulette,
            settings: {
                totalRounds: state.settings.totalRounds,
                hidePicks: state.settings.hidePicks,
                revealed: state.settings.revealed
            }
        }, state.currentRound);
    }


    function writeNomination(name, tentative) {
        const round = state.currentRound;
        const team = state.teams[state.teamId];
        const teamName = (team && team.name) || state.teamId;
        const previous = myNomination();

        // 抽選負けした指名は履歴として残す
        const attempts = (previous && previous.attempts) ? previous.attempts.slice() : [];
        if (previous && D.isLost(previous)) {
            attempts.push({
                playerName: previous.playerName,
                status: 'lost_lottery',
                timestamp: previous.timestamp || Date.now()
            });
        }

        const payload = {
            playerName: name,
            teamName: teamName,
            timestamp: Date.now(),
            status: tentative ? 'tentative' : 'confirmed'
        };
        if (attempts.length) payload.attempts = attempts;

        return db.ref('draft/nominations/round' + round + '/' + state.teamId).set(payload);
    }

    // 仮で出す（確認なし。何度でも差し替えられる）
    function submitTentative() {
        const name = document.getElementById('player-name').value.trim();
        if (!name) {
            D.toast('選手名を入力してください', 'danger');
            return;
        }
        if (D.isActive(myNomination())) {
            D.toast('確定済みのため変更できません', 'danger');
            return;
        }

        const btn = document.getElementById('btn-tentative');
        btn.disabled = true;
        writeNomination(name, true)
            .then(() => {
                document.getElementById('player-name').value = '';
                poolFilter = '';
                document.getElementById('pool-search').value = '';
                renderPool();
                renderWarnings();
                D.toast('「' + name + '」を仮で出しました', 'info');
            })
            .catch(err => D.toast('エラー: ' + err.message, 'danger', 6000))
            .then(() => { btn.disabled = false; });
    }

    // 確定の確認モーダルを出す
    function submitNomination() {
        const input = document.getElementById('player-name').value.trim();
        const current = myNomination();
        // 入力が空でも、仮出し中ならそれを確定できる
        const name = input || (D.isTentative(current) ? current.playerName : '');

        if (!name) {
            D.toast('選手名を入力してください', 'danger');
            return;
        }
        if (D.isActive(current)) {
            D.toast('確定済みのため変更できません', 'danger');
            return;
        }

        pendingConfirmName = name;
        document.getElementById('confirm-round').textContent = state.currentRound;
        document.getElementById('confirmPlayerName').textContent = name;
        document.getElementById('confirm-warnings').innerHTML = warningHtml(collectWarnings(name));

        bootstrap.Modal.getOrCreateInstance(document.getElementById('confirmModal')).show();
    }

    function confirmNomination() {
        const name = pendingConfirmName;
        if (!name) return;

        const btn = document.getElementById('btn-confirm');
        btn.disabled = true;

        writeNomination(name, false)
            .then(() => {
                document.getElementById('player-name').value = '';
                poolFilter = '';
                document.getElementById('pool-search').value = '';
                renderPool();
                renderWarnings();
                const modal = bootstrap.Modal.getInstance(document.getElementById('confirmModal'));
                if (modal) modal.hide();
                D.toast('「' + name + '」で確定しました', 'success');
                pendingConfirmName = '';
            })
            .catch(err => D.toast('エラー: ' + err.message, 'danger', 6000))
            .then(() => { btn.disabled = false; });
    }

    /* ---------- 結果一覧 ---------- */

    function showResults() {
        D.renderResultsGrid(
            document.getElementById('results-container'),
            state.teams, state.nominations, state.settings.totalRounds
        );
        bootstrap.Modal.getOrCreateInstance(document.getElementById('resultsModal')).show();
    }

    /* ---------- localStorage（プライベートモード対策） ---------- */

    function safeStorageGet(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }

    function safeStorageSet(key, value) {
        try { localStorage.setItem(key, value); } catch (e) { /* 無視 */ }
    }

    function safeStorageRemove(key) {
        try { localStorage.removeItem(key); } catch (e) { /* 無視 */ }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
