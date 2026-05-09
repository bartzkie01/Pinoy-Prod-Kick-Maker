/**
 * Unified Editor - Single canvas with waveform, pitch, and ADSR envelopes
 * Allows dragging nodes and double-click to add/remove points
 */

class UnifiedEditor {
    constructor(canvasId, analyzerId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');

        this.analyzerCanvas = document.getElementById(analyzerId);
        this.analyzerCtx = this.analyzerCanvas.getContext('2d');

        this.dpi = window.devicePixelRatio || 1;

        this.selectedNode = null;
        this.isDragging = false;
        this.hoverNode = null;
        this.isDraggingTension = false;
        this.showPitch = true;
        this.showADSR = false;
        this.topStripHeight = 0; // Removed internal split to prevent overlap

        this.onChanged = null;
        this.setupCanvas();
        this.setupEventListeners();
        this.setupToggleButtons();
        this.startVisualization();
    }

    setupCanvas() {
        const resizeCanvas = (canvas, height) => {
            const rect = canvas.parentElement.getBoundingClientRect();
            canvas.width = rect.width * this.dpi;
            canvas.height = height * this.dpi;
            canvas.style.width = rect.width + 'px';
            canvas.style.height = height + 'px';
            return { w: canvas.width / this.dpi, h: canvas.height / this.dpi };
        };

        const mainSize = resizeCanvas(this.canvas, 320);
        this.width = mainSize.w;
        this.height = mainSize.h;
        this.ctx.scale(this.dpi, this.dpi);

        const analyzerSize = resizeCanvas(this.analyzerCanvas, 60);
        this.analyzerWidth = analyzerSize.w;
        this.analyzerHeight = analyzerSize.h;
        this.analyzerCtx.scale(this.dpi, this.dpi);
    }

    setupToggleButtons() {
        const pitchBtn = document.getElementById('pitchToggle');
        const adsrBtn = document.getElementById('adsrToggle');

        pitchBtn.addEventListener('click', () => {
            this.showPitch = !this.showPitch;
            pitchBtn.classList.toggle('active', this.showPitch);
            if (this.showPitch) {
                this.showADSR = false;
                adsrBtn.classList.remove('active');
            }
        });

        adsrBtn.addEventListener('click', () => {
            this.showADSR = !this.showADSR;
            adsrBtn.classList.toggle('active', this.showADSR);
            if (this.showADSR) {
                this.showPitch = false;
                pitchBtn.classList.remove('active');
            }
        });
    }

    setupEventListeners() {
        this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
        this.canvas.addEventListener('mouseup', (e) => this.onMouseUp(e));
        this.canvas.addEventListener('mouseleave', (e) => this.onMouseUp(e));
        this.canvas.addEventListener('dblclick', (e) => this.onDoubleClick(e));

        // Touch support
        this.canvas.addEventListener('touchstart', (e) => this.onTouchStart(e));
        this.canvas.addEventListener('touchmove', (e) => this.onTouchMove(e));
        this.canvas.addEventListener('touchend', (e) => this.onTouchEnd(e));
    }

    getMousePos(e) {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: (e.clientX - rect.left) / this.dpi,
            y: (e.clientY - rect.top) / this.dpi
        };
    }

    getTouchPos(e) {
        const touch = e.touches[0];
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: (touch.clientX - rect.left) / this.dpi,
            y: (touch.clientY - rect.top) / this.dpi
        };
    }

    onMouseDown(e) {
        const pos = this.getMousePos(e);
        // Try selecting a node first
        if (!this.selectNode(pos)) {
            // If no node, check for tension handle (line segments)
            const tensionIdx = this.getTensionHandleAt(pos);
            if (tensionIdx !== null) {
                this.startTensionDrag(tensionIdx);
            }
        }
    }

    onMouseMove(e) {
        const pos = this.getMousePos(e);

        if (this.isDragging && this.selectedNode) {
            this.updateSelectedNode(pos);
        } else if (this.isDraggingTension) {
            this.updateTension(pos);
        } else {
            this.checkHoverNode(pos);
        }
    }

    onMouseUp(e) {
        this.isDragging = false;
        this.isDraggingTension = false;
    }

    onTouchStart(e) {
        const pos = this.getTouchPos(e);
        this.selectNode(pos);
    }

    onTouchMove(e) {
        if (!this.isDragging) return;
        e.preventDefault();
        const pos = this.getTouchPos(e);
        this.updateSelectedNode(pos);
    }

    onTouchEnd(e) {
        this.isDragging = false;
        this.isDraggingTension = false;
    }

    onDoubleClick(e) {
        const pos = this.getMousePos(e);
        this.handleDoubleClick(pos);
    }

    checkHoverNode(pos) {
        let hovered = null;

        if (this.showPitch) {
            for (let node of audioEngine.pitchEnvelope.points) {
                if (this.isNodeAtPosition(node, pos)) {
                    hovered = node;
                    this.canvas.style.cursor = 'grab';
                    break;
                }
            }
        }

        if (!hovered && this.showADSR) {
            for (let node of audioEngine.adsrEnvelope.points) {
                if (this.isNodeAtPosition(node, pos)) {
                    hovered = node;
                    this.canvas.style.cursor = 'grab';
                    break;
                }
            }
        }

        if (!hovered) {
            const tensionIdx = this.getTensionHandleAt(pos);
            this.canvas.style.cursor = tensionIdx !== null ? 'ns-resize' : 'crosshair';
        } else {
            this.canvas.style.cursor = 'grab';
        }

        this.hoverNode = hovered;
    }

    selectNode(pos) {
        if (this.showPitch) {
            for (let i = 0; i < audioEngine.pitchEnvelope.points.length; i++) {
                const node = audioEngine.pitchEnvelope.points[i];
                if (this.isNodeAtPosition(node, pos)) {
                    this.selectedNode = { node, envelope: 'pitch', index: i };
                    this.isDragging = true;
                    return true;
                }
            }
        }

        if (this.showADSR) {
            for (let i = 0; i < audioEngine.adsrEnvelope.points.length; i++) {
                const node = audioEngine.adsrEnvelope.points[i];
                if (this.isNodeAtPosition(node, pos)) {
                    this.selectedNode = { node, envelope: 'adsr', index: i };
                    this.isDragging = true;
                    return true;
                }
            }
        }
        return false;
    }

    isNodeAtPosition(node, pos) {
        const nodeX = node.x * this.width;
        const nodeY = this.topStripHeight + node.y * (this.height - this.topStripHeight);
        const distance = Math.sqrt((pos.x - nodeX) ** 2 + (pos.y - nodeY) ** 2);
        return distance < 10;
    }

    updateSelectedNode(pos) {
        if (!this.selectedNode) return;

        const x = Math.max(0, Math.min(1, pos.x / this.width));
        const y = Math.max(0, Math.min(1, (pos.y - this.topStripHeight) / (this.height - this.topStripHeight)));
        const envelope = this.selectedNode.envelope;
        const points = audioEngine[`${envelope}Envelope`].points;
        const index = this.selectedNode.index;

        if (index === 0) {
            this.selectedNode.node.x = 0;
        } else if (index === points.length - 1) {
            this.selectedNode.node.x = 1;
        } else {
            this.selectedNode.node.x = x;
        }

        this.selectedNode.node.y = y;
        this.normalizeEnvelopePoints(envelope);
        if (this.onChanged) this.onChanged();
    }

    startTensionDrag(index) {
        const env = this.showPitch ? 'pitch' : 'adsr';
        this.selectedNode = { index, envelope: env };
        this.isDraggingTension = true;
    }

    updateTension(pos) {
        const points = audioEngine[`${this.selectedNode.envelope}Envelope`].points;
        const p1 = points[this.selectedNode.index];
        const p2 = points[this.selectedNode.index + 1];
        
        const midY = (p1.y + p2.y) / 2;
        const dragY = (pos.y - this.topStripHeight) / (this.height - this.topStripHeight);
        const delta = midY - dragY;
        
        p1.tension = Math.max(-0.9, Math.min(0.9, delta * 4));
        if (this.onChanged) this.onChanged();
    }

    getTensionHandleAt(pos) {
        const env = this.showPitch ? 'pitch' : this.showADSR ? 'adsr' : null;
        if (!env) return null;
        const points = audioEngine[`${env}Envelope`].points;
        
        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            const tx = (p1.x + p2.x) / 2 * this.width;
            // Calculate curved mid-point Y
            const ty = this.topStripHeight + audioEngine.interpolate(p1.y, p2.y, 0.5, p1.tension) * (this.height - this.topStripHeight);
            
            const dist = Math.sqrt((pos.x - tx) ** 2 + (pos.y - ty) ** 2);
            if (dist < 15) return i;
        }
        return null;
    }

    normalizeEnvelopePoints(envelope) {
        const points = audioEngine[`${envelope}Envelope`].points;
        points.sort((a, b) => a.x - b.x);
        if (points.length > 0) {
            points[0].x = 0;
            points[points.length - 1].x = 1;
        }
    }

    handleDoubleClick(pos) {
        // 1. Try to remove an existing node first
        if (this.showPitch) {
            const points = audioEngine.pitchEnvelope.points;
            for (let i = 1; i < points.length - 1; i++) {
                if (this.isNodeAtPosition(points[i], pos)) {
                    points.splice(i, 1);
                    if (this.onChanged) this.onChanged();
                    return;
                }
            }
        }

        if (this.showADSR) {
            const points = audioEngine.adsrEnvelope.points;
            for (let i = 1; i < points.length - 1; i++) {
                if (this.isNodeAtPosition(points[i], pos)) {
                    points.splice(i, 1);
                    if (this.onChanged) this.onChanged();
                    return;
                }
            }
        }

        // 2. If no node was removed, add a new one to the active envelope at mouse position
        const envType = this.showPitch ? 'pitch' : (this.showADSR ? 'adsr' : null);
        if (!envType) return;

        const points = audioEngine[`${envType}Envelope`].points;
        
        const newX = Math.max(0, Math.min(1, pos.x / this.width));
        const newY = Math.max(0, Math.min(1, (pos.y - this.topStripHeight) / (this.height - this.topStripHeight)));

        points.push({ x: newX, y: newY, tension: 0 });

        // 3. Sort points by X and ensure start/end anchor integrity
        this.normalizeEnvelopePoints(envType);

        if (this.onChanged) this.onChanged();
    }

    getClosestPointOnSegment(px, py, x1, y1, x2, y2) {
        const l2 = (x1-x2)**2 + (y1-y2)**2;
        if (l2 === 0) return { x: x1, y: y1 };
        let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
        t = Math.max(0, Math.min(1, t));
        return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
    }

    isClickOnLine(pos, points) {
        const threshold = 8;

        for (let i = 0; i < points.length - 1; i++) {
            const p1 = {
                x: points[i].x * this.width,
                y: this.topStripHeight + points[i].y * (this.height - this.topStripHeight)
            };
            const p2 = {
                x: points[i + 1].x * this.width,
                y: this.topStripHeight + points[i + 1].y * (this.height - this.topStripHeight)
            };

            // Distance from point to line segment
            const dist = this.distanceToLineSegment(pos.x, pos.y, p1.x, p1.y, p2.x, p2.y);
            if (dist < threshold) {
                return true;
            }
        }

        return false;
    }

    distanceToLineSegment(px, py, x1, y1, x2, y2) {
        const A = px - x1;
        const B = py - y1;
        const C = x2 - x1;
        const D = y2 - y1;

        const dot = A * C + B * D;
        const lenSq = C * C + D * D;

        let param = -1;
        if (lenSq !== 0) param = dot / lenSq;

        let xx, yy;

        if (param < 0) {
            xx = x1;
            yy = y1;
        } else if (param > 1) {
            xx = x2;
            yy = y2;
        } else {
            xx = x1 + param * C;
            yy = y1 + param * D;
        }

        const dx = px - xx;
        const dy = py - yy;
        return Math.sqrt(dx * dx + dy * dy);
    }

    drawPlaybackWaveform() {
        const data = audioEngine.getWaveformData();
        const sliceWidth = this.analyzerWidth / data.length;

        this.analyzerCtx.clearRect(0, 0, this.analyzerWidth, this.analyzerHeight);
        
        this.analyzerCtx.strokeStyle = 'rgba(0, 217, 255, 0.7)';
        this.analyzerCtx.lineWidth = 2;
        this.analyzerCtx.beginPath();

        for (let i = 0; i < data.length; i++) {
            const v = data[i] / 128.0;
            const y = (v * (this.analyzerHeight / 2));
            const x = i * sliceWidth;

            if (i === 0) {
                this.analyzerCtx.moveTo(x, y);
            } else {
                this.analyzerCtx.lineTo(x, y);
            }
        }

        this.analyzerCtx.stroke();
    }

    drawCombinedWaveform() {
        const data = this.simulateCombinedWaveform();
        const sliceWidth = this.width / data.length;
        const centerY = this.height / 2;

        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        this.ctx.lineWidth = 1.5;
        this.ctx.setLineDash([3, 3]);
        this.ctx.beginPath();

        for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128.0;
            const y = centerY + (v * (this.height / 2) * 0.9);
            const x = i * sliceWidth;

            if (i === 0) {
                this.ctx.moveTo(x, y);
            } else {
                this.ctx.lineTo(x, y);
            }
        }

        this.ctx.stroke();
        this.ctx.setLineDash([]);
    }

    simulateCombinedWaveform() {
        const samples = 800; // Increased resolution for accuracy
        const output = new Uint8Array(samples);
        let phase = 0;
        const totalDuration = audioEngine.decayMs / 1000;

        for (let i = 0; i < samples; i++) {
            const t = i / (samples - 1);
            const freq = this.computePitchFrequency(t);
            const amp = this.computeADSRGain(t);
            
            const dt = totalDuration / samples;
            phase += 2 * Math.PI * freq * dt;
            
            const sampleValue = Math.sin(phase) * amp;
            // Map -1..1 to 0..255
            output[i] = (sampleValue * 127) + 128;
        }

        return output;
    }

    computePitchFrequency(t) {
        const points = audioEngine.pitchEnvelope.points;
        if (!points.length) return 120;

        for (let i = 0; i < points.length - 1; i++) {
            if (t >= points[i].x && t <= points[i + 1].x) {
                const start = points[i];
                const end = points[i + 1];
                const local = (t - start.x) / (end.x - start.x);
                const base = audioEngine.basePitch;
                const range = base - 20;
                
                const curY = audioEngine.interpolate(start.y, end.y, local, start.tension);
                return base - curY * range;
            }
        }
        // Handle ramp from last point to the 1.0s end (20Hz)
        const lastPoint = points[points.length - 1];
        if (t >= lastPoint.x && t <= 1.0) {
            const local = (t - lastPoint.x) / Math.max(0.000001, 1.0 - lastPoint.x);
            const startFreq = audioEngine.basePitch - lastPoint.y * (audioEngine.basePitch - 20);
            return startFreq * Math.pow(20 / startFreq, local);
        }
        return 20;
    }

    computeADSRGain(t) {
        const points = audioEngine.adsrEnvelope.points;
        if (!points.length) return 1;

        for (let i = 0; i < points.length - 1; i++) {
            if (t >= points[i].x && t <= points[i + 1].x) {
                const start = points[i];
                const end = points[i + 1];
                const local = (t - start.x) / (end.x - start.x);
                const curY = audioEngine.interpolate(start.y, end.y, local, start.tension);
                return 1 - curY;
            }
        }

        // Handle ramp from last point to 1.0s end (silence)
        const lastPoint = points[points.length - 1];
        if (t >= lastPoint.x && t <= 1.0) {
            const local = (t - lastPoint.x) / Math.max(0.000001, 1.0 - lastPoint.x);
            const startGain = 1 - lastPoint.y;
            return startGain + (0 - startGain) * local;
        }
        return 0;
    }

    drawPitchEnvelope() {
        if (!this.showPitch) return;
        const points = audioEngine.pitchEnvelope.points;

        this.drawSmoothCurve(points, 'rgba(255, 100, 100, 0.75)', 2);
        this.drawEnvelopeNodes(points, 'rgb(255, 100, 100)');
    }

    drawADSREnvelope() {
        if (!this.showADSR) return;
        const points = audioEngine.adsrEnvelope.points;

        this.drawSmoothCurve(points, 'rgba(0, 255, 136, 0.75)', 2);
        this.drawEnvelopeNodes(points, 'rgb(0, 255, 136)');
    }

    drawSmoothCurve(points, color, lineWidth) {
        if (points.length < 2) return;

        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = lineWidth;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        this.ctx.beginPath();

        // Start at first point
        const p0 = points[0];
        let lastX = p0.x * this.width;
        let lastY = this.topStripHeight + p0.y * (this.height - this.topStripHeight);
        this.ctx.moveTo(lastX, lastY);

        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            const segments = 30;
            for (let j = 1; j <= segments; j++) {
                const t = j / segments;
                const x = (p1.x + (p2.x - p1.x) * t) * this.width;
                const y = this.topStripHeight + audioEngine.interpolate(p1.y, p2.y, t, p1.tension) * (this.height - this.topStripHeight);
                this.ctx.lineTo(x, y);
            }
        }

        this.ctx.stroke();
    }

    drawEnvelopeNodes(points, color) {
        for (let node of points) {
            const x = node.x * this.width;
            const y = this.topStripHeight + node.y * (this.height - this.topStripHeight);

            this.ctx.fillStyle = color;
            this.ctx.beginPath();
            this.ctx.arc(x, y, 4, 0, Math.PI * 2);
            this.ctx.fill();

            if (this.selectedNode && this.selectedNode.node === node) {
                this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
                this.ctx.lineWidth = 2;
                this.ctx.beginPath();
                this.ctx.arc(x, y, 6, 0, Math.PI * 2);
                this.ctx.stroke();
            }

            if (this.hoverNode === node) {
                this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
                this.ctx.lineWidth = 1;
                this.ctx.beginPath();
                this.ctx.arc(x, y, 5.5, 0, Math.PI * 2);
                this.ctx.stroke();
            }
        }
    }

    drawGrid() {
        this.ctx.strokeStyle = 'rgba(71, 85, 105, 0.15)';
        this.ctx.lineWidth = 1;

        const gridX = this.width / 10;
        const gridY = (this.height - this.topStripHeight) / 4;

        for (let i = 0; i <= 10; i++) {
            this.ctx.beginPath();
            this.ctx.moveTo(i * gridX, this.topStripHeight);
            this.ctx.lineTo(i * gridX, this.height);
            this.ctx.stroke();
        }

        for (let i = 0; i <= 4; i++) {
            this.ctx.beginPath();
            this.ctx.moveTo(0, this.topStripHeight + i * gridY);
            this.ctx.lineTo(this.width, this.topStripHeight + i * gridY);
            this.ctx.stroke();
        }
    }

    draw() {
        // Clear
        this.ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        this.ctx.fillRect(0, 0, this.width, this.height);

        // Grid
        this.drawGrid();

        // Playback waveform
        this.drawPlaybackWaveform(); // Always display waveform

        // Combined Result Preview (Always show if editing)
        this.drawCombinedWaveform();

        // Envelopes
        this.drawPitchEnvelope();
        this.drawADSREnvelope();
    }

    startVisualization() {
        const animate = () => {
            this.draw();
            requestAnimationFrame(animate);
        };
        animate();
    }
}

// Initialize when DOM is ready
let unifiedEditor;

document.addEventListener('DOMContentLoaded', () => {
    unifiedEditor = new UnifiedEditor('mainCanvas', 'analyzerCanvas');
});
