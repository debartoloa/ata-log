/**
 * ATALog — Scanner QR doppio:
 *  1) Lettore HID USB/Bluetooth (emulazione tastiera ad alta velocità terminata da Enter)
 *  2) Fotocamera tablet via getUserMedia + BarcodeDetector nativo
 */

export class QrScannerController {
  constructor({ onScan, onStatus }) {
    this.onScan = onScan;
    this.onStatus = onStatus || (() => {});
    this.stream = null;
    this.rafId = null;
    this.videoEl = null;
    this.detector = null;
    this.hidBuffer = '';
    this.hidLastKeyTime = 0;
    this.lastScanValue = '';
    this.lastScanTs = 0;
    this._boundKeyHandler = this._handleKeyDown.bind(this);
  }

  startHidListener() {
    window.addEventListener('keydown', this._boundKeyHandler);
  }

  stopHidListener() {
    window.removeEventListener('keydown', this._boundKeyHandler);
    this.hidBuffer = '';
  }

  _handleKeyDown(e) {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
      return;
    }
    const now = performance.now();
    if (now - this.hidLastKeyTime > 120) {
      this.hidBuffer = '';
    }
    this.hidLastKeyTime = now;

    if (e.key === 'Enter') {
      const token = this.hidBuffer.trim();
      this.hidBuffer = '';
      if (token.length >= 4) {
        e.preventDefault();
        this._emitScan(token, 'hid');
      }
      return;
    }

    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      this.hidBuffer += e.key;
    }
  }

  _emitScan(value, source) {
    const now = Date.now();
    if (value === this.lastScanValue && now - this.lastScanTs < 2000) {
      return;
    }
    this.lastScanValue = value;
    this.lastScanTs = now;
    this.onScan(value, source);
  }

  async startCamera(videoEl) {
    this.videoEl = videoEl;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus('error', 'Fotocamera non disponibile su questo browser o contesto non HTTPS.');
      return false;
    }
    if (!('BarcodeDetector' in window)) {
      this.onStatus(
        'warning',
        'Scansione fotocamera nativa (BarcodeDetector) non supportata da questo browser. Usa Chrome/Edge su Android oppure un lettore USB/Bluetooth o il selettore rapido manuale.'
      );
      return false;
    }

    try {
      this.onStatus('loading', 'Avvio fotocamera in corso...');
      this.detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      videoEl.srcObject = this.stream;
      await videoEl.play();
      this.onStatus('active', 'Fotocamera attiva — inquadra il badge QR');
      this._scanLoop();
      return true;
    } catch (err) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Permesso fotocamera negato. Abilita la fotocamera nelle impostazioni del browser o usa il lettore USB/Bluetooth.'
          : `Impossibile avviare la fotocamera: ${err?.message || err}`;
      this.onStatus('error', msg);
      return false;
    }
  }

  async _scanLoop() {
    if (!this.stream || !this.videoEl || !this.detector) return;
    try {
      if (this.videoEl.readyState >= 2) {
        const codes = await this.detector.detect(this.videoEl);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          this._emitScan(codes[0].rawValue.trim(), 'camera');
        }
      }
    } catch {
      // Ignora singolo frame non decodificabile
    }
    this.rafId = requestAnimationFrame(() => this._scanLoop());
  }

  stopCamera() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
  }
}
