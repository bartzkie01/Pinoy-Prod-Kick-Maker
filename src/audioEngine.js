/**
 * Audio Engine - Web Audio API Synthesizer
 * Handles oscillator, envelopes, filters, compression, and analysis
 */

class AudioEngine {
    constructor() {
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        this.compressor = null;
        this.analyser = null;
        this.activeVoices = 0;
        
        // Envelope parameters - now using point-based system
        this.pitchEnvelope = {
            points: [
                { x: 0, y: 0.1, tension: 0 },
                { x: 0.3, y: 0.3, tension: 0 },
                { x: 0.6, y: 0.5, tension: 0 },
                { x: 1, y: 0.85, tension: 0 }
            ]
        };

        this.adsrEnvelope = {
            points: [
                { x: 0, y: 0, tension: 0 },
                { x: 0.2, y: 0.4, tension: 0 },
                { x: 0.4, y: 0.6, tension: 0 },
                { x: 1, y: 0.95, tension: 0 }
            ]
        };

        // Store default state for reset
        this.defaultState = JSON.parse(JSON.stringify({
            pitch: this.pitchEnvelope.points,
            adsr: this.adsrEnvelope.points
        }));

        // Audio parameters
        this.masterVolume = 0.3;
        this.topVolume = 0.5;
        this.topPitch = 1.0;
        this.basePitch = 300;
        this.decayMs = 500;
        this.compressionRatio = 4;

        // EQ & Reverb parameters
        this.eqEnabled = false;
        this.eqGains = { sub: 0, low: 0, lowMid: 0, mid: 0, highMid: 0, highs: 0 };
        this.reverbEnabled = false;
        this.reverbDecay = 1.5;
        this.reverbMix = 0.2;
        this.reverbSource = 'overall'; // 'overall' or 'synth'
        
        this.eqFilters = [];
        this.reverbNode = null;
        this.reverbInput = null;
        this.reverbWetGain = null;
        this.reverbDryGain = null;
        
        // EQ parameters
        this.eqGain = 0;
        this.eqFreq = 1000;
        this.eqQ = 1;
        this.softClipEnabled = false;

        // Sample playback
        this.topSampleBuffer = null;
        this.topSampleGain = null;
        this.topPunchData = null; // Base64 string of the embedded WAV
        this.topPunchPath = '';
        this.setupAudioChain();
    }

    setupAudioChain() {
        // Compressor (Limiter)
        this.compressor = this.audioContext.createDynamicsCompressor();
        this.compressor.threshold.value = -24;
        this.compressor.knee.value = 30;
        this.compressor.ratio.value = this.compressionRatio;
        this.compressor.attack.value = 0.003;
        this.compressor.release.value = 0.25;

        // Mixer node
        this.mixer = this.audioContext.createGain();

        // Synth Bus (Post-compressor synth only)
        this.synthBus = this.audioContext.createGain();
        this.compressor.connect(this.synthBus);
        this.synthBus.connect(this.mixer);

        // Reverb Input Selector
        this.reverbInput = this.audioContext.createGain();

        // EQ Chain
        const freqs = { sub: 60, low: 150, lowMid: 400, mid: 1000, highMid: 2500, highs: 7000 };
        const types = { sub: 'lowshelf', highs: 'highshelf' };
        
        // Temporary node to build EQ chain
        const eqInput = this.audioContext.createGain();
        let lastFilter = eqInput;

        for (let band in freqs) {
            const filter = this.audioContext.createBiquadFilter();
            filter.type = types[band] || 'peaking';
            filter.frequency.value = freqs[band];
            filter.gain.value = 0;
            lastFilter.connect(filter);
            this.eqFilters[band] = filter;
            lastFilter = filter;
        }

        // Reverb Branch
        this.reverbNode = this.audioContext.createConvolver();
        this.updateReverbImpulse();
        
        this.reverbWetGain = this.audioContext.createGain();
        this.reverbDryGain = this.audioContext.createGain();
        this.reverbWetGain.gain.value = 0; // Off by default
        this.reverbDryGain.gain.value = 1;

        this.mixer.connect(this.reverbDryGain);
        this.reverbInput.connect(this.reverbNode);
        this.reverbNode.connect(this.reverbWetGain);

        this.reverbDryGain.connect(eqInput);
        this.reverbWetGain.connect(eqInput);

        // Soft clipper / waveshaper
        this.waveShaper = this.audioContext.createWaveShaper();
        this.updateWaveShaperCurve();
        
        lastFilter.connect(this.waveShaper);

        // Analyser for waveform visualization
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 2048;

        this.topSampleGain = this.audioContext.createGain();
        this.topSampleGain.gain.value = this.topVolume;

        this.topSampleGain.connect(this.mixer);

        // Global Processing
        this.waveShaper.connect(this.analyser);
        this.analyser.connect(this.audioContext.destination);

        this.updateReverbSource();
        this.updateReverbMix();
    }

    updateReverbImpulse() {
        const sampleRate = this.audioContext.sampleRate;
        const length = sampleRate * this.reverbDecay;
        const impulse = this.audioContext.createBuffer(2, length, sampleRate);
        
        for (let channel = 0; channel < 2; channel++) {
            const data = impulse.getChannelData(channel);
            for (let i = 0; i < length; i++) {
                data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
            }
        }
        this.reverbNode.buffer = impulse;
    }

    setEQEnabled(enabled) {
        this.eqEnabled = enabled;
        for (let band in this.eqFilters) {
            this.eqFilters[band].gain.setTargetAtTime(enabled ? this.eqGains[band] : 0, this.audioContext.currentTime, 0.05);
        }
    }

    setEQGain(band, value) {
        this.eqGains[band] = value;
        if (this.eqEnabled && this.eqFilters[band]) {
            this.eqFilters[band].gain.setTargetAtTime(value, this.audioContext.currentTime, 0.05);
        }
    }

    setReverbEnabled(enabled) {
        this.reverbEnabled = enabled;
        this.updateReverbMix();
    }

    setReverbMix(value) {
        this.reverbMix = value;
        this.updateReverbMix();
    }

    updateReverbMix() {
        const now = this.audioContext.currentTime;
        const wet = this.reverbEnabled ? this.reverbMix : 0;
        this.reverbWetGain.gain.setTargetAtTime(wet, now, 0.05);
        this.reverbDryGain.gain.setTargetAtTime(1, now, 0.05);
    }

    setReverbSource(source) {
        this.reverbSource = source;
        this.updateReverbSource();
    }

    updateReverbSource() {
        this.reverbInput.disconnect();
        this.reverbInput.connect(this.reverbNode);
        
        if (this.reverbSource === 'synth') {
            this.synthBus.connect(this.reverbInput);
        } else {
            this.mixer.connect(this.reverbInput);
        }
    }

    setReverbDecay(value) {
        this.reverbDecay = value;
        this.updateReverbImpulse();
    }

    // Helper for curved interpolation
    interpolate(start, end, t, tension) {
        if (tension === 0) return start + (end - start) * t;
        // Power-based curving
        let p;
        if (tension > 0) p = 1 + tension * 4;
        else p = 1 / (1 + Math.abs(tension) * 4);
        const nt = Math.pow(t, p);
        return start + (end - start) * nt;
    }

    /**
     * Schedule the pitch envelope using point-based system
     */
    schedulePitchEnvelope(oscillator, startTime, duration) {
        const points = this.pitchEnvelope.points;

        oscillator.frequency.cancelScheduledValues(startTime);
        const range = this.basePitch - 20;
        const startFreq = this.basePitch - (points[0].y * range);
        oscillator.frequency.setValueAtTime(Math.max(1, startFreq), startTime);

        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            const range = this.basePitch - 20;

            if (p1.tension === 0) {
                const freq = this.basePitch - (p2.y * range);
                oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, freq), startTime + p2.x * duration);
            } else {
                const segments = 25; // Higher resolution for curves
                for (let j = 1; j <= segments; j++) {
                    const t = j / segments;
                    const time = p1.x + (p2.x - p1.x) * t;
                    const freq = this.basePitch - (this.interpolate(p1.y, p2.y, t, p1.tension) * range);
                    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, freq), startTime + time * duration);
                }
            }
        }

        // Final frequency drop
        oscillator.frequency.exponentialRampToValueAtTime(
            20,
            startTime + duration + 0.05
        );
    }

    /**
     * Schedule the ADSR volume envelope using point-based system
     */
    scheduleADSREnvelope(gainNode, startTime, duration) {
        const points = this.adsrEnvelope.points;

        const master = this.masterVolume;
        gainNode.gain.cancelScheduledValues(startTime);
        
        // Initial gain value at start time
        const startGain = (1 - points[0].y) * master;
        gainNode.gain.setValueAtTime(startGain, startTime);

        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            const endTime = startTime + p2.x * duration;

            if (p1.tension === 0) {
                const gain = (1 - p2.y) * master;
                gainNode.gain.linearRampToValueAtTime(Math.max(0, gain), endTime);
            } else {
                // Curved segments
                const segments = 30;
                for (let j = 1; j <= segments; j++) {
                    const t = j / segments;
                    const time = p1.x + (p2.x - p1.x) * t;
                    const gain = (1 - this.interpolate(p1.y, p2.y, t, p1.tension)) * master;
                    gainNode.gain.linearRampToValueAtTime(Math.max(0, gain), startTime + time * duration);
                }
            }
        }

        // Smoothly fade to absolute zero just after the duration to prevent end-clicks
        gainNode.gain.linearRampToValueAtTime(0, startTime + duration + 0.01);
    }

    /**
     * Play the synthesized kick
     */
    play() {
        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
        const now = this.audioContext.currentTime;
        const decay = this.decayMs / 1000;

        // Create oscillator
        const voiceOsc = this.audioContext.createOscillator();
        const voiceGain = this.audioContext.createGain();
        
        voiceOsc.type = 'sine';
        voiceOsc.connect(voiceGain);
        voiceGain.connect(this.compressor);
        
        // Schedule envelopes
        this.schedulePitchEnvelope(voiceOsc, now, decay);
        this.scheduleADSREnvelope(voiceGain, now, decay);

        // Start oscillator
        voiceOsc.start(now);
        voiceOsc.stop(now + decay + 0.1);
        this.activeVoices++;

        // Play top sample if provided and volume is > 0
        if (this.topSampleBuffer) this.playTopSample(now);

        voiceOsc.onended = () => {
            this.activeVoices--;
            if (this.activeVoices <= 0) this.onPlaybackEnd?.();
        };
    }

    /**
     * Play the top click sample (independent of pitch/compressor)
     */
    playTopSample(startTime) {
        const source = this.audioContext.createBufferSource();
        source.buffer = this.topSampleBuffer;
        source.playbackRate.value = this.topPitch;
        source.connect(this.topSampleGain);
        source.start(startTime);
    }

    stop() {} // Individual voices stop themselves via stop(now + decay)

    /**
     * Update master volume
     */
    setMasterVolume(value) {
        this.masterVolume = Math.max(0, Math.min(1, value));
    }

    setPitch(value) {
        this.basePitch = Math.max(100, Math.min(600, value));
    }

    setDecay(value) {
        this.decayMs = Math.max(100, Math.min(2000, value));
    }

    /**
     * Update top sample volume
     */
    setTopVolume(value) {
        this.topVolume = Math.max(0, Math.min(1, value));
        this.topSampleGain.gain.value = this.topVolume;
    }

    /**
     * Update top sample pitch (playback rate)
     */
    setTopPitch(value) {
        this.topPitch = Math.max(0.1, Math.min(4, value));
    }

    /**
     * Update compression ratio
     */
    setCompressionRatio(ratio) {
        this.compressionRatio = ratio;
        this.compressor.ratio.value = ratio;
    }

    /**
     * Get current waveform data
     */
    getWaveformData() {
        const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteTimeDomainData(dataArray);
        return dataArray;
    }

    /**
     * Get peak level from waveform
     */
    getPeakLevel() {
        const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteTimeDomainData(dataArray);
        let max = 0;
        for (let i = 0; i < dataArray.length; i++) {
            const normalized = Math.abs(dataArray[i] - 128) / 128;
            if (normalized > max) max = normalized;
        }
        return max;
    }

    /**
     * Get RMS level from waveform
     */
    getRMSLevel() {
        const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteTimeDomainData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
            const normalized = Math.abs(dataArray[i] - 128) / 128;
            sum += normalized * normalized;
        }
        const rms = Math.sqrt(sum / dataArray.length);
        return rms;
    }

    /**
     * Get output level in dB
     */
    getOutputDB() {
        const rms = this.getRMSLevel();
        if (rms === 0) return -Infinity;
        return 20 * Math.log10(rms);
    }

    /**
     * Enable/disable soft clipping
     */
    setSoftClip(enabled) {
        this.softClipEnabled = enabled;
        this.updateWaveShaperCurve();
    }

    /**
     * Get entire engine state for presets
     */
    getState() {
        return {
            pitchEnvelope: JSON.parse(JSON.stringify(this.pitchEnvelope)),
            adsrEnvelope: JSON.parse(JSON.stringify(this.adsrEnvelope)),
            masterVolume: this.masterVolume,
            topPunchData: this.topPunchData, // Embed the WAV data
            topPunchPath: this.topPunchPath,
            basePitch: this.basePitch,
            decayMs: this.decayMs,
            topPitch: this.topPitch,
            topVolume: this.topVolume,
            compressionRatio: this.compressionRatio,
            softClipEnabled: this.softClipEnabled,
            eqEnabled: this.eqEnabled,
            eqGains: { ...this.eqGains },
            reverbEnabled: this.reverbEnabled,
            reverbSource: this.reverbSource,
            reverbDecay: this.reverbDecay,
            reverbMix: this.reverbMix
        };
    }

    /**
     * Load engine state from preset
     */
    async loadState(state) {
        if (!state) return;
        if (state.pitchEnvelope) this.pitchEnvelope = state.pitchEnvelope;
        if (state.adsrEnvelope) this.adsrEnvelope = state.adsrEnvelope;
        if (state.masterVolume !== undefined) this.setMasterVolume(state.masterVolume);
        
        // Handle embedded punch data first
        if (state.topPunchData) {
            try {
                const arrayBuffer = this._base64ToArrayBuffer(state.topPunchData);
                this.topSampleBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
                this.topPunchPath = 'EMBEDDED:' + (state.topPunchName || 'Custom Punch'); // Indicate embedded
                this.topPunchData = state.topPunchData; // Keep data for re-saving if needed
            } catch (err) {
                console.error("Failed to decode embedded punch data:", err);
                this.topSampleBuffer = null;
                this.topPunchPath = '';
                this.topPunchData = null;
            }
        } else if (state.topPunchPath !== undefined) {
            // If no embedded data, but a path exists (e.g., library sample)
            this.topPunchPath = state.topPunchPath;
            this.topPunchData = null; // Clear any old embedded data
            // The UIController will handle loading this path if it's a library sample
        } else {
            this.topSampleBuffer = null;
            this.topPunchPath = '';
            this.topPunchData = null;
        }

        if (state.basePitch !== undefined) this.setPitch(state.basePitch);
        if (state.decayMs !== undefined) this.setDecay(state.decayMs);
        if (state.topPitch !== undefined) this.setTopPitch(state.topPitch);
        if (state.topVolume !== undefined) this.setTopVolume(state.topVolume);
        if (state.compressionRatio !== undefined) this.setCompressionRatio(state.compressionRatio);
        if (state.softClipEnabled !== undefined) this.setSoftClip(state.softClipEnabled);
        if (state.eqEnabled !== undefined) this.setEQEnabled(state.eqEnabled);
        if (state.eqGains) { for (let b in state.eqGains) this.setEQGain(b, state.eqGains[b]); }
        if (state.reverbEnabled !== undefined) this.setReverbEnabled(state.reverbEnabled);
        if (state.reverbSource !== undefined) this.setReverbSource(state.reverbSource);
        if (state.reverbDecay !== undefined) this.setReverbDecay(state.reverbDecay);
        if (state.reverbMix !== undefined) this.setReverbMix(state.reverbMix);
    }

    /**
     * Build the waveshaper curve
     */
    updateWaveShaperCurve() {
        if (!this.waveShaper) return;
        const curve = new Float32Array(65536);
        const len = curve.length;
        for (let i = 0; i < len; i++) {
            const x = (i * 2) / (len - 1) - 1;
            curve[i] = this.softClipEnabled ? Math.tanh(x * 1.5) : x;
        }
        this.waveShaper.curve = curve;
        this.waveShaper.oversample = '4x';
    }

    /**
     * Load audio sample from file
     */
    async loadSample(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
                try {
                    const buffer = await this.audioContext.decodeAudioData(e.target.result);
                    this.topSampleBuffer = buffer;
                    this.topPunchData = this._arrayBufferToBase64(e.target.result); // Store Base64 for embedding
                    this.topPunchPath = 'MANUAL:' + file.name;
                    resolve(buffer);
                } catch (err) {
                    reject(err);
                }
            };
            reader.onerror = () => reject(new Error('File reading failed'));
            reader.readAsArrayBuffer(file);
        });
    }

    /**
     * Load audio sample from URL (for built-in "Top Punch" library)
     */
    async loadSampleFromUrl(url) {
        try {
            const response = await fetch(url);
            // Allow status 0 for local file:// protocol
            if (!response.ok && response.status !== 0) throw new Error(`HTTP error! status: ${response.status}`);
            const arrayBuffer = await response.arrayBuffer();
            const buffer = await this.audioContext.decodeAudioData(arrayBuffer);
            this.topSampleBuffer = buffer;
            this.topPunchData = null; // Clear embedded data if loading from URL
            this.topPunchPath = url;
            return buffer;
        } catch (err) {
            throw err;
        }
    }

    // Helper to convert ArrayBuffer to Base64 string
    _arrayBufferToBase64(buffer) {
        let binary = '';
        const bytes = new Uint8Array(buffer);
        const len = bytes.byteLength;
        for (let i = 0; i < len; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return window.btoa(binary);
    }

    // Helper to convert Base64 string to ArrayBuffer
    _base64ToArrayBuffer(base64) {
        const binary_string = window.atob(base64);
        const len = binary_string.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            bytes[i] = binary_string.charCodeAt(i);
        }
        return bytes.buffer;
        }

    /**
     * Export to WAV file
     */
    async exportToWAV(exportDuration) {
        return new Promise((resolve, reject) => {
            try {
                const decay = exportDuration || (this.decayMs / 1000);
                const sampleRate = this.audioContext.sampleRate;
                // Render with a small padding (50ms) to bypass browser auto-fade-in
                const leadIn = 0.05; 
                const totalDuration = decay + leadIn + 0.1;
                const offlineCtx = new OfflineAudioContext(1, sampleRate * totalDuration, sampleRate);

                // Recreate audio chain in offline context
                const offlineGain = offlineCtx.createGain();
                const offlineCompressor = offlineCtx.createDynamicsCompressor();
                offlineCompressor.threshold.value = this.compressor.threshold.value;
                offlineCompressor.knee.value = this.compressor.knee.value;
                offlineCompressor.ratio.value = this.compressionRatio;
                offlineCompressor.attack.value = this.compressor.attack.value;
                offlineCompressor.release.value = this.compressor.release.value;

                const offlineTopGain = offlineCtx.createGain();
                offlineTopGain.gain.value = this.topVolume;

                const offlineMixer = offlineCtx.createGain();
                const offlineSynthBus = offlineCtx.createGain();

                // Recreate EQ
                const offlineEqInput = offlineCtx.createGain();
                let lastOffFilter = offlineEqInput;
                const offFilters = [];
                for (let band in this.eqGains) {
                    const f = offlineCtx.createBiquadFilter();
                    f.type = this.eqFilters[band].type;
                    f.frequency.value = this.eqFilters[band].frequency.value;
                    f.gain.value = this.eqEnabled ? this.eqGains[band] : 0;
                    lastOffFilter.connect(f);
                    lastOffFilter = f;
                }

                // Recreate Reverb
                const offRevInput = offlineCtx.createGain();
                const offRev = offlineCtx.createConvolver();
                offRev.buffer = this.reverbNode.buffer;
                const offWet = offlineCtx.createGain();
                const offDry = offlineCtx.createGain();
                offWet.gain.value = this.reverbEnabled ? this.reverbMix : 0;
                offDry.gain.value = 1;

                offlineMixer.connect(offDry);
                offRevInput.connect(offRev);
                offRev.connect(offWet);

                if (this.reverbSource === 'synth') {
                    offlineSynthBus.connect(offRevInput);
                } else {
                    offlineMixer.connect(offRevInput);
                }

                offDry.connect(offlineEqInput);
                offWet.connect(offlineEqInput);
                
                const offlineWaveShaper = offlineCtx.createWaveShaper();
                offlineWaveShaper.curve = new Float32Array(this.waveShaper.curve);
                offlineWaveShaper.oversample = this.waveShaper.oversample;

                // Routing: Osc and Click go through offlineGain (ADSR) -> Compressor
                offlineGain.connect(offlineCompressor);
                offlineCompressor.connect(offlineSynthBus);
                offlineSynthBus.connect(offlineMixer);
                offlineTopGain.connect(offlineMixer); // Sample bypasses ADSR

                lastOffFilter.connect(offlineWaveShaper);
                offlineWaveShaper.connect(offlineCtx.destination);

                // Create and schedule oscillator
                const osc = offlineCtx.createOscillator();
                osc.type = 'sine';
                osc.connect(offlineGain);

                this.schedulePitchEnvelope(osc, leadIn, decay);
                this.scheduleADSREnvelope(offlineGain, leadIn, decay);

                osc.start(leadIn);
                osc.stop(leadIn + decay + 0.1);

                // Add top sample if loaded and volume > 0
                if (this.topSampleBuffer && this.topVolume > 0) {
                    const source = offlineCtx.createBufferSource();
                    source.buffer = this.topSampleBuffer;
                    source.playbackRate.value = this.topPitch;
                    source.connect(offlineTopGain);
                    source.start(leadIn);
                }

                // Render and convert to WAV
                offlineCtx.startRendering().then((renderedBuffer) => {
                    const wav = this.bufferToWAV(renderedBuffer, leadIn);
                    resolve(wav);
                }).catch(reject);
            } catch (err) {
                reject(err);
            }
        });
    }

    /**
     * Convert AudioBuffer to WAV format
     */
    bufferToWAV(audioBuffer, skipSeconds = 0) {
        const numberOfChannels = audioBuffer.numberOfChannels;
        const sampleRate = audioBuffer.sampleRate;
        const format = 1; // PCM
        const bitDepth = 16;

        const bytesPerSample = bitDepth / 8;
        const blockAlign = numberOfChannels * bytesPerSample;

        const channelData = [];
        for (let i = 0; i < numberOfChannels; i++) {
            channelData.push(audioBuffer.getChannelData(i));
        }

        // 1. Find the actual start of the sound (Skip silence/lead-in)
        let actualStartIndex = Math.floor(skipSeconds * sampleRate);
        const threshold = 0.0001; // Lower threshold to ensure no transient is skipped
        const searchChannel = channelData[0];
        for (let i = actualStartIndex; i < searchChannel.length; i++) {
            if (Math.abs(searchChannel[i]) > threshold) {
                actualStartIndex = i;
                break;
            }
        }

        // 2. Find peak value for normalization
        let maxPeak = 0;
        for (let i = actualStartIndex; i < searchChannel.length; i++) {
            const val = Math.abs(searchChannel[i]);
            if (val > maxPeak) maxPeak = val;
        }
        const normFactor = maxPeak > 0 ? (1.0 / maxPeak) : 1.0;

        const totalSamples = audioBuffer.length - actualStartIndex;
        const dataLength = totalSamples * blockAlign;
        const buffer = new ArrayBuffer(44 + dataLength);
        const view = new DataView(buffer);

        // WAV file header
        const writeString = (offset, string) => {
            for (let i = 0; i < string.length; i++) {
                view.setUint8(offset + i, string.charCodeAt(i));
            }
        };

        writeString(0, 'RIFF');
        view.setUint32(4, 36 + dataLength, true);
        writeString(8, 'WAVE');

        writeString(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, format, true);
        view.setUint16(22, numberOfChannels, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * blockAlign, true);
        view.setUint16(32, blockAlign, true);
        view.setUint16(34, bitDepth, true);

        writeString(36, 'data');
        view.setUint32(40, dataLength, true);

        // Write audio data
        const offset = 44;
        let index = 0;
        for (let i = actualStartIndex; i < audioBuffer.length; i++) {
            for (let channel = 0; channel < numberOfChannels; channel++) {
                // Apply normalization factor and clip to safety
                let sample = channelData[channel][i] * normFactor;
                sample = Math.max(-1, Math.min(1, sample));
                sample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
                view.setInt16(offset + index, sample, true);
                index += 2;
            }
        }

        return buffer;
    }

    /**
     * Download WAV file
     */
    downloadWAV(wavBuffer, filename = 'kick.wav') {
        const blob = new Blob([wavBuffer], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
}

// Initialize global audio engine
const audioEngine = new AudioEngine();
