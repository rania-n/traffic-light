/**
 * ============================================================================
 * LOGIKA SIMULASI LAMPU LALU LINTAS & KENDARAAN (app.js)
 * ============================================================================
 * Aturan Lajur Kiri Indonesia:
 *   - Utara (⬇)   : sisi kanan kanvas (lajur luar 393, motor 343)
 *   - Timur (⬅)   : sisi bawah kanvas (lajur luar 393, motor 343)
 *   - Selatan (⬆) : sisi kiri kanvas  (lajur luar 247, motor 297)
 *   - Barat (➡)   : sisi atas kanvas  (lajur luar 247, motor 297)
 * ============================================================================
 */
(() => {
    // =========================================================================
    // 1. KONFIGURASI & STATE GLOBAL
    // =========================================================================
    const DIRS = ['utara', 'timur', 'selatan', 'barat'];

    const queryMode = (new URLSearchParams(window.location.search).get('mode') || '').toLowerCase();
    const urlMode = ['tanpa', 'lampu', 'nomobil', 'off'].includes(queryMode)
        ? 'tanpa'
        : (['mobil', 'kendaraan', 'ada', 'on'].includes(queryMode) ? 'mobil' : null);
    const savedMode = localStorage.getItem('tl_mode');

    const PRESETS = {
        cepat:  { green: 3, yellow: 1, allRed: 1 },
        normal: { green: 4, yellow: 2, allRed: 1 },
        padat:  { green: 8, yellow: 2, allRed: 2 },
    };

    const state = {
        mode: urlMode || savedMode || 'mobil', // 'tanpa' | 'mobil'
        running: true,
        speed: 1,
        theme: localStorage.getItem('tl_theme') || 'night',
        durations: { green: 4, yellow: 2, allRed: 1 },
        elapsed: 0,
    };

    // Tengah lajur kiri Indonesia pada kanvas 640x640
    const LANE_CENTER = {
        utara:   { outer: 393, motor: 343 },
        timur:   { outer: 393, motor: 343 },
        selatan: { outer: 247, motor: 297 },
        barat:   { outer: 247, motor: 297 },
    };

    const STOP_S = 245;   // Posisi berhenti tepat sebelum garis henti
    const MIN_GAP = 16;   // Jarak aman minimum antar kendaraan

    const VEHICLE_TYPES = [
        { kind: 'sedan',    lane: 'outer', length: 42, width: 24, maxSpeed: 138, colors: ['#ef4444', '#0ea5e9', '#eab308', '#8b5cf6', '#ec4899'] },
        { kind: 'suv',      lane: 'outer', length: 46, width: 25, maxSpeed: 130, colors: ['#6366f1', '#14b8a6', '#f97316', '#64748b'] },
        { kind: 'truk',     lane: 'outer', length: 58, width: 28, maxSpeed: 112, colors: ['#2563eb', '#ea580c', '#059669'] },
        { kind: 'bus',      lane: 'outer', length: 62, width: 28, maxSpeed: 108, colors: ['#0d9488', '#db2777', '#d97706'] },
        { kind: 'ambulans', lane: 'outer', length: 48, width: 25, maxSpeed: 150, colors: ['#f8fafc'] },
        { kind: 'motor',    lane: 'motor', length: 24, width: 13, maxSpeed: 152, colors: ['#16a34a', '#f97316', '#eab308', '#dc2626', '#38bdf8'] },
    ];

    let vehicles = [];
    let nextId = 1;
    const spawnTimer = { utara: 0.4, timur: 0.2, selatan: 0.6, barat: 0.3 };

    // Elemen DOM utama
    const stageViewport = document.getElementById('stageViewport');
    const simpangCanvas = document.getElementById('simpangCanvas');
    const vehicleLayer  = document.getElementById('vehicleLayer');

    const btnModeTanpa  = document.getElementById('btnModeTanpa');
    const btnModeMobil  = document.getElementById('btnModeMobil');
    const btnTheme      = document.getElementById('btnTheme');
    const btnPlayPause  = document.getElementById('btnPlayPause');
    const btnNextDir    = document.getElementById('btnNextDir');
    const btnReset      = document.getElementById('btnReset');

    const rangeGreen    = document.getElementById('rangeGreen');
    const rangeYellow   = document.getElementById('rangeYellow');
    const rangeRed      = document.getElementById('rangeRed');
    const valGreen      = document.getElementById('valGreen');
    const valYellow     = document.getElementById('valYellow');
    const valRed        = document.getElementById('valRed');

    function syncCanvasScale() {
        const scale = stageViewport.clientWidth / 640;
        simpangCanvas.style.transform = `scale(${scale})`;
    }
    window.addEventListener('resize', syncCanvasScale);
    if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(syncCanvasScale).observe(stageViewport);
    }
    syncCanvasScale();

    // =========================================================================
    // 2. PEMBUAT LINTASAN SIMETRIS (LAJUR KIRI: LURUS, BELOK KIRI, BELOK KANAN)
    // =========================================================================
    function buildBezierLUT(p0, p1, p2, steps = 28) {
        const pts = [];
        let accLen = 0;
        let prev = p0;

        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const mt = 1 - t;
            const x = mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x;
            const y = mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y;
            const dx = 2 * mt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
            const dy = 2 * mt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
            if (i > 0) accLen += Math.hypot(x - prev.x, y - prev.y);
            pts.push({ len: accLen, x, y, angle: Math.atan2(dy, dx) * 180 / Math.PI });
            prev = { x, y };
        }
        return { pts, length: accLen };
    }

    function createPath(dir, laneType, turn) {
        const cIn = LANE_CENTER[dir][laneType];
        const cOpp = 640 - cIn;
        const entryEdge = 212;          // Mulai belok di dalam kotak simpang (setelah zebra cross)
        const farEdge = 640 - entryEdge; // 428
        const entryLen = 60 + entryEdge; // 272px dari titik spawn (-60 / 700)

        let start, inVec, inAngle, p0, p1, p2, outVec, outAngle;

        if (dir === 'utara') {
            start = { x: cIn, y: -60 }; inVec = { x: 0, y: 1 }; inAngle = 90;
            p0 = { x: cIn, y: entryEdge };
            if (turn === 'left')       { p1 = { x: cIn, y: cOpp }; p2 = { x: farEdge, y: cOpp };   outVec = { x: 1, y: 0 };  outAngle = 0; }
            else if (turn === 'right') { p1 = { x: cIn, y: cIn };  p2 = { x: entryEdge, y: cIn };  outVec = { x: -1, y: 0 }; outAngle = 180; }
            else                       { p2 = { x: cIn, y: farEdge }; outVec = { x: 0, y: 1 }; outAngle = 90; }
        } else if (dir === 'timur') {
            start = { x: 700, y: cIn }; inVec = { x: -1, y: 0 }; inAngle = 180;
            p0 = { x: farEdge, y: cIn };
            if (turn === 'left')       { p1 = { x: cIn, y: cIn };  p2 = { x: cIn, y: farEdge };    outVec = { x: 0, y: 1 };  outAngle = 90; }
            else if (turn === 'right') { p1 = { x: cOpp, y: cIn }; p2 = { x: cOpp, y: entryEdge }; outVec = { x: 0, y: -1 }; outAngle = -90; }
            else                       { p2 = { x: entryEdge, y: cIn }; outVec = { x: -1, y: 0 }; outAngle = 180; }
        } else if (dir === 'selatan') {
            start = { x: cIn, y: 700 }; inVec = { x: 0, y: -1 }; inAngle = -90;
            p0 = { x: cIn, y: farEdge };
            if (turn === 'left')       { p1 = { x: cIn, y: cOpp }; p2 = { x: entryEdge, y: cOpp }; outVec = { x: -1, y: 0 }; outAngle = 180; }
            else if (turn === 'right') { p1 = { x: cIn, y: cIn };  p2 = { x: farEdge, y: cIn };   outVec = { x: 1, y: 0 };  outAngle = 0; }
            else                       { p2 = { x: cIn, y: entryEdge }; outVec = { x: 0, y: -1 }; outAngle = -90; }
        } else { // barat
            start = { x: -60, y: cIn }; inVec = { x: 1, y: 0 }; inAngle = 0;
            p0 = { x: entryEdge, y: cIn };
            if (turn === 'left')       { p1 = { x: cIn, y: cIn };  p2 = { x: cIn, y: entryEdge };  outVec = { x: 0, y: -1 }; outAngle = -90; }
            else if (turn === 'right') { p1 = { x: cOpp, y: cIn }; p2 = { x: cOpp, y: farEdge };   outVec = { x: 0, y: 1 };  outAngle = 90; }
            else                       { p2 = { x: farEdge, y: cIn }; outVec = { x: 1, y: 0 }; outAngle = 0; }
        }

        const curve = turn === 'straight'
            ? { pts: null, length: Math.hypot(p2.x - p0.x, p2.y - p0.y) }
            : buildBezierLUT(p0, p1, p2);

        return {
            start, inVec, inAngle, p0, p2, outVec, outAngle,
            entryLen, curve,
            totalLen: entryLen + curve.length + 280,
        };
    }

    const PATHS = {};
    DIRS.forEach(dir => {
        PATHS[dir] = {};
        ['outer', 'motor'].forEach(lane => {
            PATHS[dir][lane] = {
                straight: createPath(dir, lane, 'straight'),
                left:     createPath(dir, lane, 'left'),
                right:    createPath(dir, lane, 'right'),
            };
        });
    });

    function lerpAngle(a, b, t) {
        const diff = ((b - a + 540) % 360) - 180;
        return a + diff * t;
    }

    function samplePath(path, dist) {
        if (dist <= path.entryLen) {
            return {
                x: path.start.x + path.inVec.x * dist,
                y: path.start.y + path.inVec.y * dist,
                angle: path.inAngle,
            };
        }

        const dCurve = dist - path.entryLen;
        if (dCurve <= path.curve.length) {
            if (!path.curve.pts) {
                return {
                    x: path.p0.x + path.inVec.x * dCurve,
                    y: path.p0.y + path.inVec.y * dCurve,
                    angle: path.inAngle,
                };
            }
            const pts = path.curve.pts;
            for (let i = 1; i < pts.length; i++) {
                if (pts[i].len >= dCurve) {
                    const a = pts[i - 1], b = pts[i];
                    const t = (dCurve - a.len) / (b.len - a.len || 1);
                    return {
                        x: a.x + (b.x - a.x) * t,
                        y: a.y + (b.y - a.y) * t,
                        angle: lerpAngle(a.angle, b.angle, t),
                    };
                }
            }
        }

        const dOut = dist - path.entryLen - path.curve.length;
        return {
            x: path.p2.x + path.outVec.x * dOut,
            y: path.p2.y + path.outVec.y * dOut,
            angle: path.outAngle,
        };
    }

    // =========================================================================
    // 3. LOGIKA SIKLUS LAMPU LALU LINTAS
    // =========================================================================
    function getCycleTiming() {
        const { green, yellow, allRed } = state.durations;
        const perDir = green + yellow + allRed;
        const totalCycle = perDir * 4;

        const cycleNum = Math.floor(state.elapsed / totalCycle) + 1;
        const tInCycle = ((state.elapsed % totalCycle) + totalCycle) % totalCycle;

        const activeIdx = Math.floor(tInCycle / perDir);
        const activeDir = DIRS[activeIdx];
        const tInDir = tInCycle % perDir;

        let activeColor, remainExact;
        if (tInDir < green) {
            activeColor = 'hijau';
            remainExact = green - tInDir;
        } else if (tInDir < green + yellow) {
            activeColor = 'kuning';
            remainExact = (green + yellow) - tInDir;
        } else {
            activeColor = 'merah';
            remainExact = perDir - tInDir;
        }

        const statuses = {};
        DIRS.forEach((dir, idx) => {
            if (dir === activeDir) {
                statuses[dir] = { color: activeColor, remain: Math.max(1, Math.ceil(remainExact)) };
            } else {
                const gapIdx = (idx - activeIdx + 4) % 4;
                const waitSec = (gapIdx * perDir) - tInDir;
                statuses[dir] = { color: 'merah', remain: Math.max(1, Math.ceil(waitSec)) };
            }
        });

        return { cycleNum, activeIdx, activeDir, activeColor, statuses };
    }

    // =========================================================================
    // 4. FISIKA ANTREAN & PENCEGAHAN TABRAKAN 2D
    // =========================================================================
    function vehicleGradient(kind, color) {
        switch (kind) {
            case 'sedan':    return `linear-gradient(to right, ${color} 28%, #0f172a 30%, #0f172a 68%, ${color} 70%)`;
            case 'suv':      return `linear-gradient(to right, ${color} 22%, #0f172a 24%, #0f172a 74%, ${color} 76%)`;
            case 'truk':     return `linear-gradient(to right, #e2e8f0 48%, #64748b 49%, #64748b 52%, ${color} 53%, ${color} 68%, #0f172a 70%, #0f172a 84%, ${color} 86%)`;
            case 'bus':      return `linear-gradient(to right, ${color} 16%, #0f172a 18%, #0f172a 32%, ${color} 34%, ${color} 64%, #0f172a 66%, #0f172a 82%, ${color} 84%)`;
            case 'ambulans': return `linear-gradient(to right, #f8fafc 24%, #ef4444 25%, #ef4444 33%, #f8fafc 34%, #f8fafc 60%, #0f172a 62%, #0f172a 78%, #f8fafc 80%)`;
            case 'motor':    return `linear-gradient(to right, #1e293b 18%, ${color} 22%, ${color} 78%, #0f172a 82%)`;
            default:         return color;
        }
    }

    function createVehicleEl(v) {
        const el = document.createElement('div');
        el.className = `veh ${v.kind === 'motor' ? 'motor' : ''}`;
        el.style.width = `${v.length}px`;
        el.style.height = `${v.width}px`;
        el.style.background = vehicleGradient(v.kind, v.color);

        let html = '<span class="beam"></span>' + (
            v.kind === 'motor'
                ? '<span class="headlight l"></span><span class="taillight l"></span>'
                : '<span class="headlight l"></span><span class="headlight r"></span><span class="taillight l"></span><span class="taillight r"></span>'
        );

        if (v.turn === 'left' || v.turn === 'right') {
            html += `<span class="blinker ${v.turn}"></span>`;
        }
        if (v.kind === 'ambulans') {
            html += '<span class="strobo"></span><span class="palang-medis"></span>';
        }

        el.innerHTML = html;
        vehicleLayer.appendChild(el);
        return el;
    }

    function syncVehiclePose(v) {
        const centerS = Math.max(0, v.s - v.length / 2);
        const pose = samplePath(v.path, centerS);
        v.cx = pose.x;
        v.cy = pose.y;
        v.angle = pose.angle;
    }

    function renderVehicleEl(v) {
        const x = v.cx - v.length / 2;
        const y = v.cy - v.width / 2;
        v.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${v.angle.toFixed(1)}deg)`;
        v.el.classList.toggle('braking', v.braking);

        if (v.blinkerEl) {
            const centerS = Math.max(0, v.s - v.length / 2);
            const showBlink = v.s > 90 && centerS < (v.path.entryLen + v.path.curve.length + 10);
            v.blinkerEl.style.display = showBlink ? 'block' : 'none';
        }
    }

    function pickTurn(kind, lane) {
        const r = Math.random();
        // Lajur kiri (outer): lurus atau belok kiri mengikuti sudut kiri trotoar
        if (lane === 'outer') {
            if (kind === 'bus' || kind === 'truk') {
                return r < 0.72 ? 'straight' : 'left';
            }
            return r < 0.55 ? 'straight' : 'left';
        }
        // Lajur dalam (motor): lurus atau belok kanan lewat tengah simpang
        return r < 0.55 ? 'straight' : 'right';
    }

    function spawnVehicle(dir, laneType, initialS = 0, forcedTurn = null) {
        const pool = VEHICLE_TYPES.filter(t => t.lane === laneType && (t.kind !== 'ambulans' || Math.random() < 0.08));
        const tpl = pool[Math.floor(Math.random() * pool.length)] || VEHICLE_TYPES[0];
        const color = tpl.colors[Math.floor(Math.random() * tpl.colors.length)];
        const turn = forcedTurn || pickTurn(tpl.kind, laneType);

        const v = {
            id: nextId++,
            dir,
            lane: laneType,
            kind: tpl.kind,
            color,
            turn,
            path: PATHS[dir][laneType][turn],
            length: tpl.length,
            width: tpl.width,
            s: initialS,
            speed: initialS > 0 ? 0 : tpl.maxSpeed * 0.72,
            maxSpeed: tpl.maxSpeed + (Math.random() * 12 - 6),
            braking: false,
            cx: 0,
            cy: 0,
            angle: 0,
            el: null,
            blinkerEl: null,
        };

        syncVehiclePose(v);
        v.el = createVehicleEl(v);
        v.blinkerEl = v.el.querySelector('.blinker');
        renderVehicleEl(v);
        vehicles.push(v);
    }

    function clearVehicles() {
        vehicles.forEach(v => v.el.remove());
        vehicles = [];
    }

    function seedVehicles() {
        clearVehicles();
        DIRS.forEach((dir, idx) => {
            const outerTurn = idx % 2 === 0 ? 'left' : 'straight';
            const motorTurn = idx % 2 === 0 ? 'right' : 'straight';
            spawnVehicle(dir, 'outer', STOP_S - 2, outerTurn);
            spawnVehicle(dir, 'outer', STOP_S - 78, 'straight');
            spawnVehicle(dir, 'motor', STOP_S - 4, motorTurn);
        });
    }

    function isIntersectionBusyFor(myDir) {
        return vehicles.some(o =>
            o.dir !== myDir &&
            o.cx >= 195 && o.cx <= 445 &&
            o.cy >= 195 && o.cy <= 445
        );
    }

    function getForwardSafeGap(v) {
        const rad = v.angle * Math.PI / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);
        let minGap = Infinity;

        for (let i = 0; i < vehicles.length; i++) {
            const o = vehicles[i];
            if (o.id === v.id) continue;

            const dx = o.cx - v.cx;
            const dy = o.cy - v.cy;
            const fwd = dx * ux + dy * uy;
            if (fwd <= 0) continue;

            const lat = Math.abs(-dx * uy + dy * ux);
            const latLimit = (v.width + o.width) / 2 + 8;

            if (lat < latLimit) {
                const reqDist = (v.length + o.length) / 2 + MIN_GAP;
                const gap = fwd - reqDist;
                if (gap < minGap) minGap = gap;
            }
        }
        return minGap;
    }

    function stepVehicles(dt, timing) {
        if (state.mode !== 'mobil') return;

        DIRS.forEach(dir => {
            spawnTimer[dir] -= dt;
            if (spawnTimer[dir] <= 0) {
                spawnTimer[dir] = 1.6 + Math.random() * 1.8;
                const laneType = Math.random() < 0.36 ? 'motor' : 'outer';
                const inLane = vehicles.filter(v => v.dir === dir && v.lane === laneType);
                const waiting = inLane.filter(v => v.s <= STOP_S + 5).length;

                if (waiting < 3) {
                    const backmostRear = inLane.reduce((min, v) => Math.min(min, v.s - v.length), 999);
                    if (backmostRear > 42) {
                        spawnVehicle(dir, laneType, 0);
                    }
                }
            }
        });

        const sorted = [...vehicles].sort((a, b) => b.s - a.s);

        sorted.forEach(v => {
            const isGreen = (timing.activeDir === v.dir && timing.activeColor === 'hijau');
            const busyOther = isIntersectionBusyFor(v.dir);
            const mustHoldAtLine = v.s <= STOP_S + 2 && (!isGreen || busyOther);

            let allowedDist = getForwardSafeGap(v);
            if (mustHoldAtLine) {
                allowedDist = Math.min(allowedDist, STOP_S - v.s);
            }

            if (v.s <= v.path.entryLen + 10) {
                for (let i = 0; i < vehicles.length; i++) {
                    const o = vehicles[i];
                    if (o.id !== v.id && o.dir === v.dir && o.lane === v.lane && o.s > v.s && o.s <= o.path.entryLen + 25) {
                        const laneGap = (o.s - o.length - MIN_GAP) - v.s;
                        if (laneGap < allowedDist) allowedDist = laneGap;
                    }
                }
            }

            const prevSpeed = v.speed;
            const centerS = v.s - v.length / 2;
            const inCurve = v.turn !== 'straight' && centerS > v.path.entryLen && centerS < (v.path.entryLen + v.path.curve.length);
            const cruiseCap = inCurve ? v.maxSpeed * 0.74 : v.maxSpeed;

            if (allowedDist <= 0.5) {
                v.speed = 0;
                v.braking = true;
            } else {
                const brakeCap = allowedDist < 90 ? Math.max(0, allowedDist * 1.8) : cruiseCap;
                const targetSpeed = Math.min(cruiseCap, brakeCap);
                v.speed = v.speed < targetSpeed
                    ? Math.min(targetSpeed, v.speed + 165 * dt)
                    : Math.max(targetSpeed, v.speed - 260 * dt);

                const step = Math.min(allowedDist, v.speed * dt);
                v.s += Math.max(0, step);
                v.braking = (v.speed < prevSpeed - 1.5 && !inCurve) || (v.speed < 8 && mustHoldAtLine);
            }

            syncVehiclePose(v);
            renderVehicleEl(v);
        });

        vehicles = vehicles.filter(v => {
            if (v.s - v.length > v.path.totalLen) {
                v.el.remove();
                return false;
            }
            return true;
        });
    }

    // =========================================================================
    // 5. UPDATE TAMPILAN UI & LOOP UTAMA 60FPS
    // =========================================================================
    function renderUI(timing) {
        document.getElementById('cycleBadge').textContent = `Siklus #${timing.cycleNum}`;

        DIRS.forEach(dir => {
            const st = timing.statuses[dir];
            const label = st.color === 'hijau' ? 'Hijau' : (st.color === 'kuning' ? 'Kuning' : 'Merah');

            document.getElementById(`pole-timer-${dir}`).textContent = `${st.remain}s`;
            document.getElementById(`pole-merah-${dir}`).classList.toggle('on', st.color === 'merah');
            document.getElementById(`pole-kuning-${dir}`).classList.toggle('on', st.color === 'kuning');
            document.getElementById(`pole-hijau-${dir}`).classList.toggle('on', st.color === 'hijau');

            const flowEl = document.getElementById(`flow-${dir}`);
            flowEl.classList.toggle('active-green', st.color === 'hijau');
            flowEl.classList.toggle('active-yellow', st.color === 'kuning');

            const card = document.getElementById(`card-${dir}`);
            card.classList.toggle('is-green', st.color === 'hijau');
            card.classList.toggle('is-yellow', st.color === 'kuning');
            document.getElementById(`card-cd-${dir}`).textContent = `${st.remain}s`;
            document.getElementById(`card-status-${dir}`).textContent = label;

            const mini = document.getElementById(`mini-${dir}`);
            mini.querySelector('.merah').classList.toggle('on', st.color === 'merah');
            mini.querySelector('.kuning').classList.toggle('on', st.color === 'kuning');
            mini.querySelector('.hijau').classList.toggle('on', st.color === 'hijau');

            const queueCount = vehicles.filter(v => v.dir === dir && v.s <= STOP_S + 4).length;
            document.getElementById(`card-q-${dir}`).textContent = `${queueCount} antre`;
        });
    }

    function setMode(mode) {
        state.mode = mode;
        localStorage.setItem('tl_mode', mode);

        const isTanpa = (mode === 'tanpa');
        btnModeTanpa.classList.toggle('active', isTanpa);
        btnModeMobil.classList.toggle('active', !isTanpa);
        simpangCanvas.classList.toggle('no-cars', isTanpa);
        document.body.classList.toggle('mode-tanpa', isTanpa);

        if (!isTanpa && vehicles.length === 0) {
            seedVehicles();
        }
        renderUI(getCycleTiming());
    }

    function applyTheme(theme) {
        state.theme = theme;
        localStorage.setItem('tl_theme', theme);
        const isDay = (theme === 'day');
        document.body.classList.toggle('day-theme', isDay);
        btnTheme.textContent = isDay ? '☀️' : '🌙';
    }

    function jumpToDirection(dir) {
        const idx = DIRS.indexOf(dir);
        if (idx === -1) return;
        const perDir = state.durations.green + state.durations.yellow + state.durations.allRed;
        const cycleNum = Math.floor(state.elapsed / (perDir * 4));
        state.elapsed = (cycleNum * perDir * 4) + (idx * perDir);
        renderUI(getCycleTiming());
    }

    function applyPreset(name) {
        const p = PRESETS[name];
        if (!p) return;
        rangeGreen.value = p.green;
        rangeYellow.value = p.yellow;
        rangeRed.value = p.allRed;
        document.querySelectorAll('[data-preset]').forEach(b => {
            b.classList.toggle('active', b.dataset.preset === name);
        });
        syncSliders(false);
    }

    btnModeTanpa.addEventListener('click', () => setMode('tanpa'));
    btnModeMobil.addEventListener('click', () => setMode('mobil'));
    btnTheme.addEventListener('click', () => applyTheme(state.theme === 'night' ? 'day' : 'night'));

    btnPlayPause.addEventListener('click', () => {
        state.running = !state.running;
        btnPlayPause.textContent = state.running ? '⏸ Jeda' : '▶ Lanjut';
        btnPlayPause.classList.toggle('running', state.running);
        btnPlayPause.classList.toggle('paused', !state.running);
    });

    btnNextDir.addEventListener('click', () => {
        const nextIdx = (getCycleTiming().activeIdx + 1) % 4;
        jumpToDirection(DIRS[nextIdx]);
    });

    btnReset.addEventListener('click', () => {
        state.elapsed = 0;
        if (state.mode === 'mobil') seedVehicles();
        else clearVehicles();
        renderUI(getCycleTiming());
    });

    document.querySelectorAll('[data-speed]').forEach(btn => {
        btn.addEventListener('click', () => {
            state.speed = parseFloat(btn.dataset.speed);
            document.querySelectorAll('[data-speed]').forEach(b => b.classList.toggle('active', b === btn));
        });
    });

    document.querySelectorAll('[data-preset]').forEach(btn => {
        btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    document.querySelectorAll('[data-jump]').forEach(el => {
        el.addEventListener('click', () => jumpToDirection(el.dataset.jump));
    });

    function syncSliders(clearPreset = true) {
        state.durations.green = parseInt(rangeGreen.value, 10);
        state.durations.yellow = parseInt(rangeYellow.value, 10);
        state.durations.allRed = parseInt(rangeRed.value, 10);
        valGreen.textContent = `${state.durations.green}s`;
        valYellow.textContent = `${state.durations.yellow}s`;
        valRed.textContent = `${state.durations.allRed}s`;
        if (clearPreset) {
            document.querySelectorAll('[data-preset]').forEach(b => b.classList.remove('active'));
        }
        renderUI(getCycleTiming());
    }

    rangeGreen.addEventListener('input', () => syncSliders(true));
    rangeYellow.addEventListener('input', () => syncSliders(true));
    rangeRed.addEventListener('input', () => syncSliders(true));

    let lastTime = performance.now();
    function loop(now) {
        const rawDt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        if (state.running) {
            const dt = rawDt * state.speed;
            state.elapsed += dt;
            const timing = getCycleTiming();
            stepVehicles(dt, timing);
            renderUI(timing);
        }
        requestAnimationFrame(loop);
    }

    applyTheme(state.theme);
    setMode(state.mode);
    renderUI(getCycleTiming());
    requestAnimationFrame(loop);
})();
