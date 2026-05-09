/**
 * UI Controller - Handles UI interactions and real-time updates
 */

class UIController {
    constructor() {
        this.isPlaying = false;
        this.hasChanges = false;
        this.currentPresetName = 'default';
        this.topPunchLibrary = [];
        this.customSamples = new Map(); // Store custom file name -> ObjectURL mapping
        this.init();
    }

    init() {
        this.setupElements();
        this.setupEventListeners();
        this.setupKnobs();
        this.startStatsUpdate();
        this.populateTopPunchLibrary();
        
        if (unifiedEditor) {
            unifiedEditor.onChanged = () => this.markChanges();
        }
    }

    setupElements() {
        this.playBtn = document.getElementById('playBtn');
        this.stopBtn = document.getElementById('stopBtn');
        this.exportBtn = document.getElementById('exportBtn');
        this.sampleInput = document.getElementById('sampleInput');
        
        // Control inputs
        this.decayInput = document.getElementById('decayInput');
        this.decaySlider = document.getElementById('decaySlider');
        this.volumeSlider = document.getElementById('volumeSlider');
        this.topVolumeSlider = document.getElementById('topVolume');
        this.compressRatio = document.getElementById('compressRatio');
        
        // Processing
        this.softClipToggle = document.getElementById('softClipToggle');
        this.eqToggle = document.getElementById('eqToggle');
        this.reverbToggle = document.getElementById('reverbToggle');
        this.reverbModeToggle = document.getElementById('reverbModeToggle');
        this.reverbModeLabel = document.getElementById('reverbModeLabel');

        // EQ Sliders
        this.eqSliders = {};
        ['sub', 'low', 'lowMid', 'mid', 'highMid', 'highs'].forEach(band => {
            this.eqSliders[band] = document.getElementById(`eq-${band}`);
        });
        
        // Meters
        this.meterFill = document.getElementById('meterFill');
        this.dbValue = document.getElementById('dbValue');
        this.masterKnob = document.getElementById('masterKnob');
        this.pitchKnob = document.getElementById('pitchKnob');
        this.pitchSlider = document.getElementById('pitchSlider');
        this.topPitchKnob = document.getElementById('topPitchKnob');
        this.topPitchSlider = document.getElementById('topPitchSlider');
        
        this.reverbDecayKnob = document.getElementById('reverbDecayKnob');
        this.reverbDecaySlider = document.getElementById('reverbDecaySlider');
        this.reverbMixKnob = document.getElementById('reverbMixKnob');
        this.reverbMixSlider = document.getElementById('reverbMixSlider');

        this.topKnob = document.getElementById('topKnob');
        this.compKnob = document.getElementById('compKnob');

        // Presets
        this.topPunchSelect = document.getElementById('topPunchSelect');
        this.presetSelect = document.getElementById('presetSelect');
        this.presetNameInput = document.getElementById('presetName');
        this.savePresetBtn = document.getElementById('savePresetBtn');
        this.downloadPresetBtn = document.getElementById('downloadPresetBtn');
        this.loadPresetBtn = document.getElementById('loadPresetBtn');
        this.presetFileInput = document.getElementById('presetFileInput');

        // Stats
        this.peakLevel = document.getElementById('peakLevel');
        this.rmsLevel = document.getElementById('rmsLevel');
    }

    setupEventListeners() {
        // Buttons
        this.playBtn.addEventListener('click', () => this.play());
        this.stopBtn.addEventListener('click', () => this.stop());
        this.exportBtn.addEventListener('click', () => this.export());

        // Sample upload
        this.sampleInput.addEventListener('change', (e) => this.loadSample(e));

        // Control inputs
        this.volumeSlider.addEventListener('input', (e) => {
            audioEngine.setMasterVolume(parseFloat(e.target.value));
            this.markChanges();
        });

        this.topVolumeSlider.addEventListener('input', (e) => {
            audioEngine.setTopVolume(parseFloat(e.target.value));
            this.markChanges();
        });

        this.pitchSlider.addEventListener('input', (e) => {
            audioEngine.setPitch(parseFloat(e.target.value));
            this.markChanges();
        });

        this.topPitchSlider.addEventListener('input', (e) => {
            audioEngine.setTopPitch(parseFloat(e.target.value));
            this.markChanges();
        });

        this.reverbDecaySlider.addEventListener('input', (e) => {
            audioEngine.setReverbDecay(parseFloat(e.target.value));
            this.markChanges();
        });

        this.reverbMixSlider.addEventListener('input', (e) => {
            audioEngine.setReverbMix(parseFloat(e.target.value));
            this.markChanges();
        });

        this.decaySlider.addEventListener('input', (e) => {
            this.decayInput.value = e.target.value;
            audioEngine.setDecay(parseFloat(e.target.value));
            this.markChanges();
        });

        this.decayInput.addEventListener('input', (e) => {
            this.decaySlider.value = e.target.value;
            audioEngine.setDecay(parseFloat(e.target.value));
            this.markChanges();
        });

        this.compressRatio.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            audioEngine.setCompressionRatio(value);
            this.markChanges();
        });
        
        // EQ controls
        this.eqToggle.addEventListener('click', () => {
            this.eqToggle.classList.toggle('active');
            audioEngine.setEQEnabled(this.eqToggle.classList.contains('active'));
            this.markChanges();
        });

        for (let band in this.eqSliders) {
            this.eqSliders[band].addEventListener('input', (e) => {
                audioEngine.setEQGain(band, parseFloat(e.target.value));
                this.markChanges();
            });
        }

        // Reverb Controls
        this.reverbToggle.addEventListener('click', () => {
            this.reverbToggle.classList.toggle('active');
            audioEngine.setReverbEnabled(this.reverbToggle.classList.contains('active'));
            this.markChanges();
        });

        this.reverbModeToggle.addEventListener('click', () => {
            this.reverbModeToggle.classList.toggle('active');
            const mode = this.reverbModeToggle.classList.contains('active') ? 'synth' : 'overall';
            audioEngine.setReverbSource(mode);
            this.reverbModeLabel.textContent = mode === 'synth' ? 'Sine Only' : 'Overall';
            this.markChanges();
        });

        // Softclipping toggle
        this.softClipToggle.addEventListener('click', () => {
            this.softClipToggle.classList.toggle('active');
            audioEngine.setSoftClip(this.softClipToggle.classList.contains('active'));
            this.markChanges();
        });

        // Double-click to reset sliders to default
        const sliderDefaults = {
            'decayInput': 500,
            'decaySlider': 500
        };

        [this.decayInput, this.decaySlider].forEach(input => {
            input.addEventListener('dblclick', () => {
                input.value = sliderDefaults[input.id];
                input.dispatchEvent(new Event('input'));
            });
        });

        // Presets
        this.savePresetBtn.addEventListener('click', () => this.savePreset());
        this.presetSelect.addEventListener('change', () => this.loadPreset());
        this.downloadPresetBtn.addEventListener('click', () => this.downloadPreset());
        this.loadPresetBtn.addEventListener('click', () => this.presetFileInput.click());
        this.presetFileInput.addEventListener('change', (e) => this.loadPresetFromFile(e));
        
        this.updatePresetDropdown();

        // Top Punch Selection
        this.topPunchSelect.addEventListener('change', (e) => this.loadTopPunch(e));

        // Update knob pointers when their associated range inputs change
        this.volumeSlider.addEventListener('input', (e) => {
            this.updateKnob(this.masterKnob, parseFloat(e.target.value), 0, 1);
        });
        this.pitchSlider.addEventListener('input', (e) => {
            this.updateKnob(this.pitchKnob, parseFloat(e.target.value), 100, 600);
        });
        this.topPitchSlider.addEventListener('input', (e) => {
            this.updateKnob(this.topPitchKnob, parseFloat(e.target.value), 0.5, 2.0);
        });
        this.topVolumeSlider.addEventListener('input', (e) => {
            this.updateKnob(this.topKnob, parseFloat(e.target.value), 0, 1);
        });
        this.compressRatio.addEventListener('input', (e) => {
            this.updateKnob(this.compKnob, parseFloat(e.target.value), 1, 20);
        });
        this.reverbDecaySlider.addEventListener('input', (e) => {
            this.updateKnob(this.reverbDecayKnob, parseFloat(e.target.value), 0.1, 4.0);
        });
        this.reverbMixSlider.addEventListener('input', (e) => {
            this.updateKnob(this.reverbMixKnob, parseFloat(e.target.value), 0, 1);
        });
        
        // Spacebar to play
        document.addEventListener('keydown', (e) => {
            const targetTag = e.target && e.target.tagName;
            if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) {
                e.preventDefault();
                this.play();
            }
        });
    }

    async populateTopPunchLibrary(keepCurrentSelection = false) {
        if (!this.topPunchSelect) return;
        
        try {
            // Attempt to fetch the auto-generated manifest
            const response = await fetch('Top Punch/library.json');
            if (response.ok || response.status === 0) {
                this.topPunchLibrary = await response.json();
            }
        } catch (err) {
            console.warn('Top Punch manifest not found. Run the scan script to auto-detect files.');
            // Fallback: If no manifest, you can add your manual list back here if desired
            this.topPunchLibrary = [
                'Battle Mix Punch (Ragatak-Toktok).wav',
                'Click.wav',
                'Techno Classic.wav',
                'Techno Trance.wav',
                'Trap.wav',
                'Trap2.wav'
            ];
        }

        const currentVal = this.topPunchSelect.value;
        this.topPunchSelect.innerHTML = '<option value="">-- Choose Punch --</option>';
        
        // Add built-in library samples
        this.topPunchLibrary.forEach(fileName => {
            const option = document.createElement('option');
            option.value = `Top Punch/${fileName}`;
            option.textContent = fileName.replace('.wav', '').replace(/_/g, ' ');
            this.topPunchSelect.appendChild(option);
        });

        // Add manually uploaded custom samples
        this.customSamples.forEach((url, fileName) => {
            const option = document.createElement('option');
            option.value = `CUSTOM:${fileName}`; // Prefix to distinguish from library files
            option.textContent = `[User] ${fileName.replace('.wav', '').replace(/_/g, ' ')}`;
            this.topPunchSelect.appendChild(option);
        });

        // Add a special option for embedded samples
        const embeddedOption = document.createElement('option');
        embeddedOption.value = 'EMBEDDED_SAMPLE';
        embeddedOption.textContent = '[Embedded] Custom Punch';
        embeddedOption.style.display = 'none'; // Hidden by default, shown if active
        this.topPunchSelect.appendChild(embeddedOption);
    }

    markChanges() {
        this.hasChanges = true;
        this.savePresetBtn.classList.add('btn-unsaved');
    }

    updatePresetDropdown() {
        const presets = JSON.parse(localStorage.getItem('kickMakerPresets') || '{}');
        this.presetSelect.innerHTML = '<option value="default">Default Kick</option>';
        for (const name in presets) {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            this.presetSelect.appendChild(option);
        }
    }

    savePreset() {
        let name = this.presetNameInput.value.trim();
        
        // If no name entered but we are editing an existing preset, use that name
        if (!name && this.currentPresetName !== 'default') {
            name = this.currentPresetName;
        }

        if (!name) return;
        
        const presets = JSON.parse(localStorage.getItem('kickMakerPresets') || '{}');
        presets[name] = audioEngine.getState();
        localStorage.setItem('kickMakerPresets', JSON.stringify(presets));
        
        this.hasChanges = false;
        this.currentPresetName = name;
        this.savePresetBtn.classList.remove('btn-unsaved');
        this.updatePresetDropdown();
        this.presetSelect.value = name;
        this.presetNameInput.value = '';
    }

    async loadPreset() {
        const name = this.presetSelect.value;
        
        if (confirm(`Load preset "${name}"?`)) {
            if (this.hasChanges) {
                if (confirm("Current changes are unsaved. Save them before switching?")) {
                    this.savePreset();
                }
            }
            await this.executeLoad(name);
        } else {
            this.presetSelect.value = this.currentPresetName;
        }
    }

    async executeLoad(name) {
        if (name === 'default') {
            await audioEngine.loadState({
                pitchEnvelope: { points: [{x:0, y:0.1, tension:0}, {x:0.3, y:0.3, tension:0}, {x:0.6, y:0.5, tension:0}, {x:1, y:0.85, tension:0}] },
                adsrEnvelope: { points: [{x:0, y:0, tension:0}, {x:0.2, y:0.4, tension:0}, {x:0.4, y:0.6, tension:0}, {x:1, y:0.95, tension:0}] },
                masterVolume: 0.3,
                decayMs: 500,
                topVolume: 0.5,
                compressionRatio: 4,
                softClipEnabled: false
            });
            this.currentPresetName = 'default';
        } else {
            const presets = JSON.parse(localStorage.getItem('kickMakerPresets') || '{}');
            if (!presets[name]) return;
            await audioEngine.loadState(presets[name]);
            this.currentPresetName = name;
        }

        this.hasChanges = false;
        this.savePresetBtn.classList.remove('btn-unsaved');
        this.updateUIFromEngine();
    }

    downloadPreset() {
        const state = audioEngine.getState();
        const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const fileName = (this.presetNameInput.value.trim() || this.currentPresetName || 'kick-preset') + '.rotbart';
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
    }

    async loadPresetFromFile(event) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const state = JSON.parse(e.target.result);
                await audioEngine.loadState(state);
                this.updateUIFromEngine();
                this.markChanges();
            } catch (err) { alert('Invalid preset file.'); }
        };
        reader.readAsText(file);
    }

    updateUIFromEngine() {
        this.volumeSlider.value = audioEngine.masterVolume;
        this.pitchSlider.value = audioEngine.basePitch;
        this.decayInput.value = audioEngine.decayMs;
        this.decaySlider.value = audioEngine.decayMs;
        this.topVolumeSlider.value = audioEngine.topVolume;
        this.topPitchSlider.value = audioEngine.topPitch;
        this.reverbDecaySlider.value = audioEngine.reverbDecay;
        this.reverbMixSlider.value = audioEngine.reverbMix;
        this.compressRatio.value = audioEngine.compressionRatio;
        
        this.softClipToggle.classList.toggle('active', audioEngine.softClipEnabled);
        this.eqToggle.classList.toggle('active', audioEngine.eqEnabled);
        this.reverbToggle.classList.toggle('active', audioEngine.reverbEnabled);
        this.reverbModeToggle.classList.toggle('active', audioEngine.reverbSource === 'synth');
        this.reverbModeLabel.textContent = audioEngine.reverbSource === 'synth' ? 'Sine Only' : 'Overall';

        if (audioEngine.topPunchPath) {
            if (audioEngine.topPunchPath.startsWith('EMBEDDED:')) {
                this.topPunchSelect.value = 'EMBEDDED_SAMPLE';
            } else {
                this.topPunchSelect.value = audioEngine.topPunchPath;
                this.loadTopPunch(audioEngine.topPunchPath);
            }
        }

        for (let band in this.eqSliders) {
            this.eqSliders[band].value = audioEngine.eqGains[band];
        }

        this.setupKnobs();
    }

    setupKnobs() {
        this.updateKnob(this.masterKnob, audioEngine.masterVolume, 0, 1);
        this.updateKnob(this.pitchKnob, audioEngine.basePitch, 100, 600);
        this.updateKnob(this.topPitchKnob, audioEngine.topPitch, 0.5, 2.0);
        this.updateKnob(this.reverbDecayKnob, audioEngine.reverbDecay, 0.1, 4.0);
        this.updateKnob(this.reverbMixKnob, audioEngine.reverbMix, 0, 1);
        this.updateKnob(this.topKnob, audioEngine.topVolume, 0, 1);
        this.updateKnob(this.compKnob, audioEngine.compressionRatio, 1, 20);

        this.makeKnobDraggable(this.masterKnob, this.volumeSlider, 0, 1);
        this.makeKnobDraggable(this.pitchKnob, this.pitchSlider, 100, 600);
        this.makeKnobDraggable(this.topPitchKnob, this.topPitchSlider, 0.5, 2.0);
        this.makeKnobDraggable(this.reverbDecayKnob, this.reverbDecaySlider, 0.1, 4.0);
        this.makeKnobDraggable(this.reverbMixKnob, this.reverbMixSlider, 0, 1);
        this.makeKnobDraggable(this.topKnob, this.topVolumeSlider, 0, 1);
        this.makeKnobDraggable(this.compKnob, this.compressRatio, 1, 20);
    }

    makeKnobDraggable(knobElement, inputElement, min, max) {
        let isDraggingKnob = false;
        let startY = 0;
        let startValue = 0;

        const defaultValues = {
            'volumeSlider': 0.3,
            'pitchSlider': 300,
            'topPitchSlider': 1.0,
            'topVolume': 0.5,
            'compressRatio': 4,
            'reverbDecaySlider': 1.5,
            'reverbMixSlider': 0.2
        };

        knobElement.onmousedown = (e) => {
            e.preventDefault();
            isDraggingKnob = true;
            startY = e.clientY;
            startValue = parseFloat(inputElement.value);
            
            document.onmousemove = (e) => {
                if (!isDraggingKnob) return;
                const deltaY = startY - e.clientY;
                let newValue = startValue + (deltaY * (max - min) / 150);
                newValue = Math.max(min, Math.min(max, newValue));
                inputElement.value = newValue;
                inputElement.dispatchEvent(new Event('input'));
            };

            document.onmouseup = () => {
                isDraggingKnob = false;
                document.onmousemove = null;
                document.onmouseup = null;
            };
        };

        knobElement.addEventListener('dblclick', () => {
            if (defaultValues[inputElement.id] !== undefined) {
                inputElement.value = defaultValues[inputElement.id];
                inputElement.dispatchEvent(new Event('input'));
            }
        });
    }

    updateKnob(knob, value, min, max) {
        const pointer = knob.querySelector('.knob-pointer');
        if (!pointer) return;
        const ratio = (value - min) / (max - min);
        const angle = -120 + ratio * 240;
        pointer.style.transform = `translateX(-50%) rotate(${angle}deg)`;
    }

    play() {
        this.isPlaying = true;
        this.playBtn.classList.add('playing');
        this.stopBtn.disabled = false;
        audioEngine.play();
        audioEngine.onPlaybackEnd = () => {
            this.isPlaying = false;
            this.playBtn.classList.remove('playing');
            this.stopBtn.disabled = true;
        };
    }

    stop() {
        audioEngine.stop();
        this.isPlaying = false;
        this.playBtn.classList.remove('playing');
        this.stopBtn.disabled = true;
    }

    async export() {
        this.exportBtn.disabled = true;
        this.exportBtn.textContent = '⏳';
        try {
            const wavBuffer = await audioEngine.exportToWAV();
            audioEngine.downloadWAV(wavBuffer, `kick-${Date.now()}.wav`);
            this.exportBtn.textContent = '✓';
            setTimeout(() => {
                this.exportBtn.disabled = false;
                this.exportBtn.textContent = '↓ Export';
            }, 1500);
        } catch (error) {
            this.exportBtn.textContent = '✗';
            this.exportBtn.disabled = false;
        }
    }

    async loadTopPunch(event) {
        const val = typeof event === 'string' ? event : event.target.value;
        if (!val || val.startsWith('MANUAL:') || val === 'EMBEDDED_SAMPLE') return;

        let targetUrl = val;
        if (val.startsWith('CUSTOM:')) {
            targetUrl = this.customSamples.get(val.replace('CUSTOM:', ''));
        }

        try {
            await audioEngine.loadSampleFromUrl(targetUrl);
            if (typeof event !== 'string') this.markChanges();
            if (audioEngine.topSampleBuffer) {
                const previewGain = audioEngine.audioContext.createGain();
                previewGain.gain.value = Math.max(0.5, audioEngine.topVolume);
                previewGain.connect(audioEngine.mixer);
                const source = audioEngine.audioContext.createBufferSource();
                source.buffer = audioEngine.topSampleBuffer;
                source.connect(previewGain);
                source.start(0);
            }
        } catch (error) { console.error('Failed to load punch:', error); }
    }

    async loadSample(event) {
        const file = event.target.files[0];
        if (!file) return;
        try {
            await audioEngine.loadSample(file);
            this.markChanges();
            if (!this.customSamples.has(file.name)) {
                this.customSamples.set(file.name, URL.createObjectURL(file));
                await this.populateTopPunchLibrary();
            }
            this.topPunchSelect.value = `CUSTOM:${file.name}`;
        } catch (error) { alert('Failed to load sample.'); }
    }

    updateStats() {
        const peak = audioEngine.getPeakLevel();
        const rms = audioEngine.getRMSLevel();
        const db = audioEngine.getOutputDB();
        this.peakLevel.textContent = (peak * 100).toFixed(0) + '%';
        this.rmsLevel.textContent = (rms * 100).toFixed(0) + '%';
        if (db > -60) {
            const dbNormalized = Math.max(0, Math.min(100, (db + 60) / 60 * 100));
            this.meterFill.style.width = dbNormalized + '%';
            this.dbValue.textContent = db.toFixed(1) + 'dB';
        } else {
            this.meterFill.style.width = '0%';
            this.dbValue.textContent = '-∞';
        }
    }

    startStatsUpdate() {
        setInterval(() => this.updateStats(), 50);
    }
}

// Initialize UI controller when DOM is ready
let uiController;

document.addEventListener('DOMContentLoaded', () => {
    uiController = new UIController();
});