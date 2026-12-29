/**
 * Invoice & Receipt Generator - Core Logic
 * Encapsulated in InvoiceApp class for better maintainability and state management.
 */

class InvoiceApp {
  constructor() {
    // 👇 Paste your Google Apps Script Web App URL here
    this.SHEET_URL = 'YOUR_APPS_SCRIPT_URL_HERE';

    this.STORAGE_KEYS = {
      profile: 'invoice-biz-profile-v1',
      document: 'invoice-doc-data-v1',
      legacy: 'invoice-data-v2',
      theme: 'invoice-theme'
    };

    this.state = {
      docType: 'Invoice',
      logoDataUrl: '',
      items: [{ name: '', qty: 1, price: '' }],
      currentUser: this.getStoredUser() || { name: 'Anonymous', role: '' },
      theme: localStorage.getItem(this.STORAGE_KEYS.theme) || 'light',
      trackingActive: false
    };

    this.init();
  }

  loadFromUrlPayload() {
    try {
      const hash = window.location.hash || '';
      const match = hash.match(/payload=([^&]+)/);
      if (!match) return;

      const binary = atob(decodeURIComponent(match[1]));
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!this.validateImportedData(data)) return;

      const profile = {
        bizName: data.bizName || '',
        bizTagline: data.bizTagline || '',
        bizPhone: data.bizPhone || '',
        bizEmail: data.bizEmail || '',
        bizPayment: data.bizPayment || '',
        currency: data.currency || 'KSh',
        logoDataUrl: this.isValidLogoDataUrl(data.logoDataUrl) ? data.logoDataUrl : ''
      };
      const doc = {
        fromName: data.fromName || '',
        toName: data.toName || '',
        toPhone: data.toPhone || '',
        toEmail: data.toEmail || '',
        toAddress: data.toAddress || '',
        deliveryMethod: data.deliveryMethod || '',
        toDetail: data.toDetail || '',
        docDate: data.docDate || '',
        docNumber: data.docNumber || '',
        shipping: data.shipping ?? 0,
        discount: data.discount ?? 0,
        taxRate: data.taxRate ?? '',
        autoIncrement: Boolean(data.autoIncrement),
        docNotes: data.docNotes || '',
        items: data.items.map(it => ({
          name: String(it.name || ''),
          qty: it.qty === '' || it.qty === undefined ? 1 : Number(it.qty),
          price: it.price === '' || it.price === undefined ? '' : Number(it.price)
        })),
        docType: data.docType || 'Invoice'
      };

      this.saveStorage(this.STORAGE_KEYS.profile, JSON.stringify(profile));
      this.saveStorage(this.STORAGE_KEYS.document, JSON.stringify(doc));
      history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      // Ignore malformed external payload hashes.
    }
  }

  getStoredUser() {
    try {
      const raw = sessionStorage.getItem('invoice-user');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  init() {
    this.applyTheme(this.state.theme);
    this.initEventListeners();
    this.loadFromUrlPayload();
    this.loadPersistedData();
    this.checkLogin();
    this.renderItems();
    this.renderPreview();
    this.checkSetupBanner();
    this.refreshIcons();

    // Set today's date if not loaded from persistence
    const dateInput = document.getElementById('doc-date');
    if (!dateInput.value) {
      dateInput.value = this.getLocalDateString();
    }
  }

  initEventListeners() {
    // Theme toggle
    const themeBtn = document.querySelector('.theme-toggle');
    if (themeBtn) themeBtn.addEventListener('click', () => this.toggleTheme());

    // Doc type toggle
    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.textContent.includes('Invoice') ? 'Invoice' : 'Receipt';
        this.setDocType(type);
      });
    });

    // Logo upload & clear
    const logoInput = document.getElementById('logo-input');
    if (logoInput) logoInput.addEventListener('change', (e) => this.handleLogo(e));

    const clearLogoBtn = document.getElementById('btn-clear-logo');
    if (clearLogoBtn) clearLogoBtn.addEventListener('click', () => this.clearLogo());

    // Form inputs (automatic preview and persistence)
    const formInputs = [
      'biz-name', 'biz-tagline', 'biz-phone', 'biz-email', 'biz-payment',
      'from-name', 'to-name', 'to-phone', 'to-email', 'to-address', 'delivery-method',
      'to-detail', 'doc-date', 'doc-number',
      'currency', 'shipping', 'discount', 'tax-rate', 'doc-notes'
    ];

    formInputs.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', () => {
          this.persistData();
          this.renderPreview();
        });
      }
    });

    const autoIncInput = document.getElementById('auto-increment');
    if (autoIncInput) {
      autoIncInput.addEventListener('change', () => this.persistData());
    }

    // Item container interactions
    const itemsContainer = document.getElementById('items-container');
    if (itemsContainer) {
      itemsContainer.addEventListener('input', (e) => {
        const input = e.target.closest('input[data-field]');
        if (input) {
          const idx = parseInt(input.dataset.idx);
          const field = input.dataset.field;
          this.state.items[idx][field] = input.value;
          this.persistData();
          this.renderPreview();
        }
      });

      itemsContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-remove');
        if (btn) {
          const idx = parseInt(btn.dataset.idx);
          this.removeItem(idx);
        }
      });
    }

    // Add item button
    const addItemBtn = document.querySelector('.btn-add-item');
    if (addItemBtn) addItemBtn.addEventListener('click', () => this.addItem());

    // Print/Generate buttons
    const genBtn = document.querySelector('.btn-generate');
    if (genBtn) genBtn.addEventListener('click', () => {
      this.maybeIncrementDocNumber();
      this.renderPreview();
      this.trackDocument();
    });

    const printBtn = document.querySelector('.btn-print');
    if (printBtn) printBtn.addEventListener('click', () => {
      this.maybeIncrementDocNumber();
      this.renderPreview();
      this.trackDocument();
      const prevTitle = document.title;
      const docNum = (document.getElementById('doc-number')?.value || this.state.docType).trim();
      const toName = (document.getElementById('to-name')?.value || '').trim();
      document.title = toName ? `${docNum} - ${toName}` : docNum;
      window.print();
      document.title = prevTitle;
    });

    const whatsappBtn = document.getElementById('btn-share-whatsapp');
    if (whatsappBtn) whatsappBtn.addEventListener('click', () => this.shareOnWhatsApp());

    // Reset / Export / Import
    const resetBtn = document.getElementById('btn-reset');
    if (resetBtn) resetBtn.addEventListener('click', () => this.resetForm());

    const exportBtn = document.getElementById('btn-export');
    if (exportBtn) exportBtn.addEventListener('click', () => this.exportData());

    const importInput = document.getElementById('import-input');
    if (importInput) {
      importInput.addEventListener('change', (e) => {
        this.importData(e.target.files[0]);
        e.target.value = '';
      });
    }

    // Login modal
    const modalSubmitBtn = document.getElementById('modal-submit');
    if (modalSubmitBtn) modalSubmitBtn.addEventListener('click', () => this.submitLogin());

    const modalSkipBtn = document.getElementById('modal-skip');
    if (modalSkipBtn) modalSkipBtn.addEventListener('click', () => this.skipLogin());

    const modalNameInput = document.getElementById('modal-name');
    if (modalNameInput) {
      modalNameInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') this.submitLogin();
      });
    }

    const modalRoleInput = document.getElementById('modal-role');
    if (modalRoleInput) {
      modalRoleInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') this.submitLogin();
      });
    }

    const loginModal = document.getElementById('login-modal');
    if (loginModal) {
      loginModal.addEventListener('click', e => {
        if (e.target === loginModal) this.skipLogin();
      });
    }

    document.addEventListener('keydown', e => {
      const modal = document.getElementById('login-modal');
      if (e.key === 'Escape' && modal && modal.classList.contains('is-open')) {
        this.skipLogin();
      }
    });

    // Window events
    window.addEventListener('load', () => this.trackSession('page_open'));
  }

  // ── THEME ──────────────────────────────────────────────────
  toggleTheme() {
    const newTheme = this.state.theme === 'dark' ? 'light' : 'dark';
    this.applyTheme(newTheme);
  }

  applyTheme(theme) {
    this.state.theme = theme;
    const html = document.documentElement;
    html.setAttribute('data-theme', theme);
    this.saveStorage('invoice-theme', theme);

    const icon = document.getElementById('theme-icon');
    const label = document.getElementById('theme-label');
    if (icon) icon.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon');
    if (label) label.textContent = theme === 'dark' ? 'Light' : 'Dark';
    this.refreshIcons();
  }

  // ── DATA PERSISTENCE ───────────────────────────────────────
  getProfileSnapshot() {
    return {
      bizName: document.getElementById('biz-name').value,
      bizTagline: document.getElementById('biz-tagline').value,
      bizPhone: document.getElementById('biz-phone').value,
      bizEmail: document.getElementById('biz-email').value,
      bizPayment: document.getElementById('biz-payment').value,
      currency: document.getElementById('currency').value,
      logoDataUrl: this.state.logoDataUrl
    };
  }

  getDocumentSnapshot() {
    const autoIncEl = document.getElementById('auto-increment');
    const taxEl = document.getElementById('tax-rate');
    return {
      fromName: document.getElementById('from-name').value,
      toName: document.getElementById('to-name').value,
      toPhone: document.getElementById('to-phone')?.value || '',
      toEmail: document.getElementById('to-email')?.value || '',
      toAddress: document.getElementById('to-address')?.value || '',
      deliveryMethod: document.getElementById('delivery-method')?.value || '',
      toDetail: document.getElementById('to-detail').value,
      docDate: document.getElementById('doc-date').value,
      docNumber: document.getElementById('doc-number').value,
      shipping: document.getElementById('shipping').value,
      discount: document.getElementById('discount').value,
      taxRate: taxEl ? taxEl.value : '',
      autoIncrement: autoIncEl ? autoIncEl.checked : false,
      docNotes: document.getElementById('doc-notes').value,
      items: this.state.items,
      docType: this.state.docType
    };
  }

  persistData() {
    this.saveStorage(this.STORAGE_KEYS.profile, JSON.stringify(this.getProfileSnapshot()));
    this.saveStorage(this.STORAGE_KEYS.document, JSON.stringify(this.getDocumentSnapshot()));
  }

  updateLogoPreviewUI() {
    const prev = document.getElementById('logo-preview');
    const clearBtn = document.getElementById('btn-clear-logo');
    const hasLogo = this.isValidLogoDataUrl(this.state.logoDataUrl);
    if (prev) {
      prev.src = hasLogo ? this.state.logoDataUrl : '';
      prev.classList.toggle('show', hasLogo);
    }
    if (clearBtn) {
      clearBtn.classList.toggle('show', hasLogo);
    }
  }

  clearLogo() {
    this.state.logoDataUrl = '';
    const logoInput = document.getElementById('logo-input');
    if (logoInput) logoInput.value = '';
    this.updateLogoPreviewUI();
    this.renderPreview();
    this.persistData();
  }

  loadPersistedData() {
    try {
      // One-time migration from legacy single-key storage
      const legacyRaw = localStorage.getItem(this.STORAGE_KEYS.legacy);
      if (legacyRaw && !localStorage.getItem(this.STORAGE_KEYS.profile) && !localStorage.getItem(this.STORAGE_KEYS.document)) {
        const legacy = JSON.parse(legacyRaw);
        const profile = {
          bizName: legacy.bizName || '',
          bizTagline: legacy.bizTagline || '',
          bizPhone: legacy.bizPhone || '',
          bizEmail: legacy.bizEmail || '',
          bizPayment: legacy.bizPayment || '',
          currency: legacy.currency || 'KSh',
          logoDataUrl: this.isValidLogoDataUrl(legacy.logoDataUrl) ? legacy.logoDataUrl : ''
        };
        const doc = {
          fromName: legacy.fromName || '',
          toName: legacy.toName || '',
          toDetail: legacy.toDetail || '',
          docDate: legacy.docDate || '',
          docNumber: legacy.docNumber || '',
          shipping: legacy.shipping || 0,
          discount: legacy.discount || 0,
          taxRate: legacy.taxRate || '',
          autoIncrement: Boolean(legacy.autoIncrement),
          docNotes: legacy.docNotes || '',
          items: Array.isArray(legacy.items) && legacy.items.length ? legacy.items : [{ name: '', qty: 1, price: '' }],
          docType: legacy.docType || 'Invoice'
        };
        this.saveStorage(this.STORAGE_KEYS.profile, JSON.stringify(profile));
        this.saveStorage(this.STORAGE_KEYS.document, JSON.stringify(doc));
        localStorage.removeItem(this.STORAGE_KEYS.legacy);
      }

      const profileRaw = localStorage.getItem(this.STORAGE_KEYS.profile);
      if (profileRaw) {
        const profile = JSON.parse(profileRaw);
        document.getElementById('biz-name').value = profile.bizName || '';
        document.getElementById('biz-tagline').value = profile.bizTagline || '';
        document.getElementById('biz-phone').value = profile.bizPhone || '';
        document.getElementById('biz-email').value = profile.bizEmail || '';
        document.getElementById('biz-payment').value = profile.bizPayment || '';
        document.getElementById('currency').value = profile.currency || 'KSh';
        this.state.logoDataUrl = this.isValidLogoDataUrl(profile.logoDataUrl) ? profile.logoDataUrl : '';
      }

      const docRaw = localStorage.getItem(this.STORAGE_KEYS.document);
      if (docRaw) {
        const doc = JSON.parse(docRaw);
        document.getElementById('from-name').value = doc.fromName || '';
        document.getElementById('to-name').value = doc.toName || '';
        if (document.getElementById('to-phone')) document.getElementById('to-phone').value = doc.toPhone || '';
        if (document.getElementById('to-email')) document.getElementById('to-email').value = doc.toEmail || '';
        if (document.getElementById('to-address')) document.getElementById('to-address').value = doc.toAddress || '';
        if (document.getElementById('delivery-method')) document.getElementById('delivery-method').value = doc.deliveryMethod || '';
        document.getElementById('to-detail').value = doc.toDetail || '';
        document.getElementById('doc-date').value = doc.docDate || '';
        document.getElementById('doc-number').value = doc.docNumber || '';
        document.getElementById('shipping').value = doc.shipping ?? 0;
        document.getElementById('discount').value = doc.discount ?? 0;
        const taxEl = document.getElementById('tax-rate');
        if (taxEl) taxEl.value = doc.taxRate ?? '';
        const autoIncEl = document.getElementById('auto-increment');
        if (autoIncEl) autoIncEl.checked = Boolean(doc.autoIncrement);
        document.getElementById('doc-notes').value = doc.docNotes || '';
        this.state.items = Array.isArray(doc.items) && doc.items.length ? doc.items : [{ name: '', qty: 1, price: '' }];
        this.state.docType = doc.docType === 'Receipt' ? 'Receipt' : 'Invoice';
      }

      this.updateLogoPreviewUI();
      this.updateDocTypeButtons();
    } catch (e) {
      console.error('Failed to load persisted data', e);
    }
  }

  resetForm() {
    if (confirm('Start a new document? Your business profile and logo will be kept.')) {
      localStorage.removeItem(this.STORAGE_KEYS.document);
      location.reload();
    }
  }

  exportData() {
    const combined = {
      ...this.getProfileSnapshot(),
      ...this.getDocumentSnapshot()
    };
    const blob = new Blob([JSON.stringify(combined, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `invoice-data-${this.getLocalDateString()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  isFiniteNumberLike(value, allowEmpty = true) {
    if (value === undefined || value === null || value === '') return allowEmpty;
    if (typeof value === 'boolean' || typeof value === 'object') return false;
    const num = Number(value);
    return Number.isFinite(num);
  }

  validateImportedData(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    if (!Array.isArray(data.items) || data.items.length === 0) return false;
    const validItems = data.items.every(
      it => it && typeof it === 'object'
        && ('name' in it || 'qty' in it || 'price' in it)
        && this.isFiniteNumberLike(it.qty)
        && this.isFiniteNumberLike(it.price)
    );
    if (!validItems) return false;
    if (data.logoDataUrl && !this.isValidLogoDataUrl(data.logoDataUrl)) return false;
    if (!this.isFiniteNumberLike(data.shipping)) return false;
    if (!this.isFiniteNumberLike(data.discount)) return false;
    if (!this.isFiniteNumberLike(data.taxRate)) return false;
    if (data.docType && data.docType !== 'Invoice' && data.docType !== 'Receipt') return false;
    return true;
  }

  importData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!this.validateImportedData(data)) {
          alert('Invalid invoice data structure!');
          return;
        }
        const profile = {
          bizName: data.bizName || '',
          bizTagline: data.bizTagline || '',
          bizPhone: data.bizPhone || '',
          bizEmail: data.bizEmail || '',
          bizPayment: data.bizPayment || '',
          currency: data.currency || 'KSh',
          logoDataUrl: this.isValidLogoDataUrl(data.logoDataUrl) ? data.logoDataUrl : ''
        };
        const doc = {
          fromName: data.fromName || '',
          toName: data.toName || '',
          toPhone: data.toPhone || '',
          toEmail: data.toEmail || '',
          toAddress: data.toAddress || '',
          deliveryMethod: data.deliveryMethod || '',
          toDetail: data.toDetail || '',
          docDate: data.docDate || '',
          docNumber: data.docNumber || '',
          shipping: data.shipping ?? 0,
          discount: data.discount ?? 0,
          taxRate: data.taxRate ?? '',
          autoIncrement: Boolean(data.autoIncrement),
          docNotes: data.docNotes || '',
          items: data.items.map(it => ({
            name: String(it.name || ''),
            qty: it.qty === '' || it.qty === undefined ? 1 : Number(it.qty),
            price: it.price === '' || it.price === undefined ? '' : Number(it.price)
          })),
          docType: data.docType || 'Invoice'
        };
        const savedProfile = this.saveStorage(this.STORAGE_KEYS.profile, JSON.stringify(profile));
        const savedDoc = this.saveStorage(this.STORAGE_KEYS.document, JSON.stringify(doc));
        if (savedProfile && savedDoc) {
          location.reload();
        }
      } catch (err) {
        alert('Invalid data file!');
      }
    };
    reader.readAsText(file);
  }

  // ── DOC TYPE ───────────────────────────────────────────────
  setDocType(type) {
    this.state.docType = type;
    this.updateDocTypeButtons();
    this.renderPreview();
    this.persistData();
  }

  updateDocTypeButtons() {
    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.classList.toggle('active', btn.textContent.includes(this.state.docType));
    });
    const label = document.getElementById('preview-type-label');
    if (label) label.textContent = this.state.docType;
  }

  // ── LOGO ───────────────────────────────────────────────────
  handleLogo(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type || !file.type.startsWith('image/')) {
      alert('Please select a valid image file (PNG, JPG, WEBP, SVG).');
      e.target.value = '';
      return;
    }

    const maxBytes = 1.5 * 1024 * 1024;
    if (file.size > maxBytes) {
      alert('Logo image must be smaller than 1.5 MB.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = ev => {
      const result = ev.target.result;
      if (!this.isValidLogoDataUrl(result)) {
        alert('Unsupported image format.');
        return;
      }

      // Keep SVG logos as-is, but downscale raster uploads so localStorage stays lightweight.
      if (file.type === 'image/svg+xml') {
        this.state.logoDataUrl = result;
        this.updateLogoPreviewUI();
        this.renderPreview();
        this.persistData();
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxDim = 260;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        this.state.logoDataUrl = canvas.toDataURL('image/png');
        this.updateLogoPreviewUI();
        this.renderPreview();
        this.persistData();
      };
      img.onerror = () => {
        this.state.logoDataUrl = result;
        this.updateLogoPreviewUI();
        this.renderPreview();
        this.persistData();
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  }

  // ── ITEMS ──────────────────────────────────────────────────
  addItem() {
    this.state.items.push({ name: '', qty: 1, price: '' });
    this.renderItems();
    this.persistData();

    // Auto-focus the new item name
    const rows = document.querySelectorAll('.item-row');
    const lastRow = rows[rows.length - 1];
    if (lastRow) {
      const input = lastRow.querySelector('input[data-field="name"]');
      if (input) input.focus();
    }
  }

  removeItem(idx) {
    if (this.state.items.length <= 1) return;
    this.state.items.splice(idx, 1);
    this.renderItems();
    this.renderPreview();
    this.persistData();
  }

  renderItems() {
    const container = document.getElementById('items-container');
    if (!container) return;
    container.innerHTML = '';

    this.state.items.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'item-row';
      row.innerHTML = `
        <div class="field">
          <label>${i === 0 ? 'Item / Service Name' : ''}</label>
          <input type="text" data-field="name" data-idx="${i}" placeholder="e.g. Mauve scrubs" value="${this.escapeHTML(item.name)}">
        </div>
        <div class="field">
          <label>${i === 0 ? 'Qty' : ''}</label>
          <input type="number" data-field="qty" data-idx="${i}" min="1" placeholder="1" value="${this.escapeHTML(item.qty)}">
        </div>
        <div class="field">
          <label>${i === 0 ? 'Unit Price' : ''}</label>
          <input type="number" data-field="price" data-idx="${i}" min="0" step="any" placeholder="0.00" value="${this.escapeHTML(item.price)}">
        </div>
        <button class="btn-remove" type="button" data-idx="${i}" title="Remove item" aria-label="Remove item">
          <i data-lucide="x" class="icon-sm"></i>
        </button>
      `;
      container.appendChild(row);
    });
    this.refreshIcons();
  }

  // ── RENDER PREVIEW ─────────────────────────────────────────
  calculateTotals() {
    const shipping = Math.max(0, parseFloat(document.getElementById('shipping').value) || 0);
    const discount = Math.max(0, parseFloat(document.getElementById('discount').value) || 0);
    const taxEl = document.getElementById('tax-rate');
    const taxRate = taxEl ? Math.min(100, Math.max(0, parseFloat(taxEl.value) || 0)) : 0;

    const subtotal = this.state.items.reduce((s, it) => {
      const qty = Math.max(0, parseFloat(it.qty) || 0);
      const price = Math.max(0, parseFloat(it.price) || 0);
      return s + qty * price;
    }, 0);
    const itemCount = this.state.items.reduce((s, it) => s + Math.max(0, parseFloat(it.qty) || 0), 0);
    const taxableBase = Math.max(0, subtotal - discount);
    const taxAmount = taxRate > 0 ? taxableBase * (taxRate / 100) : 0;
    const total = Math.max(0, subtotal + shipping - discount + taxAmount);

    return { shipping, discount, taxRate, taxAmount, subtotal, total, itemCount };
  }

  bumpDocNumber(current) {
    const trimmed = (current || '').trim();
    if (!trimmed) return `${this.state.docType.toUpperCase()}-0002`;
    const match = trimmed.match(/^(.*?)(\d+)$/);
    if (!match) return `${trimmed}-2`;
    const [, prefix, digits] = match;
    const next = String(parseInt(digits, 10) + 1).padStart(digits.length, '0');
    return `${prefix}${next}`;
  }

  maybeIncrementDocNumber() {
    const autoIncEl = document.getElementById('auto-increment');
    const docNumEl = document.getElementById('doc-number');
    if (!autoIncEl || !autoIncEl.checked || !docNumEl) return;
    docNumEl.value = this.bumpDocNumber(docNumEl.value);
    this.persistData();
  }

  renderPreview() {
    const bizName  = document.getElementById('biz-name').value || 'Your Business';
    const tagline  = document.getElementById('biz-tagline').value;
    const phone    = document.getElementById('biz-phone').value;
    const email    = document.getElementById('biz-email').value;
    const payment  = document.getElementById('biz-payment').value;
    const fromName = document.getElementById('from-name').value || bizName;
    const toName   = document.getElementById('to-name').value || 'Customer';
    const toPhone  = document.getElementById('to-phone')?.value || '';
    const toEmail  = document.getElementById('to-email')?.value || '';
    const toAddr   = document.getElementById('to-address')?.value || '';
    const delivMethod = document.getElementById('delivery-method')?.value || '';
    const toDetail = document.getElementById('to-detail').value;
    const dateVal  = document.getElementById('doc-date').value;
    const currency = document.getElementById('currency').value || 'KSh';

    const dateStr  = dateVal
      ? new Date(dateVal + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
      : 'Today';

    const docNum   = document.getElementById('doc-number').value || `${this.state.docType.toUpperCase()}-0001`;
    const notes    = document.getElementById('doc-notes').value;
    const { shipping, discount, taxRate, taxAmount, subtotal, total, itemCount } = this.calculateTotals();
    const isReceipt = this.state.docType === 'Receipt';

    const logoHtml = this.isValidLogoDataUrl(this.state.logoDataUrl)
      ? `<img class="doc-logo-img" src="${this.state.logoDataUrl}" alt="logo">`
      : `<div class="doc-default-logo">
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
            <path d="M18 4C10.268 4 4 10.268 4 18s6.268 14 14 14 14-6.268 14-14S25.732 4 18 4zm0 6v8l5 3"
              stroke="white" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
         </div>`;

    const itemsRows = this.state.items.map(it => {
      const lineTotal = (parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0);
      return `<tr>
        <td><span class="item-desc">${this.escapeHTML(it.name) || '—'}</span></td>
        <td style="text-align:center">${this.escapeHTML(it.qty ?? 0)}</td>
        <td style="text-align:right">${this.formatCurrency(it.price, currency)}</td>
        <td style="text-align:right">${this.formatCurrency(lineTotal, currency)}</td>
      </tr>`;
    }).join('');

    // Reformatting contact bar (vertical format)
    const contactBar = (phone || email) ? `
      <div class="doc-contact-bar">
        ${phone ? `<div><strong>Contact:</strong> ${this.escapeHTML(phone)}</div>` : ''}
        ${email ? `<div><strong>Email:</strong> ${this.escapeHTML(email)}</div>` : ''}
      </div>` : '';

    const shippingLabel = delivMethod ? `Delivery (${this.escapeHTML(delivMethod)})` : 'Shipping';
    const shippingRow = shipping > 0
      ? `<tr><td class="doc-totals-label">${shippingLabel}</td><td>${this.formatCurrency(shipping, currency)}</td></tr>`
      : `<tr><td class="doc-totals-label">${shippingLabel}</td><td>FREE</td></tr>`;
    const discountRow = discount > 0
      ? `<tr><td class="doc-totals-label">Discount</td><td>-${this.formatCurrency(discount, currency)}</td></tr>`
      : '';
    const taxRow = taxRate > 0
      ? `<tr><td class="doc-totals-label">Tax / VAT (${taxRate}%)</td><td>${this.formatCurrency(taxAmount, currency)}</td></tr>`
      : '';
    const totalLabel = isReceipt ? 'Amount Paid' : 'Amount Due';
    const paidBadge = isReceipt
      ? `<span class="doc-status-paid"><i data-lucide="check-circle-2" class="icon-sm"></i> PAID</span>`
      : '';
    const footerMsg = isReceipt ? 'Thank you for your payment!' : 'Thank you for your order!';

    document.getElementById('doc-output').innerHTML = `
      <div class="doc-top-bar"></div>
      <div class="doc-pro-header">
        <div class="doc-pro-brand">
          ${logoHtml}
          <div>
            <div class="doc-company-name">${this.escapeHTML(bizName)}</div>
            ${tagline ? `<div class="doc-tagline">${this.escapeHTML(tagline)}</div>` : ''}
            ${(phone || email) ? `
              <div class="doc-pro-contact">
                ${phone ? `<span>${this.escapeHTML(phone)}</span>` : ''}
                ${phone && email ? `<span>·</span>` : ''}
                ${email ? `<span>${this.escapeHTML(email)}</span>` : ''}
              </div>` : ''}
          </div>
        </div>

        <div class="doc-pro-badge-col">
          <div class="doc-doc-type-row">
            <div class="doc-doc-type">${this.escapeHTML(this.state.docType.toUpperCase())}</div>
            ${paidBadge}
          </div>
          <div class="doc-order-id"><strong>#${this.escapeHTML(docNum)}</strong></div>
          <div class="doc-meta-date">${dateStr}</div>
        </div>
      </div>

      <div class="doc-pro-parties">
        <div class="doc-party">
          <div class="party-label">${isReceipt ? 'Received From' : 'Bill To'}</div>
          <div class="party-name">${this.escapeHTML(toName)}</div>
          ${toPhone ? `<div class="party-detail">${this.escapeHTML(toPhone)}</div>` : ''}
          ${toEmail ? `<div class="party-detail">${this.escapeHTML(toEmail)}</div>` : ''}
          ${toDetail ? `<div class="party-detail">${this.escapeHTML(toDetail)}</div>` : ''}
        </div>

        <div class="doc-party">
          <div class="party-label">From &amp; Delivery</div>
          <div class="party-name">${this.escapeHTML(fromName)}</div>
          ${delivMethod ? `<div class="party-detail">Method: ${this.escapeHTML(delivMethod)}</div>` : ''}
          ${toAddr ? `<div class="party-detail">Address: ${this.escapeHTML(toAddr)}</div>` : ''}
        </div>
      </div>

      <div class="doc-items-wrap">
        <table class="doc-items">
          <thead>
            <tr>
              <th>Description</th>
              <th style="text-align:center">Qty</th>
              <th style="text-align:right">Unit Price</th>
              <th style="text-align:right">Total</th>
            </tr>
          </thead>
          <tbody>${itemsRows}</tbody>
        </table>
      </div>

      <table class="doc-totals">
        <tr><td class="doc-totals-label">${itemCount} Item${itemCount !== 1 ? 's' : ''}</td><td>${this.formatCurrency(subtotal, currency)}</td></tr>
        ${shippingRow}
        ${discountRow}
        ${taxRow}
        <tr class="total-row"><td>${totalLabel}</td><td>${this.formatCurrency(total, currency)}</td></tr>
      </table>

      ${notes ? `<div class="doc-notes"><strong>Notes</strong>${this.escapeHTML(notes)}</div>` : ''}

      <div class="doc-footer">
        <strong>${footerMsg}</strong>
      </div>

      ${payment ? `<div class="doc-payment-footer"><i data-lucide="credit-card" class="icon"></i> ${this.escapeHTML(payment)}</div>` : ''}
    `;

    const typeLabel = document.getElementById('preview-type-label');
    if (typeLabel) typeLabel.textContent = this.state.docType;
    this.refreshIcons();
  }

  // ── HELPERS ────────────────────────────────────────────────
  refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  getLocalDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  saveStorage(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (err) {
      console.warn('Storage write failed:', err);
      if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
        alert('Storage limit reached. Try using a smaller logo image.');
      }
      return false;
    }
  }

  isValidLogoDataUrl(url) {
    if (typeof url !== 'string') return false;
    return (
      /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(url) ||
      /^https:\/\/.+/i.test(url)
    );
  }

  shareOnWhatsApp() {
    const bizName = (document.getElementById('biz-name')?.value || 'Business').trim();
    const docNum = (document.getElementById('doc-number')?.value || this.state.docType).trim();
    const toName = (document.getElementById('to-name')?.value || 'Customer').trim();
    const currency = document.getElementById('currency')?.value || 'KSh';
    const payment = (document.getElementById('biz-payment')?.value || '').trim();
    const { total } = this.calculateTotals();

    const itemLines = this.state.items
      .filter((it) => (it.name || '').trim())
      .map((it) => `• ${it.name} x${it.qty || 1} — ${currency} ${((parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0)).toLocaleString()}`);

    const lines = [
      `*${bizName} — ${this.state.docType} #${docNum}*`,
      `For: ${toName}`,
      '',
      ...itemLines,
      '',
      `*Total: ${currency} ${total.toLocaleString()}*`,
      payment ? `Payment: ${payment}` : null,
    ].filter((l) => l !== null);

    window.open(`https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener,noreferrer');
  }

  escapeHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  formatCurrency(num, symbol = 'KSh') {
    const val = parseFloat(num) || 0;
    const formatted = new Intl.NumberFormat('en-KE', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(val);
    return `${this.escapeHTML(symbol)} ${formatted}`;
  }

  // ── TRACKING ───────────────────────────────────────────────
  checkSetupBanner() {
    const setupBanner = document.getElementById('setup-banner');
    if (this.SHEET_URL && !this.SHEET_URL.includes('YOUR_APPS_SCRIPT_URL_HERE')) {
      if (setupBanner) setupBanner.style.display = 'none';
    }
  }

  isTrackingOptedOut(user) {
    return Boolean(user && user.role === 'Skipped');
  }

  checkLogin() {
    const modal = document.getElementById('login-modal');
    const storedUser = this.getStoredUser();
    if (!storedUser) {
      if (modal) {
        modal.classList.add('is-open');
        setTimeout(() => {
          const nameInput = document.getElementById('modal-name');
          if (nameInput) nameInput.focus();
        }, 150);
      }
      return;
    }
    if (modal) modal.classList.remove('is-open');
    this.updateTrackingPill(!this.isTrackingOptedOut(storedUser));
  }

  closeLoginModal() {
    const modal = document.getElementById('login-modal');
    if (modal) modal.classList.remove('is-open');
    const bizName = document.getElementById('biz-name');
    if (bizName) bizName.focus();
  }

  submitLogin() {
    const nameInput = document.getElementById('modal-name');
    const roleInput = document.getElementById('modal-role');
    const name = nameInput.value.trim() || 'Anonymous';
    const role = roleInput.value.trim();
    this.state.currentUser = { name, role };
    sessionStorage.setItem('invoice-user', JSON.stringify(this.state.currentUser));

    this.closeLoginModal();
    this.updateTrackingPill(true);
    this.trackSession('page_open');
  }

  skipLogin() {
    this.state.currentUser = { name: 'Anonymous', role: 'Skipped' };
    sessionStorage.setItem('invoice-user', JSON.stringify(this.state.currentUser));

    this.closeLoginModal();
    this.updateTrackingPill(false);
  }

  updateTrackingPill(active) {
    const dot = document.getElementById('track-dot');
    const text = document.getElementById('track-pill-text');
    if (dot) dot.classList.toggle('live', active);
    if (text) text.textContent = active ? `Tracking: ${this.state.currentUser.name}` : 'Not tracking';
    this.state.trackingActive = active;
  }

  trackSession(eventType) {
    if (!this.state.trackingActive || !this.SHEET_URL || this.SHEET_URL.includes('YOUR_APPS_SCRIPT_URL_HERE')) return;

    this.sendToSheet({
      type: 'session',
      event: eventType,
      user: this.state.currentUser.name,
      role: this.state.currentUser.role,
      timestamp: new Date().toISOString(),
      device: /Mobi|Android/i.test(navigator.userAgent) ? 'Mobile' : 'Desktop',
      browser: navigator.userAgent.split(') ')[0].split('(')[1] || 'Unknown',
    });
  }

  trackDocument() {
    if (!this.state.trackingActive || !this.SHEET_URL || this.SHEET_URL.includes('YOUR_APPS_SCRIPT_URL_HERE')) return;

    const { taxRate, taxAmount, total, itemCount } = this.calculateTotals();

    this.sendToSheet({
      type: 'document',
      event: 'generated',
      user: this.state.currentUser.name,
      role: this.state.currentUser.role,
      docType: this.state.docType,
      docNumber: document.getElementById('doc-number').value || 'N/A',
      business: document.getElementById('biz-name').value || 'Unnamed',
      client:   document.getElementById('to-name').value   || 'Unknown',
      itemCount,
      taxRate,
      taxAmount: taxAmount.toFixed(2),
      total: total.toFixed(2),
      currency: document.getElementById('currency').value || 'KSh',
      timestamp: new Date().toISOString(),
    });
  }

  sendToSheet(payload) {
    const body = JSON.stringify(payload);

    // Method 1: sendBeacon with text/plain to avoid CORS preflight on Apps Script
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'text/plain' });
      if (navigator.sendBeacon(this.SHEET_URL, blob)) return;
    }

    // Method 2: fetch no-cors POST, with GET image-ping fallback
    fetch(this.SHEET_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body,
    }).catch(() => {
      const slim = payload.type === 'document'
        ? {
            t: 'document',
            e: payload.event,
            u: payload.user,
            dt: payload.docType,
            dn: payload.docNumber,
            b: payload.business,
            c: payload.client,
            ic: payload.itemCount,
            tr: payload.taxRate,
            ta: payload.taxAmount,
            tot: payload.total,
            cur: payload.currency,
            ts: payload.timestamp,
          }
        : {
            t: 'session',
            e: payload.event,
            u: payload.user,
            ts: payload.timestamp,
          };
      const ping = new Image();
      ping.src = `${this.SHEET_URL}?data=${encodeURIComponent(JSON.stringify(slim))}`;
    });
  }
}

// ── INITIALIZE ───────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  window.app = new InvoiceApp();
});

