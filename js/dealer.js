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

    // ポーカー以外の抽選では、その種目に合わせたセリフに差し替える
    const KIND_LINES = {
        envelope: {
            sit: ['封筒を選ぶにゃ'], deal: ['封筒を配るにゃ', 'どの封筒にゃ…'],
            watch: ['どの封筒にゃ…', '中身が気になるにゃ…', 'ドキドキにゃ…'], open: ['開けるにゃ！', 'オープンにゃ！'],
            win: ['当たりの封筒にゃ！', '交渉権確定にゃ！']
        },
        amida: {
            sit: ['あみだにゃ'], deal: ['線を引いたにゃ', 'どこにつながるにゃ'],
            watch: ['どこに行くにゃ…', 'たどるにゃ…', 'その先は…にゃ'], open: ['着いたにゃ！'],
            win: ['つながったにゃ！', '当たりにゃ！']
        },
        garapon: {
            sit: ['ガラガラにゃ'], deal: ['回すにゃ！', 'ガラガラにゃ〜'],
            watch: ['何色が出るにゃ…', 'ガラガラにゃ〜', 'まわせまわせにゃ'], open: ['出たにゃ！'], win: ['カランカラン♪にゃ！', '大当たりにゃ！'],
            shock: ['落ちたにゃ！？', 'ころがったにゃ！？']
        },
        flag: {
            sit: ['よーい…にゃ'], deal: ['うつぶせにゃ', 'よーい…にゃ'],
            watch: ['どっちにゃ…', 'がんばれにゃ！', 'いい勝負にゃ…'], open: ['取ったにゃ！'], win: ['旗ゲットにゃ！', 'ナイスダイブにゃ！']
        }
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
            if (board.querySelector('.sd-row, .mg-envs, .mg-amida, .mg-gara, .mg-flag')) return 'deal';
            return 'sit';
        }

        function update() {
            const next = sceneNow();
            if (next === scene) return;
            scene = next;
            setPose(next === 'comeback' ? 'win' : next);
            const kl = KIND_LINES[stage.dataset.kind] || {};
            // ポーカー以外は演出の切り替わりが速いので、見守りのセリフは出したままにする
            const isMg = !!KIND_LINES[stage.dataset.kind];
            say(pick(kl[next] || LINES[next] || ['']), next === 'win' || next === 'comeback' || (isMg && next === 'watch'));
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
