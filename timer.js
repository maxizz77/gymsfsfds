// === REST TIMER MODULE ===
// Rest timer with sound + vibration, can be toggled on/off

const TimerModule = {
  remaining: 0,
  total: 0,
  intervalId: null,
  isActive: false,
  isPaused: false,
  onCompleteCallback: null,
  onTickCallback: null,

  start(seconds, onTick, onComplete) {
    // Check if timer is enabled in settings
    const settings = DB.getSettings();
    if (!settings.timerEnabled) return;

    this.stop();
    this.remaining = seconds;
    this.total = seconds;
    this.isActive = true;
    this.isPaused = false;
    this.onTickCallback = onTick;
    this.onCompleteCallback = onComplete;

    if (onTick) onTick(this.remaining, this.total);

    this.intervalId = setInterval(() => {
      if (this.isPaused) return;
      this.remaining--;
      if (onTick) onTick(this.remaining, this.total);
      if (this.remaining <= 0) {
        this.complete();
      }
    }, 1000);
  },

  pause() {
    if (this.isActive) this.isPaused = true;
  },

  resume() {
    if (this.isActive) this.isPaused = false;
  },

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isActive = false;
    this.isPaused = false;
    this.remaining = 0;
  },

  adjust(deltaSeconds) {
    if (!this.isActive) return;
    this.remaining += deltaSeconds;
    this.total += deltaSeconds;
    if (this.remaining <= 0) {
      this.remaining = 0;
      this.complete();
      return;
    }
    if (this.onTickCallback) this.onTickCallback(this.remaining, this.total);
  },

  complete() {
    this.stop();
    this.playSound();
    this.vibrate();
    if (this.onCompleteCallback) this.onCompleteCallback();
  },

  playSound() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      // Three short beeps
      [0, 0.2, 0.4].forEach(delay => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = 880;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.3, ctx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + delay + 0.15);
        osc.start(ctx.currentTime + delay);
        osc.stop(ctx.currentTime + delay + 0.15);
      });
    } catch (e) {
      console.error('Sound playback error:', e);
    }
  },

  vibrate() {
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate([200, 100, 200, 100, 200]);
      } catch (e) {
        // Ignore vibration errors
      }
    }
  },

  format(s) {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  },
};
