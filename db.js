// === DATA LAYER ===
// Centralized data management with localStorage persistence

const DB = {
  // Keys
  KEYS: {
    WORKOUTS: 'gym_workouts',
    EXERCISES: 'gym_exercises',
    BODY_WEIGHT: 'gym_body_weight',
    SPLIT: 'gym_split',
    SETTINGS: 'gym_settings',
  },

  // --- Generic helpers ---
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      console.error('DB.get error:', key, e);
      return fallback;
    }
  },

  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error('DB.set error:', key, e);
      return false;
    }
  },

  // --- Workouts ---
  getWorkouts() {
    return this.get(this.KEYS.WORKOUTS, []);
  },

  saveWorkouts(workouts) {
    return this.set(this.KEYS.WORKOUTS, workouts);
  },

  addWorkout(workout) {
    const workouts = this.getWorkouts();
    workouts.push(workout);
    this.saveWorkouts(workouts);
    return workout;
  },

  updateWorkout(id, updates) {
    const workouts = this.getWorkouts();
    const idx = workouts.findIndex(w => w.id === id);
    if (idx !== -1) {
      workouts[idx] = { ...workouts[idx], ...updates };
      this.saveWorkouts(workouts);
      return workouts[idx];
    }
    return null;
  },

  deleteWorkout(id) {
    const workouts = this.getWorkouts().filter(w => w.id !== id);
    this.saveWorkouts(workouts);
  },

  getWorkoutById(id) {
    return this.getWorkouts().find(w => w.id === id);
  },

  // --- Exercises ---
  getExercises() {
    return this.get(this.KEYS.EXERCISES, []);
  },

  saveExercises(exercises) {
    return this.set(this.KEYS.EXERCISES, exercises);
  },

  addExercise(exercise) {
    const exercises = this.getExercises();
    exercises.push(exercise);
    this.saveExercises(exercises);
    return exercise;
  },

  updateExercise(id, updates) {
    const exercises = this.getExercises();
    const idx = exercises.findIndex(e => e.id === id);
    if (idx !== -1) {
      exercises[idx] = { ...exercises[idx], ...updates };
      this.saveExercises(exercises);
      return exercises[idx];
    }
    return null;
  },

  deleteExercise(id) {
    const exercises = this.getExercises().filter(e => e.id !== id);
    this.saveExercises(exercises);
  },

  // --- Body weight ---
  getBodyWeights() {
    return this.get(this.KEYS.BODY_WEIGHT, []);
  },

  saveBodyWeights(weights) {
    return this.set(this.KEYS.BODY_WEIGHT, weights);
  },

  addBodyWeight(entry) {
    const weights = this.getBodyWeights();
    // Replace if same date exists
    const idx = weights.findIndex(w => w.date === entry.date);
    if (idx !== -1) {
      weights[idx] = entry;
    } else {
      weights.push(entry);
    }
    weights.sort((a, b) => a.date.localeCompare(b.date));
    this.saveBodyWeights(weights);
    return entry;
  },

  // --- Split config (new: array of splits) ---
  getSplits() {
    return this.get(this.KEYS.SPLIT, [
      {
        id: 'default_split',
        name: 'Мій спліт',
        days: [
          { name: 'Пн', exerciseIds: [] },
          { name: 'Ср', exerciseIds: [] },
          { name: 'Пт', exerciseIds: [] },
        ],
      },
    ]);
  },

  saveSplits(splits) {
    return this.set(this.KEYS.SPLIT, splits);
  },

  getSplitById(id) {
    return this.getSplits().find(s => s.id === id);
  },

  // Migrate old split format (object) to new array format
  migrateSplitFormat() {
    const raw = localStorage.getItem(this.KEYS.SPLIT);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return; // already new format
      if (parsed && typeof parsed === 'object') {
        const days = Object.keys(parsed).map(day => ({
          name: day,
          exerciseIds: parsed[day] || [],
        }));
        this.saveSplits([{
          id: 'default_split',
          name: 'Мій спліт',
          days,
        }]);
      }
    } catch (e) {
      console.error('Split migration error:', e);
    }
  },

  // --- Settings ---
  getSettings() {
    return this.get(this.KEYS.SETTINGS, {
      timerEnabled: true,
      defaultRestTime: 90,
      units: 'kg',
    });
  },

  saveSettings(settings) {
    return this.set(this.KEYS.SETTINGS, settings);
  },

  // --- Last performance for an exercise ---
  getLastPerformance(exerciseName, exerciseId = null) {
    const workouts = this.getWorkouts();
    // Find the most recent workout that contains this exercise
    for (let i = workouts.length - 1; i >= 0; i--) {
      const w = workouts[i];
      if (!w.exercises) continue;
      const ex = w.exercises.find(e =>
        e.name === exerciseName ||
        (exerciseId && e.exerciseId === exerciseId)
      );
      if (ex && ex.sets && ex.sets.length > 0) {
        const setsStr = ex.sets.map(s => `${s.weight}×${s.reps}`).join('/');
        return {
          date: w.date,
          sets: ex.sets,
          setsStr: setsStr,
        };
      }
    }
    return null;
  },

  // --- Export / Import ---
  exportAll() {
    return {
      workouts: this.getWorkouts(),
      exercises: this.getExercises(),
      bodyWeight: this.getBodyWeights(),
      splits: this.getSplits(),
      settings: this.getSettings(),
      exportDate: new Date().toISOString(),
    };
  },

  importAll(data) {
    if (data.workouts) this.saveWorkouts(data.workouts);
    if (data.exercises) this.saveExercises(data.exercises);
    if (data.bodyWeight) this.saveBodyWeights(data.bodyWeight);
    if (data.splits) this.saveSplits(data.splits);
    else if (data.split) this.saveSplits(data.split);
    if (data.settings) this.saveSettings(data.settings);
    return true;
  },
};

// === Utility functions ===
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('uk-UA', { day: '2-digit', month: 'short', year: 'numeric' });
}

function todayISO() {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
}

function calc1RM(weight, reps) {
  if (!weight || !reps) return 0;
  // Epley formula
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

function formatDuration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
