const App = {
  // Workout state
  currentSplit: null,
  currentDayIndex: null,
  currentWorkout: null,

  // UI state
  selectedSplitId: null,
  guideFilterMuscle: '',
  guideSearchQuery: '',
  archiveFilter: '',
  archiveSearch: '',
  selectedArchiveDate: null,

  // Charts
  exerciseChart: null,
  bodyWeightChart: null,
  exerciseMetric: 'weight',
  currentExerciseName: null,

  init() {
    initDefaultExercises();
    DB.migrateSplitFormat();
    this.loadSettings();
    this.bindNav();
    this.bindTrainTab();
    this.bindSplitsTab();
    this.bindProgressTab();
    this.bindArchiveTab();
    this.bindGuideTab();
    this.bindDataTab();
    this.bindTimer();
    this.bindModal();
    this.initTrainTab();
  },

  // === NAVIGATION ===
  bindNav() {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', () => this.switchPage(item.dataset.page));
    });
  },

  switchPage(pageName) {
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelector(`.nav-item[data-page="${pageName}"]`).classList.add('active');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(`page-${pageName}`).classList.add('active');
    window.scrollTo(0, 0);

    if (pageName === 'train') {
      // Refresh current split data in case it was edited on another tab
      if (this.selectedSplitId) {
        this.renderSplitDays();
        if (this.currentDayIndex !== null && this.currentSplit && this.currentSplit.days[this.currentDayIndex]) {
          this.selectDay(this.currentDayIndex);
        }
      }
    }
    if (pageName === 'splits') this.renderSplitsPage();
    if (pageName === 'progress') this.renderProgressTab();
    if (pageName === 'archive') this.renderArchiveTab();
    if (pageName === 'guide') this.renderGuideTab();
  },

  // === SETTINGS ===
  loadSettings() {
    const settings = DB.getSettings();
    document.getElementById('setting-timer-enabled').checked = settings.timerEnabled;
    document.getElementById('setting-units').value = settings.units;
  },

  // === MODAL ===
  bindModal() {
    // Track whether the mouse was pressed down on the overlay itself.
    // This prevents accidental closes when text selection ends outside the modal.
    let mouseDownOnOverlay = false;
    const overlay = document.getElementById('modal-overlay');

    overlay.addEventListener('mousedown', (e) => {
      mouseDownOnOverlay = e.target.id === 'modal-overlay';
    });

    overlay.addEventListener('click', (e) => {
      if (e.target.id === 'modal-overlay' && mouseDownOnOverlay) {
        this.closeModal();
      }
      mouseDownOnOverlay = false;
    });
  },

  openModal(html) {
    document.getElementById('modal-content').innerHTML = html;
    document.getElementById('modal-overlay').classList.add('visible');
  },

  closeModal() {
    document.getElementById('modal-overlay').classList.remove('visible');
  },

  // === TRAIN TAB ===
  initTrainTab() {
    const dateInput = document.getElementById('workout-date');
    dateInput.value = todayISO();

    this.renderSplitSelect();

    // Default: select first split
    const splits = DB.getSplits();
    if (splits.length > 0) {
      this.selectedSplitId = splits[0].id;
      document.getElementById('workout-split-select').value = splits[0].id;
      this.renderSplitDays();

      // Auto-select today or first day
      const today = new Date().getDay();
      const dayNames = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
      const todayName = dayNames[today];
      const dayIdx = splits[0].days.findIndex(d => d.name === todayName);
      this.selectDay(dayIdx >= 0 ? dayIdx : 0);
    } else {
      this.renderTrainNoSplits();
    }
  },

  bindTrainTab() {
    document.getElementById('workout-date').addEventListener('change', () => {
      if (this.currentWorkout) this.currentWorkout.date = document.getElementById('workout-date').value;
    });

    document.getElementById('workout-split-select').addEventListener('change', (e) => {
      this.selectedSplitId = e.target.value;
      this.renderSplitDays();
      if (this.currentSplit && this.currentSplit.days.length > 0) {
        this.selectDay(0);
      }
    });

    document.getElementById('btn-edit-splits').addEventListener('click', () => {
      this.switchPage('splits');
    });

    document.getElementById('btn-add-exercise').addEventListener('click', () => {
      this.openExercisePicker();
    });

    document.getElementById('btn-finish-workout').addEventListener('click', () => {
      this.finishWorkout();
    });
  },

  renderSplitSelect() {
    const select = document.getElementById('workout-split-select');
    const splits = DB.getSplits();
    select.innerHTML = '<option value="">— Оберіть спліт —</option>' +
      splits.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  },

  renderSplitDays() {
    const container = document.getElementById('split-days');
    const label = document.getElementById('split-name-label');

    if (!this.selectedSplitId) {
      container.innerHTML = '';
      label.textContent = 'Обери спліт';
      return;
    }

    const split = DB.getSplitById(this.selectedSplitId);
    this.currentSplit = split;
    label.textContent = split ? split.name : 'Обери спліт';

    if (!split || split.days.length === 0) {
      container.innerHTML = '<div class="empty-state" style="padding:20px;"><div class="empty-text">У спліті немає днів</div></div>';
      return;
    }

    container.innerHTML = split.days.map((d, idx) => `
      <div class="split-day ${idx === this.currentDayIndex ? 'active' : ''}" data-idx="${idx}" onclick="App.selectDay(${idx})">
        <span>${d.name}</span>
        ${d.label ? `<span class="day-name">${d.label}</span>` : ''}
      </div>
    `).join('');

    if (this.currentDayIndex !== null) {
      this.updateActiveDayUI();
    }
  },

  selectDay(idx) {
    this.currentDayIndex = idx;
    this.updateActiveDayUI();

    if (!this.currentSplit || !this.currentSplit.days[idx]) return;

    const day = this.currentSplit.days[idx];

    this.currentWorkout = {
      id: uid(),
      date: document.getElementById('workout-date').value || todayISO(),
      splitId: this.currentSplit.id,
      splitName: this.currentSplit.name,
      splitDay: day.name,
      exercises: [],
    };

    const allExercises = DB.getExercises();

    // Determine selected muscle groups for this day
    const muscles = day.muscles && day.muscles.length > 0
      ? day.muscles
      : this.parseMusclesFromLabel(day.label || '');

    // Determine which exercise IDs to load
    let exerciseIds = day.exerciseIds || [];

    if (muscles.length > 0) {
      // Use only manually selected exercises that belong to selected muscle groups
      exerciseIds = exerciseIds.filter(id => {
        const ex = allExercises.find(e => e.id === id);
        return ex && muscles.includes(ex.muscleGroup);
      });
    }

    // Deduplicate
    exerciseIds = [...new Set(exerciseIds)];

    exerciseIds.forEach(exId => {
      const ex = allExercises.find(e => e.id === exId);
      if (ex) {
        // Prefill sets from last workout for this exercise (weight, reps, rir).
        // Sets start with done=false — the user marks each set done with the checkbox.
        const lastPerf = DB.getLastPerformance(ex.name, ex.id);
        const prefillSets = (lastPerf && lastPerf.sets && lastPerf.sets.length > 0)
          ? lastPerf.sets.map(s => ({
              weight: s.weight || '',
              reps: s.reps || '',
              rir: s.rir || '',
              note: '',
              done: false,
            }))
          : [{ weight: '', reps: '', rir: '', note: '', done: false }];

        this.currentWorkout.exercises.push({
          id: uid(),
          exerciseId: ex.id,
          name: ex.name,
          muscleGroup: ex.muscleGroup,
          sets: prefillSets,
          completed: false,
        });
      }
    });

    this.renderTrainExercises();
  },

  // Parse muscle group names from a day label like "Груди + Біцепс"
  parseMusclesFromLabel(label) {
    if (!label) return [];
    // Split by + , / або &
    const parts = label.split(/[+,/&]+/).map(s => s.trim()).filter(Boolean);
    // Match against known muscle groups
    return parts.filter(p => MUSCLE_GROUPS.includes(p));
  },

  // Sync exerciseIds for a day based on selected muscle groups.
  // Keeps manually added/removed exercises within selected groups, removes exercises from unselected groups.
  // When addMissing is true, also adds all exercises from selected muscle groups that aren't included yet.
  syncExercisesForDay(day, addMissing = true) {
    const muscles = day.muscles && day.muscles.length > 0
      ? day.muscles
      : this.parseMusclesFromLabel(day.label || '');
    const allExercises = DB.getExercises();

    if (muscles.length === 0) {
      // No muscle groups selected: keep only exercises that don't belong to any known muscle group
      day.exerciseIds = (day.exerciseIds || []).filter(id => {
        const ex = allExercises.find(e => e.id === id);
        return ex && !MUSCLE_GROUPS.includes(ex.muscleGroup);
      });
      return;
    }

    // Remove exercises from unselected muscle groups
    let exerciseIds = (day.exerciseIds || []).filter(id => {
      const ex = allExercises.find(e => e.id === id);
      return ex && muscles.includes(ex.muscleGroup);
    });

    if (addMissing) {
      // Add all exercises from selected muscle groups that aren't already included
      muscles.forEach(muscle => {
        allExercises.forEach(ex => {
          if (ex.muscleGroup === muscle && !exerciseIds.includes(ex.id)) {
            exerciseIds.push(ex.id);
          }
        });
      });
    }

    day.exerciseIds = exerciseIds;
  },

  updateActiveDayUI() {
    document.querySelectorAll('.split-day').forEach((el, idx) => {
      el.classList.toggle('active', idx === this.currentDayIndex);
    });
  },

  renderTrainNoSplits() {
    const container = document.getElementById('train-exercises');
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">▦</div>
        <div class="empty-title">Ще немає сплітів</div>
        <div class="empty-text">Створи свій перший спліт у вкладці «Спліти», і вправи підтягуватимуться автоматично.</div>
        <button class="btn btn-primary" onclick="App.switchPage('splits')">Створити спліт</button>
      </div>
    `;
    this.updateProgress();
  },

  renderTrainExercises() {
    const container = document.getElementById('train-exercises');
    const fab = document.getElementById('btn-finish-workout');
    if (!this.currentWorkout || this.currentWorkout.exercises.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">✎</div>
          <div class="empty-title">Вправи не додані</div>
          <div class="empty-text">Натисни «Додати вправу», щоб почати тренування.</div>
        </div>
      `;
      if (fab) fab.classList.remove('visible');
      this.updateProgress();
      return;
    }

    container.innerHTML = '';
    this.currentWorkout.exercises.forEach((ex, idx) => {
      const entry = this.createExerciseEntry(ex, idx);
      container.appendChild(entry);
      // renderSets must be called after the element is in the DOM
      this.renderSets(ex, idx);
    });
    if (fab) fab.classList.add('visible');
    this.updateProgress();
    this.autosaveWorkout();
  },

  createExerciseEntry(ex, exIndex) {
    const div = document.createElement('div');
    div.className = 'exercise-entry';
    if (ex.completed) div.classList.add('completed');

    const lastPerf = DB.getLastPerformance(ex.name, ex.exerciseId);
    const lastPerfHtml = lastPerf
      ? `<div class="last-perf">Минулого разу: ${lastPerf.setsStr}</div>`
      : '';

    // Technique hint from the exercise guide
    const guideEx = DB.getExercises().find(e => e.id === ex.exerciseId || e.name === ex.name);
    const techniqueHtml = (guideEx && guideEx.technique)
      ? `<button class="technique-hint-btn" onclick="event.stopPropagation(); App.toggleTechniqueHint('${ex.id}')">Техніка</button>
         <div class="technique-hint hidden" id="tech-${ex.id}">
           <div class="technique-hint-text">${guideEx.technique}</div>
           ${guideEx.synergists && guideEx.synergists.length ? `<div class="technique-hint-sub">Синергісти: ${guideEx.synergists.join(', ')}</div>` : ''}
           ${guideEx.alternatives && guideEx.alternatives.length ? `<div class="technique-hint-sub">Альтернативи: ${guideEx.alternatives.join(', ')}</div>` : ''}
         </div>`
      : '';

    const doneSets = ex.sets.filter(s => this.isSetDone(s)).length;
    const totalSets = ex.sets.length;
    const setsLabel = doneSets > 0
      ? ` · ${doneSets}/${totalSets} підх.`
      : (totalSets > 1 ? ` · ${totalSets} підх.` : '');

    div.innerHTML = `
      <div class="exercise-entry-header">
        <button class="exercise-toggle-btn ${ex.completed ? 'checked' : ''}" onclick="App.toggleExerciseComplete(${exIndex})" title="Готово">
          ✓
        </button>
        <div class="exercise-info" onclick="App.toggleExerciseCollapse(${exIndex})">
          <div class="exercise-name-display">
            <span class="collapse-chevron" id="chevron-${ex.id}">${ex.completed ? '▶' : '▼'}</span>
            ${ex.name}
          </div>
          <div class="exercise-muscle">${ex.muscleGroup}${setsLabel}</div>
          ${ex.completed ? '' : lastPerfHtml}
          ${ex.completed ? '' : techniqueHtml}
        </div>
        <div class="exercise-actions-top">
          <button class="icon-btn" onclick="App.swapExercise(${exIndex})" title="Замінити">↻</button>
          <button class="icon-btn danger" onclick="App.removeExercise(${exIndex})" title="Видалити">✕</button>
        </div>
      </div>
      <div class="exercise-body" id="body-${ex.id}" style="${ex.completed ? 'display:none;' : ''}">
        <div class="sets-header">
          <span>#</span>
          <span>Вага / Повтори</span>
          <span>RIR</span>
          <span></span>
        </div>
        <div class="sets-container" id="sets-${ex.id}"></div>
        <div class="set-meta-row" style="background:transparent; border:none; padding-top:0;">
          <select class="select" id="rir-template-${ex.id}" onchange="App.applyRirTemplate(${exIndex}, this.value)" style="font-size:0.78rem; padding:6px 8px;">
            <option value="">RIR всім</option>
            <option value="0">RIR 0</option>
            <option value="1">RIR 1</option>
            <option value="2">RIR 2</option>
            <option value="3">RIR 3</option>
            <option value="4">RIR 4</option>
          </select>
        </div>
        <div class="exercise-footer">
          <button class="btn" onclick="App.addSet(${exIndex})">+ Підхід</button>
          <button class="btn btn-outline" onclick="App.showRestButtons('${ex.id}')">Відпочинок</button>
        </div>
        <div class="rest-section" id="rest-${ex.id}" style="display:none;">
          <div class="rest-label">Таймер відпочинку</div>
          <div class="rest-buttons">
            <button class="rest-btn" onclick="App.startRest(90, '${ex.id}')">90 с</button>
            <button class="rest-btn" onclick="App.startRest(120, '${ex.id}')">2 хв</button>
            <button class="rest-btn" onclick="App.startRest(180, '${ex.id}')">3 хв</button>
            <button class="rest-btn" onclick="App.startRest(240, '${ex.id}')">4 хв</button>
          </div>
        </div>
      </div>
    `;

    return div;
  },

  toggleTechniqueHint(exId) {
    const el = document.getElementById(`tech-${exId}`);
    if (el) el.classList.toggle('hidden');
  },

  toggleExerciseComplete(exIndex) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;
    ex.completed = !ex.completed;
    this.renderTrainExercises();
    this.updateProgress();
    this.autosaveWorkout();
  },

  toggleExerciseCollapse(exIndex) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;
    const body = document.getElementById(`body-${ex.id}`);
    if (!body) return;
    const chevron = document.getElementById(`chevron-${ex.id}`);
    const isHidden = body.style.display === 'none';
    body.style.display = isHidden ? '' : 'none';
    if (chevron) chevron.textContent = isHidden ? '▼' : '▶';
  },

  renderSets(ex, exIndex) {
    const container = document.getElementById(`sets-${ex.id}`);
    if (!container) return;

    if (ex.sets.length === 0) {
      ex.sets.push({ weight: '', reps: '', rir: '', note: '', done: false });
    }

    container.innerHTML = '';
    ex.sets.forEach((set, setIdx) => {
      container.appendChild(this.createSetRow(ex, exIndex, set, setIdx));
    });
  },

  createSetRow(ex, exIndex, set, setIdx) {
    const wrapper = document.createElement('div');
    const isDone = this.isSetDone(set);
    const hasValues = !!(set.weight || set.reps);
    wrapper.innerHTML = `
      <div class="set-row-compact ${isDone ? 'set-done' : ''}">
        <div class="set-num-compact">${setIdx + 1}</div>
        <div class="set-steppers">
          <div class="stepper-compact">
            <button class="stepper-btn-compact" onclick="App.stepperChange(${exIndex}, ${setIdx}, 'weight', -2.5)">−</button>
            <input type="text" class="stepper-input-compact" value="${set.weight}" placeholder="0" inputmode="decimal"
              onchange="App.updateSetField(${exIndex}, ${setIdx}, 'weight', this.value)">
            <button class="stepper-btn-compact" onclick="App.stepperChange(${exIndex}, ${setIdx}, 'weight', 2.5)">+</button>
            <span class="stepper-unit">кг</span>
          </div>
          <div class="stepper-compact">
            <button class="stepper-btn-compact" onclick="App.stepperChange(${exIndex}, ${setIdx}, 'reps', -1)">−</button>
            <input type="text" class="stepper-input-compact" value="${set.reps}" placeholder="0" inputmode="numeric"
              onchange="App.updateSetField(${exIndex}, ${setIdx}, 'reps', this.value)">
            <button class="stepper-btn-compact" onclick="App.stepperChange(${exIndex}, ${setIdx}, 'reps', 1)">+</button>
            <span class="stepper-unit">×</span>
          </div>
        </div>
        <select class="set-rir-compact" onchange="App.updateSetField(${exIndex}, ${setIdx}, 'rir', this.value)">
          <option value="">RIR</option>
          <option value="0" ${set.rir === '0' ? 'selected' : ''}>0</option>
          <option value="1" ${set.rir === '1' ? 'selected' : ''}>1</option>
          <option value="2" ${set.rir === '2' ? 'selected' : ''}>2</option>
          <option value="3" ${set.rir === '3' ? 'selected' : ''}>3</option>
          <option value="4" ${set.rir === '4' ? 'selected' : ''}>4</option>
        </select>
        <button class="set-check-btn ${isDone ? 'checked' : ''}" onclick="App.toggleSetDone(${exIndex}, ${setIdx})" title="Виконано">✓</button>
      </div>
    `;
    return wrapper;
  },

  // A set is "done" if it has an explicit done flag.
  // For legacy data (no done flag) fall back to having weight+reps filled in.
  isSetDone(set) {
    if (!set) return false;
    if (typeof set.done === 'boolean') return set.done;
    return !!(set.weight && set.reps);
  },

  toggleSetDone(exIndex, setIdx) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;
    const set = ex.sets[setIdx];
    if (!set) return;

    const wasDone = this.isSetDone(set);
    set.done = !wasDone;

    // Weight/reps are never touched by the checkbox — it only marks the set as done.

    this.renderSets(ex, exIndex);
    this.updateProgress();
    this.autosaveWorkout();
  },

  applyRirTemplate(exIndex, value) {
    if (!value) return;
    const ex = this.currentWorkout.exercises[exIndex];
    ex.sets.forEach(s => s.rir = value);
    this.renderSets(ex, exIndex);
    this.autosaveWorkout();
  },

  stepperChange(exIndex, setIdx, field, delta) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;
    const set = ex.sets[setIdx];
    if (!set) return;
    let val = parseFloat(set[field]) || 0;
    val += delta;
    if (val < 0) val = 0;
    set[field] = field === 'weight' ? Math.round(val * 10) / 10 : Math.round(val);
    this.renderSets(ex, exIndex);
    this.autosaveWorkout();
  },

  updateSetField(exIndex, setIdx, field, value) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;
    const set = ex.sets[setIdx];
    if (!set) return;
    set[field] = value;
    this.autosaveWorkout();
  },

  addSet(exIndex) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;

    // Prefill from the last filled set in this workout, if any
    const lastSet = [...ex.sets].reverse().find(s => s.weight || s.reps);
    if (lastSet) {
      ex.sets.push({ weight: lastSet.weight, reps: lastSet.reps, rir: lastSet.rir, note: '', done: false });
    } else {
      ex.sets.push({ weight: '', reps: '', rir: '', note: '', done: false });
    }
    this.renderSets(ex, exIndex);
    this.updateProgress();
    this.autosaveWorkout();
  },

  duplicateSet(exIndex, setIdx) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;
    ex.sets.splice(setIdx + 1, 0, { ...ex.sets[setIdx] });
    this.renderSets(ex, exIndex);
    this.updateProgress();
    this.autosaveWorkout();
  },

  deleteSet(exIndex, setIdx) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;
    ex.sets.splice(setIdx, 1);
    if (ex.sets.length === 0) ex.sets.push({ weight: '', reps: '', rir: '', note: '', done: false });
    this.renderSets(ex, exIndex);
    this.updateProgress();
    this.autosaveWorkout();
  },

  addExerciseToWorkout(exerciseId) {
    const allExercises = DB.getExercises();
    const ex = allExercises.find(e => e.id === exerciseId);
    if (!ex) return;

    const lastPerf = DB.getLastPerformance(ex.name, ex.id);
    const prefillSets = (lastPerf && lastPerf.sets && lastPerf.sets.length > 0)
      ? lastPerf.sets.map(s => ({ weight: s.weight || '', reps: s.reps || '', rir: s.rir || '', note: '' }))
      : [{ weight: '', reps: '', rir: '', note: '' }];

    this.currentWorkout.exercises.push({
      id: uid(),
      exerciseId: ex.id,
      name: ex.name,
      muscleGroup: ex.muscleGroup,
      sets: prefillSets,
      completed: false,
    });

    this.renderTrainExercises();
    this.closeModal();
  },

  removeExercise(exIndex) {
    this.currentWorkout.exercises.splice(exIndex, 1);
    this.renderTrainExercises();
  },

  swapExercise(exIndex) {
    const ex = this.currentWorkout.exercises[exIndex];
    if (!ex) return;
    this.openExercisePicker(exIndex, ex.muscleGroup);
  },

  showRestButtons(exId) {
    const el = document.getElementById(`rest-${exId}`);
    if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
  },

  showRest(exId) {
    const el = document.getElementById(`rest-${exId}`);
    if (el) el.style.display = 'block';
  },

  hideRest(exId) {
    const el = document.getElementById(`rest-${exId}`);
    if (el) el.style.display = 'none';
  },

  openExercisePicker(swapIndex = null, filterMuscle = '') {
    this._currentPickerSwapIndex = swapIndex;
    const allExercises = DB.getExercises();
    let filtered = filterMuscle ? allExercises.filter(e => e.muscleGroup === filterMuscle) : allExercises;

    const muscleChips = `<span class="muscle-chip ${filterMuscle === '' ? 'active' : ''}" onclick="App.filterExercisePicker('${swapIndex !== null ? swapIndex : 'null'}', '')">Усі</span>` +
      MUSCLE_GROUPS.map(g =>
        `<span class="muscle-chip ${g === filterMuscle ? 'active' : ''}" onclick="App.filterExercisePicker('${swapIndex !== null ? swapIndex : 'null'}', '${g}')">${g}</span>`
      ).join('');

    const exHtml = filtered.map(ex => {
      const click = swapIndex !== null
        ? `App.swapExerciseConfirm(${swapIndex}, '${ex.id}')`
        : `App.addExerciseToWorkout('${ex.id}')`;
      return `
        <div class="picker-ex-item">
          <div class="picker-ex-header" onclick="this.parentElement.classList.toggle('expanded')">
            <div class="picker-ex-info">
              <span class="picker-ex-name">${ex.name}</span>
              <span class="picker-ex-meta">${ex.equipment} · ${ex.difficulty} · <span class="ex-badge muscle" style="display:inline;">${ex.muscleGroup}</span></span>
            </div>
            <span class="picker-ex-toggle">▼</span>
          </div>
          <div class="picker-ex-body">
            ${ex.technique ? `<div class="ex-card-section"><div class="ex-card-section-title">Техніка</div><div class="ex-card-section-text">${ex.technique}</div></div>` : ''}
            ${ex.synergists && ex.synergists.length ? `<div class="ex-card-section"><div class="ex-card-section-title">Синергісти</div><div class="ex-card-section-text">${ex.synergists.join(', ')}</div></div>` : ''}
            ${ex.alternatives && ex.alternatives.length ? `<div class="ex-card-section"><div class="ex-card-section-title">Альтернативи</div><div class="ex-card-section-text">${ex.alternatives.join(', ')}</div></div>` : ''}
            <button class="btn btn-primary btn-block mt-12" onclick="${click}">${swapIndex !== null ? 'Замінити' : 'Додати'}</button>
          </div>
        </div>
      `;
    }).join('');

    this.openModal(`
      <div class="modal-title">${swapIndex !== null ? 'Замінити вправу' : 'Додати вправу'}</div>
      <div class="search-box" style="margin-bottom:10px;">
        <input type="text" class="input" id="picker-search" placeholder="Пошук вправи..." oninput="App.searchExercisePicker('${swapIndex !== null ? swapIndex : 'null'}', this.value)">
      </div>
      <div class="muscle-filter" id="picker-filter"><span class="muscle-chip ${filterMuscle === '' ? 'active' : ''}" onclick="App.filterExercisePicker('${swapIndex !== null ? swapIndex : 'null'}', '')">Усі</span>${MUSCLE_GROUPS.map(g => `<span class="muscle-chip ${g === filterMuscle ? 'active' : ''}" onclick="App.filterExercisePicker('${swapIndex !== null ? swapIndex : 'null'}', '${g}')">${g}</span>`).join('')}</div>
      <div id="picker-list">${exHtml || '<div class="empty-state"><div class="empty-text">Немає вправ</div></div>'}</div>
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="App.closeModal()">Скасувати</button>
        <button class="btn btn-secondary" onclick="App.openAddCustomExerciseModal()">+ Своя вправа</button>
      </div>
    `);
  },

  searchExercisePicker(swapIndex, query) {
    query = query.toLowerCase().trim();
    const activeChip = document.querySelector('#picker-filter .muscle-chip.active');
    const currentMuscle = activeChip && activeChip.textContent !== 'Усі' ? activeChip.textContent : '';

    const allExercises = DB.getExercises();
    let filtered = currentMuscle ? allExercises.filter(e => e.muscleGroup === currentMuscle) : allExercises;
    if (query) {
      filtered = filtered.filter(e =>
        e.name.toLowerCase().includes(query) ||
        (e.technique && e.technique.toLowerCase().includes(query))
      );
    }

    const idx = swapIndex === 'null' ? null : parseInt(swapIndex);
    const list = document.getElementById('picker-list');
    list.innerHTML = filtered.map(ex => {
      const click = idx !== null
        ? `App.swapExerciseConfirm(${idx}, '${ex.id}')`
        : `App.addExerciseToWorkout('${ex.id}')`;
      return `
        <div class="picker-ex-item">
          <div class="picker-ex-header" onclick="this.parentElement.classList.toggle('expanded')">
            <div class="picker-ex-info">
              <span class="picker-ex-name">${ex.name}</span>
              <span class="picker-ex-meta">${ex.equipment} · ${ex.difficulty} · <span class="ex-badge muscle" style="display:inline;">${ex.muscleGroup}</span></span>
            </div>
            <span class="picker-ex-toggle">▼</span>
          </div>
          <div class="picker-ex-body">
            ${ex.technique ? `<div class="ex-card-section"><div class="ex-card-section-title">Техніка</div><div class="ex-card-section-text">${ex.technique}</div></div>` : ''}
            ${ex.synergists && ex.synergists.length ? `<div class="ex-card-section"><div class="ex-card-section-title">Синергісти</div><div class="ex-card-section-text">${ex.synergists.join(', ')}</div></div>` : ''}
            ${ex.alternatives && ex.alternatives.length ? `<div class="ex-card-section"><div class="ex-card-section-title">Альтернативи</div><div class="ex-card-section-text">${ex.alternatives.join(', ')}</div></div>` : ''}
            <button class="btn btn-primary btn-block mt-12" onclick="${click}">${idx !== null ? 'Замінити' : 'Додати'}</button>
          </div>
        </div>
      `;
    }).join('') || '<div class="empty-state"><div class="empty-text">Немає вправ</div></div>';
  },

  filterExercisePicker(swapIndex, muscle) {
    document.querySelectorAll('#picker-filter .muscle-chip').forEach(c => {
      const label = c.textContent.trim();
      c.classList.toggle('active', (muscle === '' && label === 'Усі') || label === muscle);
    });

    // Clear search
    const searchInput = document.getElementById('picker-search');
    if (searchInput) searchInput.value = '';

    const allExercises = DB.getExercises();
    const filtered = muscle ? allExercises.filter(e => e.muscleGroup === muscle) : allExercises;

    const idx = swapIndex === 'null' ? null : parseInt(swapIndex);
    const list = document.getElementById('picker-list');

    list.innerHTML = filtered.map(ex => {
      const click = idx !== null
        ? `App.swapExerciseConfirm(${idx}, '${ex.id}')`
        : `App.addExerciseToWorkout('${ex.id}')`;
      return `
        <div class="picker-ex-item">
          <div class="picker-ex-header" onclick="this.parentElement.classList.toggle('expanded')">
            <div class="picker-ex-info">
              <span class="picker-ex-name">${ex.name}</span>
              <span class="picker-ex-meta">${ex.equipment} · ${ex.difficulty} · <span class="ex-badge muscle" style="display:inline;">${ex.muscleGroup}</span></span>
            </div>
            <span class="picker-ex-toggle">▼</span>
          </div>
          <div class="picker-ex-body">
            ${ex.technique ? `<div class="ex-card-section"><div class="ex-card-section-title">Техніка</div><div class="ex-card-section-text">${ex.technique}</div></div>` : ''}
            ${ex.synergists && ex.synergists.length ? `<div class="ex-card-section"><div class="ex-card-section-title">Синергісти</div><div class="ex-card-section-text">${ex.synergists.join(', ')}</div></div>` : ''}
            ${ex.alternatives && ex.alternatives.length ? `<div class="ex-card-section"><div class="ex-card-section-title">Альтернативи</div><div class="ex-card-section-text">${ex.alternatives.join(', ')}</div></div>` : ''}
            <button class="btn btn-primary btn-block mt-12" onclick="${click}">${idx !== null ? 'Замінити' : 'Додати'}</button>
          </div>
        </div>
      `;
    }).join('') || '<div class="empty-state"><div class="empty-text">Немає вправ</div></div>';
  },

  swapExerciseConfirm(exIndex, exerciseId) {
    const allExercises = DB.getExercises();
    const ex = allExercises.find(e => e.id === exerciseId);
    if (!ex) return;
    const oldEx = this.currentWorkout.exercises[exIndex];
    this.currentWorkout.exercises[exIndex] = {
      ...oldEx,
      exerciseId: ex.id,
      name: ex.name,
      muscleGroup: ex.muscleGroup,
    };
    this.renderTrainExercises();
    this.closeModal();
  },

  startRest(seconds, exId) {
    const settings = DB.getSettings();
    if (!settings.timerEnabled) return;

    const el = document.getElementById(`rest-${exId}`);

    TimerModule.start(seconds,
      (remaining, total) => {
        document.getElementById('timer-bar').classList.add('visible');
        document.getElementById('timer-display').textContent = TimerModule.format(remaining);
        this.updateTimerRing(remaining, total);
      },
      () => {
        document.getElementById('timer-bar').classList.remove('visible');
      }
    );
  },

  updateTimerRing(remaining, total) {
    const ring = document.getElementById('timer-progress-ring');
    if (!ring || !total) return;
    const circumference = 2 * Math.PI * 17; // r=17
    const ratio = Math.max(0, Math.min(1, remaining / total));
    ring.style.strokeDasharray = circumference;
    ring.style.strokeDashoffset = circumference * (1 - ratio);
  },

  adjustRestTimer(delta) {
    TimerModule.adjust(delta);
  },

  updateProgress() {
    if (!this.currentWorkout) return;
    const total = this.currentWorkout.exercises.length;
    let done = 0;
    this.currentWorkout.exercises.forEach(ex => {
      if (ex.completed || ex.sets.some(s => this.isSetDone(s))) done++;
    });
    const pct = total > 0 ? (done / total) * 100 : 0;
    document.getElementById('progress-fill').style.width = pct + '%';
    document.getElementById('progress-text').textContent = `${done} з ${total}`;
  },

  autosaveWorkout() {
    if (this.currentWorkout) {
      localStorage.setItem('gym_current_workout', JSON.stringify(this.currentWorkout));
    }
  },

  finishWorkout() {
    if (!this.currentWorkout || this.currentWorkout.exercises.length === 0) {
      alert('Додай хоча б одну вправу!');
      return;
    }

    this.currentWorkout.exercises = this.currentWorkout.exercises.filter(ex =>
      ex.sets.some(s => s.done || s.weight || s.reps)
    );

    if (this.currentWorkout.exercises.length === 0) {
      alert('Заповни хоча б один підхід!');
      return;
    }

    DB.addWorkout(this.currentWorkout);
    localStorage.removeItem('gym_current_workout');

    this.checkPRs();
    alert('Тренування збережено!');

    // Reset workout UI
    this.currentWorkout = null;
    this.currentDayIndex = null;
    this.selectedSplitId = null;
    document.getElementById('workout-split-select').value = '';
    this.renderSplitDays();
    this.renderTrainExercises();
  },

  checkPRs() {
    if (!this.currentWorkout) return;
    const workouts = DB.getWorkouts();
    this.currentWorkout.exercises.forEach(ex => {
      ex.sets.forEach(set => {
        if (!set.weight || !set.reps) return;
        const current1RM = calc1RM(parseFloat(set.weight), parseInt(set.reps));
        let max1RM = 0;
        workouts.slice(0, -1).forEach(w => {
          if (!w.exercises) return;
          const prevEx = w.exercises.find(e => e.name === ex.name);
          if (prevEx && prevEx.sets) {
            prevEx.sets.forEach(s => {
              if (s.weight && s.reps) {
                const rm = calc1RM(parseFloat(s.weight), parseInt(s.reps));
                if (rm > max1RM) max1RM = rm;
              }
            });
          }
        });
        if (current1RM > max1RM && current1RM > 0) {
          console.log(`PR: ${ex.name} — ${set.weight}кг × ${set.reps} (1RM: ${current1RM})`);
        }
      });
    });
  },

  // === TIMER ===
  bindTimer() {
    document.getElementById('timer-pause').addEventListener('click', () => {
      if (TimerModule.isPaused) {
        TimerModule.resume();
        document.getElementById('timer-pause').textContent = '⏸';
      } else {
        TimerModule.pause();
        document.getElementById('timer-pause').textContent = '▶';
      }
    });

    document.getElementById('timer-stop').addEventListener('click', () => {
      TimerModule.stop();
      document.getElementById('timer-bar').classList.remove('visible');
    });
  },

  // === SPLITS PAGE ===
  bindSplitsTab() {
    document.getElementById('btn-create-split').addEventListener('click', () => {
      this.openSplitEditor();
    });
  },

  renderSplitsPage() {
    const container = document.getElementById('splits-list');
    const splits = DB.getSplits();

    if (splits.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">▦</div>
          <div class="empty-title">Немає сплітів</div>
          <div class="empty-text">Створи свій перший спліт, щоб вправи автоматично підтягувались на тренуваннях.</div>
        </div>
      `;
      return;
    }

    container.innerHTML = splits.map(split => {
      const daysStr = split.days.map(d => d.label ? `${d.name} (${d.label})` : d.name).join(' / ');
      const exCount = split.days.reduce((acc, d) => acc + (d.exerciseIds ? d.exerciseIds.length : 0), 0);
      const exWord = this.pluralize(exCount, 'вправа', 'вправи', 'вправ');
      return `
        <div class="split-card">
          <div class="split-card-header">
            <div>
              <div class="split-card-title">${split.name}</div>
              <div class="split-card-days">${daysStr}</div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <button class="btn btn-sm btn-outline" onclick="App.startSplit('${split.id}')">Почати</button>
              <button class="btn btn-sm btn-ghost" onclick="App.duplicateSplit('${split.id}')" title="Дублювати">⧉</button>
              <button class="icon-btn" onclick="App.openSplitEditor('${split.id}')">✎</button>
              <button class="icon-btn danger" onclick="App.deleteSplit('${split.id}')">✕</button>
            </div>
          </div>
          <div class="split-card-exercises">${exCount} ${exWord}</div>
        </div>
      `;
    }).join('');
  },

  pluralize(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
    return many;
  },

  startSplit(splitId) {
    const split = DB.getSplitById(splitId);
    if (!split) return;
    this.selectedSplitId = splitId;
    this.currentSplit = split;
    document.getElementById('workout-split-select').value = splitId;
    this.renderSplitDays();
    if (split.days.length > 0) this.selectDay(0);
    this.switchPage('train');
  },

  duplicateSplit(splitId) {
    const split = DB.getSplitById(splitId);
    if (!split) return;
    const copy = JSON.parse(JSON.stringify(split));
    copy.id = uid();
    copy.name = split.name + ' (копія)';
    const splits = DB.getSplits();
    splits.push(copy);
    DB.saveSplits(splits);
    this.renderSplitsPage();
    this.renderSplitSelect();
  },

  openSplitEditor(splitId = null) {
    let split;
    if (splitId && this.editingSplit && this.editingSplit.id === splitId) {
      // Reuse the in-memory split being edited (e.g. when adding exercises to a new unsaved split)
      split = this.editingSplit;
    } else if (splitId) {
      split = DB.getSplitById(splitId);
    } else {
      split = {
        id: uid(),
        name: 'Новий спліт',
        days: [
          { name: 'Пн', exerciseIds: [], muscles: [], label: '' },
        ],
      };
    }

    this.editingSplit = JSON.parse(JSON.stringify(split));

    // Track muscle selections per day in editingSplit.days[idx].muscles (array)
    this.editingSplit.days.forEach(d => {
      d.muscles = d.muscles || this.parseMusclesFromLabel(d.label || '');
      // Clean up exercises from unselected muscle groups, but preserve user's manual selections
      this.syncExercisesForDay(d, false);
    });

    const renderDays = () => this.editingSplit.days.map((d, idx) => {
      const exercises = d.exerciseIds.map(id => {
        const ex = DB.getExercises().find(e => e.id === id);
        return ex ? `<div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--border);">
          <span style="font-size:0.85rem;">${ex.name}</span>
          <button class="icon-btn danger" style="width:26px; height:26px;" onclick="App.removeExerciseFromSplitDay(${idx}, '${id}')">✕</button>
        </div>` : '';
      }).join('');

      const muscleChips = MUSCLE_GROUPS.map(g => {
        const active = d.muscles.includes(g);
        return `<span class="muscle-chip ${active ? 'active' : ''}" onclick="App.toggleMuscleChip(${idx}, '${g}')">${g}</span>`;
      }).join('');

      return `
        <div class="card" style="margin-bottom:10px;">
          <div class="form-row" style="margin-bottom:8px;">
            <div class="form-col" style="flex:0 0 70px;">
              <label>День</label>
              <input type="text" class="input" value="${d.name}" onchange="App.editingSplit.days[${idx}].name = this.value" style="text-align:center;">
            </div>
            <div class="form-col">
              <label>Вправи</label>
              <button class="btn btn-outline btn-block" onclick="App.openAddExerciseToSplit(${idx})" style="font-size:0.8rem;">+ Додати</button>
            </div>
            <div class="form-col" style="flex:0; display:flex; align-items:flex-end;">
              <button class="icon-btn danger" onclick="App.removeSplitDay(${idx})">✕</button>
            </div>
          </div>
          <div class="form-col" style="margin-bottom:8px;">
            <label>Групи м'язів</label>
            <div class="muscle-filter">${muscleChips}</div>
          </div>
          <div>${exercises || '<div style="font-size:0.8rem; color:var(--text-tertiary);">Немає вправ</div>'}</div>
        </div>
      `;
    }).join('');

    this.openModal(`
      <div class="modal-title">${splitId ? 'Редагувати спліт' : 'Новий спліт'}</div>
      <div class="form-col mb-16">
        <label>Назва спліту</label>
        <input type="text" class="input" id="split-edit-name" value="${split.name}">
      </div>
      <div id="split-days-editor">${renderDays()}</div>
      <button class="btn btn-outline btn-block mb-16" onclick="App.addSplitDay()">+ Додати день</button>
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="App.closeModal()">Скасувати</button>
        <button class="btn btn-primary" onclick="App.saveSplit()">Зберегти</button>
      </div>
    `);
  },

  addSplitDay() {
    this.editingSplit.days.push({ name: `Д${this.editingSplit.days.length + 1}`, exerciseIds: [], muscles: [], label: '' });
    this.refreshSplitEditorDays();
  },

  removeSplitDay(idx) {
    this.editingSplit.days.splice(idx, 1);
    this.refreshSplitEditorDays();
  },

  removeExerciseFromSplitDay(dayIdx, exId) {
    this.editingSplit.days[dayIdx].exerciseIds = this.editingSplit.days[dayIdx].exerciseIds.filter(id => id !== exId);
    this.refreshSplitEditorDays();
  },

  openAddExerciseToSplit(dayIdx) {
    const day = this.editingSplit.days[dayIdx];
    const muscles = day.muscles && day.muscles.length > 0
      ? day.muscles
      : this.parseMusclesFromLabel(day.label || '');
    // Only show exercises from selected muscle groups (or all if none selected)
    const allExercises = muscles.length > 0
      ? DB.getExercises().filter(e => muscles.includes(e.muscleGroup))
      : DB.getExercises();
    const html = `
      <div class="modal-title" style="display:flex; justify-content:space-between; align-items:center;">
        <span>Обрати вправу${muscles.length > 0 ? ` (${muscles.join(' + ')})` : ''}</span>
        <button class="icon-btn" onclick="App.openSplitEditor('${this.editingSplit.id}')" title="Закрити">✕</button>
      </div>
      <div class="search-box mb-12">
        <input type="text" class="input" id="split-ex-search" placeholder="Пошук..." oninput="App.renderSplitExerciseSearch(${dayIdx})">
      </div>
      <div id="split-ex-list" class="split-ex-list">
        ${this.renderSplitExerciseList(dayIdx, allExercises)}
      </div>
      <div class="modal-actions">
        <button class="btn btn-outline btn-block" onclick="App.openSplitEditor('${this.editingSplit.id}')">Назад</button>
      </div>
    `;
    this.openModal(html);
  },

  renderSplitExerciseSearch(dayIdx) {
    const day = this.editingSplit.days[dayIdx];
    const muscles = day.muscles && day.muscles.length > 0
      ? day.muscles
      : this.parseMusclesFromLabel(day.label || '');
    const query = document.getElementById('split-ex-search').value.toLowerCase();
    const pool = muscles.length > 0
      ? DB.getExercises().filter(e => muscles.includes(e.muscleGroup))
      : DB.getExercises();
    const filtered = pool.filter(e => e.name.toLowerCase().includes(query));
    document.getElementById('split-ex-list').innerHTML = this.renderSplitExerciseList(dayIdx, filtered);
  },

  renderSplitExerciseList(dayIdx, exercises) {
    if (exercises.length === 0) {
      return '<div style="padding:16px; text-align:center; color:var(--text-tertiary);">Немає вправ</div>';
    }

    // Sort exercises by muscle group order, then by name
    const sorted = [...exercises].sort((a, b) => {
      const idxA = MUSCLE_GROUPS.indexOf(a.muscleGroup);
      const idxB = MUSCLE_GROUPS.indexOf(b.muscleGroup);
      if (idxA !== idxB) return idxA - idxB;
      return a.name.localeCompare(b.name);
    });

    let currentGroup = null;
    let html = '';
    sorted.forEach(ex => {
      if (ex.muscleGroup !== currentGroup) {
        currentGroup = ex.muscleGroup;
        html += `<div class="exercise-group-header">${currentGroup}</div>`;
      }
      html += `
        <div class="archive-item" onclick="App.addExerciseToSplitDay(${dayIdx}, '${ex.id}')">
          <div class="archive-item-header">
            <span class="exercise-name-display">${ex.name}</span>
            <span class="ex-badge muscle muscle-${this.toKebab(currentGroup)}">${ex.muscleGroup}</span>
          </div>
        </div>
      `;
    });
    return html;
  },

  toKebab(str) {
    if (!str) return '';
    return str.toLowerCase().replace(/[^a-z0-9а-яіїєґ]/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  },

  addExerciseToSplitDay(dayIdx, exId) {
    if (!this.editingSplit.days[dayIdx].exerciseIds.includes(exId)) {
      this.editingSplit.days[dayIdx].exerciseIds.push(exId);
    }
    this.openSplitEditor(this.editingSplit.id);
  },

  refreshSplitEditorDays() {
    const renderDays = () => this.editingSplit.days.map((d, idx) => {
      const exercises = d.exerciseIds.map(id => {
        const ex = DB.getExercises().find(e => e.id === id);
        return ex ? `<div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--border);">
          <span style="font-size:0.85rem;">${ex.name}</span>
          <button class="icon-btn danger" style="width:26px; height:26px;" onclick="App.removeExerciseFromSplitDay(${idx}, '${id}')">✕</button>
        </div>` : '';
      }).join('');

      const muscleChips = MUSCLE_GROUPS.map(g => {
        const active = d.muscles.includes(g);
        return `<span class="muscle-chip ${active ? 'active' : ''}" onclick="App.toggleMuscleChip(${idx}, '${g}')">${g}</span>`;
      }).join('');

      return `
        <div class="card" style="margin-bottom:10px;">
          <div class="form-row" style="margin-bottom:8px;">
            <div class="form-col" style="flex:0 0 70px;">
              <label>День</label>
              <input type="text" class="input" value="${d.name}" onchange="App.editingSplit.days[${idx}].name = this.value" style="text-align:center;">
            </div>
            <div class="form-col">
              <label>Вправи</label>
              <button class="btn btn-outline btn-block" onclick="App.openAddExerciseToSplit(${idx})" style="font-size:0.8rem;">+ Додати</button>
            </div>
            <div class="form-col" style="flex:0; display:flex; align-items:flex-end;">
              <button class="icon-btn danger" onclick="App.removeSplitDay(${idx})">✕</button>
            </div>
          </div>
          <div class="form-col" style="margin-bottom:8px;">
            <label>Групи м'язів</label>
            <div class="muscle-filter">${muscleChips}</div>
          </div>
          <div>${exercises || '<div style="font-size:0.8rem; color:var(--text-tertiary);">Немає вправ</div>'}</div>
        </div>
      `;
    }).join('');

    document.getElementById('split-days-editor').innerHTML = renderDays();
  },

  toggleMuscleChip(dayIdx, muscle) {
    const day = this.editingSplit.days[dayIdx];
    if (!day) return;
    if (!day.muscles) day.muscles = [];
    const i = day.muscles.indexOf(muscle);
    if (i >= 0) {
      // Muscle group deselected: remove exercises from that group
      day.muscles.splice(i, 1);
      const allExercises = DB.getExercises();
      day.exerciseIds = (day.exerciseIds || []).filter(id => {
        const ex = allExercises.find(e => e.id === id);
        return ex && ex.muscleGroup !== muscle;
      });
    } else {
      // Muscle group selected: just add the group, do not auto-add exercises
      day.muscles.push(muscle);
    }
    // Update label for compatibility with existing sync logic
    day.label = day.muscles.join(' + ');
    this.refreshSplitEditorDays();
  },

  saveSplit() {
    this.editingSplit.name = document.getElementById('split-edit-name').value.trim() || 'Без назви';
    const splits = DB.getSplits();
    const idx = splits.findIndex(s => s.id === this.editingSplit.id);
    if (idx >= 0) {
      splits[idx] = this.editingSplit;
    } else {
      splits.push(this.editingSplit);
    }
    DB.saveSplits(splits);
    this.closeModal();
    this.renderSplitsPage();
    this.renderSplitSelect();

    // If the edited split is currently selected in the workout page, refresh it immediately
    if (this.selectedSplitId === this.editingSplit.id) {
      this.currentSplit = this.editingSplit;
      this.renderSplitDays();
      if (this.currentDayIndex !== null && this.currentSplit.days[this.currentDayIndex]) {
        this.selectDay(this.currentDayIndex);
      } else if (this.currentSplit.days.length > 0) {
        this.selectDay(0);
      }
    }
  },

  deleteSplit(id) {
    if (!confirm('Видалити цей спліт?')) return;
    const splits = DB.getSplits().filter(s => s.id !== id);
    DB.saveSplits(splits);
    this.renderSplitsPage();
    this.renderSplitSelect();
    if (this.selectedSplitId === id) {
      this.selectedSplitId = null;
      this.currentSplit = null;
      this.renderTrainNoSplits();
    }
  },

  // === PROGRESS TAB ===
  bindProgressTab() {
    document.getElementById('progress-exercise-select').addEventListener('change', (e) => {
      this.renderExerciseChart(e.target.value);
    });

    document.getElementById('btn-add-body-weight').addEventListener('click', () => {
      const weight = parseFloat(document.getElementById('body-weight-input').value);
      const date = document.getElementById('body-weight-date').value || todayISO();
      if (!weight) {
        alert('Введи вагу!');
        return;
      }
      DB.addBodyWeight({ date, weight });
      document.getElementById('body-weight-input').value = '';
      this.renderBodyWeightChart();
    });
  },

  renderProgressTab() {
    const select = document.getElementById('progress-exercise-select');
    const workouts = DB.getWorkouts();
    const names = new Set();
    workouts.forEach(w => {
      if (w.exercises) w.exercises.forEach(e => names.add(e.name));
    });
    DB.getSplits().forEach(s => {
      s.days.forEach(d => {
        d.exerciseIds.forEach(id => {
          const ex = DB.getExercises().find(e => e.id === id);
          if (ex) names.add(ex.name);
        });
      });
    });

    select.innerHTML = '<option value="">— Оберіть вправу —</option>' +
      [...names].sort().map(n => `<option value="${n}">${n}</option>`).join('');

    this.renderBodyWeightChart();
    document.getElementById('body-weight-date').value = todayISO();
  },

  renderExerciseChart(exerciseName) {
    this.currentExerciseName = exerciseName;
    const container = document.getElementById('exercise-chart-container');
    const prSection = document.getElementById('exercise-pr-section');

    if (!exerciseName) {
      container.classList.add('hidden');
      prSection.innerHTML = '';
      return;
    }

    const workouts = DB.getWorkouts();
    const dataPoints = [];
    let max1RM = 0, maxWeight = 0, prSet = null;

    workouts.forEach(w => {
      if (!w.exercises) return;
      const ex = w.exercises.find(e => e.name === exerciseName);
      if (ex && ex.sets) {
        let best1RM = 0, bestSet = null;
        ex.sets.forEach(s => {
          if (s.weight && s.reps) {
            const rm = calc1RM(parseFloat(s.weight), parseInt(s.reps));
            if (rm > best1RM) {
              best1RM = rm;
              bestSet = s;
            }
          }
        });
        if (bestSet) {
          dataPoints.push({ date: w.date, weight: parseFloat(bestSet.weight), reps: parseInt(bestSet.reps), rm: best1RM });
          if (best1RM > max1RM) {
            max1RM = best1RM;
            maxWeight = parseFloat(bestSet.weight);
            prSet = bestSet;
          }
        }
      }
    });

    if (dataPoints.length === 0) {
      container.classList.add('hidden');
      prSection.innerHTML = '<div class="empty-state" style="padding:20px;"><div class="empty-text">Немає даних для цієї вправи</div></div>';
      return;
    }

    container.classList.remove('hidden');
    if (this.exerciseChart) this.exerciseChart.destroy();

    const showWeight = this.exerciseMetric === 'weight';
    const datasets = showWeight
      ? [{ label: 'Макс. вага, кг', data: dataPoints.map(d => d.weight), borderColor: '#34c759', backgroundColor: 'rgba(52,199,89,0.1)', tension: 0.3, fill: true }]
      : [{ label: '1RM, кг', data: dataPoints.map(d => d.rm), borderColor: '#0a84ff', backgroundColor: 'rgba(10,132,255,0.1)', tension: 0.3, fill: true }];

    this.exerciseChart = new Chart(document.getElementById('exercise-chart'), {
      type: 'line',
      data: {
        labels: dataPoints.map(d => formatDate(d.date)),
        datasets,
      },
      options: {
        responsive: true,
        plugins: { legend: { labels: { color: '#fff', font: { size: 11 } } } },
        scales: {
          x: { ticks: { color: '#888', font: { size: 9 } }, grid: { color: 'rgba(255,255,255,0.06)' } },
          y: { ticks: { color: '#888' }, grid: { color: 'rgba(255,255,255,0.06)' }, beginAtZero: true },
        },
      },
    });

    let prHtml = '', forecastHtml = '';
    if (prSet) {
      prHtml = `
        <div class="pr-card">
          <div class="pr-label">Рекорд</div>
          <div class="pr-value">${prSet.weight} кг × ${prSet.reps}</div>
          <div class="pr-exercise">Розрахунковий 1RM: ${max1RM} кг</div>
        </div>
      `;
    }

    if (dataPoints.length >= 2) {
      const last = dataPoints[dataPoints.length - 1];
      const prev = dataPoints[dataPoints.length - 2];
      const trend = last.weight - prev.weight;
      let note = '';
      if (trend > 0) note = `Ти ростеш. Спробуй ${last.weight + 2.5} кг × ${last.reps}.`;
      else if (trend === 0) note = `Вага стабільна. Якщо RIR ≤ 2 — піднімай до ${last.weight + 2.5} кг.`;
      else note = `Вага впала. Залишись на ${last.weight} кг і відпрацюй техніку.`;
      forecastHtml = `
        <div class="forecast-card">
          <div class="forecast-label">Прогноз</div>
          <div class="forecast-text">${note}</div>
        </div>
      `;
    }

    prSection.innerHTML = prHtml + forecastHtml;
  },

  switchExerciseMetric(metric) {
    this.exerciseMetric = metric;
    document.querySelectorAll('.metric-toggle-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.metric === metric);
    });
    if (this.currentExerciseName) this.renderExerciseChart(this.currentExerciseName);
  },

  renderBodyWeightChart() {
    const canvas = document.getElementById('body-weight-chart');
    const weights = DB.getBodyWeights();
    if (this.bodyWeightChart) {
      this.bodyWeightChart.destroy();
      this.bodyWeightChart = null;
    }

    if (weights.length < 2) {
      // Show an HTML hint instead of drawing on the canvas (avoids stretched/overlapping text)
      this.bodyWeightChart = null;
      canvas.classList.add('hidden');
      const hint = weights.length === 1
        ? `Перший запис: ${weights[0].weight} кг. Додай ще один, щоб побачити графік.`
        : 'Додай свою вагу, щоб побачити графік прогресу.';
      const hintEl = document.getElementById('body-weight-hint');
      hintEl.textContent = hint;
      hintEl.classList.remove('hidden');
      return;
    }

    canvas.classList.remove('hidden');
    document.getElementById('body-weight-hint').classList.add('hidden');

    const ctx = canvas.getContext('2d');

    // Auto-scale Y axis to data range with padding
    const values = weights.map(w => w.weight);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const padding = Math.max((maxVal - minVal) * 0.15, 1);
    const yMin = Math.floor((minVal - padding) * 10) / 10;
    const yMax = Math.ceil((maxVal + padding) * 10) / 10;

    this.bodyWeightChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: weights.map(w => formatDate(w.date)),
        datasets: [{ label: 'Вага тіла, кг', data: weights.map(w => w.weight), borderColor: '#0a84ff', backgroundColor: 'rgba(10,132,255,0.1)', tension: 0.3, fill: true }],
      },
      options: {
        responsive: true,
        plugins: { legend: { labels: { color: '#fff' } } },
        scales: {
          x: { ticks: { color: '#888', font: { size: 9 } }, grid: { color: 'rgba(255,255,255,0.06)' } },
          y: { ticks: { color: '#888' }, grid: { color: 'rgba(255,255,255,0.06)' }, min: yMin, max: yMax },
        },
      },
    });
  },

  // === ARCHIVE TAB ===
  bindArchiveTab() {
    document.getElementById('archive-filter').addEventListener('change', (e) => {
      this.archiveFilter = e.target.value;
      this.renderArchiveList();
    });

    document.getElementById('archive-search').addEventListener('input', (e) => {
      this.archiveSearch = e.target.value.toLowerCase();
      this.renderArchiveList();
    });
  },

  renderArchiveTab() {
    this.renderArchiveSummary();
    this.renderHeatmap();
    this.renderArchiveFilter();
    this.renderArchiveList();
  },

  renderArchiveSummary() {
    const workouts = DB.getWorkouts();
    const total = workouts.length;
    const totalSets = workouts.reduce((acc, w) => acc + (w.exercises ? w.exercises.reduce((a, e) => a + (e.sets ? e.sets.length : 0), 0) : 0), 0);
    const uniqueExercises = new Set();
    workouts.forEach(w => {
      if (w.exercises) w.exercises.forEach(e => uniqueExercises.add(e.name));
    });

    document.getElementById('archive-summary').innerHTML = `
      <div class="summary-card"><div class="summary-value">${total}</div><div class="summary-label">Тренувань</div></div>
      <div class="summary-card"><div class="summary-value">${totalSets}</div><div class="summary-label">Підходів</div></div>
      <div class="summary-card"><div class="summary-value">${uniqueExercises.size}</div><div class="summary-label">Вправ</div></div>
    `;
  },

  renderArchiveFilter() {
    const select = document.getElementById('archive-filter');
    const splits = DB.getSplits();
    select.innerHTML = '<option value="">Усі спліти</option>' +
      splits.map(s => `<optgroup label="${s.name}">` +
        s.days.map(d => `<option value="${s.id}:${d.name}">${s.name} — ${d.name}</option>`).join('') +
      '</optgroup>').join('');
  },

  renderHeatmap() {
    const container = document.getElementById('heatmap-container');
    const workouts = DB.getWorkouts();
    const workoutMap = {};
    workouts.forEach(w => { workoutMap[w.date] = (workoutMap[w.date] || 0) + 1; });

    if (!this.calendarDate) this.calendarDate = new Date();
    const calDate = new Date(this.calendarDate);
    const year = calDate.getFullYear();
    const month = calDate.getMonth();
    const monthNames = ['Січень','Лютий','Березень','Квітень','Травень','Червень','Липень','Серпень','Вересень','Жовтень','Листопад','Грудень'];
    const todayStr = todayISO();

    // Build calendar grid
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Mon=0
    const daysInMonth = lastDay.getDate();
    const weekDays = ['Пн','Вт','Ср','Чт','Пт','Сб','Нд'];

    // Count workouts in current month for summary
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const monthWorkouts = workouts.filter(w => w.date && w.date.startsWith(monthPrefix)).length;

    let html = `
      <div class="cal-nav">
        <button class="icon-btn" onclick="App.changeCalendarMonth(-1)">‹</button>
        <span class="cal-month">${monthNames[month]} ${year}</span>
        <button class="icon-btn" onclick="App.changeCalendarMonth(1)">›</button>
      </div>
      <div class="cal-grid">
    `;
    weekDays.forEach(d => html += `<div class="cal-weekday">${d}</div>`);

    for (let i = 0; i < startWeekday; i++) html += '<div class="cal-empty"></div>';

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const has = workoutMap[dateStr];
      let cls = 'cal-day';
      if (has) cls += ' has-workout';
      if (dateStr === todayStr) cls += ' today';
      if (dateStr === this.selectedArchiveDate) cls += ' selected';
      const label = has ? `${day}` : day;
      html += `<div class="${cls}" onclick="App.filterArchiveByDate('${dateStr}')" title="${has ? has + ' тренувань' : 'немає тренувань'}">${label}</div>`;
    }

    html += '</div>';
    html += `<div class="cal-legend">
      <div class="cal-legend-item"><div class="cal-legend-dot has"></div>Тренування</div>
      <div class="cal-legend-item"><div class="cal-legend-dot none"></div>Вільний день</div>
      <div class="cal-legend-item"><div class="cal-legend-dot today"></div>Сьогодні</div>
    </div>`;
    html += `<div style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:16px; text-align:center;">Тренувань за місяць: <strong style="color:var(--accent);">${monthWorkouts}</strong></div>`;

    container.innerHTML = html;
  },

  changeCalendarMonth(delta) {
    this.calendarDate = new Date(this.calendarDate.getFullYear(), this.calendarDate.getMonth() + delta, 1);
    this.selectedArchiveDate = null;
    this.renderHeatmap();
    this.renderArchiveList();
  },

  filterArchiveByDate(dateStr) {
    // Toggle: if same date selected, clear filter
    if (this.selectedArchiveDate === dateStr) {
      this.selectedArchiveDate = null;
    } else {
      this.selectedArchiveDate = dateStr;
    }
    this.renderHeatmap();
    this.renderArchiveList();
  },

  renderArchiveList() {
    const container = document.getElementById('archive-list');
    let workouts = [...DB.getWorkouts()].sort((a, b) => b.date.localeCompare(a.date));

    if (this.selectedArchiveDate) {
      workouts = workouts.filter(w => w.date === this.selectedArchiveDate);
    }

    if (this.archiveFilter) {
      const [splitId, dayName] = this.archiveFilter.split(':');
      workouts = workouts.filter(w => w.splitId === splitId && w.splitDay === dayName);
    }

    if (this.archiveSearch) {
      workouts = workouts.filter(w => w.exercises && w.exercises.some(e => e.name.toLowerCase().includes(this.archiveSearch)));
    }

    if (workouts.length === 0) {
      const msg = this.selectedArchiveDate
        ? `Того дня не було тренування`
        : 'Тренувань не знайдено';
      container.innerHTML = `<div class="empty-state"><div class="empty-icon">📭</div><div class="empty-title">Пусто</div><div class="empty-text">${msg}</div></div>`;
      return;
    }

    container.innerHTML = workouts.map(w => this.renderArchiveCard(w)).join('');
  },

  renderArchiveCard(w) {
    const exNames = w.exercises ? w.exercises.map(e => e.name).join(', ') : '';
    const exCount = w.exercises ? w.exercises.length : 0;
    const exWord = this.pluralize(exCount, 'вправа', 'вправи', 'вправ');
    const setsHtml = w.exercises ? w.exercises.map(e => {
      const setsStr = e.sets.map(s => `${s.weight}×${s.reps}${s.rir ? ` @${s.rir}` : ''}`).join(' / ');
      const notes = e.sets.filter(s => s.note).map(s => `<div class="archive-note">${s.note}</div>`).join('');
      const doneCount = e.sets.filter(s => this.isSetDone(s)).length;
      const doneBadge = doneCount > 0
        ? `<span class="archive-done-badge">✓ ${doneCount} з ${e.sets.length}</span>`
        : '';
      return `
        <div class="archive-exercise-block">
          <div class="archive-exercise-name">${e.name} ${doneBadge}</div>
          <div class="archive-sets">${setsStr}</div>
          ${notes}
        </div>
      `;
    }).join('') : '';

    return `
      <div class="archive-item" onclick="this.classList.toggle('expanded')">
        <div class="archive-item-header">
          <span class="archive-item-date">${formatDate(w.date)}</span>
          <span class="archive-item-split">${w.splitName || ''} · ${w.splitDay || ''}</span>
        </div>
        <div class="archive-item-exercises">${exCount} ${exWord}: ${exNames}</div>
        <div class="archive-item-body">
          ${setsHtml}
          <div style="display:flex; gap:8px; margin-top:12px;">
            <button class="btn btn-sm btn-danger-subtle" onclick="event.stopPropagation(); App.deleteWorkout('${w.id}')">Видалити</button>
          </div>
        </div>
      </div>
    `;
  },

  deleteWorkout(id) {
    if (confirm('Видалити це тренування?')) {
      DB.deleteWorkout(id);
      this.renderArchiveTab();
    }
  },

  // === GUIDE TAB ===
  bindGuideTab() {
    document.getElementById('guide-search').addEventListener('input', (e) => {
      this.guideSearchQuery = e.target.value.toLowerCase();
      this.renderGuideExercises();
    });

    document.getElementById('btn-add-custom-exercise').addEventListener('click', () => {
      this.openAddCustomExerciseModal();
    });
  },

  renderGuideTab() {
    const filterContainer = document.getElementById('guide-muscle-filter');
    filterContainer.innerHTML = `<span class="muscle-chip ${this.guideFilterMuscle === '' ? 'active' : ''}" onclick="App.setMuscleFilter('')">Усі</span>` +
      MUSCLE_GROUPS.map(g => `<span class="muscle-chip ${g === this.guideFilterMuscle ? 'active' : ''}" onclick="App.setMuscleFilter('${g}')">${g}</span>`).join('');
    this.renderGuideExercises();
  },

  setMuscleFilter(muscle) {
    this.guideFilterMuscle = muscle;
    this.renderGuideTab();
  },

  renderGuideExercises() {
    const container = document.getElementById('guide-exercises');
    let exercises = DB.getExercises();

    if (this.guideFilterMuscle) exercises = exercises.filter(e => e.muscleGroup === this.guideFilterMuscle);
    if (this.guideSearchQuery) {
      exercises = exercises.filter(e => e.name.toLowerCase().includes(this.guideSearchQuery) || (e.technique && e.technique.toLowerCase().includes(this.guideSearchQuery)));
    }

    if (exercises.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">🔍</div><div class="empty-title">Не знайдено</div></div>';
      return;
    }

    container.innerHTML = exercises.map(ex => `
      <div class="ex-card" onclick="this.classList.toggle('expanded')">
        <div class="ex-card-header">
          <div class="ex-card-name">${ex.name}${ex.isCustom ? ' ✎' : ''}</div>
          <div class="ex-card-meta">
            <span class="ex-badge muscle">${ex.muscleGroup}</span>
            <span class="ex-badge equipment">${ex.equipment}</span>
            <span class="ex-badge">${ex.difficulty}</span>
          </div>
        </div>
        <div class="ex-card-body">
          ${ex.synergists && ex.synergists.length ? `<div class="ex-card-section"><div class="ex-card-section-title">Синергісти</div><div class="ex-card-section-text">${ex.synergists.join(', ')}</div></div>` : ''}
          <div class="ex-card-section"><div class="ex-card-section-title">Техніка</div><div class="ex-card-section-text">${ex.technique || '—'}</div></div>
          ${ex.alternatives && ex.alternatives.length ? `<div class="ex-card-section"><div class="ex-card-section-title">Альтернативи</div><div class="ex-card-section-text">${ex.alternatives.join(', ')}</div></div>` : ''}
          ${ex.videoUrl ? `<div class="ex-card-section"><div class="ex-card-section-title">Відео</div><a href="${ex.videoUrl}" target="_blank" style="color:var(--accent-2); font-size:0.85rem;">▶ Дивитись</a></div>` : ''}
          ${ex.isCustom ? `<div style="margin-top:14px;"><button class="btn btn-sm btn-danger-subtle" onclick="event.stopPropagation(); App.deleteCustomExercise('${ex.id}')">Видалити вправу</button></div>` : ''}
        </div>
      </div>
    `).join('');
  },

  openAddCustomExerciseModal() {
    // Track if we came from the exercise picker
    const pickerFilter = document.querySelector('#picker-filter .muscle-chip.active');
    const pickerVisible = !!document.getElementById('picker-list');
    if (pickerVisible) {
      const activeMuscle = pickerFilter && pickerFilter.textContent !== 'Усі' ? pickerFilter.textContent : '';
      // Determine swapIndex from the picker context
      const searchInput = document.getElementById('picker-search');
      this._pickerContext = {
        swapIndex: this._currentPickerSwapIndex ?? null,
        filterMuscle: activeMuscle,
      };
    }

    this.openModal(`
      <div class="modal-title">Нова вправа</div>
      <div class="form-col mb-16">
        <label>Назва</label>
        <input type="text" class="input" id="new-ex-name" placeholder="Напр. Жим у тренажері Hammer">
      </div>
      <div class="form-row">
        <div class="form-col">
          <label>Група м'язів</label>
          <select class="select" id="new-ex-muscle">${MUSCLE_GROUPS.map(g => `<option value="${g}">${g}</option>`).join('')}</select>
        </div>
        <div class="form-col">
          <label>Обладнання</label>
          <select class="select" id="new-ex-equipment">
            <option value="штанга">штанга</option>
            <option value="гантелі">гантелі</option>
            <option value="тренажер">тренажер</option>
            <option value="вага тіла">вага тіла</option>
          </select>
        </div>
      </div>
      <div class="form-col mb-16">
        <label>Складність</label>
        <select class="select" id="new-ex-difficulty">
          <option value="початківець">початківець</option>
          <option value="середній">середній</option>
          <option value="просунутий">просунутий</option>
        </select>
      </div>
      <div class="form-col mb-16">
        <label>Синергісти (через кому)</label>
        <input type="text" class="input" id="new-ex-synergists" placeholder="Тріцепс, Передня дельта">
      </div>
      <div class="form-col mb-16">
        <label>Техніка</label>
        <textarea class="textarea" id="new-ex-technique" placeholder="Опис техніки..."></textarea>
      </div>
      <div class="form-col mb-16">
        <label>Альтернативи (через кому)</label>
        <input type="text" class="input" id="new-ex-alternatives" placeholder="Жим гантелями, Жим у тренажері">
      </div>
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="App.closeModal()">Скасувати</button>
        <button class="btn btn-primary" onclick="App.saveCustomExercise()">Додати</button>
      </div>
    `);
  },

  saveCustomExercise() {
    const name = document.getElementById('new-ex-name').value.trim();
    if (!name) { alert('Введи назву!'); return; }
    const newEx = {
      id: uid(),
      name,
      muscleGroup: document.getElementById('new-ex-muscle').value,
      equipment: document.getElementById('new-ex-equipment').value,
      difficulty: document.getElementById('new-ex-difficulty').value,
      synergists: document.getElementById('new-ex-synergists').value.split(',').map(s => s.trim()).filter(Boolean),
      technique: document.getElementById('new-ex-technique').value.trim(),
      alternatives: document.getElementById('new-ex-alternatives').value.split(',').map(s => s.trim()).filter(Boolean),
      videoUrl: '',
      isCustom: true,
    };
    DB.addExercise(newEx);
    this.closeModal();

    // If picker was open, reopen it with the new exercise visible
    if (this._pickerContext) {
      const { swapIndex, filterMuscle } = this._pickerContext;
      this.openExercisePicker(swapIndex, filterMuscle);
      this._pickerContext = null;
    } else {
      this.renderGuideTab();
    }
  },

  deleteCustomExercise(id) {
    if (confirm('Видалити цю вправу?')) {
      DB.deleteExercise(id);
      this.renderGuideTab();
    }
  },

  // === DATA TAB ===
  bindDataTab() {
    document.getElementById('setting-timer-enabled').addEventListener('change', (e) => {
      const settings = DB.getSettings();
      settings.timerEnabled = e.target.checked;
      DB.saveSettings(settings);
    });

    document.getElementById('setting-units').addEventListener('change', (e) => {
      const settings = DB.getSettings();
      settings.units = e.target.value;
      DB.saveSettings(settings);
    });

    document.getElementById('btn-export-json').addEventListener('click', () => {
      const data = DB.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gym_backup_${todayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('btn-export-csv').addEventListener('click', () => {
      const workouts = DB.getWorkouts();
      let csv = 'Date,Split,Day,Exercise,Set,Weight,Reps,RIR,Note\n';
      workouts.forEach(w => {
        if (!w.exercises) return;
        w.exercises.forEach(ex => {
          ex.sets.forEach((s, i) => {
            csv += `"${w.date}","${w.splitName || ''}","${w.splitDay || ''}","${ex.name}",${i + 1},${s.weight || ''},${s.reps || ''},${s.rir || ''},"${(s.note || '').replace(/"/g, '""')}"\n`;
          });
        });
      });
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gym_workouts_${todayISO()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('btn-import').addEventListener('click', () => {
      document.getElementById('import-file').click();
    });

    document.getElementById('import-file').addEventListener('change', (e) => {
      this.importFile(e.target.files[0]);
    });

    document.getElementById('btn-clear-all').addEventListener('click', () => {
      if (confirm('Усі дані будуть видалені! Підтвердити?')) {
        Object.values(DB.KEYS).forEach(k => localStorage.removeItem(k));
        localStorage.removeItem('gym_current_workout');
        initDefaultExercises();
        this.loadSettings();
        alert('Усі дані видалено.');
      }
    });
  },

  importFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target.result;
        if (file.name.endsWith('.json')) {
          const data = JSON.parse(content);
          if (confirm('Імпортувати дані? Існуючі дані будуть замінені!')) {
            DB.importAll(data);
            DB.migrateSplitFormat();
            initDefaultExercises();
            document.getElementById('import-result').textContent = 'Імпортовано успішно';
            this.loadSettings();
            this.renderSplitSelect();
          }
        } else if (file.name.endsWith('.csv')) {
          const lines = content.split('\n').filter(l => l.trim());
          if (lines[0].includes('Date') || lines[0].includes('Дата')) lines.shift();
          const workouts = {};
          lines.forEach(line => {
            const matches = line.match(/"([^"]*)"|([^,]+)/g);
            if (!matches || matches.length < 9) return;
            const vals = matches.map(m => m.replace(/^"|"$/g, ''));
            const [date, splitName, splitDay, exName, setNum, weight, reps, rir, note] = vals;
            if (!date) return;
            if (!workouts[date]) {
              workouts[date] = { id: uid(), date, splitName, splitDay, exercises: [] };
            }
            let ex = workouts[date].exercises.find(e => e.name === exName);
            if (!ex) {
              ex = { id: uid(), name: exName, sets: [] };
              workouts[date].exercises.push(ex);
            }
            ex.sets.push({ weight, reps, rir, note });
          });
          if (confirm(`Імпортувати ${Object.keys(workouts).length} тренувань?`)) {
            const existing = DB.getWorkouts();
            Object.values(workouts).forEach(w => existing.push(w));
            DB.saveWorkouts(existing);
            document.getElementById('import-result').textContent = 'Імпортовано успішно';
          }
        }
      } catch (err) {
        document.getElementById('import-result').textContent = 'Помилка імпорту: ' + err.message;
      }
    };
    reader.readAsText(file);
  },
};

document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
