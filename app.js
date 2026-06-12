/**
 * SIA Shield Prep - Core Application Logic
 */

// Sound Synthesizer Node (using Web Audio API)
const SoundEffects = {
  audioCtx: null,

  init() {
    if (!this.audioCtx) {
      this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
  },

  play(type) {
    if (!app.config.soundEnabled) return;
    this.init();

    // Resume AudioContext if suspended (browser security restrictions)
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    
    const now = this.audioCtx.currentTime;

    if (type === 'correct') {
      // High-pitched positive arpeggio beep (C5 to E5)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now); // C5
      gain.gain.setValueAtTime(0.06, now);
      osc.start(now);
      
      osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
      gain.gain.setValueAtTime(0.06, now + 0.08);
      osc.stop(now + 0.22);
    } else if (type === 'incorrect') {
      // Low buzzer pitch sliding down (sawtooth)
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(130, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.linearRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.3);
      osc.stop(now + 0.3);
    } else if (type === 'victory') {
      // Celeb arpeggio C5 -> E5 -> G5 -> C6
      const freqs = [523.25, 659.25, 783.99, 1046.50];
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.08, now);
      osc.start(now);
      
      freqs.forEach((f, idx) => {
        osc.frequency.setValueAtTime(f, now + idx * 0.08);
      });
      
      gain.gain.linearRampToValueAtTime(0.001, now + 0.55);
      osc.stop(now + 0.6);
    } else if (type === 'streak') {
      // Sweet arpeggio chime
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now); // A5
      gain.gain.setValueAtTime(0.08, now);
      osc.start(now);
      osc.frequency.setValueAtTime(1320, now + 0.1); // E6
      gain.gain.linearRampToValueAtTime(0.001, now + 0.25);
      osc.stop(now + 0.25);
    }
  }
};

// Canvas Confetti Emitter
const ConfettiEffect = {
  canvas: null,
  ctx: null,
  active: false,
  particles: [],

  init() {
    this.canvas = document.getElementById('confetti-canvas');
    this.ctx = this.canvas.getContext('2d');
    
    window.addEventListener('resize', () => {
      if (this.active) {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
      }
    });
  },

  start() {
    this.init();
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.particles = [];
    this.active = true;

    const colors = ['#8b5cf6', '#a78bfa', '#10b981', '#34d399', '#f59e0b', '#3b82f6'];
    for (let i = 0; i < 120; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: Math.random() * this.canvas.height - this.canvas.height,
        r: Math.random() * 6 + 4,
        d: Math.random() * this.canvas.height,
        color: colors[Math.floor(Math.random() * colors.length)],
        tilt: Math.random() * 10 - 5,
        tiltAngleIncremental: Math.random() * 0.07 + 0.02,
        tiltAngle: 0
      });
    }

    const self = this;
    function draw() {
      if (!self.active) return;
      requestAnimationFrame(draw);
      self.ctx.clearRect(0, 0, self.canvas.width, self.canvas.height);

      let remaining = 0;
      self.particles.forEach((p, idx) => {
        p.tiltAngle += p.tiltAngleIncremental;
        p.y += (Math.cos(p.d) + 3 + p.r / 2) / 2.5;
        p.x += Math.sin(p.tiltAngle) * 1.2;
        p.tilt = Math.sin(p.tiltAngle - idx / 3) * 12;

        if (p.y <= self.canvas.height) remaining++;

        self.ctx.beginPath();
        self.ctx.lineWidth = p.r;
        self.ctx.strokeStyle = p.color;
        self.ctx.moveTo(p.x + p.tilt + p.r / 2, p.y);
        self.ctx.lineTo(p.x + p.tilt, p.y + p.tilt + p.r / 2);
        self.ctx.stroke();
      });

      if (remaining === 0) {
        self.active = false;
        self.ctx.clearRect(0, 0, self.canvas.width, self.canvas.height);
      }
    }

    draw();

    // Disable automatically after 4.5 seconds
    setTimeout(() => {
      this.active = false;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }, 4500);
  }
};

const app = {
  // Config state
  config: {
    playersMode: 'solo',   
    questionsLimit: 0,    
    soundEnabled: true,
    playerNames: {
      p1: 'Talha',
      p2: 'Friend'
    }
  },

  // Active quiz state
  state: {
    moduleNum: null,
    moduleTitle: '',
    questions: [],
    currentIndex: 0,
    timerInterval: null,
    secondsElapsed: 0,
    score: {
      solo: 0,
      p1: 0,
      p2: 0
    },
    streakCount: 0, // Track correct streak
    answers: [], // Array of { question, options, selected, correct, isCorrect, player }
    selectedOptionIdx: null,
    reviewFilter: 'all', 
    isCheckingAnswer: false
  },

  // Module configurations
  modules: {
    1: "Common Security Industry Knowledge",
    2: "Door Supervisor Specialist Role",
    3: "Conflict Management for Security",
    4: "Physical Intervention Skills"
  },

  init() {
    this.showHome();
    this.updateConfigUI();
    this.loadSoundConfig();

    // Auto-update names if user inputs change
    document.getElementById('player1-name-input').addEventListener('input', (e) => {
      this.config.playerNames.p1 = e.target.value.trim() || 'Talha';
    });
    document.getElementById('player2-name-input').addEventListener('input', (e) => {
      this.config.playerNames.p2 = e.target.value.trim() || 'Friend';
    });
  },

  // Sound Config Persistence
  loadSoundConfig() {
    const saved = localStorage.getItem('sia_sound_enabled');
    if (saved !== null) {
      this.config.soundEnabled = saved === 'true';
    }
    this.updateSoundBtnUI();
  },

  toggleSound() {
    this.config.soundEnabled = !this.config.soundEnabled;
    localStorage.setItem('sia_sound_enabled', this.config.soundEnabled);
    this.updateSoundBtnUI();
    
    // Play test beep
    if (this.config.soundEnabled) {
      SoundEffects.play('correct');
    }
  },

  updateSoundBtnUI() {
    const btnIcon = document.getElementById('sound-icon');
    const btnText = document.getElementById('sound-status-text');
    if (this.config.soundEnabled) {
      btnIcon.innerText = "🔊";
      btnText.innerText = "Sound: On";
    } else {
      btnIcon.innerText = "🔇";
      btnText.innerText = "Sound: Muted";
    }
  },

  // View transitions
  showHome() {
    this.stopTimer();
    document.getElementById('home-view').classList.remove('hidden');
    document.getElementById('quiz-view').classList.add('hidden');
    document.getElementById('results-view').classList.add('hidden');
  },

  showQuizView() {
    document.getElementById('home-view').classList.add('hidden');
    document.getElementById('quiz-view').classList.remove('hidden');
    document.getElementById('results-view').classList.add('hidden');
  },

  showResultsView() {
    document.getElementById('home-view').classList.add('hidden');
    document.getElementById('quiz-view').classList.add('hidden');
    document.getElementById('results-view').classList.remove('hidden');
  },

  setPlayersMode(mode) {
    this.config.playersMode = mode;
    this.updateConfigUI();
  },

  setLimit(val) {
    this.config.questionsLimit = val;
    this.updateConfigUI();
  },

  updateConfigUI() {
    // Solo vs Duo
    const soloBtn = document.getElementById('players-solo-btn');
    const duoBtn = document.getElementById('players-duo-btn');
    const duoNamesPanel = document.getElementById('duo-names-panel');

    if (this.config.playersMode === 'solo') {
      soloBtn.className = "py-2.5 px-3 rounded-lg text-sm font-semibold transition-all duration-200 bg-white text-slate-800 shadow-sm border border-slate-200";
      duoBtn.className = "py-2.5 px-3 rounded-lg text-sm font-medium transition-all duration-200 text-slate-500 hover:text-slate-800";
      duoNamesPanel.classList.add('hidden');
    } else {
      duoBtn.className = "py-2.5 px-3 rounded-lg text-sm font-semibold transition-all duration-200 bg-white text-slate-800 shadow-sm border border-slate-200";
      soloBtn.className = "py-2.5 px-3 rounded-lg text-sm font-medium transition-all duration-200 text-slate-500 hover:text-slate-800";
      duoNamesPanel.classList.remove('hidden');
    }

    // Limits
    [10, 20, 40, 0].forEach(lim => {
      const btn = document.getElementById(`limit-${lim === 0 ? 'all' : lim}`);
      if (this.config.questionsLimit === lim) {
        btn.className = "py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-800 shadow-sm border border-slate-200";
      } else {
        btn.className = "py-1.5 rounded-lg text-xs font-medium transition-all duration-150 text-slate-500 hover:text-slate-805";
      }
    });
  },

  // Fetch and Start Quiz
  async startQuiz(moduleNum) {
    this.state.moduleNum = moduleNum;
    this.state.moduleTitle = this.modules[moduleNum];
    
    try {
      const response = await fetch(`module${moduleNum}.json`);
      if (!response.ok) throw new Error("Could not load module data.");
      let questions = await response.json();
      
      // Shuffle questions
      this.shuffle(questions);

      // Apply limit if set
      if (this.config.questionsLimit > 0) {
        questions = questions.slice(0, this.config.questionsLimit);
      }

      this.state.questions = questions;
      this.state.currentIndex = 0;
      this.state.score = { solo: 0, p1: 0, p2: 0 };
      this.state.streakCount = 0;
      this.state.answers = [];
      this.state.secondsElapsed = 0;
      this.state.selectedOptionIdx = null;
      this.state.isCheckingAnswer = false;

      // Hide intermission
      document.getElementById('quiz-intermission-panel').classList.add('hidden');
      document.getElementById('quiz-question-card').classList.remove('hidden');
      document.getElementById('quiz-action-panel').classList.remove('hidden');

      this.showQuizView();
      this.startTimer();
      this.renderQuestion();
    } catch (error) {
      console.error(error);
      alert(`Error loading questions: ${error.message}. Please make sure you are running a local dev server or opening the page properly.`);
    }
  },

  // Shuffle Utility (Fisher-Yates)
  shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
  },

  // Timer Management
  startTimer() {
    this.stopTimer();
    const timerDisplay = document.getElementById('quiz-timer');
    timerDisplay.innerText = "00:00";
    
    this.state.timerInterval = setInterval(() => {
      this.state.secondsElapsed++;
      timerDisplay.innerText = this.formatTime(this.state.secondsElapsed);
    }, 1000);
  },

  stopTimer() {
    if (this.state.timerInterval) {
      clearInterval(this.state.timerInterval);
      this.state.timerInterval = null;
    }
  },

  formatTime(seconds) {
    const min = Math.floor(seconds / 60).toString().padStart(2, '0');
    const sec = (seconds % 60).toString().padStart(2, '0');
    return `${min}:${sec}`;
  },

  // Turn tracking for Duo Mode
  getActivePlayerName() {
    if (this.config.playersMode === 'solo') return 'Solo';
    const isP1Turn = this.state.currentIndex % 2 === 0;
    return isP1Turn ? this.config.playerNames.p1 : this.config.playerNames.p2;
  },

  getActivePlayerKey() {
    const isP1Turn = this.state.currentIndex % 2 === 0;
    return isP1Turn ? 'p1' : 'p2';
  },

  // Render question card
  renderQuestion() {
    const currentQ = this.state.questions[this.state.currentIndex];
    this.state.isCheckingAnswer = false;

    // Check if an answer was already selected previously (back-navigation)
    const prevAnswer = this.state.answers[this.state.currentIndex];
    if (prevAnswer && prevAnswer.selected !== "Skipped / Unanswered") {
      this.state.selectedOptionIdx = currentQ.options.indexOf(prevAnswer.selected);
    } else {
      this.state.selectedOptionIdx = null;
    }

    // Back Button Visibility (hide on first question so spacing remains visual)
    const prevBtn = document.getElementById('quiz-prev-btn');
    if (this.state.currentIndex === 0) {
      prevBtn.classList.add('invisible');
    } else {
      prevBtn.classList.remove('invisible');
    }

    // Badges & Headers
    document.getElementById('quiz-module-badge').innerText = `MODULE ${this.state.moduleNum}`;
    document.getElementById('quiz-title-display').innerText = this.state.moduleTitle;
    
    // Progress
    const totalQs = this.state.questions.length;
    const progressText = `Question ${this.state.currentIndex + 1} of ${totalQs}`;
    const progressPercent = Math.round(((this.state.currentIndex) / totalQs) * 100);
    document.getElementById('quiz-progress-text').innerText = progressText;
    document.getElementById('quiz-progress-percent').innerText = `${progressPercent}% Complete`;
    document.getElementById('quiz-progress-bar').style.width = `${progressPercent}%`;

    // Question
    document.getElementById('quiz-q-num').innerText = this.state.currentIndex + 1;
    document.getElementById('quiz-question-text').innerText = currentQ.question;

    // Streak badge
    const streakBadge = document.getElementById('quiz-streak-badge');
    if (this.config.playersMode === 'solo' && this.state.streakCount >= 2) {
      streakBadge.classList.remove('hidden');
      document.getElementById('quiz-streak-val').innerText = this.state.streakCount;
    } else {
      streakBadge.classList.add('hidden');
    }

    // Duo mode specific layout
    const turnIndicator = document.getElementById('quiz-turn-indicator');
    if (this.config.playersMode === 'duo') {
      turnIndicator.classList.remove('hidden');
      const activeName = this.getActivePlayerName();
      document.getElementById('quiz-turn-text').innerText = `🎯 ${activeName}'s Turn`;
      
      // Update turn colors dynamically (P1 = Indigo, P2 = Emerald)
      const isP1 = this.state.currentIndex % 2 === 0;
      if (isP1) {
        turnIndicator.className = "flex items-center space-x-2 px-3 py-1 rounded-lg bg-indigo-50 border border-indigo-155 shadow-sm";
        document.getElementById('quiz-turn-text').className = "text-xs font-bold text-indigo-700";
      } else {
        turnIndicator.className = "flex items-center space-x-2 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-155 shadow-sm";
        document.getElementById('quiz-turn-text').className = "text-xs font-bold text-emerald-700";
      }

      // Compute visual score tally in real time from logged correct items
      let p1LiveScore = 0;
      let p2LiveScore = 0;
      this.state.answers.forEach((ans, i) => {
        if (ans && ans.isCorrect) {
          if (i % 2 === 0) p1LiveScore++;
          else p2LiveScore++;
        }
      });
      document.getElementById('quiz-score-val').innerText = `${this.config.playerNames.p1}: ${p1LiveScore} | ${this.config.playerNames.p2}: ${p2LiveScore}`;
    } else {
      turnIndicator.classList.add('hidden');
      let soloLiveScore = 0;
      this.state.answers.forEach(ans => {
        if (ans && ans.isCorrect) soloLiveScore++;
      });
      document.getElementById('quiz-score-val').innerText = `Score: ${soloLiveScore} / ${this.state.currentIndex}`;
    }

    // Render Options
    const optionsContainer = document.getElementById('quiz-options-container');
    optionsContainer.innerHTML = '';
    
    currentQ.options.forEach((option, idx) => {
      const letter = String.fromCharCode(65 + idx); // A, B, C, D
      const btn = document.createElement('button');
      btn.id = `option-${idx}`;
      
      const isSelected = this.state.selectedOptionIdx === idx;
      
      if (isSelected) {
        btn.className = "relative flex items-center text-left p-4 rounded-xl border-2 border-brand-500 bg-brand-50/50 text-slate-855 shadow-glow-violet transition-all duration-200 w-full";
      } else {
        btn.className = "group relative flex items-center text-left p-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50/50 hover:border-brand-500 transition-all duration-200 w-full shadow-sm text-slate-700";
      }
      
      btn.onclick = () => this.selectOption(idx);

      const badgeClass = isSelected 
        ? "bg-brand-100 border border-brand-300 text-brand-700 font-bold"
        : "bg-slate-50 group-hover:bg-brand-55 group-hover:text-brand-650 border border-slate-200 text-slate-500 font-bold";

      btn.innerHTML = `
        <span id="badge-${idx}" class="w-8 h-8 rounded-lg flex items-center justify-center text-sm mr-4 transition-colors ${badgeClass}">${letter}</span>
        <span class="text-slate-800 text-sm md:text-base font-semibold leading-snug">${option}</span>
      `;
      optionsContainer.appendChild(btn);
    });

    // Reset Next & Skip button states
    const nextBtn = document.getElementById('quiz-next-btn');
    if (this.state.selectedOptionIdx !== null) {
      nextBtn.disabled = false;
      nextBtn.className = "flex-grow sm:flex-grow-0 justify-center py-2.5 px-5 sm:px-6 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-500 text-white cursor-pointer transition-all duration-200 shadow-md shadow-brand-100 flex items-center space-x-2";
    } else {
      nextBtn.disabled = true;
      nextBtn.className = "flex-grow sm:flex-grow-0 justify-center py-2.5 px-5 sm:px-6 rounded-xl text-sm font-semibold bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-250/50 transition-all duration-200 shadow-sm flex items-center space-x-2";
    }
    
    document.getElementById('quiz-skip-btn').classList.remove('hidden');
  },

  // Select Option Handler (Conduct quiz silently)
  selectOption(idx) {
    if (this.state.isCheckingAnswer) return; 

    const currentQ = this.state.questions[this.state.currentIndex];
    this.state.selectedOptionIdx = idx;
    
    // Enable Next button
    const nextBtn = document.getElementById('quiz-next-btn');
    nextBtn.disabled = false;
    nextBtn.className = "flex-grow sm:flex-grow-0 justify-center py-2.5 px-5 sm:px-6 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-500 text-white cursor-pointer transition-all duration-200 shadow-md shadow-brand-100 flex items-center space-x-2";

    // Highlight only the selected option in indigo outline (silently - no correct/incorrect feedback during the test)
    currentQ.options.forEach((_, optIdx) => {
      const optBtn = document.getElementById(`option-${optIdx}`);
      const optBadge = document.getElementById(`badge-${optIdx}`);
      
      if (optIdx === idx) {
        optBtn.className = "relative flex items-center text-left p-4 rounded-xl border-2 border-brand-500 bg-brand-50/50 text-slate-855 shadow-glow-violet transition-all duration-200 w-full";
        optBadge.className = "w-8 h-8 rounded-lg bg-brand-100 border border-brand-300 flex items-center justify-center text-sm font-bold text-brand-700 mr-4";
      } else {
        optBtn.className = "group relative flex items-center text-left p-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50/50 hover:border-brand-500 transition-all duration-200 w-full shadow-sm text-slate-700";
        optBadge.className = "w-8 h-8 rounded-lg bg-slate-50 group-hover:bg-brand-50 group-hover:text-brand-600 border border-slate-200 flex items-center justify-center text-sm font-bold text-slate-500 mr-4 transition-colors";
      }
    });
  },

  // Back Button Handler
  prevQuestion() {
    if (this.state.currentIndex > 0) {
      this.state.currentIndex--;
      // Go back immediately bypassing any handover screens
      this.renderQuestion();
    }
  },

  // Skip Question Handler
  skipQuestion() {
    const currentQ = this.state.questions[this.state.currentIndex];
    this.state.streakCount = 0; // reset streak on skip

    // Log unanswered in statistics
    this.state.answers[this.state.currentIndex] = {
      question: currentQ.question,
      options: currentQ.options,
      selected: "Skipped / Unanswered",
      correct: currentQ.correctAnswer,
      isCorrect: false,
      player: this.getActivePlayerName()
    };

    SoundEffects.play('incorrect');
    this.advanceNext();
  },

  // Next Question Button Handler
  nextQuestion() {
    const currentQ = this.state.questions[this.state.currentIndex];
    const selectedText = currentQ.options[this.state.selectedOptionIdx];
    const isCorrect = selectedText === currentQ.correctAnswer;

    // Play instant sound feed-back to maintain the fun factor
    if (isCorrect) {
      this.state.streakCount++;
      if (this.state.streakCount >= 3) {
        SoundEffects.play('streak');
      } else {
        SoundEffects.play('correct');
      }
    } else {
      this.state.streakCount = 0;
      SoundEffects.play('incorrect');
    }

    // Log answer (cache by index so back navigation edits overwrite instead of duplicate)
    this.state.answers[this.state.currentIndex] = {
      question: currentQ.question,
      options: currentQ.options,
      selected: selectedText,
      correct: currentQ.correctAnswer,
      isCorrect: isCorrect,
      player: this.getActivePlayerName()
    };

    this.advanceNext();
  },

  advanceNext() {
    const totalQs = this.state.questions.length;
    if (this.state.currentIndex + 1 >= totalQs) {
      this.showResults();
    } else {
      // If Duo Mode and they haven't answered this next question yet, trigger handover screen!
      const nextAnswered = this.state.answers[this.state.currentIndex + 1] !== undefined;
      
      if (this.config.playersMode === 'duo' && !nextAnswered) {
        const nextPlayerName = (this.state.currentIndex + 1) % 2 === 0 
          ? this.config.playerNames.p1 
          : this.config.playerNames.p2;

        document.getElementById('intermission-next-player').innerText = nextPlayerName;
        
        // Hide Question details, show Intermission
        document.getElementById('quiz-question-card').classList.add('hidden');
        document.getElementById('quiz-action-panel').classList.add('hidden');
        document.getElementById('quiz-intermission-panel').classList.remove('hidden');
      } else {
        // Solo Mode (or Duo navigating back and forth through already answered questions): advance directly
        this.state.currentIndex++;
        this.renderQuestion();
      }
    }
  },

  // Resume from Pass & Play Handover Screen
  resumeQuizFromIntermission() {
    document.getElementById('quiz-intermission-panel').classList.add('hidden');
    document.getElementById('quiz-question-card').classList.remove('hidden');
    document.getElementById('quiz-action-panel').classList.remove('hidden');

    this.state.currentIndex++;
    this.renderQuestion();
  },

  // Exit Modal Actions
  confirmQuit() {
    document.getElementById('confirm-modal').classList.remove('hidden');
  },

  closeQuitModal() {
    document.getElementById('confirm-modal').classList.add('hidden');
  },

  executeQuit() {
    this.closeQuitModal();
    this.showHome();
  },

  // Results rendering
  showResults() {
    this.stopTimer();
    this.showResultsView();
    SoundEffects.play('victory');
    ConfettiEffect.start(); 
    
    const totalQs = this.state.questions.length;
    const isSolo = this.config.playersMode === 'solo';
    
    // Recalculate all scores at the very end to prevent going back-and-forth scoring bugs
    this.state.score = { solo: 0, p1: 0, p2: 0 };
    this.state.answers.forEach((ans, i) => {
      if (ans && ans.isCorrect) {
        if (isSolo) {
          this.state.score.solo++;
        } else {
          const key = i % 2 === 0 ? 'p1' : 'p2';
          this.state.score[key]++;
        }
      }
    });

    let correctCount = 0;
    let percentage = 0;
    
    if (isSolo) {
      correctCount = this.state.score.solo;
      percentage = Math.round((correctCount / totalQs) * 100) || 0;
      
      // Show Solo Panels, hide Duo Panels
      document.getElementById('results-stats-panel').classList.remove('hidden');
      document.getElementById('results-duo-panel').classList.add('hidden');

      // Update values
      document.getElementById('results-score-text').innerText = `${correctCount} / ${totalQs}`;
      document.getElementById('results-time-text').innerText = this.formatTime(this.state.secondsElapsed);
      
      // Accuracy rank text
      const rankText = document.getElementById('results-rank-text');
      if (percentage >= 85) {
        rankText.innerText = "🏆 Expert Guard";
        rankText.className = "text-emerald-650 font-extrabold font-outfit text-base";
      } else if (percentage >= 70) {
        rankText.innerText = "⭐ SIA Ready";
        rankText.className = "text-indigo-650 font-bold font-outfit text-base";
      } else {
        rankText.innerText = "⚠️ Needs Study";
        rankText.className = "text-rose-650 font-bold font-outfit text-base";
      }
    } else {
      // Duo Mode
      const p1Correct = this.state.score.p1;
      const p2Correct = this.state.score.p2;
      
      const p1QuestionsCount = Math.ceil(totalQs / 2);
      const p2QuestionsCount = Math.floor(totalQs / 2);

      const p1Percent = Math.round((p1Correct / p1QuestionsCount) * 100) || 0;
      const p2Percent = Math.round((p2Correct / p2QuestionsCount) * 100) || 0;

      percentage = Math.round(((p1Correct + p2Correct) / totalQs) * 100) || 0;

      // Hide Solo Panels, show Duo Panels
      document.getElementById('results-stats-panel').classList.add('hidden');
      document.getElementById('results-duo-panel').classList.remove('hidden');

      // Set Player Details
      document.getElementById('results-duo-p1-name').innerText = this.config.playerNames.p1;
      document.getElementById('results-duo-p1-score').innerText = `${p1Correct} / ${p1QuestionsCount}`;
      document.getElementById('results-duo-p1-percent').innerText = `${p1Percent}% Accuracy`;

      document.getElementById('results-duo-p2-name').innerText = this.config.playerNames.p2;
      document.getElementById('results-duo-p2-score').innerText = `${p2Correct} / ${p2QuestionsCount}`;
      document.getElementById('results-duo-p2-percent').innerText = `${p2Percent}% Accuracy`;

      // Set Winner Banner
      const winnerBanner = document.getElementById('results-duo-winner-banner');
      if (p1Correct > p2Correct) {
        winnerBanner.innerText = `🏆 ${this.config.playerNames.p1} Wins the Duel!`;
        winnerBanner.className = "px-4 py-1.5 bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold rounded-full inline-block shadow-sm";
      } else if (p2Correct > p1Correct) {
        winnerBanner.innerText = `🏆 ${this.config.playerNames.p2} Wins the Duel!`;
        winnerBanner.className = "px-4 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold rounded-full inline-block shadow-sm";
      } else {
        winnerBanner.innerText = `🤝 It's a Tie! Both are ready!`;
        winnerBanner.className = "px-4 py-1.5 bg-slate-50 border border-slate-200 text-slate-600 text-xs font-bold rounded-full inline-block shadow-sm";
      }
    }

    // Set percentage visuals
    document.getElementById('results-percent-val').innerText = `${percentage}%`;
    
    // Set circle dash offset (~389.5 circumference)
    const circleOffset = 389.5 - (389.5 * percentage / 100);
    document.getElementById('results-circle-bar').style.strokeDashoffset = circleOffset;

    // Build detailed review list
    this.state.reviewFilter = 'all';
    this.renderReviewList();
  },

  // Filters for review
  setReviewFilter(filter) {
    this.state.reviewFilter = filter;
    
    // Update button states
    ['all', 'incorrect', 'correct'].forEach(f => {
      const btn = document.getElementById(`filter-${f}-btn`);
      if (f === filter) {
        btn.className = "px-3 py-1.5 rounded-md font-semibold bg-white text-slate-800 shadow-sm";
      } else {
        btn.className = "px-3 py-1.5 rounded-md font-semibold text-slate-500 hover:text-slate-805";
      }
    });

    this.renderReviewList();
  },

  renderReviewList() {
    const container = document.getElementById('results-review-container');
    container.innerHTML = '';

    let displayedCount = 0;

    this.state.answers.forEach((ans, idx) => {
      // Filter logic
      if (this.state.reviewFilter === 'incorrect' && ans.isCorrect) return;
      if (this.state.reviewFilter === 'correct' && !ans.isCorrect) return;

      displayedCount++;
      const card = document.createElement('div');
      
      const isSolo = this.config.playersMode === 'solo';
      const playerText = isSolo ? '' : `<span class="px-2 py-0.5 rounded text-[10px] uppercase font-bold ${
        ans.player === this.config.playerNames.p1 ? 'bg-indigo-50 text-indigo-650 border border-indigo-200' : 'bg-emerald-50 text-emerald-650 border border-emerald-200'
      }">${ans.player}</span>`;

      const statusBadge = ans.isCorrect 
        ? `<span class="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-md font-bold text-xs shadow-sm">Correct</span>`
        : `<span class="bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-0.5 rounded-md font-bold text-xs shadow-sm">Incorrect</span>`;

      // Light theme classes for correctness
      card.className = `bg-white p-5 rounded-xl border ${
        ans.isCorrect ? 'border-emerald-150 hover:border-emerald-300' : 'border-rose-150 hover:border-rose-300'
      } transition-all duration-150 space-y-3 shadow-sm`;

      // Build options list inside review
      let optionsHTML = '';
      ans.options.forEach(opt => {
        let optStyle = "text-slate-500 text-xs";
        let mark = "";
        
        if (opt === ans.correct) {
          optStyle = "text-emerald-700 font-semibold text-xs flex items-center space-x-1 bg-emerald-50 border border-emerald-200";
          mark = '<span class="text-emerald-650 mr-1.5 font-extrabold">✓</span>';
        } else if (opt === ans.selected) {
          optStyle = "text-rose-700 font-semibold text-xs flex items-center space-x-1 bg-rose-50 border border-rose-200";
          mark = '<span class="text-rose-650 mr-1.5 font-extrabold">✗</span>';
        } else {
          optStyle += " bg-slate-50/50 border border-slate-100";
        }

        optionsHTML += `
          <div class="p-2.5 rounded-lg ${optStyle}">
            <span>${mark} ${opt}</span>
          </div>
        `;
      });

      // HTML template for detailed review card
      card.innerHTML = `
        <div class="flex flex-wrap justify-between items-center gap-2 border-b border-slate-100 pb-2">
          <div class="flex items-center space-x-2">
            <span class="text-slate-400 font-bold text-xs uppercase font-outfit">Question ${idx + 1}</span>
            ${playerText}
          </div>
          ${statusBadge}
        </div>
        <h4 class="text-slate-800 font-bold text-sm leading-relaxed">${ans.question}</h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
          ${optionsHTML}
        </div>
        
        <!-- Detailed Comparison Box to clearly learn which part is wrong and correct -->
        <div class="mt-4 border-t border-slate-100 pt-3">
          ${ans.isCorrect 
            ? `<div class="p-3 bg-emerald-50 border border-emerald-250 text-emerald-800 rounded-lg text-xs flex items-center space-x-2">
                 <span class="text-sm">✅</span>
                 <div>
                   <p class="font-bold">Correct Option Chosen</p>
                   <p class="mt-0.5">You correctly selected: <strong class="text-emerald-950">${ans.selected}</strong></p>
                 </div>
               </div>`
            : `<div class="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs flex items-start space-x-2">
                 <span class="text-sm">❌</span>
                 <div>
                   <p class="font-bold">Incorrect Option Chosen</p>
                   <p class="mt-0.5">You selected: <span class="line-through font-medium text-rose-950">${ans.selected}</span></p>
                   <p class="mt-1 font-semibold text-emerald-800">Correct Option: <strong class="text-emerald-950">${ans.correct}</strong></p>
                 </div>
               </div>`
          }
        </div>
      `;
      
      container.appendChild(card);
    });

    if (displayedCount === 0) {
      container.innerHTML = `
        <div class="text-center py-8 bg-slate-50 rounded-xl border border-slate-200 shadow-sm">
          <p class="text-slate-500 text-sm">No questions match the selected filter.</p>
        </div>
      `;
    }
  },

  restartQuiz() {
    this.startQuiz(this.state.moduleNum);
  }
};

// Start application on load
window.addEventListener('DOMContentLoaded', () => {
  app.init();
});
