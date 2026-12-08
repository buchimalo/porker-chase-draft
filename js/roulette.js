// js/roulette.js — ルーレット枠の抽選（ぶちネコの短距離レース）
//
// 指名で「ルーレット枠」を選んだチームのために、出目の選手をネコに見立てて走らせ、
// 1着になった選手をそのまま獲得させる。
//
// 当選者は呼び出し側が先に均等ランダムで決めている。ここはその結果になるように
// 走り方（こける・猛ダッシュ・抜きつ抜かれつ）を組み立てるだけで、勝敗は変えない。
// ゴールの時刻は固定なので、音を切っている端末でも進行役と同じ瞬間に決着する。
//
// 呼び出し側（main.js / core.js）との約束は以前のルーレット盤と同じ:
//   render(host, items) / spin(host, items, winnerIndex, opts) / highlight(...)
(function (global) {
    'use strict';

    /* ---------- 色 ---------- */

    // ゼッケン・レーン名の色。毛色（SKINS）と同じ並び
    const COLORS = ['#ffa53a', '#6fa4ec', '#8d9197', '#cfae3e', '#ff8fb3', '#3ddc97', '#b98cff', '#ff7a59'];
    // ネコの毛色。走っていても見分けられるよう、1匹ずつ変える
    const SKINS = ['#ffd6a8', '#cfe2ff', '#e4e5ea', '#fff0b0', '#ffd6e4', '#cdf3df', '#e6d7ff', '#ffd2c6'];

    /* ---------- 時間 ---------- */

    const BGM_SRC = 'sounds/roulette-bgm.mp3';
    const GO_MS = 840;          // 3・2・1 が終わって走り出す
    const FINISH_MS = 16900;    // BGM の決めの位置。ここで 1着がゴールする
    const K = 96;               // 走りの解像度（区間の数）

    /* ---------- 小物 ---------- */

    function esc(str) {
        return String(str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }
    function rand(a, b) { return a + Math.random() * (b - a); }
    function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function ease(u) { return u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }

    /* ============================================================
       ぶちネコ（「順位抽選ルーレット」から移植）
       ============================================================ */

    const LINE = '#2b0a0a';
    const INK = '#2d2a2e';
    let uid = 0;

    const EAR_L = 'M184 238C185 219 190 199 196 183C197 180 200 180 202 181C216 187 229 195 240 206';
    const EAR_R = 'M418 238C417 219 412 199 406 183C405 180 402 180 400 181C386 187 373 195 362 206';
    const MOUTH = 'M282.5 414.5C290 414 297 411.5 302 411C307 411.5 314 414 321.5 414.5C321 432 314 443 302 443C290 443 283 432 282.5 414.5Z';
    const ARMP = 'M94 360L138 430L156 413L120 352Z';

    function heart(x, y) {
        return '<path transform="translate(' + x + ' ' + y + ')" fill="#fda0bd" d="M0 8C-5 3-10 0-10-4.5C-10-9-4-10 0-5.5C4-10 10-9 10-4.5C10 0 5 3 0 8Z"/>';
    }

    function arm(held, skin) {
        return '<g stroke-linejoin="round"><path d="M94 360L135 427C137 431 140 431 143 429C149 426 153 421 156 416C157 413 157 411 155 408L120 352Z" fill="' + skin + '" stroke="' + LINE + '" stroke-width="6.6"/>' +
            (held || '') +
            '<circle cx="103.5" cy="339.5" r="21.5" fill="#fdeaf0" stroke="' + LINE + '" stroke-width="6.8"/>' +
            '<g fill="#fd8fb3"><ellipse cx="104.3" cy="343.8" rx="8.8" ry="6.6" transform="rotate(-8 104 344)"/>' +
            '<circle cx="91.5" cy="337.8" r="3.4"/><circle cx="99.4" cy="330.8" r="3.9"/><circle cx="109.8" cy="331" r="3.7"/></g></g>';
    }

    const MIC = '<g transform="translate(96 300) rotate(-12)"><rect x="-9" y="0" width="18" height="95" rx="9" fill="#5c5560" stroke="' + INK + '" stroke-width="5"/><circle cy="-6" r="28" fill="#d8d3df" stroke="' + INK + '" stroke-width="6"/><path d="M-18-16h36M-22-4h44M-18 8h36" stroke="#9c94a6" stroke-width="4"/></g>';
    const BOW = '<g transform="translate(372 190) rotate(18)"><path d="M0 0L-44-26Q-54 0-44 26ZM0 0L44-26Q54 0 44 26Z" fill="#ff8fb3" stroke="' + INK + '" stroke-width="6" stroke-linejoin="round"/><circle r="13" fill="#fff" stroke="' + INK + '" stroke-width="5"/></g>';
    const CAP = '<g transform="translate(301 222)"><path d="M-120 18C-118-60-60-96 0-96C66-96 120-58 120 18Z" fill="#6fa4ec" stroke="' + INK + '" stroke-width="7" stroke-linejoin="round"/><path d="M-120 18C-170 20-196 6-200-6C-170-14-140-8-118 4" fill="#ffa53a" stroke="' + INK + '" stroke-width="7" stroke-linejoin="round"/><circle cy="-96" r="12" fill="#ffa53a" stroke="' + INK + '" stroke-width="6"/><text y="-12" text-anchor="middle" font-family="Dela Gothic One,sans-serif" font-size="56" fill="#fff">B</text></g>';
    const SHADES = '<g><path d="M206 330h80q4 34-38 38q-40-2-42-38zM316 330h80q-2 36-42 38q-42-4-38-38z" fill="#2b1b26" stroke="' + INK + '" stroke-width="6" stroke-linejoin="round"/><path d="M286 336q15-8 30 0" fill="none" stroke="' + INK + '" stroke-width="7" stroke-linecap="round"/><path d="M222 342l20-8M332 342l20-8" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".5"/></g>';
    const ANGER = '<g transform="translate(445 215)" stroke="#e0302f" stroke-width="10" fill="none" stroke-linecap="round"><path d="M-24-8q15 0 15-15M8-24q0 15 15 15M24 8q-15 0-15 15M-8 24q0-15-15-15"/></g>';

    // ゼッケン（胸の番号布）。レーン色で塗って、何番のネコか分かるようにする
    function bib(num, color) {
        return '<g transform="translate(301 506)"><rect x="-44" y="-26" width="88" height="54" rx="11" fill="#fff" stroke="' + INK + '" stroke-width="6"/>' +
            '<rect x="-44" y="-26" width="88" height="14" rx="7" fill="' + color + '"/>' +
            '<text y="22" text-anchor="middle" font-family="Dela Gothic One,sans-serif" font-size="38" fill="' + INK + '">' + num + '</text></g>';
    }

    function eye(x, o) {
        let s = '<g transform="translate(' + (x + o.look[0]) + ' ' + (346.4 + o.look[1]) + ')">';
        const e = o.eyes;
        if (e === 'open' || e === 'sparkle' || e === 'surprise') {
            s += '<g' + (e === 'surprise' ? ' transform="scale(1.25)"' : e === 'sparkle' ? ' transform="scale(1.2)"' : '') + '>' +
                '<ellipse rx="13.6" ry="17" fill="#fff"/><ellipse rx="12.5" ry="16" fill="#2a0a0a"/>' +
                '<ellipse cx="2" cy="8.5" rx="7" ry="5.5" fill="#5d2424"/><circle cx="-4.5" cy="-6.5" r="5" fill="#fff"/>' +
                (e === 'sparkle' ? '<circle cx="5" cy="5" r="3" fill="#fff"/><circle cx="-3" cy="8" r="2" fill="#ffd0de"/>' : '') + '</g>';
        }
        const st = 'fill="none" stroke="' + LINE + '" stroke-width="6" stroke-linecap="round"';
        if (e === 'blink') s += '<path d="M-13 2Q0 9 13 2" ' + st + '/>';
        if (e === 'happy') s += '<path d="M-14 6Q0 -14 14 6" ' + st + '/>';
        if (e === 'sleepy') s += '<path d="M-13 0L13 0" ' + st + '/>';
        if (e === 'dizzy') s += '<path d="M-11-11L11 11M11-11L-11 11" ' + st + '/>';
        return s + '</g>';
    }

    function catSvg(o, extra) {
        o = Object.assign({ armL: 0, armR: 0, tail: 0, eyes: 'open', mouth: 'smile', squash: 0, brow: 0, look: [0, 0], heldR: '', skin: '#fddfe6' }, o);
        const SKIN = o.skin;
        const id = 'rk' + (uid++);
        const sx = 1 + o.squash * 0.5, sy = 1 - o.squash;
        const tail = (w, c) => '<path d="M400 506C466 524 514 480 513.5 424" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" transform="rotate(' + o.tail + ' 425 508)"/>';
        const foot = x => '<ellipse cx="' + x + '" cy="554.5" rx="30" ry="17.5" fill="' + SKIN + '" stroke="' + LINE + '" stroke-width="7"/>' + heart(x - 1, 562);
        const whisk = '<g stroke="#93506a" stroke-width="2.9" stroke-linecap="round" fill="none"><path d="M148 391C166 391 182 394 198 399.5"/><path d="M144 412.5C162 409 180 409 198 411"/><path d="M147 437.5C163 431 180 426 198 424"/></g>';
        const aL = 'rotate(' + o.armL + ' 146 420)', aR = 'translate(602 0) scale(-1 1) rotate(' + o.armR + ' 146 420)';

        let s = '<svg viewBox="20 80 580 540" xmlns="http://www.w3.org/2000/svg"><g transform="translate(301 572) scale(' + sx + ' ' + sy + ') translate(-301 -572)">';
        s += '<defs><radialGradient id="c' + id + '"><stop offset="0" stop-color="#fd8fb1"/><stop offset=".75" stop-color="#fda9c2"/><stop offset="1" stop-color="#fdb2c8"/></radialGradient>' +
            '<filter id="b' + id + '" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>' +
            '<clipPath id="m' + id + '"><path d="' + MOUTH + '"/></clipPath></defs>';
        // 白いふち（背景から浮かせる）
        s += '<g stroke="#fff" stroke-width="22" fill="#fff" stroke-linejoin="round" stroke-linecap="round">' + tail(50, '#fff') +
            '<path d="' + EAR_L + '"/><path d="' + EAR_R + '"/><ellipse cx="301" cy="375.6" rx="185.2" ry="178.4"/>' +
            '<ellipse cx="242.5" cy="554.5" rx="30" ry="17.5"/><ellipse cx="359.5" cy="554.5" rx="30" ry="17.5"/>' +
            '<g transform="' + aL + '"><path d="' + ARMP + '"/><circle cx="103.5" cy="339.5" r="21.5"/></g>' +
            '<g transform="' + aR + '"><path d="' + ARMP + '"/><circle cx="103.5" cy="339.5" r="21.5"/></g></g>';
        s += tail(35, LINE) + tail(21.5, SKIN) + foot(242.5) + foot(359.5);
        s += '<g stroke="' + LINE + '" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" fill="' + SKIN + '"><path d="' + EAR_L + '"/><path d="' + EAR_R + '"/></g>';
        s += '<g fill="#fda7c2"><path d="M201 197C211 201 219 206 226 213C215 218 205 226 196 236C197 222 199 209 201 197Z"/><path d="M401 197C391 201 383 206 376 213C387 218 397 226 406 236C405 222 403 209 401 197Z"/></g>';
        s += '<ellipse cx="301" cy="375.6" rx="185.2" ry="178.4" fill="' + SKIN + '" stroke="' + LINE + '" stroke-width="7.2"/>';
        s += '<path d="M301 381C322 381 336 393 352 402C378 416 396 424 396 443C396 470 350 486 301 486C252 486 206 470 206 443C206 424 224 416 250 402C266 393 280 381 301 381Z" fill="#fff" opacity=".55" filter="url(#b' + id + ')"/>';
        [190.2, 409].forEach(x => {
            s += '<ellipse cx="' + x + '" cy="391.7" rx="31.5" ry="20.5" fill="url(#c' + id + ')"/>' +
                '<path d="M' + (x - 20) + ' 397l6-9M' + (x - 2) + ' 399l7-11M' + (x + 11) + ' 399l8-10" stroke="#f77ba3" stroke-width="2.4" stroke-linecap="round"/>';
        });
        s += whisk + '<g transform="translate(602 0) scale(-1 1)">' + whisk + '</g>';
        s += '<g stroke="' + LINE + '" stroke-width="6.6" stroke-linecap="round" fill="none" transform="translate(0 ' + (-o.brow) + ')"><path d="M211.5 317.5C224 308 238 301 255.5 298"/><path d="M348.7 298C364 301 379 308 391.7 317"/></g>';
        s += eye(239.7, o) + eye(362, o);
        s += '<ellipse cx="301.2" cy="392.5" rx="10.6" ry="8" fill="#fdb6cb" stroke="#e8688f" stroke-width="1.8"/><ellipse cx="297.5" cy="389.5" rx="3.4" ry="2.4" fill="#fff" transform="rotate(-20 297 389)"/>';
        const m = o.mouth;
        if (m === 'smile' || m === 'wide') {
            s += '<g' + (m === 'wide' ? ' transform="translate(302 412) scale(1.35 1.5) translate(-302 -412)"' : '') + '><path d="' + MOUTH + '" fill="#c53d62"/>' +
                '<ellipse cx="302" cy="438" rx="14" ry="12" fill="#fd8fb3" clip-path="url(#m' + id + ')"/>' +
                '<path d="' + MOUTH + '" fill="none" stroke="' + LINE + '" stroke-width="5.4" stroke-linejoin="round"/></g>';
        }
        if (m === 'small') s += '<path d="M290 415Q296 422 301.5 415Q307 422 313 415" fill="none" stroke="' + LINE + '" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
        if (m === 'o') s += '<ellipse cx="302" cy="424" rx="10" ry="12" fill="#c53d62" stroke="' + LINE + '" stroke-width="5.2"/>';
        if (m === 'flat') s += '<path d="M290 420L314 420" stroke="' + LINE + '" stroke-width="5" stroke-linecap="round"/>';
        s += o.bib || '';
        s += '<g transform="' + aL + '">' + arm('', SKIN) + '</g><g transform="' + aR + '">' + arm(o.heldR, SKIN) + '</g>';
        return s + (extra || '') + '</g></svg>';
    }

    // 4匹の個性（アクセサリ）。5匹目以降は繰り返す
    const BASE = [{ mouth: 'smile', heldR: MIC }, { mouth: 'small' }, { mouth: 'flat', brow: -2 }, { mouth: 'smile' }];
    const EXTRA = [BOW, CAP, SHADES, ''];

    // レース用のポーズ
    const POSES = {
        ready: { armL: -60, armR: -60, squash: .12, eyes: 'open', mouth: 'small', brow: 5 },
        run1: { armL: -155, armR: -35, eyes: 'open', mouth: 'small', tail: 18 },
        run2: { armL: -35, armR: -155, eyes: 'open', mouth: 'small', tail: -18 },
        dash1: { armL: -168, armR: -22, eyes: 'sparkle', mouth: 'wide', brow: 7, tail: 30 },
        dash2: { armL: -22, armR: -168, eyes: 'sparkle', mouth: 'wide', brow: 7, tail: -30 },
        fall: { armL: -170, armR: -170, eyes: 'surprise', mouth: 'o', brow: 7, squash: .06 },
        dizzy: { armL: -70, armR: -70, eyes: 'dizzy', mouth: 'flat', brow: -4 },
        win: { armL: -165, armR: -165, eyes: 'happy', mouth: 'wide', tail: 16 },
        lose: { armL: -55, armR: -55, eyes: 'open', mouth: 'o', brow: -9, tail: 24 }
    };
    // ボーカル（0番）はマイクを持ったまま。大きく動く場面だけ振り上げる
    const RAISE = { win: 1, dash1: 1, dash2: 1, fall: 1 };

    /* ---------- ポーカー抽選のディーラー ---------- */

    // 緑のサンバイザーと蝶ネクタイ。毛色は元祖ぶちネコのピンク
    const VISOR = '<g><path d="M178 286Q301 214 424 286L414 312Q301 250 188 312Z" fill="#2fa36b" fill-opacity=".9" stroke="' + INK + '" stroke-width="6.5" stroke-linejoin="round"/>' +
        '<path d="M200 300Q301 248 402 300" fill="none" stroke="#c9f2da" stroke-width="5" stroke-linecap="round" opacity=".7"/></g>';
    const BOWTIE = '<g transform="translate(301 504)"><path d="M0 0L-46-24Q-54 0-46 24ZM0 0L46-24Q54 0 46 24Z" fill="#e0302f" stroke="' + INK + '" stroke-width="6" stroke-linejoin="round"/>' +
        '<rect x="-12" y="-12" width="24" height="24" rx="6" fill="#ff6b5c" stroke="' + INK + '" stroke-width="5"/></g>';
    const HELD_CARD = '<g transform="translate(70 288) rotate(-18)"><rect x="-26" y="-36" width="52" height="72" rx="8" fill="#fff" stroke="' + INK + '" stroke-width="5"/>' +
        '<text y="-4" text-anchor="middle" font-family="Dela Gothic One,sans-serif" font-size="30" fill="#d1151e">A</text>' +
        '<text y="26" text-anchor="middle" font-size="26" fill="#d1151e">♥</text></g>';

    const DEALER_POSES = {
        sit: { armL: -100, armR: -100, eyes: 'open', mouth: 'smile' },
        blink: { armL: -100, armR: -100, eyes: 'blink', mouth: 'smile' },
        deal: { armL: -100, armR: -150, eyes: 'happy', mouth: 'smile', heldR: HELD_CARD, tail: 12 },
        watch: { armL: -112, armR: -112, eyes: 'open', mouth: 'o', look: [0, 7], brow: 6 },
        crouch: { armL: -62, armR: -62, squash: .1, eyes: 'surprise', mouth: 'o', brow: 6 },
        open: { armL: -160, armR: -160, eyes: 'sparkle', mouth: 'wide', brow: 6, tail: 20 },
        shock: { armL: -172, armR: -172, eyes: 'surprise', mouth: 'wide', brow: 10, squash: .04, tail: -24 },
        win: { armL: -165, armR: -60, eyes: 'happy', mouth: 'wide', tail: 16 }
    };

    const dealerCache = {};
    function dealerSvg(pose) {
        const key = DEALER_POSES[pose] ? pose : 'sit';
        if (!dealerCache[key]) {
            dealerCache[key] = catSvg(Object.assign({ skin: '#fddfe6' }, DEALER_POSES[key]), VISOR + BOWTIE);
        }
        return dealerCache[key];
    }

    const poseCache = {};
    function poseSvg(i, pose) {
        const key = i + ':' + pose;
        if (poseCache[key]) return poseCache[key];
        const v = i % BASE.length;
        const o = Object.assign({}, BASE[v], POSES[pose], {
            skin: SKINS[i % SKINS.length],
            bib: bib(i + 1, COLORS[i % COLORS.length])
        });
        if (v === 0) o.armR = RAISE[pose] ? -150 : 75;
        poseCache[key] = catSvg(o, EXTRA[v] + (pose === 'lose' ? ANGER : ''));
        return poseCache[key];
    }

    /* ============================================================
       BGM
       ============================================================ */

    let bgmEl = null;
    let bgmBroken = false;

    function bgm() {
        if (bgmEl || bgmBroken) return bgmEl;
        if (typeof global.Audio === 'undefined') return null;
        bgmEl = new global.Audio(BGM_SRC);
        bgmEl.preload = 'auto';
        bgmEl.addEventListener('error', () => { bgmBroken = true; });
        try { bgmEl.load(); } catch (e) { /* 無視 */ }
        return bgmEl;
    }

    // 本番の再生中かどうか。許可取りや前回の後始末が、鳴っている曲を止めないようにする
    let bgmLive = false;
    let fadeTimer = null;
    let fadeIv = null;

    function cancelFade() {
        clearTimeout(fadeTimer);
        clearInterval(fadeIv);
        fadeTimer = null;
        fadeIv = null;
    }

    // スマホは操作の中で一度鳴らした音源しか再生できない。最初のタップで許可を取る。
    // iOS は volume を無視するので muted で消す（showdown.js と同じやり方）
    function primeBgm() {
        const el = bgm();
        if (!el || !el.paused || bgmLive) return;
        let restored = false;
        const restore = () => { if (restored) return; restored = true; el.muted = false; };
        const done = () => {
            // 許可を取っているあいだにレースが始まったら、その曲は止めない
            if (!bgmLive) { try { el.pause(); el.currentTime = 0; } catch (e) { /* 無視 */ } }
            restore();
        };
        el.muted = true;
        setTimeout(done, 1000);
        try {
            const p = el.play();
            if (p && p.then) p.then(done).catch(restore); else done();
        } catch (e) { restore(); }
    }
    if (typeof document !== 'undefined') {
        const once = () => {
            document.removeEventListener('pointerdown', once);
            document.removeEventListener('keydown', once);
            primeBgm();
        };
        document.addEventListener('pointerdown', once);
        document.addEventListener('keydown', once);
    }

    function startBgm(on) {
        return new Promise(resolve => {
            const el = on ? bgm() : null;
            if (!el) { resolve(null); return; }
            // 前回の後始末（フェードアウト）が残っていたら取り消す
            cancelFade();
            bgmLive = true;
            let done = false;
            const fin = () => {
                if (done) return;
                done = true;
                el.removeEventListener('playing', fin);
                resolve(el);
            };
            try {
                el.muted = false;
                el.volume = 1;
                el.currentTime = 0;
                el.addEventListener('playing', fin);
                setTimeout(fin, 1200);        // 鳴らなくても先へ進む
                const p = el.play();
                if (p && p.catch) p.catch(fin);
            } catch (e) { fin(); }
        });
    }

    // 曲は最後まで鳴らす（決めのあとの締めまで含めて1曲）。
    // 終わったら「本番中」を解除するだけ
    function watchBgmEnd() {
        const el = bgmEl;
        if (!el || el.__endWatched) return;
        el.__endWatched = true;
        el.addEventListener('ended', () => { bgmLive = false; });
        el.addEventListener('pause', () => { if (el.ended || el.currentTime === 0) bgmLive = false; });
    }

    // 途中で止めたいとき用（モーダルを閉じた等）。少しだけフェードする
    function stopBgm() {
        if (!bgmEl || bgmEl.paused) { bgmLive = false; return; }
        cancelFade();
        let step = 0;
        fadeIv = setInterval(() => {
            step++;
            try { bgmEl.volume = Math.max(0, 1 - step / 8); } catch (e) { /* 無視 */ }
            if (step >= 8) {
                cancelFade();
                try { bgmEl.pause(); bgmEl.currentTime = 0; bgmEl.volume = 1; } catch (e) { /* 無視 */ }
                bgmLive = false;
            }
        }, 60);
    }

    /* ============================================================
       レースの組み立て（勝者は決まっている前提）
       ============================================================ */

    const FALL_LINES = ['にゃっ！？', 'こけたにゃ…', '足もつれたにゃ', 'いたいにゃ…'];
    const DASH_LINES = ['本気出すにゃ！', 'いくにゃーー！', 'ここからにゃ！', '負けないにゃ！'];

    function smoothNoise(amp) {
        const out = new Array(K);
        let v = 0;
        for (let k = 0; k < K; k++) {
            v += (Math.random() - 0.5) * amp;
            v *= 0.86;
            out[k] = v;
        }
        return out;
    }

    function buildRace(n, w) {
        const rates = [];
        const events = [];
        for (let i = 0; i < n; i++) {
            const base = rand(0.94, 1.06);
            const noise = smoothNoise(0.14);
            const row = new Array(K);
            for (let k = 0; k < K; k++) row[k] = Math.max(0.25, base * (1 + noise[k]));
            rates.push(row);
        }

        const busy = (i, t0, t1) => events.some(e => e.i === i && !(t1 < e.t0 - 0.04 || t0 > e.t1 + 0.04));
        const span = (t0, t1, fn) => {
            for (let k = Math.floor(t0 * K); k < Math.min(K, Math.ceil(t1 * K)); k++) fn(k, (k / K - t0) / (t1 - t0));
        };
        const scale = (i, t0, t1, f) => span(t0, t1, k => { rates[i][k] *= f; });

        // こける: いったん止まって、起き上がってから戻る
        const addFall = (i, t) => {
            const t1 = Math.min(0.97, t + 0.12);
            if (busy(i, t, t1)) return;
            span(t, t1, (k, u) => {
                rates[i][k] *= u < 0.55 ? 0.03 : 0.03 + (u - 0.55) / 0.45 * 0.9;
            });
            events.push({ i, type: 'fall', t0: t, t1, line: pick(FALL_LINES) });
        };
        // 猛ダッシュ: 前後をなだらかにして急加速
        const addDash = (i, t, len) => {
            const t1 = Math.min(0.995, t + len);
            if (busy(i, t, t1)) return;
            span(t, t1, (k, u) => {
                const ramp = u < 0.2 ? u / 0.2 : (u > 0.85 ? (1 - u) / 0.15 : 1);
                rates[i][k] *= 1 + 1.35 * ramp;
            });
            events.push({ i, type: 'dash', t0: t, t1, line: pick(DASH_LINES) });
        };

        const losers = [];
        for (let i = 0; i < n; i++) if (i !== w) losers.push(i);

        // 「終盤にダッシュしたネコが勝つ」と読まれないよう、
        // 負けネコにも終盤ダッシュをさせ、勝者がダッシュしない回も作る。
        // どの筋書きでも、勝者が前に出るのはゴール直前にする（judge で確認）
        let story = 'solo';
        if (n > 1) {
            const rival = pick(losers);
            story = pick(['comeback', 'scare', 'photo', 'steal', 'duel', 'decoy']);

            if (story === 'comeback') {
                // 序盤もたつく → ゴール前の猛ダッシュで差し切る。先に別のネコも仕掛ける
                scale(w, 0, 0.7, rand(0.74, 0.86));
                if (Math.random() < 0.5) addFall(w, rand(0.16, 0.32));
                addDash(rival, rand(0.7, 0.78), rand(0.12, 0.16));
                addDash(w, rand(0.82, 0.88), rand(0.1, 0.14));
            } else if (story === 'scare') {
                // 先頭を走る → こけて抜かれる → 最後に取り返す
                scale(w, 0, 0.5, rand(1.08, 1.18));
                addFall(w, rand(0.52, 0.64));
                if (Math.random() < 0.6) addDash(rival, rand(0.74, 0.84), rand(0.1, 0.14));
                addDash(w, rand(0.86, 0.9), rand(0.09, 0.12));
            } else if (story === 'photo') {
                // 写真判定: 粘るネコが終盤に仕掛けるが、勝者は淡々と並びかける（ダッシュなし）
                scale(rival, 0.15, 0.9, rand(1.08, 1.16));
                addDash(rival, rand(0.78, 0.86), rand(0.1, 0.14));
                scale(w, 0.75, 1, rand(1.06, 1.12));
            } else if (story === 'steal') {
                // 先頭が最後にこけて、すぐ後ろの勝者が拾う（ダッシュなし）
                scale(rival, 0.1, 0.86, rand(1.1, 1.18));
                addDash(rival, rand(0.62, 0.72), rand(0.1, 0.14));
                addFall(rival, rand(0.86, 0.9));
                scale(w, 0.6, 1, rand(1.04, 1.1));
            } else if (story === 'duel') {
                // 2匹が同時に仕掛けて、競り合いのままゴール
                const t = rand(0.8, 0.86);
                addDash(rival, t, rand(0.12, 0.15));
                addDash(w, t + rand(-0.02, 0.02), rand(0.12, 0.15));
            } else {
                // おとり: 終盤に派手に仕掛けたネコが届かず、勝者はダッシュなしで差す
                addDash(rival, rand(0.76, 0.86), rand(0.12, 0.16));
                if (Math.random() < 0.5) {
                    const other = pick(losers);
                    if (other !== rival) addDash(other, rand(0.7, 0.8), rand(0.1, 0.14));
                }
                scale(w, 0.7, 1, rand(1.05, 1.12));
            }

            // ほかのネコにも見せ場（序盤〜中盤）
            if (Math.random() < 0.7) addFall(pick(losers), rand(0.22, 0.7));
            if (Math.random() < 0.45) addDash(pick(losers), rand(0.25, 0.55), rand(0.1, 0.16));
        }

        // 積み上げて距離に。各ネコの最終位置にそろえる
        const cum = rates.map(row => {
            const c = new Array(K + 1);
            c[0] = 0;
            for (let k = 0; k < K; k++) c[k + 1] = c[k] + row[k];
            return c;
        });

        const finals = new Array(n);
        finals[w] = 1;
        // 2着は鼻差。後ろも離しすぎず、ゴール前は団子で突っ込ませる
        const order = losers.slice().sort((a, b) => cum[b][K] - cum[a][K]);
        let gap = rand(0.003, 0.012);
        order.forEach(i => {
            finals[i] = 1 - gap;
            gap += rand(0.012, 0.04);
        });

        const curves = cum.map((c, i) => {
            const total = c[K];
            return c.map(v => v / total * finals[i]);
        });

        return { n, w, story, curves, events, finals };
    }

    // 盛り上がるか採点する。最後まで勝者が分からないことを重視
    function judge(race) {
        const { n, w, curves } = race;
        if (n === 1) return { ok: true, value: 0 };
        const leaderAt = k => {
            let best = 0;
            for (let i = 1; i < n; i++) if (curves[i][k] > curves[best][k]) best = i;
            return best;
        };
        let changes = 0;
        let prev = leaderAt(Math.round(K * 0.12));
        let lastOther = 0;      // 勝者以外が先頭だった最後の区間
        let maxSpread = 0;      // 終盤の 1位と2位の差（大きいと決着が見えてしまう）
        for (let k = Math.round(K * 0.12) + 1; k <= K; k++) {
            const l = leaderAt(k);
            if (l !== prev) { changes++; prev = l; }
            if (l !== w && k < K) lastOther = k;
            if (k >= K * 0.75 && k < K) {
                const sorted = curves.map(c => c[k]).sort((a, b) => b - a);
                maxSpread = Math.max(maxSpread, sorted[0] - sorted[1]);
            }
        }
        const need = n >= 3 ? 2 : 1;
        // 勝者が先頭に立つのは最後の 7% 以内（約1秒）、終盤の首位争いは僅差
        const late = lastOther >= K * 0.93;
        const close = maxSpread <= 0.05;
        const value = changes + (late ? 10 : lastOther / K * 5) + (close ? 5 : -maxSpread * 20);
        return { ok: changes >= need && late && close, value };
    }

    function makeRace(n, w) {
        let best = null;
        for (let attempt = 0; attempt < 300; attempt++) {
            const race = buildRace(n, w);
            const score = judge(race);
            if (score.ok) return race;
            if (!best || score.value > best.value) best = { race, value: score.value };
        }
        return best.race;
    }

    function progressAt(curve, u) {
        if (u <= 0) return 0;
        if (u >= 1) return curve[K];
        const x = u * K;
        const k = Math.floor(x);
        return curve[k] + (curve[k + 1] - curve[k]) * (x - k);
    }

    /* ============================================================
       描画
       ============================================================ */

    function stateOf(host) {
        if (!host.__race) host.__race = { items: [], race: null, cats: [], phase: 'idle' };
        return host.__race;
    }

    function laneHeight(n) {
        const narrow = global.innerWidth < 480;
        if (narrow) return n <= 4 ? 108 : n <= 6 ? 92 : 70;
        return n <= 4 ? 92 : n <= 6 ? 70 : 56;
    }

    function render(host, items) {
        const st = stateOf(host);
        st.items = items.slice();
        st.race = null;
        st.phase = 'idle';
        st.countLast = null;

        const n = st.items.length;
        const laneH = laneHeight(n);

        let lanes = '';
        let cats = '';
        let bubs = '';
        st.items.forEach((name, i) => {
            const color = COLORS[i % COLORS.length];
            lanes += '<div class="race-lane" style="top:' + (i * laneH) + 'px;height:' + laneH + 'px;--lane:' + color + '">' +
                '<span class="race-name"><b>' + (i + 1) + '</b><i>' + esc(name) + '</i></span>' +
                '<span class="race-rank"></span></div>';
            cats += '<div class="race-cat" data-i="' + i + '" style="z-index:' + (10 + i) + '">' +
                '<div class="race-body"></div><div class="race-stars">★ ✦ ★</div>' +
                '<span class="race-crown" aria-hidden="true">👑</span><span class="race-top">TOP</span></div>';
            bubs += '<div class="race-bub"></div>';
        });

        host.innerHTML =
            '<div class="race">' +
            '<div class="race-track" style="height:' + (n * laneH) + 'px">' +
            '<div class="race-ground">' + lanes +
            '<div class="race-start"></div><div class="race-finish"></div></div>' +
            '<div class="race-goal">GOAL</div>' +
            cats + bubs +
            '</div>' +
            '<div class="race-live" aria-live="polite"><span class="race-mc" aria-hidden="true">' + dealerSvg('open') + '</span><span class="race-live-t"></span></div>' +
            '<div class="rl-count" aria-hidden="true"></div>' +
            '</div>';

        st.root = host.querySelector('.race');
        st.track = host.querySelector('.race-track');
        st.count = host.querySelector('.rl-count');
        st.live = host.querySelector('.race-live');
        st.liveT = host.querySelector('.race-live-t');
        st.goal = host.querySelector('.race-goal');
        st.laneEls = Array.from(host.querySelectorAll('.race-lane'));
        st.bubEls = Array.from(host.querySelectorAll('.race-bub'));
        st.cats = Array.from(host.querySelectorAll('.race-cat')).map((el, i) => ({
            el, body: el.querySelector('.race-body'), i, pose: '', bubUntil: 0, seen: {}
        }));
        st.cats.forEach(c => setPose(c, 'ready'));

        // モーダルが開ききるまで幅が 0 なので、測れるようになってから並べる
        let tries = 0;
        const settle = () => {
            if (st.track.getBoundingClientRect().width > 0) { layout(host, 0, performance.now()); return; }
            if (++tries < 120) requestAnimationFrame(settle);
        };
        requestAnimationFrame(settle);
        return st.track;
    }

    function setPose(c, pose) {
        if (c.pose === pose) return;
        c.pose = pose;
        c.body.innerHTML = poseSvg(c.i, pose);
    }

    function geometry(st) {
        const n = st.items.length;
        const rect = st.track.getBoundingClientRect();
        const W = rect.width;
        const laneH = laneHeight(n);
        // スマホでは走る距離を確保するため、ネコを小さめにする
        const narrow = W < 480;
        const catW = narrow ? Math.min(laneH * 0.8, W * 0.2) : Math.min(laneH * 1.18, 122);
        const catH = catW * 540 / 580;
        const nameW = narrow ? 34 : Math.min(210, Math.max(110, W * 0.19));
        const startX = nameW + (narrow ? 2 : 14) + catW * 0.42;
        const finishX = W - Math.max(narrow ? 18 : 30, catW * 0.62);
        return { W, laneH, catW, catH, nameW, startX, finishX };
    }

    function eventAt(race, i, u) {
        if (!race) return null;
        for (const e of race.events) if (e.i === i && u >= e.t0 && u <= e.t1) return e;
        return null;
    }

    function layout(host, el, now) {
        const st = stateOf(host);
        if (!st.track) return;
        const g = geometry(st);
        const race = st.race;
        const u = clamp((el - GO_MS) / (FINISH_MS - GO_MS), 0, 1);

        const finish = st.track.querySelector('.race-finish');
        const start = st.track.querySelector('.race-start');
        if (finish) finish.style.left = (g.finishX - 7) + 'px';
        if (start) start.style.left = (g.startX) + 'px';
        if (st.goal) st.goal.style.left = (g.finishX + 2) + 'px';
        st.track.style.setProperty('--startX', g.startX + 'px');
        st.track.style.fontSize = Math.round(g.catW * 0.38) + 'px';
        st.laneEls.forEach(l => { l.style.setProperty('--nameW', g.nameW + 'px'); });

        let lead = -1, leadP = -1;
        if (race && st.phase === 'running' && el >= GO_MS) {
            st.cats.forEach(c => { const q = progressAt(race.curves[c.i], u); if (q > leadP) { leadP = q; lead = c.i; } });
        }
        // ゴール前は誰が先頭かを伏せる（決着の瞬間まで分からないように）
        const hideTop = u > 0.86;

        st.cats.forEach(c => {
            const i = c.i;
            c.el.classList.toggle('is-top', i === lead && !hideTop);
            c.el.classList.toggle('is-run', st.phase === 'running' && el >= GO_MS);
            c.el.style.width = g.catW + 'px';
            c.el.style.height = g.catH + 'px';

            const p = race ? progressAt(race.curves[i], u) : 0;
            let x = g.startX + p * (g.finishX - g.startX);
            const base = (i + 1) * g.laneH - 6;
            let y = base;
            let rot = 0;
            let pose = 'ready';
            const ev = st.phase === 'running' ? eventAt(race, i, u) : null;

            c.el.classList.toggle('is-dash', !!(ev && ev.type === 'dash'));
            c.el.classList.toggle('is-fall', !!(ev && ev.type === 'fall'));

            if (st.phase === 'idle' || (st.phase === 'running' && el < GO_MS)) {
                pose = 'ready';
                if (st.phase === 'running') x += Math.sin(now / 35 + i * 2) * 1.6;
            } else if (st.phase === 'running') {
                if (ev && ev.type === 'fall') {
                    const r = (u - ev.t0) / (ev.t1 - ev.t0);
                    rot = r < 0.25 ? ease(r / 0.25) * 82 : r < 0.6 ? 82 : 82 * (1 - ease((r - 0.6) / 0.4));
                    pose = r < 0.5 ? 'fall' : 'dizzy';
                } else if (ev && ev.type === 'dash') {
                    const ph = Math.floor(p * 66) % 2;
                    pose = ph ? 'dash1' : 'dash2';
                    rot = 12;
                    y -= Math.abs(Math.sin(p * 66 * Math.PI / 2)) * g.catH * 0.1;
                } else {
                    const strides = p * 44;
                    pose = Math.floor(strides) % 2 ? 'run1' : 'run2';
                    rot = 5;
                    y -= Math.abs(Math.sin(strides * Math.PI)) * g.catH * 0.13;
                }

                // 見せ場の吹き出し（始まった瞬間に一度だけ）
                if (ev && !c.seen[ev.t0]) {
                    c.seen[ev.t0] = true;
                    showBubble(st, i, ev.line, now);
                    if (!hideTop) say(st, '<b>' + (i + 1) + '</b>' + esc(st.items[i]) + (ev.type === 'fall' ? ' こけたー！' : ' 猛ダッシュ！'), now, 1400);
                }
            } else if (st.phase === 'done') {
                pose = (i === race.w) ? 'win' : 'lose';
                const rk = race.rank ? race.rank[i] : 0;
                // 最下位でもスタート側の札に重ならないよう、間隔を走路の長さに合わせる
                const step = Math.min(g.catW * 0.62, (g.finishX - g.catW * 0.85 - (g.startX + g.catW * 0.7)) / Math.max(1, st.items.length - 1));
                x = rk === 0 ? g.finishX - g.catW * 0.25 : g.finishX - g.catW * 0.85 - (rk - 1) * step;
                if (st.laneEls[i]) st.laneEls[i].style.setProperty('--rankX', (x - g.catW * 0.55) + 'px');
            }

            setPose(c, pose);
            c.el.style.transform = 'translate(' + (x - g.catW / 2) + 'px,' + (y - g.catH * 0.91) + 'px) rotate(' + rot + 'deg)';

            const b = st.bubEls[i];
            if (b) {
                if (now < c.bubUntil) {
                    b.classList.add('on');
                    const bw = b.offsetWidth || 120;
                    const bh = b.offsetHeight || 40;
                    const winner = st.phase === 'done' && race && i === race.w;
                    if (winner) {
                        // 1着の一言はネコの左に（王冠とゴールの札を隠さない）
                        b.className = 'race-bub on is-left';
                        // 着順の札（ネコのすぐ左）より、さらに左に出す
                        const chip = (st.laneEls[i] && st.laneEls[i].querySelector('.race-rank')) || null;
                        const chipW = chip ? chip.offsetWidth : 0;
                        b.style.left = clamp(x - g.catW * 0.55 - chipW - 14, bw + 4, g.W - 4) + 'px';
                        b.style.top = (y - g.catH * 0.5) + 'px';
                    } else {
                        const behind = x - g.catW * 0.55;
                        if (behind - bw > g.nameW + 8) {
                            b.className = 'race-bub on is-left';
                            b.style.left = behind + 'px';
                            b.style.top = (y - g.catH * 0.45) + 'px';
                        } else {
                            // スタート直後で後ろに場所がないときは前に出す
                            b.className = 'race-bub on is-right';
                            b.style.left = (x + g.catW * 0.55) + 'px';
                            b.style.top = (y - g.catH * 0.45) + 'px';
                        }
                    }
                } else {
                    b.classList.remove('on');
                }
            }
        });
    }

    // 実況テロップ。見せ場の一言を優先し、そのあいだは先頭の入れ替わりを流さない
    function say(st, html, now, holdMs) {
        if (!st.live) return;
        if (st.liveHtml === html) return;
        st.liveHtml = html;
        st.liveHold = now + (holdMs || 0);
        (st.liveT || st.live).innerHTML = html;
        st.live.classList.add('on');
        st.live.classList.remove('is-pop');
        void st.live.offsetWidth;
        st.live.classList.add('is-pop');
    }

    function commentary(st, el, now) {
        const race = st.race;
        if (!race || st.phase !== 'running') return;
        const u = clamp((el - GO_MS) / (FINISH_MS - GO_MS), 0, 1);
        if (el < GO_MS) { say(st, '位置について…', now); return; }
        if (u > 0.86) { say(st, 'ゴール前、大接戦！！', now); return; }
        if (now < (st.liveHold || 0)) return;
        if (el < GO_MS + 1200) { say(st, 'スタート！！', now); return; }
        let lead = 0, best = -1;
        st.items.forEach((_, i) => { const q = progressAt(race.curves[i], u); if (q > best) { best = q; lead = i; } });
        if (lead !== st.liveLead) {
            st.liveLead = lead;
            say(st, '先頭は <b>' + (lead + 1) + '</b>' + esc(st.items[lead]) + '！', now, 900);
        }
    }

    function showBubble(st, i, text, now) {
        const b = st.bubEls[i];
        const c = st.cats[i];
        if (!b || !c) return;
        b.textContent = text;
        b.classList.remove('on');
        void b.offsetWidth;
        c.bubUntil = now + 1100;
    }

    /* ---------- カウントダウン ---------- */

    function countText(el) {
        if (el < 280) return '3';
        if (el < 560) return '2';
        if (el < GO_MS) return '1';
        if (el < GO_MS + 900) return 'GO!';
        return '';
    }

    function showCount(st, text) {
        if (!st.count || st.countLast === text) return;
        st.countLast = text;
        st.count.className = 'rl-count';
        st.count.textContent = text;
        void st.count.offsetWidth;
        if (text) st.count.classList.add('show');
    }

    /* ============================================================
       走らせる
       ============================================================ */

    function spin(host, items, winnerIndex, opts) {
        const options = opts || {};
        const st = stateOf(host);
        if (!st.track) render(host, items);

        const n = st.items.length;
        if (!n) return Promise.resolve();

        st.race = makeRace(n, winnerIndex);
        st.phase = 'running';
        st.root.classList.remove('is-done', 'is-lineup');
        st.laneEls.forEach(l => l.classList.remove('is-win'));
        st.cats.forEach(c => { c.seen = {}; c.bubUntil = 0; c.el.classList.remove('is-win'); });
        st.laneEls.forEach(l => l.removeAttribute('data-rank'));
        st.countLast = null;
        st.liveHtml = null;
        st.liveLead = -1;
        st.liveHold = 0;
        host.classList.add('is-spinning');

        // 音の有無は呼び出し側の指定に従う（観戦で音を切っている人には鳴らさない）
        const soundOn = options.sound !== undefined ? !!options.sound : !!options.sfx;

        const reduce = global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

        const finish = () => {
            st.phase = 'done';
            host.classList.remove('is-spinning');
            host.classList.add('is-settled');
            showCount(st, '');
            layout(host, FINISH_MS, performance.now());
            showResult(st);
            watchBgmEnd();
        };

        if (reduce) { finish(); return Promise.resolve(); }

        return startBgm(soundOn).then(audio => new Promise(resolve => {
            const t0 = performance.now();
            let settled = false;
            const done = () => {
                if (settled) return;
                settled = true;
                clearTimeout(guard);
                finish();
                resolve();
            };
            // タブが裏に回ると requestAnimationFrame が止まる。時間だけは必ず進める
            const guard = setTimeout(done, FINISH_MS + 800);

            function step(now) {
                if (settled) return;
                const el = (audio && !audio.paused && !audio.ended && audio.currentTime > 0.02)
                    ? audio.currentTime * 1000
                    : now - t0;
                showCount(st, countText(el));
                layout(host, el, now);
                commentary(st, el, now);
                if (el < FINISH_MS) requestAnimationFrame(step);
                else done();
            }
            requestAnimationFrame(step);
        }));
    }

    // ゴール後: 着順を出す
    function showResult(st) {
        const race = st.race;
        if (!race) return;
        st.root.classList.add('is-done');
        const order = race.finals.map((f, i) => ({ f, i })).sort((a, b) => b.f - a.f);
        race.rank = [];
        order.forEach((o, rank) => { race.rank[o.i] = rank; });
        st.root.classList.add('is-lineup');
        order.forEach((o, rank) => {
            const lane = st.laneEls[o.i];
            if (!lane) return;
            lane.querySelector('.race-rank').textContent = (rank + 1) + '着';
            lane.setAttribute('data-rank', String(rank + 1));
            lane.classList.toggle('is-win', rank === 0);
        });
        const winCat = st.cats[race.w];
        if (winCat) {
            winCat.el.classList.add('is-win');
            layout(stateHost(st), FINISH_MS, performance.now());
            const lane = st.laneEls[race.w];
            if (st.track && lane) {
                const old = st.track.querySelector('.race-tape');
                if (old) old.remove();
                const g = geometry(st);
                const tape = document.createElement('div');
                tape.className = 'race-tape';
                tape.innerHTML = '<i></i><i></i><b></b>';
                tape.style.left = g.finishX + 'px';
                tape.style.top = (lane.offsetTop + lane.offsetHeight / 2) + 'px';
                st.track.appendChild(tape);
            }
        }
    }

    function stateHost(st) {
        return st.root ? st.root.parentNode : null;
    }

    function highlight(host, items, winnerIndex) {
        const st = stateOf(host);
        if (!st.race) {
            // レースを経ずに呼ばれたときも 1着だけは示す
            st.race = { w: winnerIndex, finals: st.items.map((_, i) => (i === winnerIndex ? 1 : 0.5)), events: [], curves: st.items.map(() => new Array(K + 1).fill(0)) };
            st.phase = 'done';
            showResult(st);
        }
    }

    global.Roulette = {
        render,
        spin,
        highlight,
        dealerSvg,
        poseSvg,
        stopBgm,
        SEG_COLORS: COLORS,
        FINISH_MS
    };
})(window);
