// js/roulette.js — ルーレット抽選の盤面と回転演出
//
// ポーカー抽選（showdown.js）とは別枠。指名で「ルーレット枠」を選んだチームが
// 盤を回して、止まったところの選手をそのまま獲得する。
//
// 盤は canvas で描く。BGM の決めの位置（16.9秒）で必ず止まるので、
// 音を切っている端末でも同じ時間で終わる＝観戦側と進行役がずれない。
(function (global) {
    'use strict';

    /* ---------- 見た目 ---------- */

    const COLORS = ['#ffa53a', '#6fa4ec', '#ff8fb3', '#cfae3e', '#8d9197'];
    const INK = '#2d2a2e';
    const HIT = '#fff3a8';

    /* ---------- 時間 ---------- */

    const BGM_SRC = 'sounds/roulette-bgm.mp3';
    const SPIN_MS = 16900;   // BGM の決めの位置。ここで必ず止める
    const HEY_MS = 840;      // 「3・2・1・HEY!」が終わって回り出すまで
    const MIN_TURNS = 6;

    const TAU = Math.PI * 2;

    function esc(str) {
        return String(str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    /* ---------- BGM ---------- */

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

    function startBgm(on) {
        return new Promise(resolve => {
            const el = on ? bgm() : null;
            if (!el) { resolve(null); return; }
            let done = false;
            const fin = () => {
                if (done) return;
                done = true;
                el.removeEventListener('playing', fin);
                resolve(el);
            };
            try {
                el.currentTime = 0;
                el.addEventListener('playing', fin);
                setTimeout(fin, 1200);        // 鳴らなくても先へ進む
                const p = el.play();
                if (p && p.catch) p.catch(fin);
            } catch (e) { fin(); }
        });
    }

    function stopBgm() {
        if (!bgmEl) return;
        const base = bgmEl.volume;
        let step = 0;
        const iv = setInterval(() => {
            step++;
            try { bgmEl.volume = Math.max(0, base * (1 - step / 10)); } catch (e) { /* 無視 */ }
            if (step >= 10) {
                clearInterval(iv);
                try { bgmEl.pause(); bgmEl.currentTime = 0; bgmEl.volume = base; } catch (e) { /* 無視 */ }
            }
        }, 80);
    }

    /* ---------- 盤面 ---------- */

    // 盤の状態は host ごとに持つ（進行役と観戦で別インスタンスになるため）
    function stateOf(host) {
        if (!host.__rl) host.__rl = { theta: 0, items: [], hit: -1, spinning: false };
        return host.__rl;
    }

    function render(host, items) {
        const st = stateOf(host);
        st.items = items.slice();
        st.theta = 0;
        st.hit = -1;
        st.spinning = false;

        host.innerHTML =
            '<div class="rl-stage">' +
            '<svg class="rl-pointer" viewBox="0 0 62 74" aria-hidden="true">' +
            '<path d="M31 70L6 22A26 26 0 1 1 56 22Z" fill="' + INK + '"/>' +
            '<circle cx="31" cy="25" r="15" fill="#ffa53a" stroke="#fff" stroke-width="4"/>' +
            '<path d="M31 33c-4-3-7-5-7-8a3.5 3.5 0 0 1 7-1a3.5 3.5 0 0 1 7 1c0 3-3 5-7 8z" fill="#fff"/>' +
            '</svg>' +
            '<div class="rl-count" aria-hidden="true"></div>' +
            '<canvas class="rl-canvas" width="1040" height="1040"></canvas>' +
            '</div>';

        st.canvas = host.querySelector('.rl-canvas');
        st.ctx = st.canvas.getContext('2d');
        st.count = host.querySelector('.rl-count');
        draw(host);

        // 書体が後から来ると字が崩れるので、読み込み後に描き直す
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => draw(host)).catch(() => { /* 無視 */ });
        }
        return st.canvas;
    }

    // 盤からはみ出さない字数に詰める
    function fit(ctx, text, max) {
        if (ctx.measureText(text).width <= max) return text;
        let s = text;
        while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
        return s + '…';
    }

    function draw(host) {
        const st = stateOf(host);
        if (!st.ctx) return;
        const ctx = st.ctx;
        const S = st.canvas.width;
        const R = S / 2;
        const rad = R - 40;
        const n = st.items.length;
        const now = performance.now();

        ctx.clearRect(0, 0, S, S);

        // 外枠
        ctx.beginPath(); ctx.arc(R, R, R - 6, 0, TAU);
        ctx.fillStyle = INK; ctx.fill();

        if (!n) {
            ctx.beginPath(); ctx.arc(R, R, rad, 0, TAU);
            ctx.fillStyle = '#e6ddd0'; ctx.fill();
        }

        const seg = TAU / (n || 1);
        for (let i = 0; i < n; i++) {
            const a0 = st.theta + i * seg - Math.PI / 2;
            const a1 = a0 + seg;
            const isHit = (i === st.hit);

            ctx.beginPath(); ctx.moveTo(R, R); ctx.arc(R, R, rad, a0, a1); ctx.closePath();
            let ci = i % COLORS.length;
            // 最後と最初が同じ色で隣り合うのを避ける
            if (i === n - 1 && ci === 0 && n > 1) ci = 2;
            ctx.fillStyle = isHit ? HIT : COLORS[ci];
            ctx.fill();
            ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();

            ctx.save();
            ctx.translate(R, R); ctx.rotate(a0 + seg / 2);
            const fs = Math.max(13, Math.min(54, Math.floor(rad * seg * 0.52)));
            ctx.font = '700 ' + fs + 'px "Dela Gothic One","Zen Kaku Gothic New",system-ui,sans-serif';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.lineWidth = Math.max(3, fs * 0.16);
            ctx.strokeStyle = INK;
            const label = fit(ctx, String(st.items[i]), rad - 110);
            if (!isHit) ctx.strokeText(label, rad - 22, 0);
            ctx.fillStyle = isHit ? INK : '#fff';
            ctx.fillText(label, rad - 22, 0);
            ctx.restore();
        }

        // 電飾
        const bulbs = 24;
        for (let k = 0; k < bulbs; k++) {
            const a = k / bulbs * TAU;
            const on = st.spinning ? ((k + Math.floor(now / 110)) % 2 === 0) : (k % 2 === 0);
            ctx.beginPath();
            ctx.arc(R + Math.cos(a) * (R - 23), R + Math.sin(a) * (R - 23), 9, 0, TAU);
            ctx.fillStyle = on ? HIT : '#7a6f68';
            ctx.fill();
        }

        // ハブ（肉球）
        ctx.beginPath(); ctx.arc(R, R, 70, 0, TAU);
        ctx.fillStyle = '#fff'; ctx.fill();
        ctx.lineWidth = 9; ctx.strokeStyle = INK; ctx.stroke();
        ctx.fillStyle = '#ff8fb3';
        ctx.beginPath(); ctx.ellipse(R, R + 12, 22, 17, 0, 0, TAU); ctx.fill();
        [[-24, -12, 9], [-8, -26, 10], [10, -26, 10], [25, -12, 9]].forEach(p => {
            ctx.beginPath(); ctx.arc(R + p[0], R + p[1], p[2], 0, TAU); ctx.fill();
        });
    }

    /* ---------- カウントダウン ---------- */

    function countText(elapsed) {
        if (elapsed < 280) return '3';
        if (elapsed < 560) return '2';
        if (elapsed < HEY_MS) return '1';
        if (elapsed < HEY_MS + 1100) return 'HEY!';
        return '';
    }

    function showCount(host, text) {
        const st = stateOf(host);
        if (!st.count || st.countLast === text) return;
        st.countLast = text;
        st.count.className = 'rl-count';
        st.count.textContent = text;
        void st.count.offsetWidth;          // アニメーションを巻き戻す
        if (text) st.count.classList.add('show');
    }

    /* ---------- 回転 ---------- */

    /**
     * winnerIndex が針の下で止まるように回す。
     * 当選者は呼び出し側で先に決めておく（演出で結果を作らない）。
     */
    function spin(host, items, winnerIndex, opts) {
        const options = opts || {};
        const st = stateOf(host);
        if (!st.ctx) render(host, items);

        const n = st.items.length;
        if (!n) return Promise.resolve();

        const seg = TAU / n;
        // セグメント内で少しばらけさせる（毎回きっちり中央だと機械的に見える）。
        // 振り幅は半マス未満に抑える。はみ出すと止まる位置がずれる
        const jitter = (Math.random() - 0.5) * seg * 0.5;
        const target = -((winnerIndex + 0.5) * seg) + jitter;
        const cur = ((st.theta % TAU) + TAU) % TAU;
        const delta = (((target - cur) % TAU) + TAU) % TAU + TAU * (MIN_TURNS + Math.floor(Math.random() * 3));
        const start = st.theta;

        // 寸止め。ひとつ手前のマスで止まりかけてから、最後にもう1マス送る。
        // そのまま減速すると後半で答えが見えてしまうので、決着を最後に寄せる。
        // 送る量は「1マス」か、たまに「2マス」。まれに寸止めなしで素直に止める。
        // ただしマス数を超えて送ると一周して同じマスに戻り、寸止めにならない
        const r = Math.random();
        const maxTease = Math.min(2, n - 1);
        const tease = Math.min(r < 0.12 ? 0 : (r < 0.85 ? 1 : 2), maxTease);
        const creep = seg * tease;          // 最後に送る角度
        const creepMs = tease ? Math.min(1900, 900 + 500 * tease) : 0;

        const reduce = global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        st.spinning = true;
        host.classList.add('is-spinning');

        const finish = () => {
            st.theta = start + delta;
            st.spinning = false;
            host.classList.remove('is-spinning');
            host.classList.add('is-settled');
            showCount(host, '');
            draw(host);
            stopBgm();
        };

        if (reduce) { finish(); return Promise.resolve(); }

        st.countLast = null;
        showCount(host, '');

        // 時刻 → 角度。寸止めまでで (delta - creep) を使い切り、
        // 残りの creep を最後にゆっくり送る。終点は必ず start + delta
        const teaseEnd = SPIN_MS - creepMs;
        function angleAt(el) {
            if (el <= HEY_MS) return start;
            if (el < teaseEnd) {
                const t = (el - HEY_MS) / (teaseEnd - HEY_MS);
                return start + (delta - creep) * (1 - Math.pow(1 - t, 3));
            }
            if (!creepMs) return start + delta;
            const t = Math.min(1, (el - teaseEnd) / creepMs);
            return start + (delta - creep) + creep * (1 - Math.pow(1 - t, 2));
        }

        return startBgm(options.sound !== false).then(audio => new Promise(resolve => {
            const t0 = performance.now();
            let settled = false;
            const done = () => {
                if (settled) return;
                settled = true;
                clearTimeout(guard);
                finish();
                resolve();
            };

            // タブが裏に回ると requestAnimationFrame が止まる。
            // そのままだと回転が終わらず「結果を確定する」が押せないので、
            // 時間だけは必ず進める保険をかけておく
            const guard = setTimeout(done, SPIN_MS + 800);

            function step(now) {
                if (settled) return;
                // 音が鳴っていれば音の時刻に従う（端末差で演出がずれないように）
                const el = (audio && !audio.paused && !audio.ended && audio.currentTime > 0.02)
                    ? audio.currentTime * 1000
                    : now - t0;

                showCount(host, countText(el));

                st.theta = angleAt(el);
                draw(host);

                if (el < SPIN_MS) requestAnimationFrame(step);
                else done();
            }
            requestAnimationFrame(step);
        }));
    }

    /* ---------- 当選セグメントの強調 ---------- */

    function highlight(host, items, winnerIndex) {
        const st = stateOf(host);
        st.hit = winnerIndex;
        draw(host);
    }

    global.Roulette = {
        render,
        spin,
        highlight,
        SEG_COLORS: COLORS,
        SPIN_MS
    };
})(window);
