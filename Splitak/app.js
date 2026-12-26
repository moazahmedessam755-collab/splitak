// App state management
let appState = {
    currentScreen: 'routines',
    currentRoutine: null,
    timer: null,
    elapsed: 0,
    splits: [],
    progress: 0,
    isRunning: false,
    isPaused: false,
    routines: [
        { id: 1, name: 'الروتين الصباحي', description: 'ابدأ يومك بنشاط مع تمارين التنفس والكتابة اليومية', duration: 5, target: 7, completed: 3 },
        { id: 2, name: 'جلسة الدراسة العميقة', description: 'جلسة تركيز عميقة لمدة 25 دقيقة مع مؤقت بومودورو', duration: 25, target: 3, completed: 0 },
        { id: 3, name: 'تنظيف المكتب', description: 'تنظيف منظم للكتب والأوراق والأدوات', duration: 10, target: 7, completed: 7 }
    ],
    themes: {
        dark: { '--primary-color': '#00D4FF', '--secondary-color': '#0B1020', '--background': '#0B1020', '--surface': '#1A2332', '--text': '#FFFFFF', '--text-muted': '#94A3B8', '--success': '#10B981', '--warning': '#F59E0B', '--error': '#EF4444', '--border': '#2D3748' },
        light: { '--primary-color': '#0066CC', '--secondary-color': '#F8FAFC', '--background': '#F8FAFC', '--surface': '#FFFFFF', '--text': '#1A1A1A', '--text-muted': '#6B7280', '--success': '#10B981', '--warning': '#F59E0B', '--error': '#EF4444', '--border': '#E5E7EB' },
        calm: { '--primary-color': '#10B981', '--secondary-color': '#F0FDF4', '--background': '#F0FDF4', '--surface': '#FFFFFF', '--text': '#1C1C1C', '--text-muted': '#6B7280', '--success': '#10B981', '--warning': '#F59E0B', '--error': '#EF4444', '--border': '#E5E7EB' }
    },
    schemaVersion: 1,
    baselineRunCompleted: false,
    baselineSplits: [],
    goldSplits: [],
    soBests: [],
    resetProtection: {
        lastResetTime: 0,
        resetCount: 0
    },
    activeRun: null // for auto-save restoration
};

Object.assign(appState, { records: {}, history: [], routineId: 1 });
const DEFAULT_STAGES = ['التحضير', 'التنفيذ', 'الإنهاء'];
const TYPES = { baseline: '👻 جولة التأسيس: صار لديك رقم قياسي', faster: '🏆 أسرع من رقمك القياسي', run: 'جولة مكتملة' };
const stagesOf = r => r.stages?.length ? r.stages : DEFAULT_STAGES;
const routine = () => appState.routines.find(r => r.id === appState.routineId) || appState.routines[0] || { id: 0, name: 'روتين' };
const recOf = () => appState.records[routine().id] || { pb: null, gold: [] };
let editingId = null, resetTimer, toastTimer, audioCtx;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Initialize app
function initializeApp() {
    // Load saved state
    loadAppState();
    
    // Set default theme
    applyTheme(localStorage.getItem('splitak-theme') || 'dark');
    
    // Setup navigation
    setupNavigation();
    
    // Setup routine modal
    setupRoutineModal();
    
    // Setup active run controls
    setupActiveRunControls();
    
    // Setup settings
    setupSettings();
    
    // Setup service worker
    setupServiceWorker();
    
    // Setup reset protection
    updateRoutinesList();
    restoreActiveRun();
    navigator.storage?.persist?.();
    
    // Show welcome message
    showToast('مرحبًا بكم في Splitak! 🚀');
}

function setupNavigation() {
    const navTabs = document.querySelectorAll('.nav-tab');
    navTabs.forEach(tab => {
        tab.addEventListener('click', function() {
            const tabName = this.dataset.tab;
            navigateToScreen(tabName);
        });
    });
}

function navigateToScreen(screenName) {
    // Hide all screens
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    
    // Show target screen
    const targetScreen = document.getElementById(`${screenName}-screen`);
    if (targetScreen) {
        targetScreen.classList.add('active');
    }
    
    // Update navigation
    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.classList.remove('active');
    });
    
    const activeTab = document.querySelector(`[data-tab="${screenName}"]`);
    if (activeTab) {
        activeTab.classList.add('active');
    }
    
    appState.currentScreen = screenName;
    
    // Screen-specific initialization
    if (screenName === 'routines') {
        updateRoutinesList();
    } else if (screenName === 'active-run') {
        if (appState.splits.length >= stagesOf(routine()).length) performReset(true);
        else renderRun();
    } else if (screenName === 'history-settings') {
        renderHistory();
    } else if (screenName === 'run-summary') {
        updateRunSummary();
    }
}

function setupRoutineModal() {
    const addRoutineBtn = document.getElementById('add-routine-btn');
    const modal = document.getElementById('routine-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const cancelModalBtn = document.getElementById('cancel-modal-btn');
    const saveModalBtn = document.getElementById('save-modal-btn');
    
    addRoutineBtn.addEventListener('click', function() {
        editingId = null;
        document.getElementById('modal-title').textContent = 'إنشاء روتين جديد';
        document.getElementById('routine-name').value = '';
        document.getElementById('routine-description').value = '';
        document.getElementById('routine-duration').value = '';
        document.getElementById('routine-target').value = '';
        document.getElementById('routine-stages').value = '';
        modal.style.display = 'flex';
    });
    
    [closeModalBtn, cancelModalBtn].forEach(btn => {
        btn.addEventListener('click', function() {
            modal.style.display = 'none';
        });
    });
    
    saveModalBtn.addEventListener('click', function() {
        const routineName = document.getElementById('routine-name').value;
        const routineDescription = document.getElementById('routine-description').value;
        const routineDuration = parseInt(document.getElementById('routine-duration').value);
        const routineTarget = parseInt(document.getElementById('routine-target').value);
        
        if (routineName && routineDuration && routineTarget) {
            const data = { name: routineName, description: routineDescription, duration: routineDuration, target: routineTarget };
            const lines = document.getElementById('routine-stages').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 12);
            data.stages = lines.length ? lines : DEFAULT_STAGES;
            const existing = appState.routines.find(r => r.id === editingId);
            if (existing && stagesOf(existing).length !== data.stages.length) {
                delete appState.records[existing.id];
                if (appState.routineId === existing.id) performReset(true);
            }
            if (existing) Object.assign(existing, data);
            else appState.routines.push({ id: Date.now(), ...data, completed: 0 });
            saveAppState();
            updateRoutinesList();
            modal.style.display = 'none';
            showToast('تم حفظ الروتين');
        } else {
            showToast('الرجاء إدخال جميع الحقول المطلوبة');
        }
    });
    
    // Click outside modal to close
    modal.addEventListener('click', function(e) {
        if (e.target === modal) {
            modal.style.display = 'none';
        }
    });
}

function updateRoutinesList() {
    const list = document.querySelector('.routines-list');
    list.innerHTML = appState.routines.map(r => {
        const pb = appState.records[r.id]?.pb;
        return `<div class="routine-card"><div class="routine-header"><h3>${esc(r.name)}</h3><button class="edit-routine-btn" aria-label="تعديل">✎</button></div>
        <p>${esc(r.description)}</p><div class="routine-stats"><span class="stat">⏱️ ${esc(r.duration)} د</span><span class="stat">المراحل: ${stagesOf(r).length}</span><span class="stat">🔥 ${esc(r.completed)}/${esc(r.target)}</span><span class="stat">${pb ? '👻 PB ' + formatTime(pb.at(-1)) : 'لا رقم بعد'}</span></div>
        <button class="primary-btn start-btn">▶ ابدأ</button></div>`;
    }).join('') || '<div class="empty">أضف أول روتين لك.</div>';
    list.querySelectorAll('.routine-card').forEach((card, i) => {
        const { id } = appState.routines[i];
        card.querySelector('.edit-routine-btn').onclick = () => editRoutine(id);
        card.querySelector('.start-btn').onclick = () => startRoutine(id);
    });
}

function startRoutine(id) {
    const other = id !== appState.routineId;
    if (other && appState.isRunning && !confirm('لديك جولة جارية. هل تريد إلغاءها؟')) return;
    if (other || !appState.isRunning) { appState.routineId = id; performReset(true); }
    navigateToScreen('active-run');
}

function editRoutine(routineId) {
    const routine = appState.routines.find(r => r.id === routineId);
    if (routine) {
        editingId = routineId;
        document.getElementById('routine-stages').value = stagesOf(routine).join('\n');
        document.getElementById('modal-title').textContent = 'تعديل الروتين';
        document.getElementById('routine-name').value = routine.name;
        document.getElementById('routine-description').value = routine.description;
        document.getElementById('routine-duration').value = routine.duration;
        document.getElementById('routine-target').value = routine.target;
        
        document.getElementById('routine-modal').style.display = 'flex';
    }
}

function setupActiveRunControls() {
    const pauseBtn = document.getElementById('pause-btn');
    const resetBtn = document.getElementById('reset-btn');
    const undoBtn = document.getElementById('undo-btn');
    const splitBtn = document.getElementById('split-btn');
    const partialSaveBtn = document.getElementById('partial-save-btn');
    
    pauseBtn.addEventListener('click', function() {
        togglePause();
    });
    
    resetBtn.addEventListener('click', function() {
        requestReset();
    });
    
    undoBtn.addEventListener('click', function() {
        undoSplit();
    });
    
    splitBtn.addEventListener('click', function() {
        recordSplit();
    });
    
    partialSaveBtn.addEventListener('click', function() {
        partialSave();
    });
}

function togglePause() {
    if (appState.splits.length >= stagesOf(routine()).length) return;
    if (!appState.isRunning) { appState.isPaused = false; startTimer(); beep(660); }
    else { appState.isPaused = !appState.isPaused; appState.isPaused ? clearInterval(appState.timer) : startTimer(); }
    renderRun(); saveAppState();
}

function requestReset() {
    const p = appState.resetProtection;
    clearTimeout(resetTimer);
    if (p.resetCount > 0) { p.resetCount = 0; performReset(); return; }
    p.resetCount = 1;
    resetTimer = setTimeout(() => { p.resetCount = 0; }, 4000);
    showToast('اضغط إعادة الضبط مرة أخرى خلال 4 ثوانٍ للتأكيد', 'undo-reset', 4000);
}


function performReset(silent) {
    clearInterval(appState.timer);
    Object.assign(appState, { elapsed: 0, splits: [], progress: 0, isRunning: false, isPaused: false });
    renderRun(); saveAppState();
    if (silent !== true) showToast('تمت إعادة الضبط');
}

function renderRun() {
    updateTimerDisplay(); updateSplitsTable(); updateProgressBar(); updateSplitButton();
    const pb = recOf().pb;
    document.getElementById('run-name').textContent = `${routine().name} — ${pb ? 'رقمك PB ' + formatTime(pb.at(-1)) : 'جولة تأسيس'}`;
    document.getElementById('pause-btn').classList.toggle('paused', appState.isPaused);
    document.getElementById('run-status').textContent = appState.isPaused ? 'متوقف مؤقتاً' : appState.isRunning ? 'جاري التشغيل' : 'اضغط ⏯ للبدء';
}


function saveAppState() {
    try {
        const { routines, themes, schemaVersion, records, history, routineId, elapsed, splits, progress, isRunning, isPaused } = appState;
        appState.activeRun = isRunning && splits.length < stagesOf(routine()).length ? { elapsed, splits, progress, isRunning, isPaused } : null;
        localStorage.setItem('splitak-app-state', JSON.stringify({ routines, themes, schemaVersion, records, history, routineId, activeRun: appState.activeRun, theme: localStorage.getItem('splitak-theme') || 'dark' }));
    } catch (error) { console.error('Error saving app state:', error); }
}

// Keeps a ghost saved by the previous version: it moves to the first routine
function migrate(d) {
    const b = d.baselineSplits || d.activeRun?.baselineSplits, id = (d.routines || appState.routines)[0]?.id;
    if (!(d.baselineRunCompleted ?? d.activeRun?.baselineRunCompleted) || b?.length !== 3 || !id) return {};
    const pb = b.map(s => s.time);
    return { [id]: { pb, gold: pb.map((t, i) => t - (pb[i - 1] || 0)) } };
}

function applyData(d) {
    appState.routines = d.routines || [];
    appState.records = d.records || migrate(d);
    if (d.history) appState.history = d.history.filter(r => r.times && r.stages && r.golds);
    appState.routineId = appState.routines[0]?.id;
    performReset(true);
}

function loadAppState() {
    try {
        const savedState = localStorage.getItem('splitak-app-state');
        if (savedState) {
            const parsedState = JSON.parse(savedState);
            if (parsedState.schemaVersion === 1) {
                appState.routines = parsedState.routines || appState.routines;
                appState.themes = parsedState.themes || appState.themes;
                appState.activeRun = parsedState.activeRun || null;
                appState.records = parsedState.records || migrate(parsedState);
                appState.history = parsedState.history || [];
                appState.routineId = parsedState.routineId ?? appState.routineId;
            }
        }
    } catch (error) {
        console.error('Error loading app state:', error);
    }
}

function restoreActiveRun() {
    const r = appState.activeRun;
    if (r) {
        Object.assign(appState, { elapsed: r.elapsed || 0, splits: r.splits || [], progress: r.progress || 0, isRunning: !!r.isRunning, isPaused: !!r.isPaused });
        if (appState.isRunning && !appState.isPaused) startTimer();
    }
    document.getElementById('pause-btn').classList.toggle('paused', appState.isPaused);
    renderRun();
}

function startTimer() {
    clearInterval(appState.timer);
    appState.isRunning = true;
    const start = Date.now() - appState.elapsed * 1000;
    appState.timer = setInterval(() => {
        appState.elapsed = Math.floor((Date.now() - start) / 1000);
        updateTimerDisplay(); updateProgressBar(); saveAppState();
    }, 1000);
}

function updateTimerDisplay() {
    const hours = Math.floor(appState.elapsed / 3600);
    const minutes = Math.floor((appState.elapsed % 3600) / 60);
    const seconds = appState.elapsed % 60;
    
    document.getElementById('timer').textContent = 
        `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function updateProgressBar() {
    const goal = recOf().pb?.at(-1) || routine().duration * 60 || 7200;
    appState.progress = Math.min(appState.elapsed / goal * 100, 100);
    document.getElementById('progress-fill').style.width = `${appState.progress}%`;
    updatePacerIndicator();
}

function updatePacerIndicator() {
    const pb = recOf().pb?.at(-1);
    document.getElementById('pacer-status').textContent = !pb ? 'جولة تأسيس الشبح — لا يوجد رقم سابق بعد' : appState.elapsed <= pb ? '👻 تسابق شبح رقمك' : 'تجاوزت وقت الشبح';
    updateGhostPacerByPB();
}

function recordSplit() {
    const n = stagesOf(routine()).length, i = appState.splits.length;
    if (!appState.isRunning || appState.isPaused || i >= n) return;
    const time = appState.elapsed, seg = time - (appState.splits[i - 1]?.time || 0), best = recOf().gold[i];
    appState.splits.push({ number: i + 1, time, formattedTime: formatTime(time), gold: best != null && seg < best });
    beep(i + 1 === n ? 1320 : 880);
    if (i + 1 === n) completeRun(); else { renderRun(); saveAppState(); }
}

function updateGhostPacerByPB() {
    const pb = recOf().pb?.at(-1);
    document.getElementById('pacer-indicator').style.setProperty('--pos', `${pb > 0 ? Math.min(appState.elapsed / pb * 100, 100) : 0}%`);
}

function updateSplitsTable() {
    const { pb } = recOf(), badge = (c, t) => `<span class="status-badge ${c}">${t}</span> `;
    document.querySelector('.split-table tbody').innerHTML = stagesOf(routine()).map((name, i) => {
        const s = appState.splits[i];
        let state = badge('wait', 'بانتظار');
        if (s) {
            const d = pb && s.time - pb[i];
            state = (s.gold ? badge('gold', '✦ ذهبي') : '') + (pb ? badge(d <= 0 ? 'green' : 'red', `PB ${d <= 0 ? '−' : '+'}${formatTime(Math.abs(d))}`) : badge('base', 'تأسيس'));
        }
        return `<tr class="split-row ${i === appState.splits.length ? 'current' : ''}"><td>${esc(name)}</td><td class="split-time">${s ? formatTime(s.time) : pb ? 'PB ' + formatTime(pb[i]) : '--:--'}</td><td>${state}</td></tr>`;
    }).join('');
}

function updateSplitButton() {
    const btn = document.getElementById('split-btn'), stages = stagesOf(routine()), i = appState.splits.length;
    btn.disabled = i >= stages.length || !appState.isRunning || appState.isPaused;
    btn.innerHTML = `<span>${i >= stages.length ? 'مكتمل ✓' : 'أنهيت: ' + esc(stages[i])}</span>`;
}

function undoSplit() {
    if (appState.isRunning && appState.splits.pop()) { renderRun(); saveAppState(); showToast('تم التراجع عن آخر تقسيم'); }
}

function partialSave() {
    const progress = Math.min((appState.elapsed / 7200) * 100, 100);
    const splitCount = appState.splits.length;
    
    const saveData = {
        elapsed: appState.elapsed,
        progress: progress,
        splits: appState.splits,
        records: appState.records,
        timestamp: new Date().toISOString()
    };
    
    const dataStr = JSON.stringify(saveData);
    const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
    
    const exportName = `splitak-save-${new Date().getTime()}.json`;
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportName);
    linkElement.click();
    
    showToast('تم الحفظ الجزئي');
}

function completeRun() {
    clearInterval(appState.timer);
    appState.isRunning = false;
    const r = routine(), times = appState.splits.map(s => s.time);
    const rec = appState.records[r.id] ||= { pb: null, gold: [] };
    const type = !rec.pb ? 'baseline' : times.at(-1) < rec.pb.at(-1) ? 'faster' : 'run';
    times.forEach((t, i) => { const seg = t - (times[i - 1] || 0); rec.gold[i] = Math.min(rec.gold[i] ?? seg, seg); });
    if (type === 'baseline') rec.pb = times;
    appState.history = [{ routineId: r.id, name: r.name, stages: stagesOf(r), times, golds: appState.splits.map(s => !!s.gold), type, date: Date.now() }, ...appState.history].slice(0, 20);
    saveAppState();
    navigateToScreen('run-summary');
}

function updateRunSummary() {
    const run = appState.history[0], pb = run && appState.records[run.routineId]?.pb;
    document.getElementById('download-png-btn').hidden = !run;
    document.getElementById('promote-btn').hidden = !(run?.type === 'faster' && pb && run.times.at(-1) < pb.at(-1));
    document.getElementById('summary').innerHTML = !run ? '<div class="empty">لا توجد جولة مكتملة بعد.<br>اختر روتيناً واضغط «ابدأ».</div>'
        : `<div class="celebration-card"><h2>${esc(run.name)}</h2><div class="timer">${formatTime(run.times.at(-1))}</div><p>${TYPES[run.type] || ''}</p></div>` + run.times.map((t, i) => {
            const seg = t - (run.times[i - 1] || 0);
            return `<div class="split-bar"><div class="bar-label">${esc(run.stages[i])}</div><div class="bar-container"><div class="bar ${run.golds[i] ? 'fill-gold' : 'fill-green'}" style="width:${seg / run.times.at(-1) * 100}%"></div></div><div class="bar-value">${formatTime(seg)}${run.golds[i] ? ' ✦' : ''}</div></div>`;
        }).join('');
}

function promote() {
    const run = appState.history[0];
    appState.records[run.routineId].pb = run.times;
    saveAppState(); updateRunSummary(); showToast('صار هذا رقمك القياسي الجديد 🏆');
}

function renderHistory() {
    const row = (name, value, note) => `<p class="row"><span>${esc(name)}</span><b>${value}</b><small>${note}</small></p>`;
    document.getElementById('sob-card').innerHTML = '<h3 class="gold-text">مجموع الأفضل (SoB)</h3>' + (appState.routines.filter(r => appState.records[r.id]?.pb).map(r => {
        const { pb, gold } = appState.records[r.id];
        return row(r.name, formatTime(gold.reduce((a, b) => a + b, 0)), 'PB ' + formatTime(pb.at(-1)));
    }).join('') || '<p>يظهر بعد أول جولة مكتملة.</p>');
    document.getElementById('history-list').innerHTML = '<h3>سجل الجولات</h3>' + (appState.history.map(h => row(h.name, formatTime(h.times.at(-1)), new Date(h.date).toLocaleDateString('ar'))).join('') || '<p>لا توجد جولات بعد.</p>');
}



function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function showToast(message, type = 'success', ms = 3000) {
    const toast = document.getElementById('toast-notification');
    document.getElementById('toast-message').textContent = message;
    toast.style.backgroundColor = { 'undo-reset': '#F59E0B', 'baseline-info': '#3B82F6', error: '#EF4444' }[type] || '';
    toast.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms);
}

function beep(freq) {
    try {
        if (localStorage.getItem('splitak-muted') === '1') return;
        audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
        audioCtx.resume();
        const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime;
        g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        o.frequency.value = freq; o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + 0.2);
    } catch {}
}

function downloadPng() {
    const run = appState.history[0];
    if (!run) return;
    const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 620 + run.times.length * 100 }), x = c.getContext('2d');
    const bg = x.createLinearGradient(0, 0, 1080, c.height);
    bg.addColorStop(0, '#0B1020'); bg.addColorStop(1, '#0E3040');
    x.fillStyle = bg; x.fillRect(0, 0, 1080, c.height);
    x.direction = 'rtl';
    const text = (t, px, y, size, color = '#F8FAFC', align = 'center', max = 960) => { x.fillStyle = color; x.textAlign = align; x.font = `700 ${size}px system-ui, sans-serif`; x.fillText(t, px, y, max); };
    text('Splitak 👻', 540, 100, 48, '#22D3EE'); text(run.name, 540, 200, 64);
    text(formatTime(run.times.at(-1)), 540, 380, 170, '#34D399'); text(TYPES[run.type] || '', 540, 460, 36, '#9FB0CC');
    run.times.forEach((t, i) => {
        const y = 530 + i * 100;
        x.fillStyle = run.golds[i] ? '#FBBF2433' : '#FFFFFF12'; x.fillRect(60, y, 960, 84);
        text(run.stages[i], 990, y + 56, 38, '#F8FAFC', 'right', 480);
        text(formatTime(t), 90, y + 56, 40, '#F8FAFC', 'left');
        if (run.golds[i]) text('✦ ذهبي', 370, y + 56, 34, '#FBBF24');
    });
    c.toBlob(blob => {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'splitak-run.png' });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
}

function hideToast() {
    const toast = document.getElementById('toast-notification');
    toast.style.display = 'none';
}

function applyTheme(themeName) {
    const theme = appState.themes[themeName];
    if (theme) {
        Object.keys(theme).forEach(key => {
            document.documentElement.style.setProperty(`--${key}`, theme[key]);
        });
        
        // Set data-theme attribute for CSS targeting
        document.documentElement.setAttribute('data-theme', themeName);
        
        // Save theme preference
        localStorage.setItem('splitak-theme', themeName);
        
        // Update active theme button
        document.querySelectorAll('.theme-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        
        const activeThemeBtn = document.querySelector(`.theme-btn[data-theme="${themeName}"]`);
        if (activeThemeBtn) {
            activeThemeBtn.classList.add('active');
        }
    }
}

function setupSettings() {
    // Theme selection
    document.querySelectorAll('.theme-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const themeName = this.dataset.theme;
            applyTheme(themeName);
        });
    });
    
    // Export/Import JSON
    const exportJsonBtn = document.getElementById('export-json-btn');
    const importJsonBtn = document.getElementById('import-json-btn');
    const fileInput = document.getElementById('json-file-input');
    
    exportJsonBtn.addEventListener('click', function() {
        const exportData = {
            routines: appState.routines,
            themes: appState.themes,
            schemaVersion: appState.schemaVersion,
            records: appState.records,
            history: appState.history,
            exportTimestamp: new Date().toISOString()
        };
        
        const dataStr = JSON.stringify(exportData);
        const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
        
        const exportName = `splitak-export-${new Date().getTime()}.json`;
        
        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', exportName);
        linkElement.click();
        
        showToast('تم تصدير البيانات');
    });
    
    importJsonBtn.addEventListener('click', function() {
        fileInput.click();
    });
    
    fileInput.addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = function(e) {
                try {
                    const importedData = JSON.parse(e.target.result);
                    
                    // Validate schema
                    if (importedData.schemaVersion === 1) {
                        applyData(importedData);
                        
                        updateRoutinesList();
                        saveAppState();
                        showToast('تم استيراد الروتينات بنجاح');
                    } else {
                        showToast('تنسيق ملف الاستيراد غير مدعوم', 'error');
                    }
                } catch (error) {
                    showToast('خطأ في استيراد ملف JSON', 'error');
                }
            };
            reader.readAsText(file);
        }
    });
    
    // Share link with UTF-8 safe encoding
    const shareLinkBtn = document.getElementById('share-link-btn');
    shareLinkBtn.addEventListener('click', function() {
        const shareData = {
            schemaVersion: appState.schemaVersion,
            routines: appState.routines,
            records: appState.records,
            theme: localStorage.getItem('splitak-theme') || 'dark',
            exportTimestamp: new Date().toISOString()
        };
        
        const dataStr = JSON.stringify(shareData);
        
        // UTF-8 safe encoding using encodeURIComponent to avoid btoa() issues with Arabic
        const encodedData = encodeURIComponent(dataStr);
        const shareUrl = window.location.href.split('?')[0] + '?share=' + encodedData;
        
        if (navigator.share) {
            navigator.share({
                title: 'Splitak - البيانات المشتركة',
                text: 'تحقق من روتين Splitak الخاص بي!',
                url: shareUrl
            }).catch(() => {});
        } else {
            // Fallback: copy to clipboard
            navigator.clipboard.writeText(shareUrl).then(function() {
                showToast('تم نسخ الرابط إلى الحافظة');
            });
        }
    });
}

function setupServiceWorker() {
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function() {
            navigator.serviceWorker
            .register('./sw.js')
            .then(function(registration) {
                console.log('ServiceWorker registration successful');
            })
            .catch(function(err) {
                console.log('ServiceWorker registration failed', err);
            });
        });
    }
}

document.getElementById('download-png-btn').addEventListener('click', downloadPng);
document.getElementById('promote-btn').onclick = promote;
const muteBtn = document.getElementById('mute-btn'), onboarding = document.getElementById('onboarding');
const showMute = () => { const m = localStorage.getItem('splitak-muted') === '1'; muteBtn.textContent = m ? '🔇 الصوت مكتوم' : '🔊 الصوت يعمل'; muteBtn.setAttribute('aria-pressed', m); };
muteBtn.onclick = () => { localStorage.setItem('splitak-muted', localStorage.getItem('splitak-muted') === '1' ? '0' : '1'); showMute(); };
showMute();
onboarding.hidden = !!localStorage.getItem('splitak-onboarded');
document.getElementById('onboarding-close').onclick = () => { localStorage.setItem('splitak-onboarded', '1'); onboarding.hidden = true; };
document.addEventListener('DOMContentLoaded', initializeApp);

// Handle shared data from URL
window.addEventListener('DOMContentLoaded', () => {
    const raw = new URLSearchParams(location.search).get('share');
    if (!raw) return;
    history.replaceState(null, '', location.pathname);
    try {
        const d = JSON.parse(raw);
        if (d.schemaVersion !== 1 || !Array.isArray(d.routines)) return showToast('تنسيق مشاركة غير مدعوم', 'error');
        if (!confirm('سيستبدل الرابط روتيناتك وأرقامك الحالية. متابعة؟')) return;
        applyData(d);
        saveAppState(); updateRoutinesList(); showToast('تمت مشاركة الروتينات بنجاح');
    } catch { showToast('خطأ في تحليل البيانات المشتركة', 'error'); }
});
