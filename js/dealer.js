// js/dealer.js — ポーカー抽選のディーラー（ぶちネコ）
//
// 卓の奥に座って、場面に合わせてポーズとセリフを変えるだけの係。
// ポーカーの進行（showdown.js）には一切手を入れず、画面の状態（バナーや卓のクラス）を
// 見て反応する。進行役のボードでも、観戦の指名シートでも同じように動く。
(function (global) {
    'use strict';

    // 場面ごとのセリフ。同じ場面が続くあいだは繰り返さない
    const LINES = {
        sit: ['勝負するにゃ', 'いらっしゃいにゃ', '準備はいいにゃ？'],
        deal: ['配るにゃ', 'カード行くにゃ', 'よく切ったにゃ'],
        watch: ['運命の5枚目にゃ…', 'ドキドキにゃ…', 'さあどうなるにゃ'],
        crouch: [''],
        open: ['オープンにゃ！', 'めくるにゃ！'],
        shock: ['ちょっとまったにゃ！？', 'にゃにゃっ！？', 'そんなのアリにゃ！？'],
        win: ['決着にゃ！', 'おめでとにゃ！'],
        comeback: ['大逆転にゃ！', 'ひっくり返ったにゃ！']
    };

    function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

    function setup(modal) {
        const stage = modal.querySelector('.lottery-stage');
        const banner = modal.querySelector('#showdown-banner');
        const board = modal.querySelector('#showdown');
        if (!stage || !banner || !board || !global.Roulette || !global.Roulette.dealerSvg) return;
        if (stage.querySelector('.sd-dealer')) return;

        const wrap = document.createElement('div');
        wrap.className = 'sd-dealer';
        wrap.innerHTML = '<div class="sd-dealer-cat"></div><div class="sd-dealer-bub"></div>';
        stage.insertBefore(wrap, board);

        const cat = wrap.querySelector('.sd-dealer-cat');
        const bub = wrap.querySelector('.sd-dealer-bub');
        let pose = '';
        let scene = '';
        let bubTimer = null;
        let blinkTimer = null;

        function setPose(p) {
            if (p === pose) return;
            pose = p;
            cat.innerHTML = global.Roulette.dealerSvg(p);
            cat.className = 'sd-dealer-cat is-' + p;
        }

        function say(text, keep) {
            clearTimeout(bubTimer);
            if (!text) { bub.classList.remove('on'); return; }
            bub.textContent = text;
            bub.classList.remove('on');
            void bub.offsetWidth;
            bub.classList.add('on');
            if (!keep) bubTimer = setTimeout(() => bub.classList.remove('on'), 2200);
        }

        // 待っているあいだはときどき瞬きする
        function idleBlink() {
            clearTimeout(blinkTimer);
            blinkTimer = setTimeout(() => {
                if (scene === 'sit') {
                    setPose('blink');
                    setTimeout(() => { if (scene === 'sit') setPose('sit'); }, 160);
                }
                idleBlink();
            }, 2400 + Math.random() * 2400);
        }

        function sceneNow() {
            const b = banner.className;
            const s = stage.className;
            if (/is-objection/.test(b) || /is-objection/.test(s)) return 'shock';
            if (/is-comeback/.test(b)) return 'comeback';
            if (/is-win/.test(b)) return 'win';
            if (/is-open/.test(b)) return 'open';
            if (/is-countdown/.test(b)) return 'crouch';
            if (/is-tense/.test(b)) return 'watch';
            if (board.querySelector('.sd-row')) return 'deal';
            return 'sit';
        }

        function update() {
            const next = sceneNow();
            if (next === scene) return;
            scene = next;
            setPose(next === 'comeback' ? 'win' : next);
            say(pick(LINES[next] || ['']), next === 'win' || next === 'comeback');
            if (next === 'sit') idleBlink();
        }

        const watcher = new MutationObserver(update);
        watcher.observe(banner, { attributes: true, attributeFilter: ['class'] });
        watcher.observe(stage, { attributes: true, attributeFilter: ['class'] });
        watcher.observe(board, { childList: true });

        // 開くたびに最初の席に戻す
        modal.addEventListener('show.bs.modal', () => { scene = ''; update(); });

        update();
    }

    function init() {
        const modal = document.getElementById('lotteryModal');
        if (modal) setup(modal);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})(window);
