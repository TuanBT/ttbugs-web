// =============================================================================
// tTBugs Web - Ported from C# WinForms Desktop Pet
// Original authors: TrungDQ + TuanBT
// =============================================================================

(function () {
    'use strict';

    // =========================================================================
    // CONSTANTS (from CONSTANT.cs)
    // =========================================================================
    const DEBUG = new URLSearchParams(window.location.search).has('debug');

    const CONST = {
        range: 300,
        appr: 50,
        standWaitingTimeMin: 1000,
        standWaitingTimeMax: 4000,
        randomRotateMin: 700,
        randomRotateMax: 6000,
        protectedRange: 100,
        opacityBug: 1,
        timeMouseOn: 300,
        timeShowHeart: 2000,
        timeEvent: DEBUG ? 45 * 1000 : 5 * 60 * 1000,
        talkRandomTimerMin: 8 * 1000,
        talkRandomTimerMax: 15 * 1000,
        talkTime: 4 * 1000,
        waitMeetTime: 10 * 1000,
        bugSize: 35,
        step: 5,
        meetDate: new Date(2014, 0, 1) // Jan 1, 2014
    };

    // =========================================================================
    // GLOBAL STATE (from VARIABLE.cs)
    // =========================================================================
    const STATE = {
        isStand: false,
        acceptTalk: true,
        busy: false,  // true = button action or event in progress, block all autonomous behavior
        countMeetThreshold: 10, // random 2-10, starts high so first meetings show love
        mouseX: -1000,
        mouseY: -1000,
        sleepHouse: false,
        eventActive: false
    };

    // =========================================================================
    // UTILITY
    // =========================================================================
    function randInt(min, max) {
        return Math.floor(Math.random() * (max - min)) + min;
    }

    function distance(x1, y1, x2, y2) {
        return Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2);
    }

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    // Touch-as-mouse: tap near a bug to scare it away
    let lastTouchX = -1000, lastTouchY = -1000;

    // =========================================================================
    // BUG CLASS
    // =========================================================================
    class Bug {
        constructor(config) {
            this.name = config.name;
            this.normalImage = config.normalImage;
            this.specialImage = config.specialImage;
            this.loveImage = config.loveImage;
            this.blackImage = config.blackImage;
            this.sentences = config.sentences;
            this.goodNight = config.goodNight;

            // DOM elements
            this.el = document.getElementById(config.elId);
            this.img = this.el.querySelector('img');
            this.speechEl = document.getElementById(config.speechId);
            this.speechText = this.speechEl.querySelector('.speech-text');
            this.heartEl = config.heartId ? document.getElementById(config.heartId) : null;

            // Position
            this.x = randInt(50, window.innerWidth - 100);
            this.y = randInt(50, window.innerHeight - 100);

            // Movement target
            this.targetX = this.x;
            this.targetY = this.y;
            this.speed = 50; // ms per step
            this.moving = false;
            this.stepRatio = 0;
            this.wDis = 0;
            this.hDis = 0;

            // State
            this.isTalking = false;
            this.isLove = false;
            this.opacity = CONST.opacityBug;
            this.visible = true;

            // Timers
            this._moveInterval = null;
            this._standTimeout = null;
            this._talkTimer = null;
            this._talkStopTimer = null;
            this._mouseCheckInterval = null;

            // Init position
            this._render();
            this._startRandomTalk();
            this._startMouseCheck();
            this._action();

            // Touch on bug directly → flee (mobile support)
            this.el.style.pointerEvents = 'auto';
            this.el.addEventListener('touchstart', (e) => {
                e.preventDefault();
                if (STATE.isStand || STATE.busy || !this.visible) return;
                const t = e.touches[0];
                STATE.mouseX = t.clientX;
                STATE.mouseY = t.clientY;
                this._stopMove();
                clearTimeout(this._standTimeout);
                this._action();
            });
        }

        // --- MOVEMENT (from Bug_Free.cs) ---

        _determineTarget(current, maxBound) {
            let newPos = -1;
            let attempts = 0;
            while (attempts < 100) {
                const ranNum = randInt(-CONST.range, CONST.range);
                newPos = current + ranNum;
                if (
                    newPos >= 0 &&
                    newPos <= maxBound &&
                    Math.abs(newPos - current) * 2 > CONST.appr &&
                    !(newPos > STATE.mouseX - CONST.protectedRange && newPos < STATE.mouseX + CONST.protectedRange)
                ) {
                    return newPos;
                }
                attempts++;
            }
            // Fallback: just pick a valid random position
            return clamp(current + randInt(-CONST.range, CONST.range), 0, maxBound);
        }

        _action() {
            if (STATE.isStand || STATE.busy || !this.visible) return;

            const maxW = window.innerWidth - CONST.bugSize;
            const maxH = window.innerHeight - CONST.bugSize;
            this.targetX = this._determineTarget(this.x, maxW);
            this.targetY = this._determineTarget(this.y, maxH);

            this.wDis = Math.abs(this.x - this.targetX);
            this.hDis = Math.abs(this.y - this.targetY);
            const whDis = Math.sqrt(this.wDis ** 2 + this.hDis ** 2);
            this.stepRatio = whDis > 0 ? CONST.step / whDis : 0;

            this.speed = randInt(10, 100);
            this.moving = true;

            this._startMove();
        }

        _startMove() {
            this._stopMove();
            this._moveInterval = setInterval(() => this._moveStep(), this.speed);
        }

        _stopMove() {
            if (this._moveInterval) {
                clearInterval(this._moveInterval);
                this._moveInterval = null;
            }
        }

        _moveStep() {
            if (STATE.isStand || STATE.busy) {
                this._stopMove();
                if (!STATE.busy) this._moveDone();
                return;
            }

            const dist = distance(this.x, this.y, this.targetX, this.targetY);
            if (dist > CONST.appr) {
                const dx = Math.round(this.wDis * this.stepRatio);
                const dy = Math.round(this.hDis * this.stepRatio);

                if (this.x > this.targetX) this.x -= dx;
                else if (this.x < this.targetX) this.x += dx;

                if (this.y > this.targetY) this.y -= dy;
                else if (this.y < this.targetY) this.y += dy;

                this._render();
            } else {
                this._stopMove();
                this._moveDone();
            }
        }

        _moveDone() {
            // Stand for a random time, then pick new action
            const waitTime = randInt(CONST.standWaitingTimeMin, CONST.standWaitingTimeMax);
            this._standTimeout = setTimeout(() => {
                this._action();
            }, waitTime);
        }

        // --- MOUSE AVOIDANCE (from Bug_Free.cs timer4) ---

        _startMouseCheck() {
            this._mouseCheckInterval = setInterval(() => {
                if (STATE.isStand || STATE.busy || !this.visible) return;
                if (
                    this.x > STATE.mouseX - CONST.protectedRange &&
                    this.x < STATE.mouseX + CONST.protectedRange &&
                    this.y > STATE.mouseY - CONST.protectedRange &&
                    this.y < STATE.mouseY + CONST.protectedRange
                ) {
                    // Mouse is near! Flee!
                    this._stopMove();
                    clearTimeout(this._standTimeout);
                    this._action();
                }
            }, CONST.timeMouseOn);
        }

        // --- TALKING (from Bug_Free_Talking.cs) ---

        _startRandomTalk() {
            const scheduleNext = () => {
                const interval = randInt(CONST.talkRandomTimerMin, CONST.talkRandomTimerMax);
                this._talkTimer = setTimeout(() => {
                    if (!STATE.busy) {
                        this.startTalk(this.sentences[randInt(0, this.sentences.length)], CONST.talkTime);
                    }
                    scheduleNext();
                }, interval);
            };
            scheduleNext();
        }

        startTalk(text, duration) {
            if (!STATE.acceptTalk || !this.visible) return;
            if (this.isTalking) this.stopTalk(false);

            // Stop movement while talking
            this._stopMove();
            clearTimeout(this._standTimeout);
            this.moving = false;

            // Switch to special image
            this.img.src = this.specialImage;
            this.isTalking = true;

            // Truncate to ~48 chars
            const displayText = text.length > 48 ? text.substring(0, 48) + '...' : text;
            this.speechText.textContent = displayText;
            this.speechEl.classList.add('visible');
            this._updateSpeechPosition();

            // Stop after duration
            this._talkStopTimer = setTimeout(() => {
                this.stopTalk();
            }, duration);
        }

        stopTalk(resume = true) {
            this.isTalking = false;
            this.speechEl.classList.remove('visible');
            this.img.src = this.normalImage;
            clearTimeout(this._talkStopTimer);

            // Resume movement (skip when force-stopping for meet button etc.)
            if (resume) this._action();
        }

        _updateSpeechPosition() {
            this.speechEl.style.left = (this.x + 10) + 'px';
            this.speechEl.style.top = (this.y - 90) + 'px';
        }

        // --- LOVE/EVENTS (from Bug.cs StartLove/StopLove) ---

        startLove(duration, showHeart, loveImg) {
            this._stopMove();
            clearTimeout(this._standTimeout);
            this.img.src = loveImg || this.loveImage;
            this.isLove = true;
            this.setOpacity(1);
            STATE.acceptTalk = false;

            if (showHeart && this.heartEl) {
                this.heartEl.style.left = (this.x - 10) + 'px';
                this.heartEl.style.top = (this.y - 30) + 'px';
                this.heartEl.classList.add('visible');
            }
        }

        stopLove(resume = true) {
            this.isLove = false;
            this.img.src = this.normalImage;
            this.setOpacity(CONST.opacityBug);
            STATE.acceptTalk = true;

            if (this.heartEl) {
                this.heartEl.classList.remove('visible');
            }

            if (resume) this._action();
        }

        // --- STAND / CONTINUE ---

        stand() {
            this.stopTalk(false);
            this.stopLove(false);
            this._stopMove();
            clearTimeout(this._standTimeout);
        }

        continueRun() {
            STATE.isStand = false;
            STATE.acceptTalk = true;
            this._action();
        }

        // --- RENDERING ---

        setOpacity(val) {
            this.opacity = val;
            this.el.style.opacity = val;
        }

        setVisible(val) {
            this.visible = val;
            this.el.style.display = val ? 'block' : 'none';
            if (!val) {
                this.speechEl.classList.remove('visible');
                if (this.heartEl) this.heartEl.classList.remove('visible');
            }
        }

        changeImage(src) {
            this.img.src = src;
        }

        setPosition(x, y) {
            this.x = x;
            this.y = y;
            this._render();
        }

        _render() {
            this.el.style.left = this.x + 'px';
            this.el.style.top = this.y + 'px';
            this.el.style.opacity = this.opacity;

            // Update speech bubble position if talking
            if (this.isTalking) {
                this._updateSpeechPosition();
            }
        }

        // --- SLEEP ---

        appearTo(targetX, targetY) {
            // Fade out, teleport, fade in (from Bug.cs AppearTo)
            this.setOpacity(0);
            setTimeout(() => {
                this.x = targetX;
                this.y = targetY;
                this._render();
                // Fade back to low opacity
                let op = 0;
                const fadeIn = setInterval(() => {
                    op += 0.05;
                    if (op >= 0.5) {
                        op = 0.5;
                        clearInterval(fadeIn);
                    }
                    this.setOpacity(op);
                }, 100);
            }, 500);
        }

        destroy() {
            this._stopMove();
            clearTimeout(this._standTimeout);
            clearTimeout(this._talkTimer);
            clearTimeout(this._talkStopTimer);
            clearInterval(this._mouseCheckInterval);
        }
    }

    // =========================================================================
    // MAIN CONTROLLER (from Main.cs)
    // =========================================================================
    class TtBugsApp {
        constructor() {
            // DOM
            this.eventOverlay = document.getElementById('event-overlay');
            this.eventImage = document.getElementById('event-image');
            this.eventText = document.getElementById('event-text');
            this.houseEl = document.getElementById('house');
            this.infoDays = document.getElementById('info-days');

            // Create bugs
            this.lion = new Bug({
                name: 'lion',
                elId: 'bug-lion',
                speechId: 'speech-lion',
                heartId: 'heart-lion',
                normalImage: 'images/lion1.gif',
                specialImage: 'images/lion2.gif',
                loveImage: 'images/lion2.gif',
                blackImage: 'images/lion1_black.png',
                sentences: SENTENCES.lion,
                goodNight: SENTENCES.goodNightLion
            });

            this.chicken = new Bug({
                name: 'chicken',
                elId: 'bug-chicken',
                speechId: 'speech-chicken',
                heartId: null,
                normalImage: 'images/chickenA1.gif',
                specialImage: 'images/chickenA2.gif',
                loveImage: 'images/hatching-chicken-in-love.gif',
                blackImage: 'images/chicken_black.png',
                sentences: SENTENCES.chicken,
                goodNight: SENTENCES.goodNightChicken
            });

            // Meeting state
            this.countMeet = 0;
            this.eventActive = false;

            // Show days info
            this._updateDaysInfo();

            // Start timers
            this._startMeetTimer();
            this._startEventTimer();

            // Mouse tracking
            document.addEventListener('mousemove', (e) => {
                STATE.mouseX = e.clientX;
                STATE.mouseY = e.clientY;
            });

            // Touch: tap to scare bugs, drag to chase
            document.addEventListener('touchstart', (e) => {
                if (e.touches.length > 0) {
                    STATE.mouseX = e.touches[0].clientX;
                    STATE.mouseY = e.touches[0].clientY;
                }
            }, { passive: true });

            document.addEventListener('touchmove', (e) => {
                if (e.touches.length > 0) {
                    STATE.mouseX = e.touches[0].clientX;
                    STATE.mouseY = e.touches[0].clientY;
                }
            }, { passive: true });

            document.addEventListener('touchend', () => {
                // Reset mouse position so bugs stop fleeing
                setTimeout(() => {
                    STATE.mouseX = -1000;
                    STATE.mouseY = -1000;
                }, 500);
            }, { passive: true });

            // Meet button
            document.getElementById('btn-meet').addEventListener('click', () => {
                this._moveBugsTogether();
            });
            document.getElementById('btn-meet').addEventListener('touchend', (e) => {
                e.preventDefault();
                this._moveBugsTogether();
            });

            // Talk button
            document.getElementById('btn-talk').addEventListener('click', () => {
                this._makeBothTalk();
            });
            document.getElementById('btn-talk').addEventListener('touchend', (e) => {
                e.preventDefault();
                this._makeBothTalk();
            });

            // Window resize: keep bugs in bounds
            window.addEventListener('resize', () => {
                const maxW = window.innerWidth - CONST.bugSize;
                const maxH = window.innerHeight - CONST.bugSize;
                this.lion.x = clamp(this.lion.x, 0, maxW);
                this.lion.y = clamp(this.lion.y, 0, maxH);
                this.chicken.x = clamp(this.chicken.x, 0, maxW);
                this.chicken.y = clamp(this.chicken.y, 0, maxH);
                this.lion._render();
                this.chicken._render();
            });

            // "Don't kill me" easter egg
            window.addEventListener('beforeunload', (e) => {
                e.preventDefault();
                return SENTENCES.dontKill;
            });

            if (DEBUG) {
                console.log('[tTBugs] Debug mode ON - event check every 45s');
            }
            console.log('[tTBugs] Talk every 8-15s. Tap/touch bugs on mobile to scare them.');
        }

        // --- BUTTON STATE ---

        _setButtonsEnabled(enabled) {
            document.getElementById('btn-meet').disabled = !enabled;
            document.getElementById('btn-talk').disabled = !enabled;
        }

        // --- MOVE BUGS TOGETHER (button action) ---

        _moveBugsTogether() {
            if (this.eventActive || STATE.sleepHouse || STATE.busy) return;

            // Lock
            STATE.busy = true;
            STATE.acceptTalk = false;
            this._setButtonsEnabled(false);

            // Cancel any existing forced meet check
            if (this._meetForceCheck) clearInterval(this._meetForceCheck);
            // Stop regular meet timer to avoid double-trigger
            clearTimeout(this._meetInterval);

            // Pick a center point between them
            const centerX = Math.round((this.lion.x + this.chicken.x) / 2);
            const centerY = Math.round((this.lion.y + this.chicken.y) / 2);
            const offset = Math.floor(CONST.bugSize / 3);
            const lionTargetX = centerX - offset;
            const lionTargetY = centerY;
            const chickenTargetX = centerX + offset;
            const chickenTargetY = centerY;

            // Fully stop both bugs without restarting random movement
            [this.lion, this.chicken].forEach(bug => {
                bug._stopMove();
                bug.stopTalk(false);
                bug.stopLove(false);
                clearTimeout(bug._standTimeout);
            });

            // Custom movement loop — bypasses _moveStep/appr so bugs
            // actually reach each other instead of stopping 50px short
            const stepSize = 4;
            this._meetForceCheck = setInterval(() => {
                const dist = distance(this.lion.x, this.lion.y, this.chicken.x, this.chicken.y);
                if (dist < CONST.bugSize * 1.5) {
                    clearInterval(this._meetForceCheck);
                    this._meetForceCheck = null;
                    [this.lion, this.chicken].forEach(bug => {
                        bug.setOpacity(1);
                    });
                    const eventNum = randInt(1, 11);
                    this._triggerEvent(eventNum);
                    return;
                }

                // Move lion toward its target
                const dxL = lionTargetX - this.lion.x;
                const dyL = lionTargetY - this.lion.y;
                const distL = Math.sqrt(dxL * dxL + dyL * dyL);
                if (distL > 1) {
                    this.lion.x += Math.round(dxL / distL * stepSize);
                    this.lion.y += Math.round(dyL / distL * stepSize);
                    this.lion._render();
                }

                // Move chicken toward its target
                const dxC = chickenTargetX - this.chicken.x;
                const dyC = chickenTargetY - this.chicken.y;
                const distC = Math.sqrt(dxC * dxC + dyC * dyC);
                if (distC > 1) {
                    this.chicken.x += Math.round(dxC / distC * stepSize);
                    this.chicken.y += Math.round(dyC / distC * stepSize);
                    this.chicken._render();
                }
            }, 30);
        }

        // --- MAKE BOTH TALK (button action) ---

        _makeBothTalk() {
            if (STATE.sleepHouse || this.eventActive || STATE.busy) return;

            // Lock
            STATE.busy = true;
            this._setButtonsEnabled(false);

            // Stop all current activity without restarting
            [this.lion, this.chicken].forEach(bug => {
                bug._stopMove();
                bug.stopTalk(false);
                bug.stopLove(false);
                clearTimeout(bug._standTimeout);
            });

            // Force talk (bypass acceptTalk check by setting it temporarily)
            STATE.acceptTalk = true;
            this.lion.startTalk(
                SENTENCES.lion[randInt(0, SENTENCES.lion.length)],
                CONST.talkTime
            );
            this.chicken.startTalk(
                SENTENCES.chicken[randInt(0, SENTENCES.chicken.length)],
                CONST.talkTime
            );
            STATE.acceptTalk = false;

            // Clear any previous unlock timer
            clearTimeout(this._talkBusyTimer);
            // Unlock after talk duration — use single timer as the authority
            this._talkBusyTimer = setTimeout(() => {
                // Force-stop talk residue (in case _talkStopTimer hasn't fired yet)
                this.lion.stopTalk(false);
                this.chicken.stopTalk(false);
                // Unlock and resume
                STATE.busy = false;
                STATE.acceptTalk = true;
                this._setButtonsEnabled(true);
                this.lion._action();
                this.chicken._action();
            }, CONST.talkTime + 100);
        }

        // --- MEETING DETECTION (from Main.cs tmrMeet_Tick) ---

        _startMeetTimer() {
            this._meetInterval = setTimeout(() => this._meetTick(), CONST.waitMeetTime);
        }

        _meetTick() {
            // If there's an active event overlay, clean it up
            if (this.eventActive) {
                this._cleanupEvent();
                this._meetInterval = setTimeout(() => this._meetTick(), CONST.waitMeetTime);
                return;
            }

            // Skip natural meet detection during button actions
            if (STATE.busy) {
                this._meetInterval = setTimeout(() => this._meetTick(), 200);
                return;
            }

            // Check if bugs meet (distance < bugSize)
            const dist = distance(this.lion.x, this.lion.y, this.chicken.x, this.chicken.y);
            if (dist < CONST.bugSize) {
                if (this.countMeet >= STATE.countMeetThreshold) {
                    // Reset counter with new random threshold
                    STATE.countMeetThreshold = randInt(2, 11);
                    this.countMeet = 0;

                    // Stop both bugs cleanly
                    this.lion.stand();
                    this.chicken.stand();
                    this.lion.setOpacity(1);
                    this.chicken.setOpacity(1);

                    // Pick random event 1-10
                    const eventNum = randInt(1, 11);
                    this._triggerEvent(eventNum);
                } else {
                    // Regular meeting: show love briefly
                    this.countMeet++;
                    this.lion.stopTalk(false);
                    this.chicken.stopTalk(false);
                    this.lion.startLove(CONST.timeShowHeart, true, 'images/lion2.gif');
                    this.chicken.startLove(CONST.timeShowHeart, false, 'images/hatching-chicken-in-love.gif');

                    // After love timeout, restore
                    setTimeout(() => {
                        this.lion.stopLove();
                        this.chicken.stopLove();
                    }, CONST.timeShowHeart);

                    this._meetInterval = setTimeout(() => this._meetTick(), CONST.waitMeetTime);
                    return;
                }
            }

            if (!this.eventActive) {
                this._meetInterval = setTimeout(() => this._meetTick(), 200);
            }
        }

        // --- EVENTS (from Main.cs, 10 events) ---

        _triggerEvent(num) {
            this.eventActive = true;
            STATE.busy = true;
            // Clear any pending meet checks
            clearTimeout(this._meetInterval);
            let duration = 2000;

            const lionX = this.lion.x;
            const lionY = this.lion.y;
            const chickenX = this.chicken.x;
            const chickenY = this.chicken.y;
            const minX = Math.min(lionX, chickenX);
            const minY = Math.min(lionY, chickenY);

            // Hide event text by default
            this.eventText.style.display = 'none';

            switch (num) {
                case 1: // Hearts/Love
                    this.lion.startLove(0, true, 'images/lion2.gif');
                    this.chicken.startLove(0, false, 'images/hatching-chicken-in-love.gif');
                    this._showEventImage('images/heart_liebe.gif',
                        minX - CONST.bugSize, minY - CONST.bugSize);
                    duration = 5500;
                    break;

                case 2: // Rain
                    this._showEventImage('images/Rain.gif',
                        minX - CONST.bugSize, minY - CONST.bugSize * 1.5);
                    duration = 5000;
                    break;

                case 3: // Starry Sky
                    this.lion.setOpacity(0);
                    this.chicken.setOpacity(0);
                    this.chicken.setPosition(lionX - CONST.bugSize, lionY);
                    this._showEventImage('images/StarSky.gif',
                        lionX - 65, lionY - 105);
                    duration = 2000;
                    break;

                case 4: // Lightning
                    this._showEventImage('images/Lightning_spin.gif',
                        lionX - 120, lionY - 100);
                    this.lion.changeImage('images/lion1_black.png');
                    this.chicken.changeImage('images/chicken_black.png');
                    duration = 2000;
                    break;

                case 5: // Bathing
                    this.lion.setOpacity(0);
                    this.chicken.setOpacity(0);
                    this.lion.setPosition(chickenX - CONST.bugSize, chickenY);
                    this._showEventImage('images/tamMat.gif', lionX, lionY);
                    duration = 2000;
                    break;

                case 6: // Bus
                    this.lion.setOpacity(0);
                    this.chicken.setOpacity(0);
                    this.lion.setPosition(chickenX - CONST.bugSize, chickenY);
                    this._showEventImage('images/bus55.gif', lionX, lionY);
                    duration = 2000;
                    break;

                case 7: // W.C / Toilet
                    this.lion.setOpacity(0);
                    this.chicken.setOpacity(0);
                    this.lion.setPosition(chickenX - CONST.bugSize, chickenY);
                    this._showEventImage('images/Tolet.gif', lionX, lionY);
                    duration = 2000;
                    break;

                case 8: // Days counter
                    const days = Math.floor((Date.now() - CONST.meetDate.getTime()) / (1000 * 60 * 60 * 24));
                    const years = (days / 365.25).toFixed(1);
                    this.eventImage.style.display = 'none';
                    this.eventText.textContent = `${days} ngày (~${years} năm)`;
                    this.eventText.style.display = 'block';
                    this.eventOverlay.style.left = minX + 'px';
                    this.eventOverlay.style.top = minY + 'px';
                    this.eventOverlay.classList.add('visible');
                    duration = 2000;
                    break;

                case 9: // Mid-Autumn Festival (Trung Thu)
                    this.lion.setOpacity(0);
                    this.chicken.setOpacity(0);
                    this.chicken.setPosition(lionX - CONST.bugSize, lionY);
                    this._showEventImage('images/trungthu.gif',
                        lionX - 70, lionY - 40);
                    duration = 2000;
                    break;

                case 10: // Christmas/Noel
                    this.lion.setOpacity(0);
                    this.chicken.setOpacity(0);
                    this.lion.setPosition(chickenX - CONST.bugSize, chickenY);
                    this._showEventImage('images/Noel.gif', lionX, lionY);
                    duration = 2000;
                    break;
            }

            // Schedule cleanup
            this._meetInterval = setTimeout(() => this._meetTick(), duration);
        }

        _showEventImage(src, x, y) {
            this.eventImage.src = src;
            this.eventImage.style.display = 'block';
            this.eventOverlay.style.left = Math.max(0, x) + 'px';
            this.eventOverlay.style.top = Math.max(0, y) + 'px';
            this.eventOverlay.classList.add('visible');
        }

        _cleanupEvent() {
            // 1) Hide overlay
            this.eventOverlay.classList.remove('visible');
            this.eventImage.style.display = 'none';
            this.eventText.style.display = 'none';

            // 2) Fully stop both bugs (no auto-restart)
            [this.lion, this.chicken].forEach(bug => {
                bug._stopMove();
                bug.stopTalk(false);
                bug.stopLove(false);
                clearTimeout(bug._standTimeout);
            });

            // 3) Restore images and opacity
            this.lion.changeImage('images/lion1.gif');
            this.chicken.changeImage('images/chickenA1.gif');
            this.lion.setOpacity(CONST.opacityBug);
            this.chicken.setOpacity(CONST.opacityBug);

            // 4) Separate bugs so they don't immediately re-trigger
            const offsetX = randInt(150, 300);
            const offsetY = randInt(-100, 100);
            const maxW = window.innerWidth - CONST.bugSize;
            const maxH = window.innerHeight - CONST.bugSize;
            this.lion.setPosition(
                clamp(this.lion.x - offsetX, 0, maxW),
                clamp(this.lion.y + offsetY, 0, maxH)
            );
            this.chicken.setPosition(
                clamp(this.chicken.x + offsetX, 0, maxW),
                clamp(this.chicken.y - offsetY, 0, maxH)
            );

            // 5) Unlock state LAST, then resume exactly once
            this.eventActive = false;
            STATE.busy = false;
            STATE.acceptTalk = true;
            this._setButtonsEnabled(true);
            this.lion.continueRun();
            this.chicken.continueRun();
        }

        // --- DAY/NIGHT & SLEEP (from Main.cs tmrEvent_Tick) ---

        _startEventTimer() {
            setInterval(() => this._eventTick(), CONST.timeEvent);
        }

        _eventTick() {
            const hour = new Date().getHours();

            // Sleep hours: 0:00-4:00 AM and 12:00-12:59 PM
            const isSleepTime = (hour >= 0 && hour <= 4) || (hour >= 12 && hour < 13);

            if (isSleepTime) {
                if (!STATE.sleepHouse) {
                    this._goToSleep();
                }
            } else {
                if (STATE.sleepHouse) {
                    this._wakeUp();
                }
            }
        }

        _goToSleep() {
            STATE.sleepHouse = true;

            // Show house in bottom-right
            const houseX = window.innerWidth - 130;
            const houseY = window.innerHeight - 110;
            this.houseEl.style.left = houseX + 'px';
            this.houseEl.style.top = houseY + 'px';
            this.houseEl.classList.add('visible');

            // Stop meeting detection
            clearTimeout(this._meetInterval);

            // Stop both bugs and send to house
            this.lion.stand();
            this.chicken.stand();

            // Good night messages
            this.lion.startTalk(SENTENCES.goodNightLion, 5000);
            setTimeout(() => {
                this.chicken.startTalk(SENTENCES.goodNightChicken, 5000);
            }, 2000);

            // After messages, hide bugs
            setTimeout(() => {
                this.lion.stopTalk(false);
                this.chicken.stopTalk(false);
                this.lion.setVisible(false);
                this.chicken.setVisible(false);
            }, 8000);
        }

        _wakeUp() {
            STATE.sleepHouse = false;
            this.houseEl.classList.remove('visible');

            // Show and restart bugs
            this.lion.setVisible(true);
            this.chicken.setVisible(true);
            this.lion.setOpacity(CONST.opacityBug);
            this.chicken.setOpacity(CONST.opacityBug);
            this.lion.continueRun();
            this.chicken.continueRun();

            // Restart meeting detection
            this._startMeetTimer();
        }

        // --- INFO ---

        _updateDaysInfo() {
            const days = Math.floor((Date.now() - CONST.meetDate.getTime()) / (1000 * 60 * 60 * 24));
            const years = (days / 365.25).toFixed(1);
            this.infoDays.textContent = `${days} ngày (~${years} năm) bên nhau`;
        }
    }

    // =========================================================================
    // INIT
    // =========================================================================
    window.addEventListener('DOMContentLoaded', () => {
        new TtBugsApp();
    });

})();
