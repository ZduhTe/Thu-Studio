(function () {
  "use strict";

  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const VOICE_TYPES = {
    bass: { label: "Nam trầm", low: 38, high: 64 },
    baritone: { label: "Nam trung", low: 43, high: 67 },
    tenor: { label: "Nam cao", low: 48, high: 72 },
    alto: { label: "Nữ trầm", low: 53, high: 77 },
    mezzo: { label: "Nữ trung", low: 57, high: 81 },
    soprano: { label: "Nữ cao", low: 60, high: 84 }
  };
  const MusicTheory = {
    midiToNote: function (midi) {
      const note = Math.round(midi);
      return NOTE_NAMES[((note % 12) + 12) % 12] + (Math.floor(note / 12) - 1);
    },
    frequencyToMidi: function (frequency) {
      return 69 + 12 * Math.log2(frequency / 440);
    },
    frequencyToNote: function (frequency) {
      const exactMidi = MusicTheory.frequencyToMidi(frequency);
      const midi = Math.round(exactMidi);
      return {
        midi: midi,
        note: MusicTheory.midiToNote(midi),
        cents: Math.round((exactMidi - midi) * 100)
      };
    },
    midiToFrequency: function (midi) {
      return 440 * Math.pow(2, (midi - 69) / 12);
    }
  };

  const PATTERN_CHORD_TYPES = [
    { name: "major", label: "trưởng", vietnameseName: "trưởng", intervals: [0, 4, 7] },
    { name: "minor", label: "thứ", vietnameseName: "thứ", intervals: [0, 3, 7] },
    { name: "diminished", label: "giảm", vietnameseName: "giảm", intervals: [0, 3, 6] },
    { name: "augmented", label: "tăng", vietnameseName: "tăng", intervals: [0, 4, 8] },
    { name: "suspended second", label: "sus2", vietnameseName: "treo 2", intervals: [0, 2, 7] },
    { name: "suspended fourth", label: "sus4", vietnameseName: "treo 4", intervals: [0, 5, 7] },
    { name: "power fifth", label: "5", vietnameseName: "quãng 5", intervals: [0, 7] },
    { name: "add4/add9 cluster", label: "thêm 4", vietnameseName: "thêm quãng 4 và 9", intervals: [0, 2, 4, 5] },
    { name: "add9 (no fifth)", label: "thêm 9", vietnameseName: "thêm quãng 9", intervals: [0, 2, 4] },
    { name: "major third dyad", label: "3 trưởng", vietnameseName: "quãng 3 trưởng", intervals: [0, 4] },
    { name: "minor third dyad", label: "3 thứ", vietnameseName: "quãng 3 thứ", intervals: [0, 3] },
    { name: "sus2 dyad (no fifth)", label: "sus2", vietnameseName: "quãng treo 2", intervals: [0, 2] },
    { name: "sus4 dyad (no fifth)", label: "sus4", vietnameseName: "quãng treo 4", intervals: [0, 5] },
    { name: "chromatic cluster", label: "cụm nửa cung", vietnameseName: "cụm nốt nửa cung", intervals: [0, 1, 2, 3] },
    { name: "single note", label: "nốt đơn", vietnameseName: "nốt đơn", intervals: [0] }
  ];

  function inferPatternChord(patternNotes, rootMidi) {
    rootMidi = Number.isFinite(rootMidi) ? rootMidi : patternNotes[0];
    const rootPitchClass = ((rootMidi % 12) + 12) % 12;
    const patternIntervals = Array.from(new Set(patternNotes.map(function (midi) {
      return (((midi % 12) + 12) % 12 - rootPitchClass + 12) % 12;
    }))).sort(function (a, b) { return a - b; });
    let bestType = PATTERN_CHORD_TYPES[PATTERN_CHORD_TYPES.length - 1];
    let bestScore = -Infinity;
    PATTERN_CHORD_TYPES.forEach(function (type) {
      const present = type.intervals.filter(function (interval) { return patternIntervals.includes(interval); });
      const missing = type.intervals.length - present.length;
      const extra = patternIntervals.filter(function (interval) { return !type.intervals.includes(interval); }).length;
      const completeTriadBonus = missing === 0 && ["major", "minor", "diminished", "augmented"].includes(type.name) ? 20 : 0;
      const score = present.length * 10 + (missing === 0 ? 6 : 0) - missing * 6 - extra + completeTriadBonus;
      if (score > bestScore) {
        bestScore = score;
        bestType = type;
      }
    });
    const noteName = MusicTheory.midiToNote(rootMidi).replace(/\d+$/, "");
    const midis = bestType.intervals
      .filter(function (interval) { return patternIntervals.includes(interval); })
      .map(function (interval) {
        const matchingNotes = patternNotes.filter(function (midi) {
          return (((midi % 12) + 12) % 12 - rootPitchClass + 12) % 12 === interval;
        });
        matchingNotes.sort(function (a, b) {
          return Math.abs(a - rootMidi) - Math.abs(b - rootMidi);
        });
        return matchingNotes[0];
      });
    return {
      label: noteName + " " + bestType.label,
      fullName: noteName + " " + bestType.vietnameseName,
      midis: midis
    };
  }

  function detectYinPitch(samples, sampleRate) {
    const downsampleFactor = 4;
    const effectiveRate = sampleRate / downsampleFactor;
    const length = Math.floor(samples.length / downsampleFactor);
    const minFrequency = 65;
    const maxFrequency = 1000;
    const minLag = Math.max(2, Math.floor(effectiveRate / maxFrequency));
    const maxLag = Math.min(length / 2, Math.ceil(effectiveRate / minFrequency));
    const signal = new Float32Array(length);
    let mean = 0;
    for (let i = 0; i < length; i += 1) {
      signal[i] = samples[i * downsampleFactor];
      mean += signal[i];
    }
    mean /= length;
    let rms = 0;
    for (let i = 0; i < length; i += 1) {
      signal[i] -= mean;
      rms += signal[i] * signal[i];
    }
    rms = Math.sqrt(rms / length);
    if (rms < 0.008 || maxLag <= minLag) return null;

    const differences = new Float32Array(maxLag + 2);
    const normalizedDifferences = new Float32Array(maxLag + 2);
    for (let lag = 1; lag <= maxLag + 1; lag += 1) {
      let difference = 0;
      for (let offset = 0; offset < length - lag; offset += 1) {
        const delta = signal[offset] - signal[offset + lag];
        difference += delta * delta;
      }
      differences[lag] = difference;
    }
    let cumulativeDifference = 0;
    for (let lag = 1; lag <= maxLag + 1; lag += 1) {
      cumulativeDifference += differences[lag];
      if (lag >= minLag) {
        normalizedDifferences[lag] = cumulativeDifference > 0 ? differences[lag] * lag / cumulativeDifference : 1;
      }
    }

    const threshold = 0.15;
    let selectedLag = -1;
    for (let lag = minLag; lag <= maxLag; lag += 1) {
      if (normalizedDifferences[lag] < threshold) {
        while (lag + 1 <= maxLag && normalizedDifferences[lag + 1] < normalizedDifferences[lag]) lag += 1;
        selectedLag = lag;
        break;
      }
    }
    if (selectedLag < 0) {
      let bestDifference = 1;
      for (let lag = minLag; lag <= maxLag; lag += 1) {
        if (normalizedDifferences[lag] < bestDifference) {
          bestDifference = normalizedDifferences[lag];
          selectedLag = lag;
        }
      }
      if (selectedLag < 0 || bestDifference > 0.32) return null;
    }

    const previous = differences[selectedLag - 1] || differences[selectedLag];
    const current = differences[selectedLag];
    const next = differences[selectedLag + 1] || current;
    const denominator = 2 * (2 * current - next - previous);
    const shift = denominator ? (next - previous) / denominator : 0;
    const refinedLag = selectedLag + Math.max(-0.5, Math.min(0.5, shift));
    const confidence = Math.max(0, Math.min(1, 1 - normalizedDifferences[selectedLag]));
    const frequency = effectiveRate / refinedLag;
    if (!Number.isFinite(frequency) || frequency < minFrequency || frequency > maxFrequency) return null;
    return { frequency: frequency, confidence: confidence, rms: rms };
  }

  class PitchDetectionEngine {
    constructor(canvas, onPitch) {
      this.canvas = canvas;
      this.onPitch = onPitch;
      this.context = null;
      this.stream = null;
      this.source = null;
      this.analyser = null;
      this.frameId = 0;
      this.samples = null;
      this.active = false;
      this.history = [];
    }

    async start() {
      if (this.active) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Micro không khả dụng trong cửa sổ này. Hãy dùng phiên bản ứng dụng hoặc trình duyệt có hỗ trợ quyền truy cập micro.");
      }
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) throw new Error("Thiết bị này không hỗ trợ Web Audio API.");
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
      try {
        this.context = new AudioContextConstructor();
        await this.context.resume();
        this.source = this.context.createMediaStreamSource(this.stream);
        this.analyser = this.context.createAnalyser();
        this.analyser.fftSize = 4096;
        this.analyser.smoothingTimeConstant = 0;
        this.source.connect(this.analyser);
        this.samples = new Float32Array(this.analyser.fftSize);
        this.active = true;
        this.history = [];
        this.tick();
      } catch (error) {
        await this.stop();
        throw error;
      }
    }

    tick() {
      if (!this.active || !this.analyser) return;
      this.analyser.getFloatTimeDomainData(this.samples);
      this.drawWaveform();
      const pitch = detectYinPitch(this.samples, this.context.sampleRate);
      if (pitch) {
        const note = MusicTheory.frequencyToNote(pitch.frequency);
        this.history.push(note.midi);
        if (this.history.length > 10) this.history.shift();
        const recent = this.history.slice(-6);
        const stableCount = recent.filter(function (midi) {
          return Math.abs(midi - note.midi) <= 0.35;
        }).length;
        pitch.stability = Math.round((stableCount / Math.max(1, recent.length)) * 100);
        pitch.midi = note.midi;
        pitch.note = note.note;
        pitch.cents = note.cents;
        this.onPitch(pitch);
      } else {
        this.history = [];
        this.onPitch(null);
      }
      this.frameId = window.requestAnimationFrame(() => this.tick());
    }

    drawWaveform() {
      const canvas = this.canvas;
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const ratio = window.devicePixelRatio || 1;
      const width = Math.round(bounds.width * ratio);
      const height = Math.round(bounds.height * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, width, height);
      context.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--green").trim() || "#245c46";
      context.lineWidth = Math.max(1, ratio);
      context.beginPath();
      const step = Math.max(1, Math.floor(this.samples.length / width));
      for (let x = 0; x < width; x += 1) {
        const sample = this.samples[Math.min(this.samples.length - 1, x * step)];
        const y = (0.5 - sample * 0.42) * height;
        if (x === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }

    async stop() {
      this.active = false;
      if (this.frameId) window.cancelAnimationFrame(this.frameId);
      this.frameId = 0;
      if (this.source) this.source.disconnect();
      if (this.stream) this.stream.getTracks().forEach(function (track) { track.stop(); });
      this.source = null;
      this.analyser = null;
      this.samples = null;
      this.stream = null;
      this.history = [];
      if (this.context && this.context.state !== "closed") await this.context.close();
      this.context = null;
      this.onPitch(null);
    }
  }

  const EXERCISE_CATEGORIES = [
    { id: "warmups", name: "Khởi động", description: "Làm nóng dây thanh, hơi thở và khẩu hình", icon: "♨" },
    { id: "pitch", name: "Luyện cao độ", description: "Hát đúng nốt, tăng sức bền và độ linh hoạt", icon: "✦" },
    { id: "range", name: "Mở rộng quãng", description: "Mở rộng và kiểm soát quãng giọng", icon: "◉" },
    { id: "resonance", name: "Cộng hưởng", description: "Luyện giọng ngực, giọng đầu và khẩu hình", icon: "▥" },
    { id: "breathwork", name: "Luyện hơi thở", description: "Kiểm soát cơ hoành và luồng hơi", icon: "≋" }
  ];
  const EXERCISE_PATTERNS = {
    fiveNoteMajor: [0, 2, 4, 5, 7, 5, 4, 2, 0],
    fiveVowelWithHum: [0, 0, 2, 4, 5, 7, 5, 4, 2, 0],
    elevenVowelSweep: [0, 2, 4, 5, 7, 9, 7, 5, 4, 2, 0],
    majorAscending: [0, 2, 4, 5, 7, 9, 11, 12],
    majorDescending: [12, 11, 9, 7, 5, 4, 2, 0],
    majorScale: [0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2, 0],
    minorAscending: [0, 2, 3, 5, 7, 8, 10, 12],
    minorDescending: [12, 10, 8, 7, 5, 3, 2, 0],
    minorScale: [0, 2, 3, 5, 7, 8, 10, 12, 10, 8, 7, 5, 3, 2, 0],
    majorPentatonicAscending: [0, 2, 4, 7, 9, 12],
    majorPentatonicDescending: [12, 9, 7, 4, 2, 0],
    majorPentatonic: [0, 2, 4, 7, 9, 12, 9, 7, 4, 2, 0],
    minorPentatonicAscending: [0, 3, 5, 7, 10, 12],
    minorPentatonicDescending: [12, 10, 7, 5, 3, 0],
    minorPentatonic: [0, 3, 5, 7, 10, 12, 10, 7, 5, 3, 0],
    minorTripletRun: [0, 3, 5, 7, 10, 12, 15, 12, 10, 7, 5, 3, 0],
    majorRun: [0, 2, 4, 7, 9, 12, 9, 7, 4, 2, 0],
    arpeggio: [0, 4, 7, 12, 7, 4, 0],
    arpeggioWide: [0, 4, 7, 12, 16, 19, 12, 7, 4, 0],
    arpeggioTwoOctaves: [0, 4, 7, 12, 16, 19, 24, 19, 16, 12, 7, 4, 0],
    octaveJump: [0, 12, 0],
    intervalSecond: [0, 2, 0, 2, 0],
    intervalThird: [0, 4, 0, 4, 0],
    intervalFifth: [0, 7, 0, 7, 0],
    triad: [0, 4, 7, 12, 7, 4, 0],
    triadRuns: [0, 4, 7, 4, 0, 7, 4, 0],
    octaveSlider: [0, 12, 0, 12, 0],
    semitoneSteps: [0, 1, 2, 3, 2, 1, 0]
  };
  function makeExercise(id, categoryId, name, subtitle, offsets, syllable, options) {
    const category = EXERCISE_CATEGORIES.find(function (item) { return item.id === categoryId; });
    return Object.assign({
      id: id,
      categoryId: categoryId,
      category: category ? category.name : categoryId,
      name: name,
      subtitle: subtitle,
      description: subtitle,
      offsets: offsets.slice(),
      syllable: syllable || "Ah"
    }, options || {});
  }

  const VOCAL_DATA = {
    artists: [
      { name: "Mỹ Tâm", range: [50, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Hương Tràm", range: [53, 81], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Hồ Ngọc Hà", range: [50, 77], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Bằng Kiều", range: [47, 79], type: "Nam · khoảng giọng tham khảo" },
      { name: "Trung Quân", range: [50, 81], type: "Nam · khoảng giọng tham khảo" },
      { name: "Đức Phúc", range: [50, 77], type: "Nam · khoảng giọng tham khảo" },
      { name: "Sơn Tùng M-TP", range: [48, 76], type: "Nam · khoảng giọng tham khảo" },
      { name: "Hà Anh Tuấn", range: [47, 74], type: "Nam · khoảng giọng tham khảo" },
      { name: "Tùng Dương", range: [45, 81], type: "Nam · khoảng giọng tham khảo" },
      { name: "Hoàng Dũng", range: [50, 77], type: "Nam · khoảng giọng tham khảo" },
      { name: "Lam Trường", range: [47, 74], type: "Nam · khoảng giọng tham khảo" },
      { name: "Đông Nhi", range: [52, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Noo Phước Thịnh", range: [48, 76], type: "Nam · khoảng giọng tham khảo" },
      { name: "Erik", range: [50, 77], type: "Nam · khoảng giọng tham khảo" },
      { name: "Trịnh Thăng Bình", range: [48, 74], type: "Nam · khoảng giọng tham khảo" },
      { name: "Vũ", range: [48, 74], type: "Nam · khoảng giọng tham khảo" },
      { name: "Lệ Quyên", range: [50, 77], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Văn Mai Hương", range: [52, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Bảo Anh", range: [52, 77], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Uyên Linh", range: [50, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Phương Mỹ Chi", range: [53, 81], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Khởi My", range: [52, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Vũ Cát Tường", range: [48, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Phan Mạnh Quỳnh", range: [47, 76], type: "Nam · khoảng giọng tham khảo" },
      { name: "Hoàng Thùy Linh", range: [52, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Soobin", range: [48, 77], type: "Nam · khoảng giọng tham khảo" },
      { name: "Bích Phương", range: [52, 77], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Hari Won", range: [50, 77], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Phương Linh", range: [52, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Lê Hiếu", range: [47, 74], type: "Nam · khoảng giọng tham khảo" },
      { name: "Như Quỳnh", range: [48, 74], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Đinh Tùng Huy", range: [48, 76], type: "Nam · khoảng giọng tham khảo" },
      { name: "HuyR", range: [50, 74], type: "Nam · khoảng giọng tham khảo" },
      { name: "Đoàn Thúy Trang", range: [52, 77], type: "Nữ · khoảng giọng tham khảo" },
      { name: "AMEE", range: [52, 79], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Chi Pu", range: [50, 77], type: "Nữ · khoảng giọng tham khảo" },
      { name: "Thịnh Suy", range: [48, 74], type: "Nam · khoảng giọng tham khảo" }
    ],
    songs: [
      { title: "Ước gì", artist: "Mỹ Tâm", range: [53, 76] },
      { title: "Họa mi tóc nâu", artist: "Mỹ Tâm", range: [52, 74] },
      { title: "Em gái mưa", artist: "Hương Tràm", range: [55, 79] },
      { title: "Nơi tình yêu bắt đầu", artist: "Bằng Kiều", range: [50, 76] },
      { title: "Chưa bao giờ", artist: "Trung Quân", range: [52, 79] },
      { title: "Hơn cả yêu", artist: "Đức Phúc", range: [52, 76] },
      { title: "Cơn mưa ngang qua", artist: "Sơn Tùng M-TP", range: [48, 74] },
      { title: "Nàng thơ", artist: "Hoàng Dũng", range: [50, 74] },
      { title: "Tình thôi xót xa", artist: "Lam Trường", range: [48, 72] },
      { title: "Một nhà", artist: "Da LAB", range: [48, 72] },
      { title: "Người ấy", artist: "Trịnh Thăng Bình", range: [48, 74] },
      { title: "Chạm đáy nỗi đau", artist: "Erik", range: [50, 77] },
      { title: "Có tất cả nhưng thiếu anh", artist: "Erik", range: [52, 77] },
      { title: "Lạc trôi", artist: "Sơn Tùng M-TP", range: [48, 76] },
      { title: "Chúng ta của hiện tại", artist: "Sơn Tùng M-TP", range: [50, 77] },
      { title: "See Tình", artist: "Hoàng Thùy Linh", range: [52, 79] },
      { title: "Để Mị nói cho mà nghe", artist: "Hoàng Thùy Linh", range: [50, 77] },
      { title: "Bùa yêu", artist: "Bích Phương", range: [52, 77] },
      { title: "Một cú lừa", artist: "Bích Phương", range: [52, 76] },
      { title: "Anh cứ đi đi", artist: "Hari Won", range: [52, 77] },
      { title: "Giấc mơ chỉ là giấc mơ", artist: "Hồ Ngọc Hà", range: [52, 77] },
      { title: "Nếu như anh đến", artist: "Văn Mai Hương", range: [52, 79] },
      { title: "Mưa tháng sáu", artist: "Văn Mai Hương", range: [53, 77] },
      { title: "Tháng tư là lời nói dối của em", artist: "Hà Anh Tuấn", range: [48, 74] },
      { title: "Bước qua nhau", artist: "Vũ", range: [48, 74] },
      { title: "Lạ lùng", artist: "Vũ", range: [48, 74] },
      { title: "Duyên phận", artist: "Như Quỳnh", range: [48, 74] },
      { title: "Phía sau một cô gái", artist: "Soobin", range: [48, 76] },
      { title: "Ngày mai em đi", artist: "Lê Hiếu", range: [47, 74] },
      { title: "Mình yêu nhau đi", artist: "Bích Phương", range: [52, 76] },
      { title: "Cô gái m52", artist: "HuyR", range: [50, 74] },
      { title: "Tình yêu màu nắng", artist: "Đoàn Thúy Trang", range: [52, 77] },
      { title: "Cơn mưa tình yêu", artist: "Hà Anh Tuấn & Phương Linh", range: [50, 79] },
      { title: "Vết mưa", artist: "Vũ Cát Tường", range: [50, 79] },
      { title: "Cho em gần anh thêm chút nữa", artist: "Hương Tràm", range: [53, 79] },
      { title: "Anh nhà ở đâu thế", artist: "AMEE", range: [52, 79] },
      { title: "Anh ơi ở lại", artist: "Chi Pu", range: [50, 77] },
      { title: "Một đêm say", artist: "Thịnh Suy", range: [48, 74] }
    ],
    exerciseCategories: EXERCISE_CATEGORIES,
    exercises: [
      makeExercise("warmup-five-vowels", "warmups", "Thang âm 5 nốt · A–Ê–I–Ô–U", "Luyện 5 nguyên âm trọng tâm của thanh nhạc: A, Ê, I, Ô, U.", EXERCISE_PATTERNS.fiveNoteMajor, "A", { syllables: ["A", "Ê", "I", "Ô", "U", "Ô", "I", "Ê", "A"] }),
      makeExercise("warmup-ma-mi-me-mo-mu", "warmups", "Ma–Mi–Mê–Mô–Mu", "Ngân nhẹ âm M ở nốt đầu, mở sang Ma rồi nối liền 5 nguyên âm trên một luồng hơi.", EXERCISE_PATTERNS.fiveVowelWithHum, "M", { syllables: ["M", "Ma", "Mi", "Mê", "Mô", "Mu", "Mô", "Mê", "Mi", "Ma"] }),
      makeExercise("warmup-eleven-vowels", "warmups", "11 nguyên âm đơn tiếng Việt", "Luyện nhả chữ: a, ă, â, e, ê, i, o, ô, ơ, u, ư.", EXERCISE_PATTERNS.elevenVowelSweep, "a", { syllables: ["a", "ă", "â", "e", "ê", "i", "o", "ô", "ơ", "u", "ư"] }),
      makeExercise("warmup-five-ga", "warmups", "Thang âm trưởng 5 nốt - Ga", "Khởi động giọng và luyện khẩu hình", EXERCISE_PATTERNS.fiveNoteMajor, "Ga"),
      makeExercise("humming", "warmups", "Thang âm trưởng 5 nốt - Ngân mũi", "Khởi động giọng", EXERCISE_PATTERNS.fiveNoteMajor, "M"),
      makeExercise("lip-trill", "warmups", "Thang âm trưởng 5 nốt - Rung môi", "Khởi động giọng", EXERCISE_PATTERNS.fiveNoteMajor, "Rung môi"),
      makeExercise("warmup-five-ah", "warmups", "Thang âm trưởng 5 nốt - A", "Khởi động giọng", EXERCISE_PATTERNS.fiveNoteMajor, "A"),
      makeExercise("warmup-five-ay", "warmups", "Thang âm trưởng 5 nốt - Ê", "Khởi động giọng", EXERCISE_PATTERNS.fiveNoteMajor, "Ê"),
      makeExercise("warmup-five-ee", "warmups", "Thang âm trưởng 5 nốt - I", "Khởi động giọng", EXERCISE_PATTERNS.fiveNoteMajor, "I"),
      makeExercise("warmup-five-oo", "warmups", "Thang âm trưởng 5 nốt - U", "Khởi động giọng", EXERCISE_PATTERNS.fiveNoteMajor, "U"),

      makeExercise("arpeggio", "pitch", "Rải hợp âm trưởng - Mẫu 1", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.arpeggio, "A"),
      makeExercise("major-arpeggio-2", "pitch", "Rải hợp âm trưởng - Mẫu 2", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.arpeggioWide, "A"),
      makeExercise("major-arpeggio-3", "pitch", "Rải hợp âm trưởng - Mẫu 3", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.triadRuns, "A"),
      makeExercise("major-scale-ascending", "pitch", "Thang âm trưởng đi lên", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.majorAscending, "A"),
      makeExercise("major-scale-descending", "pitch", "Thang âm trưởng đi xuống", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.majorDescending, "A", { chordRootIndex: 7 }),
      makeExercise("major-scale", "pitch", "Thang âm trưởng lên rồi xuống", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.majorScale, "A"),
      makeExercise("minor-scale-ascending", "pitch", "Thang âm thứ đi lên", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.minorAscending, "A"),
      makeExercise("minor-scale-descending", "pitch", "Thang âm thứ đi xuống", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.minorDescending, "A", { chordRootIndex: 7 }),
      makeExercise("minor-scale", "pitch", "Thang âm thứ lên rồi xuống", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.minorScale, "A"),
      makeExercise("major-pentatonic-ascending", "pitch", "Ngũ cung trưởng đi lên", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.majorPentatonicAscending, "A"),
      makeExercise("major-pentatonic-descending", "pitch", "Ngũ cung trưởng đi xuống", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.majorPentatonicDescending, "A", { chordRootIndex: 5 }),
      makeExercise("major-pentatonic", "pitch", "Ngũ cung trưởng lên rồi xuống", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.majorPentatonic, "A"),
      makeExercise("minor-pentatonic-ascending", "pitch", "Ngũ cung thứ đi lên", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.minorPentatonicAscending, "A"),
      makeExercise("minor-pentatonic-descending", "pitch", "Ngũ cung thứ đi xuống", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.minorPentatonicDescending, "A", { chordRootIndex: 5 }),
      makeExercise("minor-pentatonic", "pitch", "Ngũ cung thứ lên rồi xuống", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.minorPentatonic, "A"),
      makeExercise("minor-triplet-run", "pitch", "Chuỗi ba nốt ngũ cung thứ đi xuống", "Luyến láy và chạy nốt", [15, 12, 10, 7, 5, 3, 0], "Vi", { chordRootIndex: 6 }),
      makeExercise("minor-pentatonic-lah", "pitch", "Chuỗi ngũ cung thứ lên xuống - La", "Luyến láy và chạy nốt", EXERCISE_PATTERNS.minorPentatonic, "La"),
      makeExercise("minor-run-11th", "pitch", "Chuỗi ngũ cung thứ lên quãng 11 - A–Ê–I–Ô–U", "Luyến láy và chạy nốt", [0, 3, 5, 7, 10, 12, 15, 17], "A", { syllables: ["A", "Ê", "I", "Ô", "U", "Ô", "I", "A"] }),
      makeExercise("vee-triplet-runs", "pitch", "Chuỗi ba nốt Vi-Ô-I", "Luyện độ linh hoạt", EXERCISE_PATTERNS.minorTripletRun, "Vi"),
      makeExercise("major-five-note-run", "pitch", "Chuỗi thang âm trưởng 5 nốt - A–Ê–I–Ô–U", "Luyện độ linh hoạt", EXERCISE_PATTERNS.majorRun, "A", { syllables: ["A", "Ê", "I", "Ô", "U", "Ô", "I", "Ê", "A", "Ê", "I"] }),
      makeExercise("major-three-vowel-run", "pitch", "Chuỗi thang âm trưởng 5 nốt - A–Ê–I", "Luyện độ linh hoạt", EXERCISE_PATTERNS.majorRun, "A", { syllables: ["A", "Ê", "I"] }),
      makeExercise("matching", "pitch", "Hát khớp từng nốt - Ê", "Luyện cao độ và độ linh hoạt", [0], "Ê"),
      makeExercise("thirds", "pitch", "Nhảy quãng ba trưởng - Ê", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.intervalThird, "Ê"),
      makeExercise("fifths", "pitch", "Nhảy quãng năm - Ê", "Luyện cao độ và độ linh hoạt", EXERCISE_PATTERNS.intervalFifth, "Ê"),

      makeExercise("range-perfect-fifth-up", "range", "Nhảy quãng năm đúng đi lên", "Mở rộng quãng cao", EXERCISE_PATTERNS.intervalFifth, "A"),
      makeExercise("range-major-descending", "range", "Thang âm trưởng 5 nốt đi xuống", "Mở rộng quãng trầm", EXERCISE_PATTERNS.majorPentatonicDescending, "A", { chordRootIndex: 5 }),
      makeExercise("range-perfect-fifth-down", "range", "Nhảy quãng năm đúng đi xuống", "Mở rộng quãng trầm", [7, 0, 7], "A", { chordRootIndex: 1 }),
      makeExercise("range-minor-descending", "range", "Thang âm thứ đi xuống", "Mở rộng quãng trầm", EXERCISE_PATTERNS.minorDescending, "A", { chordRootIndex: 7 }),
      makeExercise("range-six-note-major", "range", "Thang âm trưởng 6 nốt", "Mở rộng quãng cao", [0, 2, 4, 5, 7, 9, 7, 5, 4, 2, 0], "A"),
      makeExercise("range-two-octave-arpeggio", "range", "Rải hợp âm qua hai quãng tám", "Mở rộng quãng cao", EXERCISE_PATTERNS.arpeggioTwoOctaves, "A"),
      makeExercise("range-steps", "range", "Từng bước nửa cung nhẹ nhàng", "Mở rộng quãng giọng", EXERCISE_PATTERNS.semitoneSteps, "A"),

      makeExercise("siren", "resonance", "Luyến giọng qua quãng tám", "Giọng đầu", EXERCISE_PATTERNS.octaveSlider, "U"),
      makeExercise("resonance-second-jumps", "resonance", "Nhảy quãng hai trưởng", "Giọng đầu", EXERCISE_PATTERNS.intervalSecond, "U"),
      makeExercise("resonance-single-ay", "resonance", "Hát từng nốt - Ê", "Giọng ngực", [0], "Ê"),
      makeExercise("resonance-fifth-ay", "resonance", "Nhảy quãng năm - Ê", "Giọng ngực", EXERCISE_PATTERNS.intervalFifth, "Ê"),
      makeExercise("resonance-interval-ay", "resonance", "Nhảy quãng ba trưởng - Ê", "Giọng ngực", EXERCISE_PATTERNS.intervalThird, "Ê"),
      makeExercise("triads-lah", "resonance", "Hợp âm ba nốt - La", "Giọng ngực", EXERCISE_PATTERNS.triad, "La"),
      makeExercise("triads-lay", "resonance", "Hợp âm ba nốt - Lê", "Giọng ngực", EXERCISE_PATTERNS.triad, "Lê"),
      makeExercise("triads-laa", "resonance", "Hợp âm ba nốt - Laa", "Giọng ngực", EXERCISE_PATTERNS.triad, "Laa"),
      makeExercise("triads-ee", "resonance", "Hợp âm ba nốt - I", "Giọng ngực", EXERCISE_PATTERNS.triad, "I"),
      makeExercise("triads-ooh", "resonance", "Hợp âm ba nốt - U", "Giọng ngực", EXERCISE_PATTERNS.triad, "U"),
      makeExercise("descending-major-ee", "resonance", "Thang âm trưởng đi xuống - I", "Giọng đầu", EXERCISE_PATTERNS.majorDescending, "I", { chordRootIndex: 7 }),
      makeExercise("descending-major-aye", "resonance", "Thang âm trưởng đi xuống - Ê", "Giọng đầu", EXERCISE_PATTERNS.majorDescending, "Ê", { chordRootIndex: 7 }),
      makeExercise("descending-major-ooh", "resonance", "Thang âm trưởng đi xuống - U", "Giọng đầu", EXERCISE_PATTERNS.majorDescending, "U", { chordRootIndex: 7 }),
      makeExercise("descending-major-ah", "resonance", "Thang âm trưởng đi xuống - A", "Giọng đầu", EXERCISE_PATTERNS.majorDescending, "A", { chordRootIndex: 7 }),
      makeExercise("major-scale-ee", "resonance", "Thang âm trưởng - I", "Giọng ngực", EXERCISE_PATTERNS.majorScale, "I"),
      makeExercise("major-scale-laa", "resonance", "Thang âm trưởng - Laa", "Giọng ngực", EXERCISE_PATTERNS.majorScale, "Laa"),
      makeExercise("major-scale-lah", "resonance", "Thang âm trưởng - La", "Giọng ngực", EXERCISE_PATTERNS.majorScale, "La"),
      makeExercise("mixed-bridge", "resonance", "Chuyển giọng ngực - giọng đầu, đổi nguyên âm", "Giọng đầu", EXERCISE_PATTERNS.octaveSlider, "A"),
      makeExercise("inverted-scale-lah", "resonance", "Thang âm đảo chiều - La", "Giọng ngực", EXERCISE_PATTERNS.majorDescending, "La", { chordRootIndex: 7 }),
      makeExercise("lah-laa-major-scale", "resonance", "Thang âm trưởng La - Laa", "Giọng ngực", EXERCISE_PATTERNS.fiveNoteMajor, "La"),
      makeExercise("vowel-triads", "resonance", "Hợp âm ba nốt với A–Ê–I–Ô–U", "Giọng ngực", EXERCISE_PATTERNS.triadRuns, "A", { syllables: ["A", "Ê", "I", "Ô", "U", "Ô", "Ê", "A"] }),
      makeExercise("lah-laa-octave-sliders", "resonance", "Luyến quãng tám La - Laa", "Giọng đầu", EXERCISE_PATTERNS.octaveSlider, "La"),
      makeExercise("staccato", "resonance", "Thang âm trưởng ngắt tiếng Ya-ha-ha", "Hỗ trợ cơ hoành", EXERCISE_PATTERNS.fiveNoteMajor, "Ya"),
      makeExercise("staccato-triads", "resonance", "Hợp âm ba nốt ngắt tiếng Ya-ha-ha", "Hỗ trợ cơ hoành", EXERCISE_PATTERNS.triad, "Ya"),
      makeExercise("head-register", "resonance", "Chuyển sang giọng đầu", "Giọng đầu", [0, 3, 5, 7, 5, 3, 0], "U"),
      makeExercise("chest-register", "resonance", "Làm khỏe giọng ngực", "Giọng ngực", [0, 2, 0, 4, 2, 0], "A"),

      makeExercise("breathing", "breathwork", "Mới bắt đầu", "Tập thở cơ hoành", [], "", { breathing: true, breathInSeconds: 5, breathOutSeconds: 9, breathDurationSeconds: 60 }),
      makeExercise("breathwork-intermediate", "breathwork", "Trung cấp", "Tập thở cơ hoành", [], "", { breathing: true, breathInSeconds: 4, breathOutSeconds: 8, breathDurationSeconds: 60 }),
      makeExercise("breathwork-advanced", "breathwork", "Nâng cao", "Tập thở cơ hoành", [], "", { breathing: true, breathInSeconds: 5, breathOutSeconds: 8, breathDurationSeconds: 60 }),
      makeExercise("breathwork-beginner-staccato", "breathwork", "Mới bắt đầu - Ngắt tiếng", "Kiểm soát hơi và sức bền giọng hát", [], "", { breathing: true, staccatoBreath: true, breathInSeconds: 4, breathOutSeconds: 6, breathDurationSeconds: 60 }),
      makeExercise("breathwork-intermediate-staccato", "breathwork", "Trung cấp - Ngắt tiếng", "Kiểm soát hơi và sức bền giọng hát", [], "", { breathing: true, staccatoBreath: true, breathInSeconds: 4, breathOutSeconds: 8, breathDurationSeconds: 60 }),
      makeExercise("breathwork-advanced-staccato", "breathwork", "Nâng cao - Ngắt tiếng", "Kiểm soát hơi và sức bền giọng hát", [], "", { breathing: true, staccatoBreath: true, breathInSeconds: 5, breathOutSeconds: 8, breathDurationSeconds: 60 })
    ],
    roadmaps: {
      beginner: [
        { title: "Tuần 1 · Hơi thở & tư thế", focus: "Thả lỏng, hơi thở đều", lessons: ["Thở cơ hoành 4–6", "Ngân âm mũi nhẹ", "Rung môi nhẹ", "Luyến giọng nhẹ", "Ôn hơi thở và ngân âm mũi"] },
        { title: "Tuần 2 · Ổn định cao độ", focus: "Nghe mẫu và hát lại", lessons: ["Bắt chước một nốt", "Giữ nốt mẫu ổn định", "Rung môi 5 nốt", "Quãng ba chậm", "Ôn các nốt thoải mái"] },
        { title: "Tuần 3 · Kết nối nốt", focus: "Quãng ba và luyến giọng nhẹ", lessons: ["Quãng ba lên xuống", "Luyến giọng trong vùng giữa", "Âm giai 5 nốt", "Ngân âm nối nốt", "Ngày nhẹ: ngân âm mũi"] },
        { title: "Tuần 4 · Củng cố", focus: "Âm giai vừa sức", lessons: ["Âm giai 5 nốt", "Ôn nốt mẫu", "Hát bài ở tông dễ", "Ghi nhận tiến bộ", "Ngày phục hồi nhẹ"] }
      ],
      intermediate: [
        { title: "Tuần 1 · Độ chính xác", focus: "Căn nốt và kiểm soát hơi", lessons: ["Quãng ba có mẫu nghe", "Âm giai trưởng chậm", "Bắt nốt với hơi đều", "Quãng năm chậm", "Ôn nốt lệch cent"] },
        { title: "Tuần 2 · Linh hoạt", focus: "Quãng nhảy và nối âm", lessons: ["Quãng năm đều", "Rải hợp âm liền tiếng", "Âm giai thứ", "Nối nốt không hụt hơi", "Ôn chuỗi nốt chậm"] },
        { title: "Tuần 3 · Chuyển giọng", focus: "Chuyển giọng không ép", lessons: ["Cầu nối giọng pha", "Âm trung chắc", "Luyến giọng quanh vùng chuyển", "Nối giọng đầu nhẹ", "Ngày phục hồi chủ động"] },
        { title: "Tuần 4 · Độ linh hoạt", focus: "Rõ nốt, không gấp", lessons: ["Ngắt tiếng 5 nốt", "Chuỗi nốt chậm rồi tăng nhẹ", "Rải hợp âm theo nhịp", "Ôn bài ở tông phù hợp", "Đánh giá và thả lỏng"] }
      ],
      advanced: [
        { title: "Tuần 1 · Tinh chỉnh", focus: "Độ lệch cent, hơi và độ ổn định", lessons: ["Bắt nốt với sai số nhỏ", "Âm giai trưởng liền tiếng", "Quãng nhảy có kiểm soát", "Ngân âm theo hơi", "Ghi nhận độ ổn định"] },
        { title: "Tuần 2 · Chuỗi nốt nhanh", focus: "Đều nhịp và rõ nốt", lessons: ["Rải hợp âm theo nhịp", "Ngắt tiếng đổi tốc độ", "Âm giai thứ liền tiếng", "Chuỗi nốt chậm, rõ nốt", "Ngày nhẹ: hơi thở"] },
        { title: "Tuần 3 · Vùng chuyển giọng", focus: "Đi qua vùng chuyển giọng", lessons: ["Cầu nối giọng pha", "Giọng đầu và giọng ngực nhẹ", "Luyến giọng quanh vùng chuyển", "Cân bằng nguyên âm", "Ôn mẫu không tăng âm lượng"] },
        { title: "Tuần 4 · Tính bền vững", focus: "Lặp lại có chủ đích", lessons: ["Bước bán âm trong quãng đã đo", "Tự đánh giá và phục hồi", "Chuỗi nốt trong tông dễ", "Ôn theo cảm giác thoải mái", "Đánh giá lộ trình"] }
      ]
    }
  };

  const STORAGE_PROFILE = "not-nhac-vocal-profile-v1";
  const STORAGE_PROGRESS = "not-nhac-vocal-progress-v1";
  const EXERCISE_NOTE_DURATION_SECONDS = 0.65;
  const canvas = document.getElementById("vocal-waveform");
  const els = {
    profileBadge: document.getElementById("vocal-profile-badge"),
    rangeStepLabel: document.getElementById("range-step-label"),
    rangeInstructions: document.getElementById("range-instructions"),
    rangeDetails: document.getElementById("range-test-details"),
    pitchNote: document.getElementById("pitch-note"),
    pitchFrequency: document.getElementById("pitch-frequency"),
    pitchCents: document.getElementById("pitch-cents"),
    pitchStability: document.getElementById("pitch-stability"),
    detectedLow: document.getElementById("detected-low"),
    detectedHigh: document.getElementById("detected-high"),
    rangeStart: document.getElementById("range-start"),
    rangeNext: document.getElementById("range-next"),
    rangeStop: document.getElementById("range-stop"),
    rangeStatus: document.getElementById("range-status"),
    rangeTestScreen: document.getElementById("range-test-screen"),
    rangeTestLive: document.getElementById("range-test-live"),
    rangeTestSummary: document.getElementById("range-test-summary"),
    rangeTestRoll: document.getElementById("range-test-roll"),
    rangeSummaryRoll: document.getElementById("range-summary-roll"),
    rangeTestStageLabel: document.getElementById("range-test-stage-label"),
    rangeTestInstruction: document.getElementById("range-test-instruction"),
    rangeTestCurrentNote: document.getElementById("range-test-current-note"),
    rangeTestFrequency: document.getElementById("range-test-frequency"),
    rangeTestLow: document.getElementById("range-test-low"),
    rangeTestHigh: document.getElementById("range-test-high"),
    rangeTestAction: document.getElementById("range-test-action"),
    rangeTestStatus: document.getElementById("range-test-status"),
    rangeTestSummaryNotes: document.getElementById("range-test-summary-notes"),
    rangeTestSummaryMessage: document.getElementById("range-test-summary-message"),
    rangeTestSummaryDone: document.getElementById("range-test-summary-done"),
    rangeTestBack: document.getElementById("range-test-back"),
    manualLow: document.getElementById("manual-low"),
    manualHigh: document.getElementById("manual-high"),
    manualRangeSave: document.getElementById("manual-range-save"),
    rangeDisplay: document.getElementById("range-display"),
    rangeOctaveCount: document.getElementById("range-octave-count"),
    rangeLastMeasured: document.getElementById("range-last-measured"),
    rangeLowSlider: document.getElementById("range-low-slider"),
    rangeHighSlider: document.getElementById("range-high-slider"),
    rangeSliderFill: document.getElementById("range-slider-fill"),
    rangeLowLabel: document.getElementById("range-low-label"),
    rangeHighLabel: document.getElementById("range-high-label"),
    rangeUndo: document.getElementById("range-undo"),
    rangeFocusLow: document.getElementById("range-focus-low"),
    rangeFocusHigh: document.getElementById("range-focus-high"),
    rangeVoiceType: document.getElementById("range-voice-type"),
    rangeVoiceBars: document.getElementById("range-voice-bars"),
    rangeShare: document.getElementById("range-share"),
    rangeExplore: document.getElementById("range-explore"),
    vocalGrid: document.querySelector(".vocal-grid"),
    vocalTabs: document.querySelectorAll("[data-vocal-tab]"),
    vocalPages: document.querySelectorAll("[data-vocal-page]"),
    exerciseCategoryStrip: document.getElementById("exercise-category-strip"),
    exerciseCategoryHeading: document.getElementById("exercise-category-heading"),
    exerciseCategoryCount: document.getElementById("exercise-category-count"),
    exerciseLibraryList: document.getElementById("exercise-library-list"),
    statsCompleted: document.getElementById("stats-completed"),
    statsStreak: document.getElementById("stats-streak"),
    statsRangeSpan: document.getElementById("stats-range-span"),
    statsRangeChecks: document.getElementById("stats-range-checks"),
    statsStreakHero: document.getElementById("stats-streak-hero"),
    statsTodayStatus: document.getElementById("stats-today-status"),
    statsRangeNotes: document.getElementById("stats-range-notes"),
    statsRangeSemitones: document.getElementById("stats-range-semitones"),
    statsRangeContext: document.getElementById("stats-range-context"),
    statsRangeVisualFill: document.getElementById("stats-range-visual-fill"),
    statsAchievementCount: document.getElementById("stats-achievement-count"),
    statsAchievements: document.getElementById("stats-achievements"),
    statsChallengeProgress: document.getElementById("stats-challenge-progress"),
    todayPlanCount: document.getElementById("today-plan-count"),
    todayPlanSteps: document.getElementById("today-plan-steps"),
    todayNextLabel: document.getElementById("today-next-label"),
    todayNextTitle: document.getElementById("today-next-title"),
    todayNextDescription: document.getElementById("today-next-description"),
    todayNextStart: document.getElementById("today-next-start"),
    todayDailyList: document.getElementById("today-daily-list"),
    todayExploreAll: document.getElementById("today-explore-all"),
    rangeResult: document.getElementById("range-result"),
    rangeSummary: document.getElementById("range-summary"),
    rangeTypeSummary: document.getElementById("range-type-summary"),
    exerciseSelect: document.getElementById("vocal-exercise-select"),
    exerciseDescription: document.getElementById("vocal-exercise-description"),
    exerciseScreen: document.getElementById("vocal-exercise-screen"),
    exerciseScreenTitle: document.getElementById("exercise-screen-title"),
    exerciseScreenBack: document.getElementById("exercise-screen-back"),
    breathworkPlayer: document.getElementById("breathwork-player"),
    breathworkStage: document.getElementById("breathwork-stage"),
    breathworkOrb: document.getElementById("breathwork-orb"),
    breathworkPhase: document.getElementById("breathwork-phase"),
    breathworkSyllable: document.getElementById("breathwork-syllable"),
    breathworkIntro: document.getElementById("breathwork-intro"),
    breathworkInstructions: document.getElementById("breathwork-instructions"),
    breathworkStart: document.getElementById("breathwork-start"),
    breathworkCheck: document.getElementById("breathwork-check"),
    breathworkTransport: document.getElementById("breathwork-transport"),
    breathworkStop: document.getElementById("breathwork-stop"),
    breathworkProgress: document.querySelector(".breathwork-progress"),
    breathworkProgressFill: document.getElementById("breathwork-progress-fill"),
    breathworkTime: document.getElementById("breathwork-time"),
    exerciseSampleToggle: document.getElementById("exercise-sample-toggle"),
    exerciseMetronomeToggle: document.getElementById("exercise-metronome-toggle"),
    exercisePitchAxis: document.getElementById("exercise-pitch-axis"),
    exerciseChartWindow: document.getElementById("exercise-chart-window"),
    exerciseChartScroll: document.getElementById("exercise-chart-scroll"),
    exerciseChart: document.getElementById("exercise-chart"),
    exerciseChartNotes: document.getElementById("exercise-chart-notes"),
    exerciseChordTrack: document.getElementById("exercise-chord-track"),
    exerciseChartPlayhead: document.getElementById("exercise-chart-playhead"),
    exerciseChartEmpty: document.getElementById("exercise-chart-empty"),
    exerciseUserNote: document.getElementById("exercise-user-note"),
    exerciseTargetNote: document.getElementById("exercise-target-note"),
    exercisePitchFeedback: document.getElementById("exercise-pitch-feedback"),
    keyboard: document.getElementById("vocal-keyboard"),
    exercisePlay: document.getElementById("exercise-play"),
    exerciseMic: document.getElementById("exercise-mic"),
    exerciseStop: document.getElementById("exercise-stop"),
    lessonCheck: document.getElementById("lesson-check"),
    exerciseStatus: document.getElementById("vocal-exercise-status"),
    exerciseLiveDot: document.getElementById("exercise-live-dot"),
    skillLevel: document.getElementById("vocal-skill-level"),
    roadmapProgressCount: document.getElementById("roadmap-progress-count"),
    streak: document.getElementById("vocal-streak"),
    roadmapList: document.getElementById("roadmap-list"),
    rangeHistory: document.getElementById("range-history"),
    matchingArtists: document.getElementById("matching-artists"),
    matchingSongs: document.getElementById("matching-songs")
  };

  function readStored(key, fallback) {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (error) {
      console.warn("Ignoring invalid saved vocal training data", error);
      return fallback;
    }
  }

  let profile = readStored(STORAGE_PROFILE, null);
  let progress = readStored(STORAGE_PROGRESS, { completed: [], streak: 0, lastPracticeDate: "", history: [] });
  if (!Array.isArray(progress.completed)) progress.completed = [];
  if (!Array.isArray(progress.history)) progress.history = [];
  let activeExerciseCategoryId = "warmups";
  let rangeUndoProfile = null;
  let exerciseReturnFocus = null;
  let rangeCapture = { low: null, high: null };
  let rangeStage = "low";
  let rangeTimer = 0;
  let rangeRunId = 0;
  let stableNote = null;
  let stableFrames = 0;
  let rangeVisualHistory = [];
  let rangeVisualLastMidi = null;
  let rangeVisualLastAt = 0;
  let activeTargetMidi = null;
  let activeChordMidis = [];
  let sungMidi = null;
  let exerciseTimers = [];
  let selectedLessonId = null;
  let exerciseFinished = false;
  let exerciseGeneration = 0;
  let chartFrameId = 0;
  let exerciseAudioEndsAt = 0;
  let referenceAudioEnabled = true;
  let metronomeEnabled = false;
  let chartPattern = [];
  let chartTimeline = [];
  let chartArrangement = null;
  let chartSections = [];
  let chartChordEvents = [];
  let chartNoteSpacing = 60;
  let chartStartX = 0;
  let breathTimer = 0;
  let breathStartedAt = 0;
  let breathRunning = false;
  let breathPhase = "";

  function classifyVoice(low, high) {
    if (!Number.isFinite(low) || !Number.isFinite(high) || high - low < 6) return null;
    const candidates = Object.keys(VOICE_TYPES).map(function (key) {
      const type = VOICE_TYPES[key];
      return {
        key: key,
        type: type,
        score: Math.abs(low - type.low) + Math.abs(high - type.high)
      };
    });
    candidates.sort(function (a, b) { return a.score - b.score; });
    return candidates[0].key;
  }

  function getProfileBounds() {
    if (profile) return { low: profile.low, high: profile.high };
    const selectedType = els.profileBadge.dataset.voiceType;
    const type = VOICE_TYPES[selectedType] || { low: 48, high: 72 };
    return { low: type.low, high: type.high };
  }

  function buildRangeTestRoll() {
    for (let midi = 84; midi >= 36; midi -= 1) {
      const note = MusicTheory.midiToNote(midi);
      const row = document.createElement("div");
      row.className = "range-test-row";
      row.dataset.midi = String(midi);
      row.dataset.note = note;
      const label = document.createElement("span");
      label.textContent = note;
      row.appendChild(label);
      els.rangeTestRoll.appendChild(row);

      const summaryRow = document.createElement("div");
      summaryRow.className = "range-summary-row";
      summaryRow.dataset.midi = String(midi);
      const summaryLabel = document.createElement("span");
      summaryLabel.textContent = note;
      summaryRow.appendChild(summaryLabel);
      els.rangeSummaryRoll.appendChild(summaryRow);
    }
  }

  function focusRangeTestPitch(midi) {
    const row = els.rangeTestRoll.querySelector('[data-midi="' + midi + '"]');
    if (row) els.rangeTestRoll.scrollTop = Math.max(0,
      row.offsetTop - Math.round((els.rangeTestRoll.clientHeight - row.offsetHeight) / 2));
  }

  function renderRangeTestPitch(pitch) {
    if (els.rangeTestScreen.hidden || els.rangeTestLive.hidden) return;
    els.rangeTestRoll.querySelectorAll(".range-test-row.current").forEach(function (row) {
      row.classList.remove("current");
    });
    if (!pitch) {
      els.rangeTestCurrentNote.textContent = "—";
      els.rangeTestFrequency.textContent = "Đang chờ nốt ổn định";
      return;
    }
    const row = els.rangeTestRoll.querySelector('[data-midi="' + pitch.midi + '"]');
    if (row) row.classList.add("current");
    if (rangeVisualLastMidi !== pitch.midi) focusRangeTestPitch(pitch.midi);
    els.rangeTestCurrentNote.textContent = pitch.note;
    const cents = (pitch.cents > 0 ? "+" : "") + pitch.cents + "¢";
    els.rangeTestFrequency.textContent = pitch.frequency.toFixed(1) + " Hz · " + cents;

    const now = performance.now();
    if (rangeVisualLastMidi !== pitch.midi || now - rangeVisualLastAt >= 500) {
      rangeVisualHistory.push(pitch.midi);
      if (rangeVisualHistory.length > 24) rangeVisualHistory.shift();
      rangeVisualLastMidi = pitch.midi;
      rangeVisualLastAt = now;
      els.rangeTestRoll.querySelectorAll(".range-test-dot").forEach(function (dot) { dot.remove(); });
      rangeVisualHistory.forEach(function (midi, index) {
        const markerRow = els.rangeTestRoll.querySelector('[data-midi="' + midi + '"]');
        if (!markerRow) return;
        const dot = document.createElement("span");
        dot.className = "range-test-dot";
        dot.style.left = (58 + (rangeVisualHistory.length > 1
          ? index / (rangeVisualHistory.length - 1) * 38
          : 19)) + "%";
        markerRow.appendChild(dot);
      });
    }
  }

  function showRangeTestSummary(previousProfile) {
    const low = profile.low;
    const high = profile.high;
    els.rangeTestLive.hidden = true;
    els.rangeTestSummary.hidden = false;
    els.rangeTestSummaryNotes.textContent = MusicTheory.midiToNote(low) + " – " + MusicTheory.midiToNote(high);
    els.rangeSummaryRoll.querySelectorAll(".range-summary-row").forEach(function (row) {
      const midi = Number(row.dataset.midi);
      row.classList.toggle("in-range", midi >= low && midi <= high);
      row.classList.toggle("range-low", midi === low);
      row.classList.toggle("range-high", midi === high);
    });
    const centerRow = els.rangeSummaryRoll.querySelector('[data-midi="' + Math.round((low + high) / 2) + '"]');
    if (centerRow) els.rangeSummaryRoll.scrollTop = Math.max(0,
      centerRow.offsetTop - Math.round((els.rangeSummaryRoll.clientHeight - centerRow.offsetHeight) / 2));
    if (!previousProfile) {
      els.rangeTestSummaryMessage.textContent =
        "Quãng giọng đã được lưu làm mốc ban đầu. Hãy luyện tập thoải mái và đo lại sau một tuần.";
      return;
    }
    const changes = [];
    if (low < previousProfile.low) {
      changes.push("nốt thấp nhất mở rộng từ " + MusicTheory.midiToNote(previousProfile.low) + " xuống " +
        MusicTheory.midiToNote(low));
    }
    if (high > previousProfile.high) {
      changes.push("nốt cao nhất mở rộng từ " + MusicTheory.midiToNote(previousProfile.high) + " lên " +
        MusicTheory.midiToNote(high));
    }
    els.rangeTestSummaryMessage.textContent = changes.length
      ? "Tuyệt vời! " + changes.join(", và ") + "."
      : "Quãng giọng vẫn là " + MusicTheory.midiToNote(low) + " – " +
        MusicTheory.midiToNote(high) + ". Hãy tiếp tục luyện tập nhẹ nhàng.";
  }

  function renderPitch(pitch) {
    if (!pitch) {
      els.pitchNote.textContent = "—";
      els.pitchFrequency.textContent = pitchEngine.active ? "Đang nghe · chưa bắt được nốt" : "Chờ micro";
      els.pitchCents.textContent = "±0¢";
      els.pitchStability.style.width = "0";
      els.exerciseUserNote.textContent = "—";
      renderRangeTestPitch(null);
      sungMidi = null;
      updateKeyboard();
      return;
    }
    els.pitchNote.textContent = pitch.note;
    els.pitchFrequency.textContent = pitch.frequency.toFixed(1) + " Hz";
    els.pitchCents.textContent = (pitch.cents > 0 ? "+" : "") + pitch.cents + "¢";
    els.pitchStability.style.width = pitch.stability + "%";
    els.exerciseUserNote.textContent = pitch.note;
    renderRangeTestPitch(pitch);
    sungMidi = pitch.midi;
    updateKeyboard();
    if (rangeTimer > 0 && pitch.stability >= 67 && pitch.confidence >= 0.7) {
      if (stableNote === pitch.midi) stableFrames += 1;
      else {
        stableNote = pitch.midi;
        stableFrames = 1;
      }
      if (stableFrames >= 5) {
        if (rangeStage === "low") {
          rangeCapture.low = rangeCapture.low === null ? pitch.midi : Math.min(rangeCapture.low, pitch.midi);
          els.detectedLow.textContent = MusicTheory.midiToNote(rangeCapture.low);
          els.rangeTestLow.textContent = MusicTheory.midiToNote(rangeCapture.low);
        } else {
          rangeCapture.high = rangeCapture.high === null ? pitch.midi : Math.max(rangeCapture.high, pitch.midi);
          els.detectedHigh.textContent = MusicTheory.midiToNote(rangeCapture.high);
          els.rangeTestHigh.textContent = MusicTheory.midiToNote(rangeCapture.high);
        }
      }
    }
    if (rangeStage === "exercise" && activeTargetMidi !== null) updateExerciseFeedback(pitch);
  }

  const pitchEngine = new PitchDetectionEngine(canvas, renderPitch);

  function buildManualNoteOptions() {
    for (let midi = 36; midi <= 84; midi += 1) {
      const optionLow = document.createElement("option");
      optionLow.value = String(midi);
      optionLow.textContent = MusicTheory.midiToNote(midi);
      els.manualLow.appendChild(optionLow);
      const optionHigh = optionLow.cloneNode(true);
      els.manualHigh.appendChild(optionHigh);
    }
    els.manualLow.value = "48";
    els.manualHigh.value = "72";
  }

  function buildExerciseOptions() {
    VOCAL_DATA.exerciseCategories.forEach(function (category) {
      const group = document.createElement("optgroup");
      group.label = category.name;
      VOCAL_DATA.exercises.filter(function (exercise) {
        return exercise.categoryId === category.id;
      }).forEach(function (exercise) {
        const option = document.createElement("option");
        option.value = exercise.id;
        option.textContent = exercise.name;
        group.appendChild(option);
      });
      els.exerciseSelect.appendChild(group);
    });
    renderExerciseCatalog(activeExerciseCategoryId);
    renderExerciseDescription();
  }

  function renderExerciseCatalog(categoryId) {
    if (categoryId) activeExerciseCategoryId = categoryId;
    const category = VOCAL_DATA.exerciseCategories.find(function (item) {
      return item.id === activeExerciseCategoryId;
    }) || VOCAL_DATA.exerciseCategories[0];
    activeExerciseCategoryId = category.id;
    els.exerciseCategoryStrip.replaceChildren();
    VOCAL_DATA.exerciseCategories.forEach(function (item) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "exercise-category-card";
      button.dataset.exerciseCategory = item.id;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(item.id === category.id));
      button.setAttribute("aria-controls", "exercise-library-list");
      const icon = document.createElement("span");
      icon.className = "exercise-category-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = item.icon;
      const copy = document.createElement("span");
      copy.className = "exercise-category-copy";
      const title = document.createElement("strong");
      title.textContent = item.name;
      const subtitle = document.createElement("span");
      subtitle.textContent = item.description;
      copy.append(title, subtitle);
      button.append(icon, copy);
      els.exerciseCategoryStrip.appendChild(button);
    });
    const activeCategoryCard = els.exerciseCategoryStrip.querySelector('[data-exercise-category="' +
      category.id + '"]');
    if (activeCategoryCard) {
      const stripRect = els.exerciseCategoryStrip.getBoundingClientRect();
      const cardRect = activeCategoryCard.getBoundingClientRect();
      els.exerciseCategoryStrip.scrollLeft += cardRect.left - stripRect.left -
        (els.exerciseCategoryStrip.clientWidth - cardRect.width) / 2;
    }

    const exercises = VOCAL_DATA.exercises.filter(function (exercise) {
      return exercise.categoryId === category.id;
    });
    els.exerciseCategoryHeading.textContent = category.name;
    els.exerciseCategoryCount.textContent = exercises.length + " bài tập";
    els.exerciseLibraryList.replaceChildren();
    exercises.forEach(function (exercise) {
      const wrapper = document.createElement("div");
      wrapper.className = "exercise-library-item";
      wrapper.setAttribute("role", "listitem");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "exercise-library-card";
      button.dataset.exerciseId = exercise.id;
      button.setAttribute("aria-pressed", String(els.exerciseSelect.value === exercise.id));
      const copy = document.createElement("span");
      copy.className = "exercise-library-copy";
      const title = document.createElement("strong");
      title.textContent = exercise.name;
      const subtitle = document.createElement("span");
      subtitle.textContent = exercise.subtitle;
      copy.append(title, subtitle);
      const action = document.createElement("span");
      action.className = "exercise-library-action";
      action.setAttribute("aria-hidden", "true");
      action.textContent = "→";
      button.append(copy, action);
      wrapper.appendChild(button);
      els.exerciseLibraryList.appendChild(wrapper);
    });
  }

  function setVocalPage(page) {
    els.vocalPages.forEach(function (panel) {
      panel.hidden = panel.dataset.vocalPage !== page;
    });
    els.vocalTabs.forEach(function (tab) {
      tab.setAttribute("aria-selected", String(tab.dataset.vocalTab === page));
    });
    els.vocalGrid.dataset.activePage = page;
  }

  function selectExerciseFromCatalog(exercise, trigger) {
    stopExercise();
    exerciseReturnFocus = trigger;
    selectedLessonId = null;
    exerciseFinished = false;
    els.lessonCheck.hidden = true;
    els.lessonCheck.disabled = true;
    els.exerciseSelect.value = exercise.id;
    els.exerciseLibraryList.querySelectorAll("[data-exercise-id]").forEach(function (card) {
      card.setAttribute("aria-pressed", String(card.dataset.exerciseId === exercise.id));
    });
    renderExerciseDescription();
    renderRoadmap();
    openExerciseScreen();
  }

  function renderKeyboard() {
    els.keyboard.replaceChildren();
    const arrangement = getExerciseArrangement(getSelectedExercise());
    const pattern = arrangement.notes.concat(arrangement.chords.reduce(function (all, chord) {
      return all.concat(chord.midis);
    }, []));
    const bounds = getProfileBounds();
    const firstMidi = pattern.length ? Math.min.apply(null, pattern) : bounds.low;
    const lastMidi = pattern.length ? Math.max.apply(null, pattern) : bounds.high;
    let startMidi = Math.max(24, firstMidi - 2);
    let endMidi = Math.min(96, lastMidi + 2);
    const blackPitchClasses = [1, 3, 6, 8, 10];
    while (blackPitchClasses.includes(startMidi % 12)) startMidi -= 1;
    while (endMidi < 96 && blackPitchClasses.includes(endMidi % 12)) endMidi += 1;
    let whiteIndex = 0;
    let whiteCount = 0;
    for (let midi = startMidi; midi <= endMidi; midi += 1) {
      if (!blackPitchClasses.includes(midi % 12)) whiteCount += 1;
    }
    for (let midi = startMidi; midi <= endMidi; midi += 1) {
      const pitchClass = midi % 12;
      const isBlack = blackPitchClasses.includes(pitchClass);
      const key = document.createElement("div");
      key.className = "vocal-key" + (isBlack ? " black" : "");
      key.dataset.midi = String(midi);
      key.setAttribute("aria-hidden", "true");
      if (isBlack) {
        key.style.left = ((whiteIndex / whiteCount) * 100) + "%";
      } else {
        if (pitchClass === 0) {
          const label = document.createElement("span");
          label.className = "key-label";
          label.textContent = MusicTheory.midiToNote(midi);
          key.appendChild(label);
        }
        whiteIndex += 1;
      }
      els.keyboard.appendChild(key);
    }
  }

  function updateKeyboard() {
    const keys = els.keyboard.querySelectorAll(".vocal-key");
    keys.forEach(function (key) {
      const midi = Number(key.dataset.midi);
      key.classList.toggle("target", activeTargetMidi === midi);
      key.classList.toggle("chord", activeChordMidis.includes(midi));
      key.classList.toggle("sung", sungMidi !== null && sungMidi === midi);
    });
  }

  function getSelectedExercise() {
    return VOCAL_DATA.exercises.find(function (exercise) { return exercise.id === els.exerciseSelect.value; }) || VOCAL_DATA.exercises[0];
  }

  function chartPosition(index) {
    return chartStartX + index * chartNoteSpacing;
  }

  function setCurrentChartNote(index) {
    els.exerciseChartNotes.querySelectorAll(".exercise-note-pill").forEach(function (note) {
      const eventIndex = Number(note.dataset.timelineIndex);
      note.classList.toggle("current", eventIndex === index);
      note.classList.toggle("passed", eventIndex < index);
    });
    els.exerciseChordTrack.querySelectorAll(".exercise-chord-block").forEach(function (chord) {
      const start = Number(chord.dataset.startEvent);
      const end = Number(chord.dataset.endEvent);
      chord.classList.toggle("current", index >= start && index < end);
    });
    els.exerciseChordTrack.querySelectorAll(".exercise-chord-section").forEach(function (section) {
      const start = Number(section.dataset.startEvent);
      const end = Number(section.dataset.endEvent);
      section.classList.toggle("current", index >= start && index < end);
    });
  }

  function renderExerciseChart() {
    const exercise = getSelectedExercise();
    chartArrangement = getExerciseArrangement(exercise);
    chartPattern = chartArrangement.notes;
    chartTimeline = chartArrangement.timeline;
    chartChordEvents = chartArrangement.chords;
    chartSections = chartArrangement.sections;
    const displayPattern = chartPattern.length ? chartPattern : [60];
    let low = Math.max(24, Math.min.apply(null, displayPattern) - 6);
    let high = Math.min(96, Math.max.apply(null, displayPattern) + 6);
    if (high - low > 36) {
      const center = Math.round((high + low) / 2);
      low = Math.max(24, center - 18);
      high = Math.min(96, center + 18);
    }
    const range = Math.max(1, high - low);
    const rowCount = high - low + 1;
    const viewportWidth = els.exerciseChartWindow.clientWidth || window.innerWidth - 60;
    chartNoteSpacing = Math.max(54, Math.min(76, Math.round(viewportWidth * 0.075)));
    chartStartX = Math.round(Math.min(viewportWidth * 0.32, 180));
    const chartWidth = Math.max(viewportWidth,
      viewportWidth + Math.max(0, chartTimeline.length - 1) * chartNoteSpacing);
    const chartHeight = els.exerciseChartWindow.clientHeight || 240;
    const pitchTop = 62;
    const pitchBottom = 8;
    const pitchHeight = Math.max(1, chartHeight - pitchTop - pitchBottom);
    els.exercisePitchAxis.replaceChildren();
    els.exerciseChart.querySelectorAll(".exercise-chart-line").forEach(function (line) { line.remove(); });
    els.exercisePitchAxis.style.gridTemplateRows = "repeat(" + rowCount + ", minmax(0, 1fr))";
    els.exercisePitchAxis.style.paddingTop = pitchTop + "px";
    els.exercisePitchAxis.style.paddingBottom = pitchBottom + "px";
    for (let midi = high; midi >= low; midi -= 1) {
      const label = document.createElement("span");
      label.textContent = MusicTheory.midiToNote(midi);
      els.exercisePitchAxis.appendChild(label);
      const line = document.createElement("div");
      line.className = "exercise-chart-line";
      line.style.top = (pitchTop + (high - midi) / range * pitchHeight) + "px";
      els.exerciseChart.appendChild(line);
    }
    els.exerciseChart.style.width = chartWidth + "px";
    els.exerciseChart.style.height = "100%";
    els.exerciseChartScroll.scrollLeft = 0;
    els.exerciseChartNotes.replaceChildren();
    els.exerciseChordTrack.replaceChildren();
    chartSections.forEach(function (section) {
      const sectionLabel = document.createElement("div");
      sectionLabel.className = "exercise-chord-section";
      sectionLabel.dataset.startEvent = String(section.startEvent);
      sectionLabel.dataset.endEvent = String(section.endEvent);
      sectionLabel.style.left = chartPosition(section.startEvent) + "px";
      sectionLabel.style.width = Math.max(chartNoteSpacing,
        (section.endEvent - section.startEvent) * chartNoteSpacing) + "px";
      sectionLabel.textContent = section.keyLabel;
      els.exerciseChordTrack.appendChild(sectionLabel);
    });
    chartChordEvents.forEach(function (event) {
      const chord = document.createElement("div");
      chord.className = "exercise-chord-block " + event.kind + (event.transition ? " transition" : "");
      chord.dataset.startEvent = String(event.startEvent);
      chord.dataset.endEvent = String(event.endEvent);
      chord.style.left = chartPosition(event.startEvent) + "px";
      chord.style.width = Math.max(chartNoteSpacing,
        (event.endEvent - event.startEvent) * chartNoteSpacing) + "px";
      chord.textContent = event.label;
      const chordDetails = event.fullName + " · " +
        event.midis.map(function (midi) { return MusicTheory.midiToNote(midi); }).join(", ");
      chord.title = event.kind === "transition-from"
        ? "Hợp âm của tông hiện tại: " + chordDetails
        : event.kind === "transition-to"
          ? "Hợp âm của tông mới trước cụm nhạc " + event.targetNote + ": " + chordDetails
          : "Hợp âm " + (event.kind === "opening" ? "mở đầu" : "kết thúc") + ": " + chordDetails;
      els.exerciseChordTrack.appendChild(chord);
    });
    chartTimeline.forEach(function (event) {
      if (event.type !== "note") return;
      const note = document.createElement("span");
      note.className = "exercise-note-pill";
      note.dataset.timelineIndex = String(event.timelineIndex);
      note.style.left = chartPosition(event.timelineIndex) + "px";
      note.style.top = (pitchTop + (high - event.midi) / range * pitchHeight) + "px";
      const syllable = exercise.syllables
        ? exercise.syllables[event.phraseNoteIndex % exercise.syllables.length]
        : exercise.syllable || "Ah";
      note.textContent = syllable;
      note.title = MusicTheory.midiToNote(event.midi);
      note.setAttribute("aria-label", MusicTheory.midiToNote(event.midi) + ", hát âm " + syllable);
      els.exerciseChartNotes.appendChild(note);
    });
    const rangeTooNarrow = !exercise.breathing && exercise.offsets.length > 0 && chartPattern.length === 0;
    els.exerciseChartEmpty.textContent = exercise.breathing
      ? "Bài tập thở · thả lỏng và làm theo nhịp hướng dẫn."
      : "Mẫu này rộng hơn quãng giọng hiện tại. Hãy chọn bài có quãng ngắn hơn hoặc điều chỉnh hồ sơ giọng.";
    els.exerciseChartEmpty.hidden = !exercise.breathing && !rangeTooNarrow;
    els.exerciseChartPlayhead.style.left = chartStartX + "px";
    els.exerciseChartPlayhead.hidden = exercise.breathing;
    setCurrentChartNote(-1);
  }

  function getExerciseArrangement(exercise) {
    const bounds = getProfileBounds();
    const safeLow = Math.min(bounds.low, bounds.high);
    const safeHigh = Math.max(bounds.low, bounds.high);
    if (!exercise.offsets.length) return { notes: [], timeline: [], sections: [], chords: [] };
    const minOffset = Math.min.apply(null, exercise.offsets);
    const maxOffset = Math.max.apply(null, exercise.offsets);
    const patternSpan = maxOffset - minOffset;
    const safetyMargin = Math.min(2, Math.floor(Math.max(0, safeHigh - safeLow - patternSpan) / 2));
    const firstRoot = safeLow + safetyMargin - minOffset;
    const maxRoot = Math.min(safeHigh - safetyMargin - maxOffset, firstRoot + 12);
    if (maxRoot < firstRoot) return { notes: [], timeline: [], sections: [], chords: [] };
    const rootSteps = [2, 2, 1, 2, 2, 2, 1];
    const ascendingRoots = [firstRoot];
    let stepIndex = 0;
    while (true) {
      const nextRoot = ascendingRoots[ascendingRoots.length - 1] + rootSteps[stepIndex];
      if (nextRoot > maxRoot) break;
      ascendingRoots.push(nextRoot);
      stepIndex = (stepIndex + 1) % rootSteps.length;
    }
    const roots = ascendingRoots.concat(ascendingRoots.slice(0, -1).reverse());
    const phrase = function (root) {
      return exercise.offsets.map(function (offset) { return root + offset; });
    };
    const notes = [];
    const timeline = [];
    const chords = [];
    const sections = [];
    const addChordEvent = function (patternNotes, kind) {
      const chordRootIndex = Number.isInteger(exercise.chordRootIndex) ? exercise.chordRootIndex : 0;
      const targetNote = patternNotes[chordRootIndex] || patternNotes[0];
      const inferredChord = inferPatternChord(patternNotes, targetNote);
      const chord = {
        type: "chord",
        timelineIndex: timeline.length,
        startEvent: timeline.length,
        endEvent: timeline.length + 1,
        label: inferredChord.label,
        fullName: inferredChord.fullName,
        targetNote: MusicTheory.midiToNote(targetNote),
        midis: inferredChord.midis,
        kind: kind,
        transition: kind === "transition-from" || kind === "transition-to"
      };
      chords.push(chord);
      timeline.push(chord);
    };
    addChordEvent(phrase(firstRoot), "opening");
    timeline.push({
      type: "rest",
      timelineIndex: timeline.length,
      targetNote: MusicTheory.midiToNote(phrase(firstRoot)[0])
    });
    roots.forEach(function (root, phraseIndex) {
      const phraseNotes = phrase(root);
      const phraseStartEvent = timeline.length;
      phraseNotes.forEach(function (midi, phraseNoteIndex) {
        const event = {
          type: "note",
          midi: midi,
          noteIndex: notes.length,
          timelineIndex: timeline.length,
          phraseIndex: phraseIndex,
          phraseNoteIndex: phraseNoteIndex
        };
        notes.push(midi);
        timeline.push(event);
      });
      const chordRootIndex = Number.isInteger(exercise.chordRootIndex) ? exercise.chordRootIndex : 0;
      const phraseRoot = phraseNotes[chordRootIndex] || phraseNotes[0];
      sections.push({
        startEvent: phraseStartEvent,
        endEvent: timeline.length,
        keyLabel: inferPatternChord(phraseNotes, phraseRoot).fullName
      });
      if (phraseIndex >= roots.length - 1) return;
      addChordEvent(phrase(root), "transition-from");
      const nextPhrase = phrase(roots[phraseIndex + 1]);
      addChordEvent(nextPhrase, "transition-to");
      timeline.push({
        type: "rest",
        timelineIndex: timeline.length,
        targetNote: MusicTheory.midiToNote(nextPhrase[0])
      });
    });
    addChordEvent(phrase(roots[roots.length - 1]), "closing");
    return {
      notes: notes,
      timeline: timeline,
      sections: sections,
      chords: chords
    };
  }

  function renderExerciseDescription() {
    const exercise = getSelectedExercise();
    const bounds = getProfileBounds();
    const arrangement = exercise.breathing ? null : getExerciseArrangement(exercise);
    const rangeDescription = profile
      ? "Quãng giọng đã lưu: " + MusicTheory.midiToNote(bounds.low) + "–" + MusicTheory.midiToNote(bounds.high) + "."
      : "Đang dùng quãng mặc định " + MusicTheory.midiToNote(bounds.low) + "–" +
        MusicTheory.midiToNote(bounds.high) + "; hãy đo hoặc nhập quãng giọng để cá nhân hóa.";
    const exerciseNotes = arrangement ? arrangement.notes : [];
    const exerciseRangeDescription = exerciseNotes.length
      ? " Nốt bài này: " + MusicTheory.midiToNote(Math.min.apply(null, exerciseNotes)) + "–" +
        MusicTheory.midiToNote(Math.max.apply(null, exerciseNotes)) + "."
      : arrangement
        ? " Mẫu này rộng hơn quãng giọng hiện tại nên không phát để tránh ép giọng."
        : "";
    activeChordMidis = [];
    els.exerciseScreen.classList.toggle("is-breathing", exercise.breathing);
    els.breathworkPlayer.hidden = !exercise.breathing;
    els.breathworkStage.hidden = true;
    els.breathworkIntro.hidden = false;
    els.breathworkTransport.hidden = true;
    els.breathworkCheck.hidden = true;
    els.breathworkStart.textContent = "Bắt đầu bài tập";
    els.breathworkInstructions.textContent = exercise.breathing
      ? "Ngồi thẳng, thả lỏng vai. Hít vào " + exercise.breathInSeconds +
        " giây rồi thở ra nhẹ nhàng trong " + exercise.breathOutSeconds + " giây. Dừng lại nếu thấy khó chịu."
      : "Ngồi thẳng, thả lỏng vai và làm theo nhịp thở trên màn hình.";
    els.breathworkProgressFill.style.width = "0%";
    els.breathworkProgress.setAttribute("aria-valuenow", "0");
    els.breathworkTime.textContent = "00:00";
    els.exerciseDescription.textContent = exercise.description + (exercise.breathing
      ? ""
      : " " + rangeDescription + exerciseRangeDescription +
        " Hợp âm được nhận diện từ các nốt trong mẫu và phát đúng cao độ; sau hợp âm chuyển sẽ có một nhịp chờ trước khi cụm nhạc tiếp theo bắt đầu.");
    els.exerciseScreenTitle.textContent = exercise.name;
    renderExerciseChart();
    if (exercise.breathing) {
      activeTargetMidi = null;
      els.exerciseTargetNote.textContent = "Thở";
    } else {
      activeTargetMidi = chartPattern.length ? chartPattern[0] : null;
      els.exerciseTargetNote.textContent = activeTargetMidi === null ? "—" : MusicTheory.midiToNote(activeTargetMidi);
    }
    renderKeyboard();
    updateKeyboard();
  }

  function updateExerciseFeedback(pitch) {
    if (!pitch || activeTargetMidi === null) return;
    const targetFrequency = MusicTheory.midiToFrequency(activeTargetMidi);
    const cents = Math.round(1200 * Math.log2(pitch.frequency / targetFrequency));
    const label = (cents > 0 ? "+" : "") + cents + "¢";
    els.exercisePitchFeedback.className = "exercise-feedback";
    if (Math.abs(cents) <= 35) {
      els.exercisePitchFeedback.textContent = "Đúng cao độ · " + label;
      els.exercisePitchFeedback.classList.add("on-pitch");
    } else if (Math.abs(cents) <= 100) {
      els.exercisePitchFeedback.textContent = (cents < 0 ? "Hơi thấp · " : "Hơi cao · ") + label;
      els.exercisePitchFeedback.classList.add("near-pitch");
    } else {
      els.exercisePitchFeedback.textContent = (cents < 0 ? "Thấp hơn mẫu · " : "Cao hơn mẫu · ") + label;
      els.exercisePitchFeedback.classList.add("off-pitch");
    }
  }

  function openExerciseScreen() {
    const exercise = getSelectedExercise();
    els.exerciseScreen.classList.toggle("is-breathing", Boolean(exercise && exercise.breathing));
    els.breathworkPlayer.hidden = !(exercise && exercise.breathing);
    els.exerciseScreen.hidden = false;
    document.body.classList.add("vocal-exercise-open");
    renderExerciseChart();
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        if (els.exerciseScreen.hidden) return;
        renderExerciseChart();
        els.exercisePlay.focus();
      });
    });
  }

  function closeExerciseScreen() {
    if (els.exerciseScreen.hidden) return;
    stopExercise();
    if (pitchEngine.active) pitchEngine.stop();
    els.exerciseMic.textContent = "Bật micro";
    els.exerciseScreen.hidden = true;
    document.body.classList.remove("vocal-exercise-open");
    const selectedCard = Array.from(els.exerciseLibraryList.querySelectorAll("[data-exercise-id]"))
      .find(function (card) { return card.dataset.exerciseId === els.exerciseSelect.value; });
    const focusTarget = exerciseReturnFocus && exerciseReturnFocus.isConnected && !exerciseReturnFocus.closest("[hidden]")
      ? exerciseReturnFocus
      : selectedCard && selectedCard.isConnected && !selectedCard.closest("[hidden]")
        ? selectedCard
        : Array.from(els.vocalTabs).find(function (tab) {
          return tab.dataset.vocalTab === (selectedLessonId ? "today" : "exercises");
        }) || els.vocalTabs[0];
    exerciseReturnFocus = null;
    focusTarget.focus();
  }

  function animateChartPlayhead(fromIndex, toIndex, duration, generation) {
    if (chartFrameId) window.cancelAnimationFrame(chartFrameId);
    const start = performance.now();
    const from = fromIndex * chartNoteSpacing;
    const to = toIndex * chartNoteSpacing;
    const animate = function (now) {
      if (generation !== exerciseGeneration) return;
      const progressValue = Math.min(1, (now - start) / duration);
      els.exerciseChartScroll.scrollLeft = from + (to - from) * progressValue;
      if (progressValue < 1) chartFrameId = window.requestAnimationFrame(animate);
      else chartFrameId = 0;
    };
    chartFrameId = window.requestAnimationFrame(animate);
  }

  function formatBreathTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;
    return String(minutes).padStart(2, "0") + ":" + String(remaining).padStart(2, "0");
  }

  function stopBreathing(completed) {
    if (breathTimer) window.clearInterval(breathTimer);
    breathTimer = 0;
    breathRunning = false;
    breathPhase = "";
    exerciseFinished = Boolean(completed);
    const exercise = getSelectedExercise();
    els.exerciseStop.disabled = true;
    els.exercisePlay.disabled = false;
    els.exercisePlay.textContent = exerciseFinished ? "Phát lại" : "Bắt đầu";
    els.exerciseLiveDot.classList.remove("active");
    els.breathworkStage.hidden = true;
    els.breathworkTransport.hidden = true;
    els.breathworkIntro.hidden = false;
    els.breathworkOrb.classList.remove("inhale", "exhale");
    els.breathworkProgressFill.style.width = completed ? "100%" : "0%";
    els.breathworkProgress.setAttribute("aria-valuenow", completed ? "100" : "0");
    els.breathworkTime.textContent = "00:00";
    els.breathworkInstructions.textContent = completed
      ? "Hoàn thành bài tập. Hãy thả lỏng và trở lại nhịp thở tự nhiên."
      : "Ngồi thẳng, thả lỏng vai. Hít vào " + exercise.breathInSeconds +
        " giây rồi thở ra nhẹ nhàng trong " + exercise.breathOutSeconds + " giây.";
    els.breathworkStart.textContent = completed ? "Luyện lại" : "Bắt đầu bài tập";
    els.breathworkCheck.hidden = !completed || !selectedLessonId;
    els.breathworkCheck.disabled = !selectedLessonId;
    els.exerciseStatus.textContent = completed
      ? "Đã hoàn thành bài tập thở. Hãy nghỉ nếu bạn thấy choáng."
      : "Đã dừng bài tập thở.";
  }

  function startBreathing() {
    stopExercise();
    const exercise = getSelectedExercise();
    const inhaleSeconds = exercise.breathInSeconds || 4;
    const exhaleSeconds = exercise.breathOutSeconds || 6;
    const durationSeconds = exercise.breathDurationSeconds || 60;
    const cycleSeconds = inhaleSeconds + exhaleSeconds;
    exerciseFinished = false;
    els.lessonCheck.disabled = true;
    breathRunning = true;
    breathPhase = "";
    els.exercisePlay.disabled = true;
    els.exercisePlay.textContent = "Đang luyện…";
    breathStartedAt = Date.now();
    els.exerciseStop.disabled = false;
    els.exerciseLiveDot.classList.add("active");
    els.breathworkIntro.hidden = true;
    els.breathworkStage.hidden = false;
    els.breathworkTransport.hidden = false;
    els.breathworkInstructions.textContent =
      "Hít vào nhẹ nhàng trong " + inhaleSeconds + " giây, sau đó thở ra trong " +
      exhaleSeconds + " giây. Giữ thả lỏng vai.";
    els.exerciseStatus.textContent = "Hít vào nhẹ nhàng trong " + inhaleSeconds +
      " giây, sau đó thở ra trong " + exhaleSeconds + " giây. Giữ thả lỏng vai.";
    const update = function () {
      const elapsed = Math.floor((Date.now() - breathStartedAt) / 1000);
      if (elapsed >= durationSeconds) {
        stopBreathing(true);
        els.lessonCheck.disabled = !selectedLessonId;
        return;
      }
      const phase = elapsed % cycleSeconds;
      const inhale = phase < inhaleSeconds;
      const phaseName = inhale ? "inhale" : "exhale";
      const phaseDuration = inhale ? inhaleSeconds : exhaleSeconds;
      const phaseRemaining = inhale ? inhaleSeconds - phase : cycleSeconds - phase;
      if (phaseName !== breathPhase) {
        breathPhase = phaseName;
        els.breathworkOrb.classList.remove("inhale", "exhale");
        els.breathworkOrb.style.setProperty("--breath-phase-duration", phaseDuration + "s");
        void els.breathworkOrb.offsetWidth;
        els.breathworkOrb.classList.add(phaseName);
      }
      els.breathworkPhase.textContent = inhale ? "Hít vào" : "Thở ra";
      els.breathworkSyllable.textContent = inhale ? "" : exercise.staccatoBreath ? "tss · tss" : "sss";
      els.breathworkTime.textContent = formatBreathTime(phaseRemaining);
      const progress = Math.min(100, Math.round((elapsed / durationSeconds) * 100));
      els.breathworkProgressFill.style.width = progress + "%";
      els.breathworkProgress.setAttribute("aria-valuenow", String(progress));
      els.exercisePitchFeedback.className = "exercise-feedback";
      els.exercisePitchFeedback.textContent = inhale
        ? "Hít vào · " + phaseRemaining + " giây"
        : (exercise.staccatoBreath ? "Thở ra thành nhịp nhẹ · " : "Thở ra · ") +
          phaseRemaining + " giây";
    };
    update();
    breathTimer = window.setInterval(update, 250);
  }

  function playReferenceNote(midi, generation) {
    if (!window.VocalTrainingAudio) {
      return Promise.reject(new Error("Không tìm thấy bộ phát sample piano của ứng dụng."));
    }
    return window.VocalTrainingAudio.playNote(midi, function () {
      return generation === exerciseGeneration;
    });
  }

  function stopExercise() {
    exerciseGeneration += 1;
    if (chartFrameId) window.cancelAnimationFrame(chartFrameId);
    chartFrameId = 0;
    exerciseTimers.forEach(function (timer) { window.clearTimeout(timer); });
    exerciseTimers = [];
    els.exerciseChartScroll.scrollLeft = 0;
    exerciseAudioEndsAt = 0;
    activeChordMidis = [];
    if (window.VocalTrainingAudio) window.VocalTrainingAudio.stop();
    if (breathRunning) stopBreathing();
    els.exerciseStop.disabled = true;
    els.exercisePlay.disabled = false;
    els.exercisePlay.textContent = "Bắt đầu";
    els.exerciseLiveDot.classList.remove("active");
    updateKeyboard();
  }

  function finishExerciseRun(generation, exercise) {
    if (generation !== exerciseGeneration) return;
    exerciseFinished = true;
    if (window.VocalTrainingAudio) window.VocalTrainingAudio.stop();
    els.exerciseLiveDot.classList.remove("active");
    els.exerciseStop.disabled = true;
    els.exercisePlay.disabled = false;
    els.exercisePlay.textContent = "Phát lại";
    els.lessonCheck.disabled = !selectedLessonId;
    els.exerciseStatus.textContent = exercise.breathing
    ? "Đã hoàn thành một phút thở cơ hoành. Hãy nghỉ nếu thấy chóng mặt."
    : "Bài tập đã kết thúc. Bạn có thể xác nhận hoàn thành sau khi luyện xong.";
  }

  function playExerciseNote(timeline, index, generation, exercise) {
    if (generation !== exerciseGeneration) return;
    if (index >= timeline.length) {
      finishExerciseRun(generation, exercise);
      return;
    }
    const event = timeline[index];
    setCurrentChartNote(index);
    els.exerciseChartPlayhead.hidden = false;
    let notePromise = Promise.resolve(0);
    let chordPromise = Promise.resolve(0);
    if (event.type === "chord") {
      activeTargetMidi = null;
      activeChordMidis = event.midis;
      els.exerciseTargetNote.textContent = event.label;
      els.exercisePitchFeedback.className = "exercise-feedback";
      els.exercisePitchFeedback.textContent = event.kind === "closing"
        ? "Kết thúc với hợp âm chủ."
        : event.kind === "opening"
          ? "Hãy nghe hợp âm mở đầu được tạo từ các nốt của mẫu."
          : "Hãy nghe hợp âm chuyển tông trước cụm nhạc tiếp theo.";
      if (event.kind === "opening") {
        els.exerciseStatus.textContent = "Hợp âm mở đầu · " + event.label + " → " + event.targetNote + ".";
      } else if (event.kind === "transition-from") {
        const nextChord = timeline[index + 1];
        els.exerciseStatus.textContent = "Chuyển tông · " + event.label + " → " +
          (nextChord && nextChord.type === "chord" ? nextChord.label : event.targetNote) + ".";
      } else if (event.kind === "transition-to") {
        els.exerciseStatus.textContent = "Tông mới · " + event.label + " → cụm nhạc " + event.targetNote + ".";
      } else {
        els.exerciseStatus.textContent = "Hợp âm kết thúc · " + event.label + ".";
      }
      updateKeyboard();
      if (referenceAudioEnabled) {
        chordPromise = window.VocalTrainingAudio && typeof window.VocalTrainingAudio.playChord === "function"
          ? window.VocalTrainingAudio.playChord(event.midis, function () {
            return generation === exerciseGeneration;
          })
          : Promise.reject(new Error("Bộ phát piano chưa hỗ trợ hợp âm."));
      }
    } else if (event.type === "rest") {
      activeTargetMidi = null;
      els.exerciseTargetNote.textContent = "—";
      els.exercisePitchFeedback.className = "exercise-feedback";
      els.exercisePitchFeedback.textContent = "Chuẩn bị cụm nhạc bắt đầu ở nốt " + event.targetNote + ".";
      els.exerciseStatus.textContent = "Đợi hợp âm ngân xong · cụm nhạc bắt đầu ở nốt " + event.targetNote + " sau nhịp nghỉ này.";
      updateKeyboard();
    } else {
      activeTargetMidi = event.midi;
      els.exerciseTargetNote.textContent = MusicTheory.midiToNote(event.midi);
      els.exercisePitchFeedback.className = "exercise-feedback";
      els.exercisePitchFeedback.textContent = "Hãy hát theo nốt mẫu khi nghe thấy.";
      if (event.phraseNoteIndex === 0) {
        els.exerciseStatus.textContent = "Cụm nhạc bắt đầu ở nốt " + MusicTheory.midiToNote(event.midi) + ".";
      }
      updateKeyboard();
      if (metronomeEnabled && window.VocalTrainingAudio && window.VocalTrainingAudio.playClick) {
        window.VocalTrainingAudio.playClick(event.noteIndex % 4 === 0, function () {
          return generation === exerciseGeneration;
        }).catch(function (error) {
          if (generation === exerciseGeneration) {
            els.exerciseStatus.textContent = "Không phát được máy đếm nhịp: " + error.message;
          }
        });
      }
      if (referenceAudioEnabled) notePromise = playReferenceNote(event.midi, generation);
    }
    Promise.all([notePromise, chordPromise]).then(function (durations) {
      if (generation !== exerciseGeneration) return;
      if (durations[0] === null) return;
      const scheduledDuration = Math.max(
        Number.isFinite(durations[0]) ? durations[0] : 0,
        Number.isFinite(durations[1]) ? durations[1] : 0
      );
      if (scheduledDuration > 0) {
        exerciseAudioEndsAt = Math.max(exerciseAudioEndsAt,
          performance.now() + scheduledDuration * 1000);
      }
      animateChartPlayhead(index, Math.min(index + 1, timeline.length - 1),
        EXERCISE_NOTE_DURATION_SECONDS * 1000, generation);
      const isLastEvent = index === timeline.length - 1;
      const delaySeconds = isLastEvent
        ? Math.max(EXERCISE_NOTE_DURATION_SECONDS,
          Math.max(0, exerciseAudioEndsAt - performance.now()) / 1000 + 0.02)
        : EXERCISE_NOTE_DURATION_SECONDS;
      const timer = window.setTimeout(function () {
        playExerciseNote(timeline, index + 1, generation, exercise);
      }, delaySeconds * 1000);
      exerciseTimers.push(timer);
    }).catch(function (error) {
      if (generation !== exerciseGeneration) return;
      els.exerciseStatus.textContent = "Không phát được âm piano mẫu: " + error.message;
      stopExercise();
    });
  }

  function playExercise() {
    const exercise = getSelectedExercise();
    stopExercise();
    exerciseFinished = false;
    chartArrangement = getExerciseArrangement(exercise);
    chartPattern = chartArrangement.notes;
    chartTimeline = chartArrangement.timeline;
    chartSections = chartArrangement.sections;
    chartChordEvents = chartArrangement.chords;
    els.lessonCheck.disabled = true;
    els.exercisePlay.disabled = true;
    els.exercisePlay.textContent = "Đang luyện…";
    if (exercise.breathing) {
      startBreathing();
      return;
    }
    const timeline = chartTimeline;
    if (!timeline.length) {
      els.exercisePlay.disabled = false;
      els.exercisePlay.textContent = "Bắt đầu";
      els.exerciseStatus.textContent = "Quãng giọng hiện tại chưa đủ rộng cho mẫu này. Hãy chọn bài khác hoặc đo lại quãng giọng.";
      return;
    }
    els.exerciseStop.disabled = false;
    els.exerciseLiveDot.classList.add("active");
    els.exercisePitchFeedback.className = "exercise-feedback";
    const generation = exerciseGeneration;
    const beginPlayback = function () {
      if (generation !== exerciseGeneration) return;
      els.exerciseStatus.textContent = "Thanh chạy cố định · nốt di chuyển từ phải sang trái · hợp âm chuyển tông phát giữa các cụm nhạc.";
      playExerciseNote(timeline, 0, generation, exercise);
    };
    if (referenceAudioEnabled && window.VocalTrainingAudio &&
      typeof window.VocalTrainingAudio.prepareNotes === "function") {
      els.exerciseStatus.textContent = "Đang chuẩn bị âm piano mẫu…";
      const sampleMidis = chartPattern.concat(chartChordEvents.reduce(function (all, event) {
        return all.concat(event.midis);
      }, []));
      window.VocalTrainingAudio.prepareNotes(sampleMidis, function () {
        return generation === exerciseGeneration;
      }).then(beginPlayback).catch(function (error) {
        if (generation !== exerciseGeneration) return;
        els.exerciseStatus.textContent = "Không tải được âm piano mẫu: " + error.message;
        stopExercise();
      });
    } else {
      beginPlayback();
    }
  }

  function updateRangeButtons() {
    const running = rangeTimer !== 0;
    els.rangeStart.hidden = running || rangeStage === "high" && rangeCapture.low !== null;
    els.rangeNext.hidden = running || rangeCapture.low === null || rangeCapture.high !== null;
    els.rangeStop.hidden = !running;
    els.rangeStepLabel.textContent = rangeStage === "high" || rangeCapture.low !== null ? "Bước 2 / 2" : "Bước 1 / 2";
    els.rangeTestStageLabel.textContent = rangeStage === "high" ? "NỐT CAO" : "NỐT THẤP";
    els.rangeTestInstruction.textContent = els.rangeInstructions.textContent;
    els.rangeTestAction.disabled = rangeTimer === -1;
    if (running) {
      els.rangeTestAction.textContent = rangeStage === "high" ? "Hoàn tất nốt cao" : "Hoàn tất nốt thấp";
    } else if (rangeStage === "low" && rangeCapture.low !== null) {
      els.rangeTestAction.textContent = "Tiếp tục đo nốt cao";
    } else {
      els.rangeTestAction.textContent = rangeStage === "high" ? "Thử lại nốt cao" : "Thử lại nốt thấp";
    }
    els.rangeTestStatus.textContent = els.rangeStatus.textContent;
  }

  async function startRangeStage(stage) {
    const runId = ++rangeRunId;
    rangeStage = stage;
    rangeTimer = -1;
    stableNote = null;
    stableFrames = 0;
    if (stage === "low") {
      rangeVisualHistory = [];
      rangeVisualLastMidi = null;
      rangeVisualLastAt = 0;
      els.rangeTestRoll.querySelectorAll(".range-test-dot").forEach(function (dot) { dot.remove(); });
    }
    els.rangeTestScreen.hidden = false;
    els.rangeTestLive.hidden = false;
    els.rangeTestSummary.hidden = true;
    document.body.classList.add("vocal-range-test-open");
    els.rangeTestCurrentNote.textContent = "—";
    els.rangeTestFrequency.textContent = "Đang chờ micro";
    els.rangeInstructions.textContent = stage === "low"
      ? "Hát nhẹ các nốt trầm thoải mái trong 12 giây. Không cố gắng quá sức hoặc thì thầm."
      : "Hát nhẹ các nốt cao thoải mái trong 12 giây. Dừng lại nếu thấy căng hoặc đau.";
    els.rangeStatus.textContent = "Đang yêu cầu quyền truy cập micro…";
    updateRangeButtons();
    focusRangeTestPitch(stage === "low" ? 48 : 72);
    try {
      await pitchEngine.start();
      if (runId !== rangeRunId) {
        await pitchEngine.stop();
        return;
      }
      els.rangeStatus.textContent = "Đang nghe. Hãy hát các nốt thoải mái và giữ đều mỗi nốt khoảng một giây.";
      rangeTimer = window.setTimeout(function () { finishRangeStage(); }, 12000);
      updateRangeButtons();
    } catch (error) {
      rangeTimer = 0;
      els.rangeStatus.textContent = "Không thể mở micro: " + error.message;
      updateRangeButtons();
    }
  }

  async function finishRangeStage() {
    if (rangeTimer === 0) return;
    rangeRunId += 1;
    if (rangeTimer > 0) window.clearTimeout(rangeTimer);
    rangeTimer = 0;
    await pitchEngine.stop();
    updateRangeButtons();
    if (rangeStage === "low") {
      if (rangeCapture.low === null) {
        els.rangeStatus.textContent = "Chưa phát hiện được nốt trầm ổn định. Hãy thử lại ở nơi yên tĩnh hơn.";
        rangeCapture = { low: null, high: null };
        els.detectedLow.textContent = "—";
        els.rangeTestLow.textContent = "—";
        els.rangeStart.hidden = false;
        updateRangeButtons();
        return;
      }
      els.rangeStatus.textContent = "Đã lưu nốt thấp thoải mái. Khi sẵn sàng, hãy tiếp tục với nốt cao.";
      els.rangeNext.textContent = "Tiếp tục với nốt cao";
      els.rangeNext.hidden = false;
      updateRangeButtons();
      return;
    }
    if (rangeCapture.high === null || rangeCapture.high < rangeCapture.low + 3) {
      els.rangeStatus.textContent = "Nốt cao quá gần nốt thấp. Hãy thử lại nhẹ nhàng hoặc tự nhập quãng giọng.";
      rangeStage = "high";
      rangeCapture.high = null;
      els.detectedHigh.textContent = "—";
      els.rangeTestHigh.textContent = "—";
      els.rangeNext.textContent = "Thử lại nốt cao";
      els.rangeNext.hidden = false;
      updateRangeButtons();
      return;
    }
    const previousProfile = profile ? { low: profile.low, high: profile.high } : null;
    saveProfile(rangeCapture.low, rangeCapture.high, "micro");
    els.rangeStatus.textContent = "Đã đo xong quãng giọng. Đây là kết quả ước tính; hãy luôn luyện tập thoải mái.";
    els.rangeInstructions.textContent = "Đã đo xong. Các bài tập sẽ được điều chỉnh theo quãng giọng đã lưu.";
    els.rangeTestStatus.textContent = els.rangeStatus.textContent;
    showRangeTestSummary(previousProfile);
  }

  function closeRangeTestScreen() {
    if (rangeTimer !== 0) {
      rangeRunId += 1;
      if (rangeTimer > 0) window.clearTimeout(rangeTimer);
      rangeTimer = 0;
      pitchEngine.stop();
    }
    rangeCapture = { low: null, high: null };
    rangeStage = "idle";
    els.rangeTestScreen.hidden = true;
    els.rangeDetails.open = false;
    document.body.classList.remove("vocal-range-test-open");
    updateRangeButtons();
  }

  function updateRangeOverview(previewRange) {
    const currentRange = previewRange || profile;
    const isMeasured = Boolean(currentRange && Number.isFinite(currentRange.low) &&
      Number.isFinite(currentRange.high) && currentRange.high > currentRange.low);
    els.rangeLowSlider.parentElement.classList.toggle("has-range", isMeasured);
    if (!isMeasured) {
      els.rangeDisplay.textContent = "—";
      els.rangeOctaveCount.textContent = "—";
      els.rangeLastMeasured.textContent = "Hãy đo quãng giọng để bắt đầu";
      els.rangeLowLabel.textContent = "—";
      els.rangeHighLabel.textContent = "—";
      els.rangeLowSlider.disabled = true;
      els.rangeHighSlider.disabled = true;
      els.rangeSliderFill.style.left = "0%";
      els.rangeSliderFill.style.width = "0%";
      els.rangeVoiceType.textContent = "Chưa đo";
      els.statsRangeSpan.textContent = "—";
      els.rangeFocusLow.disabled = true;
      els.rangeFocusHigh.disabled = true;
      els.rangeShare.disabled = true;
      els.rangeStart.textContent = "Đo quãng giọng";
    } else {
      const lowNote = MusicTheory.midiToNote(currentRange.low);
      const highNote = MusicTheory.midiToNote(currentRange.high);
      const lowPercent = ((currentRange.low - 36) / (84 - 36)) * 100;
      const highPercent = ((currentRange.high - 36) / (84 - 36)) * 100;
      const octaveCount = ((currentRange.high - currentRange.low) / 12).toFixed(1);
      const typeKey = previewRange ? classifyVoice(currentRange.low, currentRange.high) : profile.voiceType;
      const type = typeKey && VOICE_TYPES[typeKey] ? VOICE_TYPES[typeKey].label : "Chưa phân loại";
      els.rangeDisplay.textContent = lowNote + " – " + highNote;
      els.rangeOctaveCount.textContent = octaveCount;
      els.rangeLowLabel.textContent = lowNote;
      els.rangeHighLabel.textContent = highNote;
      els.rangeLowSlider.value = String(currentRange.low);
      els.rangeHighSlider.value = String(currentRange.high);
      els.rangeLowSlider.min = "36";
      els.rangeLowSlider.max = "84";
      els.rangeHighSlider.min = "36";
      els.rangeHighSlider.max = "84";
      els.rangeLowSlider.disabled = false;
      els.rangeHighSlider.disabled = false;
      els.rangeSliderFill.style.left = lowPercent + "%";
      els.rangeSliderFill.style.width = (highPercent - lowPercent) + "%";
      els.rangeVoiceType.textContent = type;
      els.statsRangeSpan.textContent = (currentRange.high - currentRange.low) + " bán cung";
      els.rangeFocusLow.disabled = false;
      els.rangeFocusHigh.disabled = false;
      els.rangeShare.disabled = false;
      els.rangeStart.textContent = "Đo lại";
      const savedAtTime = !previewRange && profile.savedAt ? Date.parse(profile.savedAt) : NaN;
      if (!previewRange && Number.isFinite(savedAtTime)) {
        const elapsedMinutes = Math.max(0, Math.floor((Date.now() - savedAtTime) / 60000));
        const age = elapsedMinutes < 1 ? "Vừa xong"
          : elapsedMinutes < 60 ? elapsedMinutes + " phút trước"
            : elapsedMinutes < 1440 ? Math.floor(elapsedMinutes / 60) + " giờ trước"
              : Math.floor(elapsedMinutes / 1440) + " ngày trước";
        els.rangeLastMeasured.textContent = age;
      } else if (!previewRange) {
        els.rangeLastMeasured.textContent = "Quãng giọng đã lưu";
      }
    }
    els.rangeUndo.disabled = !rangeUndoProfile;
    els.rangeVoiceBars.replaceChildren();
    Object.keys(VOICE_TYPES).forEach(function (key, index) {
      const bar = document.createElement("span");
      bar.className = "range-voice-bar" + (isMeasured && key === (previewRange
        ? classifyVoice(currentRange.low, currentRange.high) : profile.voiceType) ? " active" : "");
      bar.style.setProperty("--bar-width", (42 + index * 9) + "%");
      els.rangeVoiceBars.appendChild(bar);
    });
  }

  function saveProfile(low, high, source) {
    if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) {
      els.rangeStatus.textContent = "Quãng giọng không hợp lệ. Nốt cao phải cao hơn nốt thấp.";
      return;
    }
    const voiceType = classifyVoice(low, high);
    const previous = profile;
    if (previous && (previous.low !== low || previous.high !== high)) rangeUndoProfile = previous;
    profile = { low: low, high: high, voiceType: voiceType, source: source, savedAt: new Date().toISOString() };
    if (!previous || previous.low !== low || previous.high !== high) {
      const change = previous
        ? ((low < previous.low ? "Thấp hơn " + MusicTheory.midiToNote(low) : "") +
          (high > previous.high ? " · Cao hơn " + MusicTheory.midiToNote(high) : "")).trim()
        : "Lần đo đầu tiên";
      progress.history.unshift({ date: new Date().toLocaleDateString(), low: low, high: high, change: change });
      progress.history = progress.history.slice(0, 8);
      saveProgress();
    }
    localStorage.setItem(STORAGE_PROFILE, JSON.stringify(profile));
    els.detectedLow.textContent = MusicTheory.midiToNote(low);
    els.detectedHigh.textContent = MusicTheory.midiToNote(high);
    updateRangeOverview();
    renderProfile();
  }

  function renderProfile() {
    if (!profile) {
      els.profileBadge.textContent = "Chưa có hồ sơ giọng";
      els.profileBadge.dataset.voiceType = "";
      els.rangeResult.hidden = true;
      updateRangeOverview();
      renderMatchers();
      renderRoadmap();
      renderRangeHistory();
      return;
    }
    const type = profile.voiceType && VOICE_TYPES[profile.voiceType]
      ? VOICE_TYPES[profile.voiceType].label : "Chưa phân loại";
    els.profileBadge.textContent = type + " · " + MusicTheory.midiToNote(profile.low) + "–" + MusicTheory.midiToNote(profile.high);
    els.profileBadge.dataset.voiceType = profile.voiceType || "";
    els.rangeResult.hidden = false;
    els.rangeSummary.textContent = MusicTheory.midiToNote(profile.low) + " – " + MusicTheory.midiToNote(profile.high);
    els.rangeTypeSummary.textContent = type + " (ước tính theo cao độ; âm vực thoải mái cũng rất quan trọng).";
    updateRangeOverview();
    els.detectedLow.textContent = MusicTheory.midiToNote(profile.low);
    els.detectedHigh.textContent = MusicTheory.midiToNote(profile.high);
    if (profile.low >= Number(els.manualLow.options[0].value) &&
      profile.low <= Number(els.manualLow.options[els.manualLow.options.length - 1].value)) {
      els.manualLow.value = String(profile.low);
    }
    if (profile.high >= Number(els.manualHigh.options[0].value) &&
      profile.high <= Number(els.manualHigh.options[els.manualHigh.options.length - 1].value)) {
      els.manualHigh.value = String(profile.high);
    }
    renderMatchers();
    renderRoadmap();
    renderRangeHistory();
    renderExerciseDescription();
  }

  function overlapRatio(range, bounds) {
    const overlap = Math.max(0, Math.min(range[1], bounds.high) - Math.max(range[0], bounds.low));
    return overlap / Math.max(1, range[1] - range[0]);
  }

  function appendMatch(container, primary, secondary, badge) {
    const item = document.createElement("div");
    item.className = "matcher-item";
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = primary;
    const note = document.createElement("small");
    note.textContent = secondary;
    details.append(name, note);
    const label = document.createElement("span");
    label.textContent = badge;
    item.append(details, label);
    container.appendChild(item);
  }

  function renderMatchers() {
    els.matchingArtists.replaceChildren();
    els.matchingSongs.replaceChildren();
    if (!profile) {
      els.matchingArtists.innerHTML = '<span class="matcher-empty">Hãy đo hoặc nhập quãng giọng để xem gợi ý.</span>';
      els.matchingSongs.innerHTML = '<span class="matcher-empty">Gợi ý sẽ xuất hiện sau khi lưu hồ sơ.</span>';
      return;
    }
    const bounds = { low: profile.low, high: profile.high };
    const artists = VOCAL_DATA.artists.map(function (artist) {
      return { item: artist, ratio: overlapRatio(artist.range, bounds) };
    }).filter(function (match) { return match.ratio > 0; })
      .sort(function (a, b) { return b.ratio - a.ratio; }).slice(0, 6);
    if (!artists.length) {
      els.matchingArtists.innerHTML = '<span class="matcher-empty">Chưa có hồ sơ ca sĩ phù hợp với quãng này.</span>';
    }
    artists.forEach(function (match) {
      appendMatch(els.matchingArtists, match.item.name,
        MusicTheory.midiToNote(match.item.range[0]) + "–" + MusicTheory.midiToNote(match.item.range[1]) + " · " + match.item.type,
        "Phù hợp " + Math.round(match.ratio * 100) + "%");
    });
    const songs = VOCAL_DATA.songs.map(function (song) {
      return { item: song, ratio: overlapRatio(song.range, bounds), fits: song.range[0] >= bounds.low && song.range[1] <= bounds.high };
    }).sort(function (a, b) { return Number(b.fits) - Number(a.fits) || b.ratio - a.ratio; });
    const comfortable = songs.filter(function (match) { return match.fits; });
    const suggestions = (comfortable.length ? comfortable : songs.slice(0, 3)).slice(0, 6);
    suggestions.forEach(function (match) {
      appendMatch(els.matchingSongs, match.item.title, match.item.artist + " · " +
        MusicTheory.midiToNote(match.item.range[0]) + "–" + MusicTheory.midiToNote(match.item.range[1]) + " · khoảng nốt tham khảo",
      match.fits ? "Vừa quãng giọng" : "Thử đổi tông");
    });
  }

  function getRoadmapBounds() {
    if (profile) return { low: profile.low, high: profile.high };
    const type = VOICE_TYPES[els.profileBadge.dataset.voiceType] || { low: 48, high: 72 };
    return { low: type.low, high: type.high };
  }

  function getExerciseIdForLesson(lesson) {
    const title = lesson.toLowerCase();
    if (title.includes("thở") || title.includes("phục hồi") || title.includes("nghỉ")) return "breathing";
    if (title.includes("rung môi")) return "lip-trill";
    if (title.includes("luyến giọng")) return "siren";
    if (title.includes("quãng ba")) return "thirds";
    if (title.includes("quãng năm")) return "fifths";
    if (title.includes("âm giai 5 nốt")) return "five-note-major";
    if (title.includes("âm giai thứ")) return "minor-scale";
    if (title.includes("âm giai")) return "major-scale";
    if (title.includes("ngắt tiếng")) return "staccato";
    if (title.includes("bán âm")) return "range-steps";
    if (title.includes("cầu nối") || title.includes("giọng pha")) return "mixed-bridge";
    if (title.includes("giọng đầu") || title.includes("chuyển giọng")) return "head-register";
    if (title.includes("âm trung")) return "chest-register";
    if (title.includes("ngân âm") || title.includes("nguyên âm")) return "humming";
    if (title.includes("rải hợp âm") || title.includes("chuỗi nốt") || title.includes("quãng nhảy")) return "arpeggio";
    return "matching";
  }

  function renderTodayPlan(roadmap) {
    const level = els.skillLevel.value;
    const firstWeek = roadmap[0];
    const lessons = firstWeek.lessons.slice(0, 3);
    const lessonIds = lessons.map(function (_, index) { return level + "-w0-l" + index; });
    const completedCount = lessonIds.filter(function (id) { return progress.completed.includes(id); }).length;
    const nextIndex = lessonIds.findIndex(function (id) { return !progress.completed.includes(id); });
    els.todayPlanCount.textContent = completedCount + "/" + lessons.length + " bài đã hoàn thành hôm nay";
    els.todayNextLabel.textContent = nextIndex < 0
      ? "ĐÃ HOÀN THÀNH HÔM NAY"
      : "TIẾP THEO · " + (nextIndex + 1) + "/" + lessons.length;
    els.todayDailyList.replaceChildren();
    els.todayPlanSteps.replaceChildren();

    roadmap.forEach(function (week, weekIndex) {
      const step = document.createElement("span");
      const weekIds = week.lessons.map(function (_, lessonIndex) {
        return level + "-w" + weekIndex + "-l" + lessonIndex;
      });
      const weekComplete = weekIds.length > 0 && weekIds.every(function (id) {
        return progress.completed.includes(id);
      });
      step.className = "today-plan-step" + (weekComplete ? " complete" : "") +
        (weekIndex === 0 && !weekComplete ? " active" : "");
      step.textContent = String(weekIndex + 1);
      step.title = "Tuần " + (weekIndex + 1);
      els.todayPlanSteps.appendChild(step);
    });

    lessons.forEach(function (lesson, index) {
      const id = lessonIds[index];
      const exerciseId = getExerciseIdForLesson(lesson);
      const exercise = VOCAL_DATA.exercises.find(function (item) { return item.id === exerciseId; });
      const done = progress.completed.includes(id);
      const row = document.createElement("div");
      row.className = "today-daily-item" + (done ? " complete" : "");
      const detail = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = lesson;
      const subtitle = document.createElement("small");
      subtitle.textContent = (exercise ? exercise.category : "Bài tập") + " · 10 phút · Vừa sức";
      detail.append(title, subtitle);
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = done ? "Luyện lại" : "Bắt đầu";
      button.dataset.selectLessonId = id;
      button.dataset.exerciseId = exerciseId;
      button.dataset.lessonTitle = lesson;
      row.append(detail, button);
      els.todayDailyList.appendChild(row);
    });

    if (nextIndex < 0) {
      els.todayNextTitle.textContent = "Bạn đã hoàn thành kế hoạch hôm nay";
      els.todayNextDescription.textContent = "Tuyệt vời! Hãy nghỉ ngơi hoặc khám phá thêm bài tập.";
      els.todayNextStart.disabled = true;
      delete els.todayNextStart.dataset.selectLessonId;
      delete els.todayNextStart.dataset.exerciseId;
      delete els.todayNextStart.dataset.lessonTitle;
      return;
    }

    const lesson = lessons[nextIndex];
    const exerciseId = getExerciseIdForLesson(lesson);
    const exercise = VOCAL_DATA.exercises.find(function (item) { return item.id === exerciseId; });
    els.todayNextTitle.textContent = lesson;
    els.todayNextDescription.textContent = (exercise ? exercise.category : "Bài tập") +
      " · 10 phút · Đã điều chỉnh theo quãng giọng của bạn";
    els.todayNextStart.disabled = false;
    els.todayNextStart.dataset.selectLessonId = lessonIds[nextIndex];
    els.todayNextStart.dataset.exerciseId = exerciseId;
    els.todayNextStart.dataset.lessonTitle = lesson;
  }

  function renderStatsPage() {
    const today = localDateKey(new Date());
    els.statsStreakHero.textContent = progress.streak + " ngày";
    els.statsTodayStatus.textContent = progress.lastPracticeDate === today
      ? "Bạn đã luyện tập hôm nay. Hãy duy trì nhé!"
      : "Hãy hoàn thành một bài tập hôm nay.";
    els.statsRangeNotes.textContent = profile
      ? MusicTheory.midiToNote(profile.low) + " – " + MusicTheory.midiToNote(profile.high)
      : "Chưa đo";
    els.statsRangeSemitones.textContent = profile
      ? String(profile.high - profile.low)
      : "—";
    els.statsRangeVisualFill.style.width = profile
      ? Math.min(100, Math.max(4, ((profile.high - profile.low) / 48) * 100)) + "%"
      : "0%";
    els.statsRangeContext.textContent = !profile
      ? "Hãy đo quãng giọng để bắt đầu theo dõi tiến bộ."
      : progress.history.length > 1
        ? "Bạn đã ghi nhận " + progress.history.length + " lần thay đổi quãng giọng."
        : "Đây là mốc ban đầu. Hãy đo lại sau một tuần.";
    const completedCount = progress.completed.length;
    els.statsChallengeProgress.textContent = Math.min(completedCount, 3) + "/3 bài đã hoàn thành. " +
      (completedCount >= 3 ? "Bạn đã hoàn thành thử thách!" : "Hoàn thành thêm bài để tạo thói quen.");

    const achievements = [
      { title: "Nốt đầu tiên", detail: "Hoàn thành bài tập đầu tiên", icon: "♫", earned: completedCount > 0 },
      { title: "Khám phá quãng giọng", detail: "Lưu hồ sơ quãng giọng", icon: "◉", earned: Boolean(profile) },
      { title: "Bền bỉ một tuần", detail: "Luyện tập 7 ngày liên tiếp", icon: "✦", earned: progress.streak >= 7 }
    ];
    const earnedCount = achievements.filter(function (item) { return item.earned; }).length;
    els.statsAchievementCount.textContent = String(earnedCount);
    els.statsAchievements.replaceChildren();
    achievements.forEach(function (achievement) {
      const item = document.createElement("div");
      item.className = "stats-achievement" + (achievement.earned ? " earned" : " locked");
      const icon = document.createElement("span");
      icon.className = "stats-achievement-icon";
      icon.textContent = achievement.earned ? achievement.icon : "⌑";
      const text = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = achievement.title;
      const detail = document.createElement("small");
      detail.textContent = achievement.detail;
      text.append(title, detail);
      item.append(icon, text);
      els.statsAchievements.appendChild(item);
    });
  }

  function renderRoadmap() {
    const level = els.skillLevel.value;
    const roadmap = VOCAL_DATA.roadmaps[level] || VOCAL_DATA.roadmaps.beginner;
    renderTodayPlan(roadmap);
    const bounds = getRoadmapBounds();
    const span = Math.max(1, bounds.high - bounds.low);
    els.roadmapList.replaceChildren();
    roadmap.forEach(function (week, weekIndex) {
      const section = document.createElement("section");
      section.className = "roadmap-week";
      const heading = document.createElement("h4");
      const title = document.createElement("strong");
      title.textContent = week.title;
      const focus = document.createElement("span");
      focus.textContent = week.focus;
      heading.append(title, focus);
      section.appendChild(heading);
      week.lessons.forEach(function (lesson, lessonIndex) {
        const id = level + "-w" + weekIndex + "-l" + lessonIndex;
        const low = bounds.low + Math.round(span * (0.2 + weekIndex * 0.05 + lessonIndex * 0.012));
        const high = Math.min(bounds.high, low + Math.max(3, Math.round(span * (0.25 + weekIndex * 0.035))));
        const row = document.createElement("div");
        row.className = "roadmap-lesson";
        const name = document.createElement("strong");
        name.textContent = "Ngày " + (lessonIndex + 1) + " · " + lesson;
        const notes = document.createElement("small");
        notes.textContent = MusicTheory.midiToNote(low) + "–" + MusicTheory.midiToNote(high) + " · 10 phút · mức vừa sức";
        const button = document.createElement("button");
        const done = progress.completed.includes(id);
        const selected = selectedLessonId === id;
        button.type = "button";
        button.textContent = selected ? "Đang chọn" : done ? "Luyện lại" : "Chọn bài tập";
        button.setAttribute("aria-pressed", String(selected));
        button.dataset.selectLessonId = id;
        button.dataset.exerciseId = getExerciseIdForLesson(lesson);
        button.dataset.lessonTitle = lesson;
        row.classList.toggle("selected", selected);
        row.append(name, notes, button);
        section.appendChild(row);
      });
      els.roadmapList.appendChild(section);
    });
    els.roadmapProgressCount.textContent = progress.completed.length + " bài hoàn thành";
    els.streak.textContent = "🔥 " + progress.streak + " ngày";
    els.statsCompleted.textContent = String(progress.completed.length);
    els.statsStreak.textContent = progress.streak + " ngày";
    renderStatsPage();
  }

  function localDateKey(date) {
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" +
      String(date.getDate()).padStart(2, "0");
  }

  function completeLesson(id) {
    if (!progress.completed.includes(id)) {
      progress.completed.push(id);
      const today = localDateKey(new Date());
      const yesterdayDate = new Date();
      yesterdayDate.setDate(yesterdayDate.getDate() - 1);
      const yesterday = localDateKey(yesterdayDate);
      if (progress.lastPracticeDate !== today) {
        progress.streak = progress.lastPracticeDate === yesterday ? progress.streak + 1 : 1;
        progress.lastPracticeDate = today;
      }
    }
    saveProgress();
    renderRoadmap();
  }

  function selectRoadmapLesson(button) {
    stopExercise();
    exerciseReturnFocus = button;
    selectedLessonId = button.dataset.selectLessonId;
    exerciseFinished = false;
    els.lessonCheck.hidden = false;
    els.lessonCheck.disabled = true;
    els.exerciseSelect.value = button.dataset.exerciseId;
    const exercise = getSelectedExercise();
    renderExerciseCatalog(exercise.categoryId);
    renderExerciseDescription();
    els.exerciseStatus.textContent = "Đã chọn bài " + button.dataset.lessonTitle +
      ". Luyện xong rồi mới kiểm tra hoàn thành.";
    renderRoadmap();
    openExerciseScreen();
  }

  function saveProgress() {
    localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(progress));
  }

  function renderRangeHistory() {
    els.rangeHistory.replaceChildren();
    els.statsRangeChecks.textContent = String(progress.history.length);
    if (!progress.history.length) {
      const empty = document.createElement("span");
      empty.className = "matcher-empty";
      empty.textContent = "Lịch sử quãng giọng sẽ xuất hiện sau khi bạn đo hoặc chỉnh sửa quãng giọng.";
      els.rangeHistory.appendChild(empty);
      return;
    }
    const heading = document.createElement("strong");
    heading.textContent = "Lịch sử quãng giọng";
    els.rangeHistory.appendChild(heading);
    progress.history.slice(0, 5).forEach(function (entry) {
      const line = document.createElement("div");
      line.textContent = entry.date + " · " + MusicTheory.midiToNote(entry.low) + "–" +
        MusicTheory.midiToNote(entry.high) + (entry.change ? " · " + entry.change : "");
      els.rangeHistory.appendChild(line);
    });
  }

  function handleExercisePitch(pitch) {
    renderPitch(pitch);
  }

  async function toggleExerciseMic() {
    if (pitchEngine.active) {
      rangeStage = "idle";
      await pitchEngine.stop();
      els.exerciseMic.textContent = "Bật micro để nhận phản hồi";
      els.exerciseStatus.textContent = "Micro đã tắt.";
      els.exerciseLiveDot.classList.remove("active");
      return;
    }
    pitchEngine.onPitch = handleExercisePitch;
    els.exerciseStatus.textContent = "Đang xin quyền micro…";
    try {
      await pitchEngine.start();
      rangeStage = "exercise";
      els.exerciseMic.textContent = "Tắt micro";
      els.exerciseStatus.textContent = "Micro đang hoạt động. Phát bài mẫu rồi hát theo nốt đang sáng.";
      els.exerciseLiveDot.classList.add("active");
    } catch (error) {
      els.exerciseStatus.textContent = "Không thể mở micro: " + error.message;
    }
  }

  function setup() {
    buildManualNoteOptions();
    buildExerciseOptions();
    buildRangeTestRoll();
    renderProfile();
    updateRangeButtons();
    els.rangeStart.addEventListener("click", function () {
      rangeCapture = { low: null, high: null };
      els.detectedLow.textContent = "—";
      els.detectedHigh.textContent = "—";
      els.rangeTestLow.textContent = "—";
      els.rangeTestHigh.textContent = "—";
      els.rangeDetails.open = true;
      startRangeStage("low");
    });
    els.rangeNext.addEventListener("click", function () {
      rangeCapture.high = null;
      els.detectedHigh.textContent = "—";
      els.rangeTestHigh.textContent = "—";
      els.rangeDetails.open = true;
      startRangeStage("high");
    });
    els.rangeStop.addEventListener("click", finishRangeStage);
    els.rangeTestAction.addEventListener("click", function () {
      if (rangeTimer !== 0) {
        finishRangeStage();
      } else if (rangeStage === "low" && rangeCapture.low !== null) {
        startRangeStage("high");
      } else {
        startRangeStage(rangeStage === "high" ? "high" : "low");
      }
    });
    els.rangeTestBack.addEventListener("click", function () {
      closeRangeTestScreen();
      els.rangeStart.focus();
    });
    els.rangeTestSummaryDone.addEventListener("click", function () {
      closeRangeTestScreen();
      els.rangeStart.focus();
    });
    els.manualRangeSave.addEventListener("click", function () {
      const low = Number(els.manualLow.value);
      const high = Number(els.manualHigh.value);
      if (high <= low) {
        els.rangeStatus.textContent = "Nốt cao phải cao hơn nốt thấp.";
        return;
      }
      saveProfile(low, high, "manual");
      els.rangeStatus.textContent = "Đã lưu quãng giọng thủ công.";
    });
    els.rangeLowSlider.addEventListener("input", function () {
      const high = Number(els.rangeHighSlider.value);
      if (Number(els.rangeLowSlider.value) >= high) {
        els.rangeLowSlider.value = String(high - 1);
      }
      updateRangeOverview({ low: Number(els.rangeLowSlider.value), high: Number(els.rangeHighSlider.value) });
    });
    els.rangeHighSlider.addEventListener("input", function () {
      const low = Number(els.rangeLowSlider.value);
      if (Number(els.rangeHighSlider.value) <= low) {
        els.rangeHighSlider.value = String(low + 1);
      }
      updateRangeOverview({ low: Number(els.rangeLowSlider.value), high: Number(els.rangeHighSlider.value) });
    });
    [els.rangeLowSlider, els.rangeHighSlider].forEach(function (slider) {
      slider.addEventListener("change", function () {
        const low = Number(els.rangeLowSlider.value);
        const high = Number(els.rangeHighSlider.value);
        if (high <= low) {
          els.rangeStatus.textContent = "Hãy chọn nốt cao hơn nốt thấp.";
          return;
        }
        saveProfile(low, high, "manual-slider");
      });
    });
    els.rangeFocusLow.addEventListener("click", function () {
      els.rangeFocusLow.setAttribute("aria-pressed", "true");
      els.rangeFocusHigh.setAttribute("aria-pressed", "false");
      els.rangeLowSlider.focus();
    });
    els.rangeFocusHigh.addEventListener("click", function () {
      els.rangeFocusLow.setAttribute("aria-pressed", "false");
      els.rangeFocusHigh.setAttribute("aria-pressed", "true");
      els.rangeHighSlider.focus();
    });
    els.rangeUndo.addEventListener("click", function () {
      if (!rangeUndoProfile) return;
      const previous = rangeUndoProfile;
      rangeUndoProfile = null;
      saveProfile(previous.low, previous.high, "undo");
      rangeUndoProfile = null;
      updateRangeOverview();
    });
    els.rangeExplore.addEventListener("click", function () {
      document.querySelector(".matcher-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    els.rangeShare.addEventListener("click", function () {
      if (!profile) return;
      const message = "Quãng giọng của tôi là " + MusicTheory.midiToNote(profile.low) + " – " +
        MusicTheory.midiToNote(profile.high) + " (" +
        (VOICE_TYPES[profile.voiceType] ? VOICE_TYPES[profile.voiceType].label : "chưa phân loại") + ").";
      const usedShareSheet = Boolean(navigator.share);
      Promise.resolve().then(function () {
        if (navigator.share) return navigator.share({ text: message });
        if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(message);
        throw new Error("Trình duyệt này không hỗ trợ chia sẻ.");
      }).then(function () {
        els.rangeStatus.textContent = usedShareSheet ? "Đã chia sẻ quãng giọng." : "Đã sao chép quãng giọng.";
      }).catch(function (error) {
        if (error.name !== "AbortError") {
          els.rangeDetails.open = true;
          els.rangeStatus.textContent = "Không thể chia sẻ quãng giọng: " + error.message;
        }
      });
    });
    els.vocalTabs.forEach(function (tab) {
      tab.addEventListener("click", function () { setVocalPage(tab.dataset.vocalTab); });
    });
    els.exerciseCategoryStrip.addEventListener("click", function (event) {
      const button = event.target.closest("[data-exercise-category]");
      if (button) renderExerciseCatalog(button.dataset.exerciseCategory);
    });
    els.exerciseLibraryList.addEventListener("click", function (event) {
      const button = event.target.closest("[data-exercise-id]");
      if (!button) return;
      const exercise = VOCAL_DATA.exercises.find(function (item) { return item.id === button.dataset.exerciseId; });
      if (exercise) selectExerciseFromCatalog(exercise, button);
    });
    els.exerciseScreenBack.addEventListener("click", closeExerciseScreen);
    els.exerciseSampleToggle.addEventListener("click", function () {
      referenceAudioEnabled = !referenceAudioEnabled;
      els.exerciseSampleToggle.setAttribute("aria-pressed", String(referenceAudioEnabled));
      els.exerciseSampleToggle.setAttribute("aria-label", referenceAudioEnabled ? "Tắt tiếng đàn piano mẫu" : "Bật tiếng đàn piano mẫu");
      els.exerciseStatus.textContent = referenceAudioEnabled
        ? "Âm piano mẫu đang bật."
        : "Đã tắt âm piano mẫu; bài tập vẫn chạy theo thanh nhịp.";
    });
    els.exerciseMetronomeToggle.addEventListener("click", function () {
      metronomeEnabled = !metronomeEnabled;
      els.exerciseMetronomeToggle.setAttribute("aria-pressed", String(metronomeEnabled));
      els.exerciseMetronomeToggle.setAttribute("aria-label", metronomeEnabled ? "Tắt máy đếm nhịp" : "Bật máy đếm nhịp");
      els.exerciseStatus.textContent = metronomeEnabled ? "Máy đếm nhịp đang bật." : "Máy đếm nhịp đã tắt.";
    });
    els.exerciseSelect.addEventListener("change", function () {
      stopExercise();
      selectedLessonId = null;
      exerciseFinished = false;
      els.lessonCheck.hidden = true;
      els.lessonCheck.disabled = true;
      renderExerciseCatalog(getSelectedExercise().categoryId);
      renderExerciseDescription();
      renderRoadmap();
    });
    els.exercisePlay.addEventListener("click", playExercise);
    els.breathworkStart.addEventListener("click", startBreathing);
    els.breathworkStop.addEventListener("click", function () { stopBreathing(false); });
    els.breathworkCheck.addEventListener("click", function () { els.lessonCheck.click(); });
    els.exerciseMic.addEventListener("click", function () {
      toggleExerciseMic().catch(function (error) {
        els.exerciseStatus.textContent = "Không thể cập nhật micro: " + error.message;
      });
    });
    els.exerciseStop.addEventListener("click", stopExercise);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !els.rangeTestScreen.hidden) {
        event.preventDefault();
        closeRangeTestScreen();
        els.rangeStart.focus();
        return;
      }
      if (event.key === "Escape" && !els.exerciseScreen.hidden) {
        event.preventDefault();
        closeExerciseScreen();
      }
    });
    els.lessonCheck.addEventListener("click", function () {
      if (!selectedLessonId || !exerciseFinished) return;
      const lessonId = selectedLessonId;
      completeLesson(lessonId);
      selectedLessonId = null;
      exerciseFinished = false;
      els.lessonCheck.hidden = true;
      els.lessonCheck.disabled = true;
      els.exerciseStatus.textContent = "Đã kiểm tra và lưu tiến độ bài tập.";
      closeExerciseScreen();
      renderRoadmap();
    });
    els.skillLevel.addEventListener("change", function () {
      selectedLessonId = null;
      exerciseFinished = false;
      els.lessonCheck.hidden = true;
      els.lessonCheck.disabled = true;
      renderRoadmap();
    });
    els.roadmapList.addEventListener("click", function (event) {
      const button = event.target.closest("[data-select-lesson-id]");
      if (button) selectRoadmapLesson(button);
    });
    els.todayDailyList.addEventListener("click", function (event) {
      const button = event.target.closest("[data-select-lesson-id]");
      if (button) selectRoadmapLesson(button);
    });
    els.todayNextStart.addEventListener("click", function () {
      if (els.todayNextStart.dataset.selectLessonId) selectRoadmapLesson(els.todayNextStart);
    });
    els.todayExploreAll.addEventListener("click", function () {
      setVocalPage("exercises");
      renderExerciseCatalog(activeExerciseCategoryId);
    });
    document.getElementById("practice-mode").addEventListener("change", function (event) {
      const isVocalTraining = event.target.value === "vocal-training";
      document.body.classList.toggle("vocal-training-active", isVocalTraining);
      if (isVocalTraining) {
        setVocalPage("range");
        return;
      }
      els.exerciseScreen.hidden = true;
      document.body.classList.remove("vocal-exercise-open");
      if (!els.rangeTestScreen.hidden) closeRangeTestScreen();
      if (pitchEngine.active) pitchEngine.stop();
      rangeStage = "idle";
      stopExercise();
      els.exerciseMic.textContent = "Bật micro để nhận phản hồi";
    });
    window.addEventListener("beforeunload", function () {
      if (pitchEngine.active) pitchEngine.stop();
      stopExercise();
    });
    setVocalPage("range");
  }

  window.VocalTraining = Object.freeze({
    musicTheory: MusicTheory,
    detectYinPitch: detectYinPitch,
    classifyVoice: classifyVoice,
    voiceTypes: VOICE_TYPES,
    data: VOCAL_DATA
  });
  setup();
}());
