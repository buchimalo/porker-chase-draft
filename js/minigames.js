// js/minigames.js — ポーカー以外の抽選（封筒オープン・あみだくじ・福引ガラガラ・ビーチフラッグ）
//
// 進行役が抽選のたびに種類を選ぶ。Showdown.deal / Showdown.play を包んで、
// packet.kind で振り分ける（kind がない・poker のときは今までどおりポーカー）。
// 勝者は配る時点で決めておき、演出はそれを見せるだけ。同じ packet を渡せば、
// 進行役のボードでも観戦の指名シートでも同じ演出になる。
//
// packet には必ず hands と winner を入れる（データベースの規則が live/showdown の
// packet にこの2つを求めているため）。hands はチームの並び（{ team }）として使う。
(function (global) {
    'use strict';

    const S = global.Showdown;
    if (!S) return;

    const KINDS = {
        poker: { title: 'ポーカー勝負', short: 'ポーカー', icon: '🃏', note: 'カードの役で勝負' },
        envelope: { title: '封筒オープン', short: '封筒', icon: '✉️', note: '封筒を1通ずつ開けます。「交渉権確定」が入っていたら勝ち' },
        amida: { title: 'あみだくじ', short: 'あみだ', icon: '🪜', note: '線をたどって「当たり」に着いたら勝ち' },
        garapon: { title: '福引ガラガラ', short: 'ガラガラ', icon: '🔔', note: '自分の色の玉が出たら勝ち（白玉はもう一回）' },
        flag: { title: 'ビーチフラッグ', short: 'フラッグ', icon: '🚩', note: '旗を取ったネコのチームが勝ち' }
    };
    const ORDER = ['poker', 'envelope', 'amida', 'garapon', 'flag'];

    const origDeal = S.deal;
    const origPlay = S.play;

    /* ---------- 小物 ---------- */

    const wait = ms => new Promise(r => setTimeout(r, ms));
    function D() { return global.Draft; }
    function esc(s) { return D() ? D().esc(s) : String(s); }
    function color(team) { return D() ? D().teamColor(team) : '#63b3ff'; }
    function avatar(team) { return D() ? D().avatarHtml(team) : ''; }
    function shuffle(list) {
        const a = list.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }
    function teamsOf(packet) { return packet.hands.map(h => h.team); }
    function winnerIndex(packet) { return packet.hands.findIndex(h => h.team.id === packet.winner.id); }
    function tag(team) {
        return '<span class="mg-tag" style="--team-color:' + color(team) + '">' + avatar(team) +
            '<span class="mg-tag-t">' + esc(team.name) + '</span></span>';
    }

    // 見出し・説明・紙吹雪は showdown.js のものを使う（見た目をそろえる）
    const ui = S.ui || {};
    function setBanner(banner, cls, parts) {
        banner.className = 'showdown-banner' + (cls ? ' ' + cls : '');
        if (ui.setBanner && Array.isArray(parts)) ui.setBanner(banner, parts);
        else banner.textContent = Array.isArray(parts) ? parts.join(' ') : (parts || '');
    }
    function setNote(note, main, sub) {
        if (ui.setNote) ui.setNote(note, main, sub);
        else note.textContent = main + (sub ? ' ' + sub : '');
    }

    function begin(packet, els) {
        const kind = packet.kind || 'poker';
        const modal = els.stage.closest('.modal');
        const title = modal && modal.querySelector('.modal-title');
        if (title && KINDS[kind]) title.textContent = '【抽選】 ' + KINDS[kind].title;
        els.stage.dataset.kind = kind;
        ORDER.forEach(k => els.board.classList.remove('sd-kind-' + k));
        els.board.classList.toggle('is-mg', kind !== 'poker');
        if (kind !== 'poker') els.board.classList.add('sd-kind-' + kind);
        els.banner.className = 'showdown-banner';
        els.banner.textContent = '';
        els.stage.classList.remove('is-flash', 'is-shake', 'is-rolling', 'is-objection');
        els.stage.querySelectorAll('.sd-confetti').forEach(c => c.remove());
        if (kind !== 'poker') els.board.innerHTML = '';
    }

    function flash(stage) {
        stage.classList.add('is-flash', 'is-shake');
        setTimeout(() => stage.classList.remove('is-flash', 'is-shake'), 500);
    }

    // 決着（どの抽選も同じ締め方）
    function finale(packet, els, sound, head, sub) {
        const w = packet.winner;
        setBanner(els.banner, 'is-win', [head, w.name]);
        fitOneLine(els.banner);
        setNote(els.note, w.name + ' が交渉権を獲得！', sub);
        if (ui.revealNote) ui.revealNote(els.note);
        if (sound) S.sfx.win();
        S.confetti(els.stage, 2800, true);
    }

    // 決着の見出しはリボン帯の中で1行に収める（PC・中間幅）。入らなければ文字を縮める
    function fitOneLine(banner) {
        requestAnimationFrame(() => {
            const wrap = banner.querySelector('.bn-wrap');
            if (!wrap) return;
            wrap.style.whiteSpace = 'nowrap';
            // PC では帯を幅の約2/3までにして、両脇のキラキラを出す
            const wide = banner.clientWidth >= 700;
            const room = banner.clientWidth * (wide ? 0.66 : banner.clientWidth >= 440 ? 0.86 : 1) - 4;
            const need = wrap.scrollWidth;
            if (wide) banner.classList.remove('is-wide');
            if (need <= room) return;
            const k = room / need;
            wrap.querySelectorAll('.bn').forEach(c => {
                c.style.fontSize = Math.max(24, Math.floor(parseFloat(getComputedStyle(c).fontSize) * k)) + 'px';
            });
        });
    }

    async function countdown(els, sound, label, what) {
        setBanner(els.banner, 'is-countdown', label);
        els.stage.classList.add('is-rolling');
        if (sound) S.sfx.drumroll(2.9);
        await wait(900);
        // 何の数字かは、数字のすぐ上に小さく添える（説明の欄は空けて、数字と重ならないように）
        els.note.textContent = '';
        for (let n = 3; n >= 1; n--) {
            els.banner.className = 'showdown-banner is-countdown is-digit';
            els.banner.innerHTML = (what ? '<span class="cd-cap">' + esc(what) + '</span>' : '') + n;
            if (sound) S.sfx.countdown(3 - n);
            await wait(620);
        }
        els.stage.classList.remove('is-rolling');
        if (sound && S.sfx.drumrollStop) S.sfx.drumrollStop();
    }

    /* ============================================================
       封筒オープン
       ============================================================ */

    function dealEnvelope(teams) {
        const winner = teams[Math.floor(Math.random() * teams.length)];
        const wi = teams.indexOf(winner);
        const losers = shuffle(teams.map((t, i) => i).filter(i => i !== wi));
        // 最後の2通は「運命の2通」。どちらを先に開けるかは半々
        const pre = losers.slice(0, Math.max(0, teams.length - 2));
        const last = losers.slice(pre.length);
        const pair = Math.random() < 0.5 ? last.concat([wi]) : [wi].concat(last);
        return { kind: 'envelope', hands: teams.map(t => ({ team: t })), winner, order: pre.concat(pair) };
    }

    function envelopeHtml(team, i) {
        return '<div class="mg-env-slot" data-i="' + i + '">' +
            '<div class="mg-env">' +
            '<div class="mg-env-paper"><b></b></div>' +
            '<div class="mg-env-body"></div>' +
            '<div class="mg-env-flap"></div>' +
            '<div class="mg-env-seal">封</div>' +
            '</div>' + tag(team) + '</div>';
    }

    async function playEnvelope(packet, els, sound) {
        const teams = teamsOf(packet);
        const wi = winnerIndex(packet);
        const box = document.createElement('div');
        box.className = 'mg-envs';
        box.innerHTML = teams.map(envelopeHtml).join('');
        els.board.appendChild(box);
        const slots = Array.from(box.querySelectorAll('.mg-env-slot'));

        els.note.textContent = '封筒を配ります…';
        for (const s of slots) {
            s.classList.add('is-in');
            if (sound) S.sfx.deal();
            await wait(260);
        }
        await wait(500);

        async function open(i, big) {
            const s = slots[i];
            const win = i === wi;
            s.querySelector('.mg-env-paper b').textContent = win ? '当たり' : 'ハズレ';
            s.classList.add('is-open', win ? 'is-win' : 'is-lose');
            if (sound) (win ? S.sfx.made() : S.sfx.flip());
            if (big) flash(els.stage);
            await wait(win ? 900 : 700);
        }

        const order = packet.order;
        const pre = order.slice(0, Math.max(0, order.length - 2));
        const pair = order.slice(pre.length);

        for (let k = 0; k < pre.length; k++) {
            const i = pre[k];
            setBanner(els.banner, 'is-tense', [teams[i].name, 'の封筒…']);
            els.note.textContent = '残り ' + (order.length - k) + ' 通';
            slots[i].classList.add('is-focus');
            await wait(900);
            slots[i].classList.remove('is-focus');
            await open(i, false);
        }

        // 運命の2通
        pair.forEach(i => slots[i].classList.add('is-final'));
        els.note.textContent = '残り 2 通。どちらかに「交渉権確定」';
        await countdown(els, sound, '運命の2通', '開封まで');
        const first = pair[0], second = pair[1];
        slots[first].classList.add('is-focus');
        setBanner(els.banner, 'is-open', [teams[first].name, 'オープン！']);
        await wait(400);
        slots[first].classList.remove('is-focus');
        await open(first, true);
        if (first !== wi) {
            if (sound) S.sfx.lose();
            setBanner(els.banner, 'is-tense', ['ということは…']);
            await wait(1100);
            await open(second, true);
        } else {
            await wait(300);
            await open(second, false);
        }
        pair.forEach(i => slots[i].classList.remove('is-final'));
        slots.forEach((s, i) => s.classList.toggle('is-out', i !== wi));
        finale(packet, els, sound, '交渉権確定！', first === wi ? '運命の2通、先に開けた方が当たり' : '運命の2通、最後に残った方が当たり');
    }

    /* ============================================================
       あみだくじ
       ============================================================ */

    const AMIDA_LEVELS = 10;

    function amidaEnd(n, rungs, start) {
        let c = start;
        for (let l = 0; l < AMIDA_LEVELS; l++) {
            if (rungs.some(r => r[0] === l && r[1] === c)) c += 1;
            else if (rungs.some(r => r[0] === l && r[1] === c - 1)) c -= 1;
        }
        return c;
    }

    function dealAmida(teams) {
        const n = teams.length;
        const winner = teams[Math.floor(Math.random() * teams.length)];
        const wi = teams.indexOf(winner);
        let rungs = [];
        for (let tries = 0; tries < 300; tries++) {
            rungs = [];
            for (let l = 0; l < AMIDA_LEVELS; l++) {
                for (let c = 0; c < n - 1; c++) {
                    const prev = rungs.some(r => r[0] === l && r[1] === c - 1);
                    const above = rungs.some(r => r[0] === l - 1 && r[1] === c);
                    if (!prev && !above && Math.random() < (n === 2 ? 0.55 : 0.45)) rungs.push([l, c]);
                }
            }
            // 隣どうしの線は、どこかで必ず1本はつなぐ
            let ok = true;
            for (let c = 0; c < n - 1; c++) if (!rungs.some(r => r[1] === c)) ok = false;
            if (ok && rungs.length >= (n === 2 ? 4 : Math.max(6, 2 * (n - 1)))) break;
        }
        const prize = amidaEnd(n, rungs, wi);
        // たどる順番: 勝者は1番目にしない（すぐ終わらないように）
        const losers = shuffle(teams.map((t, i) => i).filter(i => i !== wi));
        const pos = n <= 2 ? 1 : 1 + Math.floor(Math.random() * (n - 1));
        const order = losers.slice(0, pos).concat([wi]).concat(losers.slice(pos));
        return { kind: 'amida', hands: teams.map(t => ({ team: t })), winner, rungs, prize, order };
    }

    async function playAmida(packet, els, sound) {
        const teams = teamsOf(packet);
        const n = teams.length;
        const wi = winnerIndex(packet);
        // 列の位置は割合で決める（名札・札・線で共通）
        const MF = n <= 2 ? 0.25 : 0.1;
        const fx = teams.map((t, i) => n === 1 ? 0.5 : MF + i * (1 - 2 * MF) / (n - 1));

        const box = document.createElement('div');
        box.className = 'mg-amida';
        box.style.setProperty('--n', n);
        box.innerHTML =
            '<div class="mg-amida-tops">' + teams.map((t, i) =>
                '<div class="mg-amida-top" style="left:' + (fx[i] * 100) + '%">' + tag(t) + '</div>').join('') + '</div>' +
            '<div class="mg-amida-board">' +
            '<svg><g class="mg-amida-lines"></g><g class="mg-amida-trace"></g></svg>' +
            '<span class="mg-amida-pin"></span>' +
            '</div>' +
            '<div class="mg-amida-bots">' + teams.map((t, i) =>
                '<div class="mg-amida-bot" data-c="' + i + '" style="left:' + (fx[i] * 100) + '%"><b>？</b></div>').join('') + '</div>';
        els.board.appendChild(box);
        const boardEl0 = box.querySelector('.mg-amida-board');
        const W = Math.max(200, boardEl0.clientWidth || 600), H = Math.max(120, boardEl0.clientHeight || 220);
        const xs = fx.map(f => f * W);
        const top = 12, bottom = H - 12;
        const ly = l => top + (l + 1) * (bottom - top) / (AMIDA_LEVELS + 1);
        let lines = '';
        xs.forEach(x => { lines += '<line x1="' + x + '" y1="' + top + '" x2="' + x + '" y2="' + bottom + '"/>'; });
        packet.rungs.forEach(r => {
            lines += '<line x1="' + xs[r[1]] + '" y1="' + ly(r[0]) + '" x2="' + xs[r[1] + 1] + '" y2="' + ly(r[0]) + '"/>';
        });
        const svg0 = box.querySelector('svg');
        svg0.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        svg0.setAttribute('preserveAspectRatio', 'none');
        box.querySelector('.mg-amida-lines').innerHTML = lines;
        els.note.textContent = 'あみだを描きます…';
        box.classList.add('is-in');
        if (sound) S.sfx.deal();
        await wait(1100);

        const svg = box.querySelector('svg');
        const traceG = box.querySelector('.mg-amida-trace');
        const pin = box.querySelector('.mg-amida-pin');
        const boardEl = box.querySelector('.mg-amida-board');

        function pathFor(start) {
            const pts = [[xs[start], top]];
            let c = start;
            for (let l = 0; l < AMIDA_LEVELS; l++) {
                const y = ly(l);
                if (packet.rungs.some(r => r[0] === l && r[1] === c)) { pts.push([xs[c], y]); c += 1; pts.push([xs[c], y]); }
                else if (packet.rungs.some(r => r[0] === l && r[1] === c - 1)) { pts.push([xs[c], y]); c -= 1; pts.push([xs[c], y]); }
            }
            pts.push([xs[c], bottom]);
            return { pts, end: c };
        }

        async function trace(i) {
            const { pts, end } = pathFor(i);
            const team = teams[i];
            const NS = 'http://www.w3.org/2000/svg';
            const poly = document.createElementNS(NS, 'g');
            poly.setAttribute('class', 'mg-amida-path');
            const casing = document.createElementNS(NS, 'polyline');
            casing.setAttribute('class', 'mg-amida-case');
            const line = document.createElementNS(NS, 'polyline');
            line.setAttribute('class', 'mg-amida-ink');
            [casing, line].forEach(p => p.setAttribute('points', pts.map(q => q.join(',')).join(' ')));
            line.style.stroke = color(team);
            poly.appendChild(casing);
            poly.appendChild(line);
            traceG.appendChild(poly);
            // 長さ（viewBox の単位）
            let len = 0;
            const seg = [];
            for (let k = 1; k < pts.length; k++) {
                const d = Math.abs(pts[k][0] - pts[k - 1][0]) + Math.abs(pts[k][1] - pts[k - 1][1]);
                seg.push(d); len += d;
            }
            [casing, line].forEach(p => {
                p.setAttribute('pathLength', String(len));
                p.style.strokeDasharray = len;
                p.style.strokeDashoffset = len;
            });
            pin.style.setProperty('--team-color', color(team));
            pin.innerHTML = avatar(team);
            pin.classList.add('on');
            const dur = 2300;
            const t0 = performance.now();
            let lastTurn = 0;
            await new Promise(res => {
                (function frame(now) {
                    const u = Math.min(1, (now - t0) / dur);
                    const d = u * len;
                    casing.style.strokeDashoffset = line.style.strokeDashoffset = String(len - d);
                    let acc = 0, k = 0;
                    while (k < seg.length - 1 && acc + seg[k] < d) { acc += seg[k]; k++; }
                    const f = seg[k] ? (d - acc) / seg[k] : 1;
                    const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f;
                    const y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f;
                    pin.style.left = (x / W * 100) + '%';
                    pin.style.top = (y / H * 100) + '%';
                    if (k !== lastTurn) { lastTurn = k; if (sound && pts[k][1] === pts[k + 1][1]) S.sfx.flip(); }
                    if (u < 1) requestAnimationFrame(frame); else res();
                })(t0);
            });
            pin.classList.remove('on');
            [casing, line].forEach(p => { p.style.strokeDasharray = 'none'; });
            return { end, poly };
        }

        const order = packet.order;
        for (let k = 0; k < order.length; k++) {
            const i = order[k];
            const last = order.length - k === 1;
            setBanner(els.banner, 'is-tense', [teams[i].name, 'の線をたどる…']);
            els.note.textContent = last ? '最後の1本' : (k + 1) + ' 本目';
            box.querySelectorAll('.mg-amida-top')[i].classList.add('is-focus');
            const { end, poly } = await trace(i);
            box.querySelectorAll('.mg-amida-top')[i].classList.remove('is-focus');
            const bot = box.querySelector('.mg-amida-bot[data-c="' + end + '"]');
            bot.style.setProperty('--team-color', color(teams[i]));
            if (i === wi) {
                poly.classList.add('is-win');
                traceG.appendChild(poly);
                box.classList.add('is-done');
                bot.classList.add('is-hit');
                bot.querySelector('b').textContent = '当たり';
                box.querySelectorAll('.mg-amida-top')[i].classList.add('is-win');
                flash(els.stage);
                break;
            }
            bot.classList.add('is-miss');
            bot.querySelector('b').textContent = 'ハズレ';
            poly.classList.add('is-out');
            box.querySelectorAll('.mg-amida-top')[i].classList.add('is-out');
            if (sound) S.sfx.lose();
            await wait(700);
        }
        box.querySelectorAll('.mg-amida-top').forEach((el, i) => { if (i !== wi) el.classList.add('is-out'); });
        // 開けていない下の札も「ハズレ」にしておく
        box.querySelectorAll('.mg-amida-bot:not(.is-hit):not(.is-miss)').forEach(bot => {
            bot.classList.add('is-miss');
            bot.querySelector('b').textContent = 'ハズレ';
        });
        finale(packet, els, sound, '当たり！', 'あみだの線がつないだ交渉権');
    }

    /* ============================================================
       福引ガラガラ
       ============================================================ */

    function dealGarapon(teams) {
        const winner = teams[Math.floor(Math.random() * teams.length)];
        const wi = teams.indexOf(winner);
        const losers = teams.map((t, i) => i).filter(i => i !== wi);
        const seq = [];
        const whites = Math.floor(Math.random() * 3);   // 0〜2回は白玉
        for (let k = 0; k < whites; k++) seq.push({ type: 'white' });
        // ときどき、別のチームの玉が受け皿から転がり落ちる（ノーカウント）
        if (losers.length && Math.random() < 0.4) {
            const fake = { type: 'fake', team: losers[Math.floor(Math.random() * losers.length)] };
            seq.splice(Math.floor(Math.random() * (seq.length + 1)), 0, fake);
        }
        seq.push({ type: 'win', team: wi });
        return { kind: 'garapon', hands: teams.map(t => ({ team: t })), winner, seq };
    }

    const DRUM_SVG =
        '<svg class="mg-drum-svg" viewBox="0 0 200 200">' +
        '<polygon points="58,14 142,14 186,58 186,142 142,186 58,186 14,142 14,58" fill="#e0302f" stroke="#2d2a2e" stroke-width="8" stroke-linejoin="round"/>' +
        '<polygon points="70,36 130,36 164,70 164,130 130,164 70,164 36,130 36,70" fill="#ff6b5e" stroke="#2d2a2e" stroke-width="4" stroke-linejoin="round" opacity=".9"/>' +
        '<g stroke="#ffd23e" stroke-width="6" stroke-linecap="round"><line x1="100" y1="36" x2="100" y2="164"/><line x1="36" y1="100" x2="164" y2="100"/></g>' +
        '<circle cx="100" cy="100" r="18" fill="#ffd23e" stroke="#2d2a2e" stroke-width="6"/>' +
        '</svg>';

    async function playGarapon(packet, els, sound) {
        const teams = teamsOf(packet);
        const box = document.createElement('div');
        box.className = 'mg-gara';
        box.innerHTML =
            '<div class="mg-gara-machine">' +
            '<div class="mg-gara-drum">' + DRUM_SVG + '</div>' +
            '<div class="mg-gara-stand"></div>' +
            '<div class="mg-gara-handle"><i></i></div>' +
            '<div class="mg-gara-chute"></div>' +
            '<div class="mg-gara-tray"></div>' +
            '<div class="mg-gara-ball"></div>' +
            '</div>' +
            '<div class="mg-gara-legend">' +
            '<div class="mg-gara-rule"><span class="mg-ball is-white"></span>白玉はもう一回</div>' +
            teams.map((t, i) => '<div class="mg-gara-row" data-i="' + i + '"><span class="mg-ball" style="--ball:' + color(t) + '"></span>' + tag(t) + '</div>').join('') +
            '<div class="mg-gara-hist"><span class="mg-gara-hist-l">出た玉</span></div>' +
            '</div>';
        els.board.appendChild(box);
        const ball = box.querySelector('.mg-gara-ball');
        const rows = Array.from(box.querySelectorAll('.mg-gara-row'));
        const hist = box.querySelector('.mg-gara-hist');
        function record(entry) {
            const b = document.createElement('span');
            b.className = 'mg-ball' + (entry.type === 'white' ? ' is-white' : '') + (entry.type === 'fake' ? ' is-void' : '') + (entry.type === 'win' ? ' is-hit' : '');
            if (entry.type !== 'white') b.style.setProperty('--ball', color(teams[entry.team]));
            hist.appendChild(b);
            hist.classList.add('on');
        }
        els.note.textContent = '自分の色の玉が出たら勝ち';
        await wait(900);

        async function turn(entry, isLast) {
            ball.className = 'mg-gara-ball';
            ball.style.removeProperty('--ball');
            ball.textContent = '';
            box.querySelectorAll('.mg-gara-poro').forEach(e => e.remove());
            box.classList.remove('is-spinning');
            void box.offsetWidth;
            box.classList.add('is-spinning');
            // ガラガラ…
            for (let k = 0; k < 10; k++) {
                if (sound) S.sfx.deal();
                await wait(isLast ? 170 : 120);
            }
            box.classList.remove('is-spinning');
            if (entry.type === 'white') {
                ball.classList.add('is-white', 'is-out');
            } else {
                ball.style.setProperty('--ball', color(teams[entry.team]));
                ball.classList.add('is-out');
                if (entry.type === 'fake') ball.classList.add('is-fake');
                if (entry.type === 'win') ball.classList.add('is-win');
            }
            if (sound) S.sfx.flip();
            await wait(900);
            record(entry);
        }

        const seq = packet.seq;
        for (let k = 0; k < seq.length; k++) {
            const e = seq[k];
            const isLast = k === seq.length - 1;
            if (isLast && seq.length > 1) {
                await countdown(els, sound, '次の玉は…', '玉が出るまで');
            } else {
                setBanner(els.banner, 'is-tense', [(k + 1) + '回目', 'ガラガラ…']);
            }
            await turn(e, isLast);
            if (e.type === 'white') {
                setBanner(els.banner, 'is-tense', ['白玉！', 'もう一回']);
                els.note.textContent = 'ハズレの白玉。もう一回まわします';
                if (sound) S.sfx.lose();
                await wait(1300);
            } else if (e.type === 'fake') {
                const t = teams[e.team];
                rows[e.team].classList.add('is-focus');
                setBanner(els.banner, 'is-tense', [t.name, 'の玉！？']);
                els.note.textContent = '…と思ったら、受け皿から転がって…';
                await wait(1100);
                ball.classList.add('is-drop');
                const poro = document.createElement('span');
                poro.className = 'mg-gara-poro';
                poro.textContent = 'ポロッ';
                box.querySelector('.mg-gara-machine').appendChild(poro);
                if (sound) S.sfx.objection();
                setBanner(els.banner, 'is-objection', ['落ちたー！', 'ノーカウント']);
                els.note.textContent = '受け皿に残らなかったのでノーカウント';
                rows[e.team].classList.remove('is-focus');
                await wait(1700);
            } else {
                rows[e.team].classList.add('is-win');
                rows.forEach((r, i) => { if (i !== e.team) r.classList.add('is-out'); });
                setBanner(els.banner, 'is-open', [teams[e.team].name, 'の玉！']);
                flash(els.stage);
                await wait(700);
            }
        }
        finale(packet, els, sound, '大当たり！', 'カランカラン！ 鐘が鳴った');
    }

    /* ============================================================
       ビーチフラッグ
       ============================================================ */

    function dealFlag(teams) {
        const n = teams.length;
        const winner = teams[Math.floor(Math.random() * teams.length)];
        const wi = teams.indexOf(winner);
        const losers = teams.map((t, i) => i).filter(i => i !== wi);
        const rival = losers.length ? losers[Math.floor(Math.random() * losers.length)] : -1;
        // どこまで届くか（1 = 旗）。勝者とライバルは最後に並んで飛びつく
        const reach = teams.map((t, i) => i === wi ? 1 : i === rival ? 0.97 : 0.62 + Math.random() * 0.22);
        const phase = teams.map(() => Math.random() * Math.PI * 2);
        // 出だし: 勝者が出遅れることもある
        const start = teams.map((t, i) => i === wi ? (Math.random() < 0.5 ? 0.82 : 1.05) : 0.9 + Math.random() * 0.25);
        return { kind: 'flag', hands: teams.map(t => ({ team: t })), winner, rival, reach, phase, start, n };
    }

    async function playFlag(packet, els, sound) {
        const teams = teamsOf(packet);
        const n = teams.length;
        const wi = winnerIndex(packet);
        const rival = packet.rival;
        const R = global.Roulette;
        const cat = (i, pose) => (R && R.poseSvg) ? R.poseSvg(i, pose) : '';

        const box = document.createElement('div');
        box.className = 'mg-flag';
        box.innerHTML =
            '<div class="mg-flag-sea"></div>' +
            '<div class="mg-flag-pole"><i></i></div>' +
            '<div class="mg-flag-dust"><i></i><i></i><i></i><i></i></div>' +
            teams.map((t, i) => '<div class="mg-flag-cat" data-i="' + i + '" style="--team-color:' + color(t) + '">' +
                '<div class="mg-flag-body">' + cat(i, 'ready') + '</div>' + tag(t) + '</div>').join('');
        els.board.appendChild(box);
        const cats = Array.from(box.querySelectorAll('.mg-flag-cat'));
        const pole = box.querySelector('.mg-flag-pole');

        // スタート位置（下に横並び）と旗の位置（上の中央）
        const SM = n <= 3 ? (box.clientWidth < 420 ? 16 : 18) : 12;
        const sx = i => n === 1 ? 50 : SM + i * (100 - 2 * SM) / (n - 1);
        const flagX = 50, flagY = 26, startY = 82;
        function place(i, x, y) {
            cats[i].style.left = x + '%';
            cats[i].style.top = y + '%';
        }
        cats.forEach((c, i) => { place(i, sx(i), startY); c.classList.add('is-lying'); });
        els.note.textContent = '旗に背を向けて、うつぶせで待機…';
        await wait(1200);

        setBanner(els.banner, 'is-tense', ['ヘッズダウン…']);
        await wait(1000);
        setBanner(els.banner, 'is-countdown', ['ピーッ！']);
        if (sound) S.sfx.countdown(2);
        cats.forEach(c => c.classList.remove('is-lying'));
        flash(els.stage);
        await wait(300);
        els.banner.className = 'showdown-banner is-tense';
        els.banner.textContent = '';
        setBanner(els.banner, 'is-tense', ['走れー！']);
        els.note.textContent = '';

        // 狭い画面では名札を頭の上に出して避けるので、段差はつけない
        const narrow = box.clientWidth < 420;
        const stag = narrow ? 0 : 12;
        // 狭い画面: 旗の真下を走るネコ以外の名札を頭の上に出す（旗の竿とも重ならない）
        if (narrow) cats.forEach((c, i) => c.classList.toggle('tag-up', n >= 5 && i % 2 === 1));
        // 狭い画面では、旗に向かうふたりの間を広くあけ、ほかのネコは自分のレーンからあまり出ない
        const gapX = narrow ? 34 : 14, pull = narrow ? 0 : 0.5;
        const dur = 3600;
        const t0 = performance.now();
        let lastPose = -1;
        await new Promise(res => {
            (function frame(now) {
                const u = Math.min(1, (now - t0) / dur);
                const step = Math.floor((now - t0) / 140) % 2;
                cats.forEach((c, i) => {
                    // 出だしの差 → 中盤 → 最後に飛びつく
                    const st = packet.start[i];
                    const k = Math.min(1, Math.pow(u, st));
                    const wob = Math.sin(u * 9 + packet.phase[i]) * 0.035 * (1 - u);
                    const p = Math.max(0, Math.min(1, k * packet.reach[i] + wob));
                    // 旗に向かうふたりは、飛びつくまでは少し離れて走る（名札が重ならないように）
                    const fin = i === wi || i === rival;
                    const side = sx(i) < flagX - 1 ? -1 : sx(i) > flagX + 1 ? 1 : 0;
                    const tx = fin ? flagX + side * (u > 0.86 ? 4 : gapX) : sx(i) + (flagX - sx(i)) * pull;
                    const x = sx(i) + (tx - sx(i)) * p;
                    const y = startY + (flagY + 6 - startY) * p + (n >= 3 && i % 2 ? stag : 0);
                    place(i, x, y);
                    if (step !== lastPose) {
                        const body = c.querySelector('.mg-flag-body');
                        const pose = u > 0.86 && (i === wi || i === rival) ? 'fall' : (step ? 'run1' : 'run2');
                        if (body.dataset.pose !== pose) { body.innerHTML = cat(i, pose); body.dataset.pose = pose; }
                    }
                });
                if (step !== lastPose) { lastPose = step; if (sound && u < 0.85) S.sfx.deal(); }
                if (u > 0.2 && u < 0.86) {
                    let lead = 0, best = -1;
                    cats.forEach((c, i) => { const v = Math.min(1, Math.pow(u, packet.start[i])) * packet.reach[i]; if (v > best) { best = v; lead = i; } });
                    const msg = teams[lead].name + ' が先行！';
                    if (els.note.textContent !== msg) els.note.textContent = msg;
                } else if (u >= 0.86 && els.note.textContent.indexOf('先行') >= 0) {
                    els.note.textContent = '同時に飛びついた！';
                }
                if (u > 0.86 && !box.classList.contains('is-dive')) {
                    box.classList.add('is-dive');
                    setBanner(els.banner, 'is-countdown', ['飛びついたー！']);
                }
                if (u < 1) requestAnimationFrame(frame); else res();
            })(t0);
        });

        // 砂煙で見えない
        box.classList.add('is-dust');
        if (sound) S.sfx.slam(3);
        els.note.textContent = '砂煙で見えない…！ 旗を取ったのは…';
        await countdown(els, sound, '砂煙で見えない…', '砂煙が晴れるまで');
        box.classList.remove('is-dust');
        box.classList.add('is-clear');
        cats.forEach((c, i) => {
            const body = c.querySelector('.mg-flag-body');
            body.innerHTML = cat(i, i === wi ? 'win' : (i === rival ? 'dizzy' : 'lose'));
            c.classList.toggle('is-win', i === wi);
            c.classList.toggle('is-out', i !== wi);
        });
        // 旗は勝者の手に。ライバルは旗の横で目を回し、ほかのネコは少し手前で止まる
        place(wi, flagX, flagY + 14);
        // ほかのネコは下の段に等間隔で並べる（名札が重ならないよう、多いときは高さを互い違いに）
        const others = teams.map((t, i) => i).filter(i => i !== wi).sort((a, b) => sx(a) - sx(b));
        const m = others.length;
        others.forEach((i, k) => {
            const x = m === 1 ? (sx(i) < flagX ? 24 : 76) : 10 + (k + 0.5) * 80 / m;
            place(i, x, 74 + (m > 2 ? (k % 2) * 10 : 6));
        });
        pole.classList.add('is-taken');
        setBanner(els.banner, 'is-open', [teams[wi].name, 'が旗を取った！']);
        flash(els.stage);
        await wait(800);
        finale(packet, els, sound, 'フラッグ獲得！', rival >= 0 ? teams[rival].name + ' と同時に飛びついて、わずかに先' : '');
    }

    /* ============================================================
       振り分け
       ============================================================ */

    const DEAL = { envelope: dealEnvelope, amida: dealAmida, garapon: dealGarapon, flag: dealFlag };
    const PLAY = { envelope: playEnvelope, amida: playAmida, garapon: playGarapon, flag: playFlag };

    function deal(teams, options) {
        const opts = options || {};
        const kind = DEAL[opts.kind] ? opts.kind : 'poker';
        if (kind === 'poker') {
            const p = origDeal(teams, opts);
            p.kind = 'poker';
            return p;
        }
        return DEAL[kind](teams);
    }

    async function play(packet, els, opts) {
        const o = opts || {};
        const sound = o.sound !== false;
        begin(packet, els);
        if (!packet.kind || packet.kind === 'poker' || !PLAY[packet.kind]) return origPlay(packet, els, opts);
        return PLAY[packet.kind](packet, els, sound);
    }

    S.deal = deal;
    S.play = play;
    S.KINDS = KINDS;
    S.KIND_ORDER = ORDER;
})(window);
