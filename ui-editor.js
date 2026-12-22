"use strict";
(() => {
  const params = new URLSearchParams(window.location.search);
  if (params.get("ui-edit") !== "1") return;

  const TABLE = "ui_text_overrides";
  const PAGE_KEY = "index";
  const $ = selector => document.querySelector(selector);

  let client = null;
  let user = null;
  let workspaces = [];
  let activeWorkspaceId = "";
  let activeWorkspaceName = "";
  let overrides = new Map();
  let selectedNode = null;
  let selectedKey = "";
  let selectedOriginal = "";
  let selectedBaseline = "";
  let selectedRecord = null;
  let selectionMode = true;
  let previewEnabled = true;
  let busy = false;
  let observer = null;
  let applying = false;
  let scanQueued = false;

  let previewRoot = null;
  let previewContent = null;
  let consoleRoot = null;

  function setStatus(message, error = false, success = false) {
    const node = $("#uiEditorStatus");
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("is-error", Boolean(error));
    node.classList.toggle("is-success", Boolean(success));
  }

  function setBusy(value) {
    busy = Boolean(value);
    [
      "#uiEditorSaveBtn", "#uiEditorResetOneBtn", "#uiEditorResetAllBtn",
      "#uiEditorReloadBtn", "#uiEditorExportBtn", "#uiEditorImportLabel",
      "#uiEditorModeBtn", "#uiEditorViewport"
    ].forEach(selector => {
      const node = $(selector);
      if (node) node.disabled = busy;
    });
  }

  function createWorkspaceLayout() {
    const originalNodes = [...document.body.childNodes];
    document.body.classList.add("ui-editor-layout");

    previewRoot = document.createElement("main");
    previewRoot.id = "uiEditorPreview";
    previewRoot.className = "ui-editor-preview";
    previewRoot.setAttribute("aria-label", "Pratinjau website");

    const frame = document.createElement("div");
    frame.id = "uiEditorPreviewFrame";
    frame.className = "ui-editor-preview-frame";

    previewContent = document.createElement("div");
    previewContent.id = "uiEditorPreviewContent";
    previewContent.className = "ui-editor-preview-content";

    originalNodes.forEach(node => previewContent.appendChild(node));
    frame.appendChild(previewContent);
    previewRoot.appendChild(frame);
    document.body.appendChild(previewRoot);
  }

  function createConsole() {
    consoleRoot = document.createElement("aside");
    consoleRoot.id = "uiEditorRoot";
    consoleRoot.className = "ui-editor-root";
    consoleRoot.setAttribute("aria-label", "Konsol visual editor");
    consoleRoot.innerHTML = `
      <header class="ui-editor-header">
        <div class="ui-editor-brand-row">
          <div class="ui-editor-mark">U</div>
          <div class="ui-editor-brand-copy">
            <strong>UNITEE VISUAL EDITOR</strong>
            <small id="uiEditorWorkspaceName">Memuat workspace…</small>
          </div>
          <span class="ui-editor-live-dot" title="Editor aktif"></span>
        </div>
        <div class="ui-editor-header-actions">
          <div id="uiEditorWorkspaceSlot" class="ui-editor-workspace-slot"></div>
          <button type="button" id="uiEditorReloadBtn" class="ui-editor-icon-button" title="Muat ulang teks tersimpan" aria-label="Muat ulang">↻</button>
          <button type="button" id="uiEditorCloseBtn" class="ui-editor-icon-button" title="Keluar dari editor" aria-label="Keluar">×</button>
        </div>
      </header>

      <div class="ui-editor-account-strip">
        <span id="uiEditorSignedIn">Memeriksa akun admin…</span>
        <span id="uiEditorAccessState">ADMIN</span>
      </div>

      <div id="uiEditorStatus" class="ui-editor-status" role="status" aria-live="polite">Menyiapkan konsol…</div>

      <section class="ui-editor-section ui-editor-mode-section">
        <div class="ui-editor-section-heading">
          <div><span class="ui-editor-kicker">MODE KERJA</span><strong>Kontrol editor</strong></div>
          <span class="ui-editor-section-hint">Ctrl + Shift + E</span>
        </div>
        <div class="ui-editor-mode-switch">
          <button type="button" id="uiEditorModeBtn" class="is-active">Pilih Teks</button>
          <button type="button" id="uiEditorNavigateBtn">Navigasi</button>
        </div>
        <p id="uiEditorModeHelp" class="ui-editor-help">Klik teks di area kiri untuk mengedit. Pindah tab dengan mode Navigasi.</p>
      </section>

      <section class="ui-editor-section ui-editor-view-section">
        <div class="ui-editor-section-heading">
          <div><span class="ui-editor-kicker">TAMPILAN</span><strong>Ukuran pratinjau</strong></div>
        </div>
        <select id="uiEditorViewport" class="ui-editor-select" aria-label="Ukuran pratinjau">
          <option value="fluid">Desktop · Mengikuti layar</option>
          <option value="laptop">Laptop · 1280 px</option>
          <option value="tablet">Tablet · 820 px</option>
          <option value="mobile">Mobile · 390 px</option>
        </select>
      </section>

      <section class="ui-editor-section ui-editor-search-section">
        <div class="ui-editor-section-heading">
          <div><span class="ui-editor-kicker">PENCARIAN</span><strong>Cari teks halaman</strong></div>
          <span id="uiEditorTextCount" class="ui-editor-count">0 teks</span>
        </div>
        <div class="ui-editor-search-wrap">
          <span aria-hidden="true">⌕</span>
          <input id="uiEditorSearch" type="search" placeholder="Cari menu, judul, label…" autocomplete="off">
          <button type="button" id="uiEditorClearSearch" title="Hapus pencarian" aria-label="Hapus pencarian">×</button>
        </div>
        <div id="uiEditorTextList" class="ui-editor-text-list">
          <div class="ui-editor-empty-list">Memuat daftar teks…</div>
        </div>
      </section>

      <section class="ui-editor-section ui-editor-edit-section">
        <div class="ui-editor-section-heading">
          <div><span class="ui-editor-kicker">PROPERTI TEKS</span><strong id="uiEditorSelectedTitle">Belum ada pilihan</strong></div>
          <span id="uiEditorSelectedState" class="ui-editor-field-state">PILIH TEKS</span>
        </div>
        <div id="uiEditorNoSelection" class="ui-editor-no-selection">
          <span class="ui-editor-no-selection-icon">✎</span>
          <strong>Pilih tulisan di preview kiri</strong>
          <small>Atau klik salah satu hasil pencarian untuk membuka editornya.</small>
        </div>
        <form id="uiEditorForm" class="ui-editor-form" hidden>
          <div class="ui-editor-path" id="uiEditorElementPath">Elemen terpilih</div>
          <label for="uiEditorTextInput">Isi teks</label>
          <textarea id="uiEditorTextInput" rows="4" maxlength="2000" spellcheck="false"></textarea>
          <div class="ui-editor-input-meta">
            <span id="uiEditorCharCount">0 karakter</span>
            <label class="ui-editor-preview-toggle"><input id="uiEditorPreviewToggle" type="checkbox" checked> Pratinjau langsung</label>
          </div>
          <div class="ui-editor-edit-actions">
            <button type="button" id="uiEditorResetOneBtn" class="ui-editor-button ui-editor-button-quiet" hidden>Kembalikan asli</button>
            <span class="ui-editor-action-spacer"></span>
            <button type="button" id="uiEditorCancelBtn" class="ui-editor-button ui-editor-button-light">Batal</button>
            <button type="submit" id="uiEditorSaveBtn" class="ui-editor-button ui-editor-button-primary">Simpan teks</button>
          </div>
        </form>
      </section>

      <section class="ui-editor-section ui-editor-tools-section">
        <div class="ui-editor-section-heading">
          <div><span class="ui-editor-kicker">TOOLS ADMIN</span><strong>Kelola perubahan</strong></div>
          <span id="uiEditorChangeCount" class="ui-editor-count">0 perubahan</span>
        </div>
        <div class="ui-editor-tools-grid">
          <button type="button" id="uiEditorExportBtn" class="ui-editor-button ui-editor-button-light">Backup JSON</button>
          <label for="uiEditorImportFile" id="uiEditorImportLabel" class="ui-editor-button ui-editor-button-light">Impor JSON</label>
          <input type="file" id="uiEditorImportFile" accept="application/json,.json" hidden>
          <button type="button" id="uiEditorResetAllBtn" class="ui-editor-button ui-editor-button-danger">Reset semua teks</button>
        </div>
        <p class="ui-editor-help">Perubahan disimpan untuk workspace aktif dan terlihat oleh anggota workspace. Reset semua mengembalikan teks halaman ke versi asli.</p>
      </section>

      <footer class="ui-editor-footer">
        <span><i></i> Terhubung ke database workspace</span>
        <span>UNITEE · ADMIN</span>
      </footer>
    `;
    document.body.appendChild(consoleRoot);
  }

  function isInsideIgnoredRegion(element) {
    return Boolean(element.closest(
      "#uiEditorRoot,[data-ui-noedit],script,style,textarea,input,select,option,svg,canvas,pre,code,iframe,[contenteditable='true']," +
      ".toast,.modal-backdrop,.modal,.dropdown-menu,.select-options,.preview-wrap," +
      ".accessory-preview-card,.delivery-preview-card,.invoice-preview-side," +
      "#accessoryPrintDocument,#deliveryPrintDocument,#invoiceDocument"
    ));
  }

  function isEditableTextNode(node, includeHidden = false) {
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.parentElement) return false;
    const parent = node.parentElement;
    const value = node.nodeValue || "";
    if (!value.trim() || value.length > 2000) return false;
    if (isInsideIgnoredRegion(parent)) return false;
    if (parent.isContentEditable) return false;
    if (!includeHidden && parent.getClientRects().length === 0) return false;
    return true;
  }

  function textNodesFor(element) {
    return [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE);
  }

  function cssEscape(value) {
    if (window.CSS?.escape) return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, char => "\\" + char);
  }

  function segmentFor(element) {
    if (element.id) return "#" + cssEscape(element.id);
    const parent = element.parentElement;
    if (!parent) return element.tagName.toLowerCase();
    const siblings = [...parent.children].filter(node => node.tagName === element.tagName);
    return element.tagName.toLowerCase() + ":nth-of-type(" + (siblings.indexOf(element) + 1) + ")";
  }

  function elementPath(element) {
    const parts = [];
    let current = element;
    while (current && current !== previewContent && current !== document.body && current !== document.documentElement) {
      parts.unshift(segmentFor(current));
      if (current.id) break;
      current = current.parentElement;
    }
    return "#uiEditorPreviewContent" + (parts.length ? " > " + parts.join(" > ") : "");
  }

  function keyFor(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.parentElement) return "";
    const index = textNodesFor(node.parentElement).indexOf(node);
    if (index < 0) return "";
    return elementPath(node.parentElement) + "::text[" + index + "]";
  }

  function collectTextNodes(includeHidden = false) {
    const found = [];
    if (!previewContent) return found;
    const walker = document.createTreeWalker(previewContent, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (isEditableTextNode(node, includeHidden)) found.push(node);
    }
    return found;
  }

  function getLabelForNode(node) {
    const parent = node.parentElement;
    const value = (node.nodeValue || "").trim().replace(/\s+/g, " ");
    const tag = parent?.tagName?.toLowerCase() || "teks";
    return { value, tag, path: keyFor(node) };
  }

  function renderTextList() {
    const container = $("#uiEditorTextList");
    if (!container) return;
    const all = collectTextNodes();
    const query = $("#uiEditorSearch").value.trim().toLowerCase();
    const records = all.map(node => ({ node, ...getLabelForNode(node) }));
    const filtered = records.filter(item => !query || item.value.toLowerCase().includes(query));
    const maxItems = 180;
    const fragment = document.createDocumentFragment();

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "ui-editor-empty-list";
      empty.textContent = query ? "Teks yang dicari tidak ditemukan pada halaman aktif." : "Tidak ada teks yang bisa diedit pada halaman aktif.";
      fragment.appendChild(empty);
    } else {
      filtered.slice(0, maxItems).forEach(item => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ui-editor-text-item" + (item.path === selectedKey ? " is-selected" : "");
        button.dataset.elementKey = item.path;

        const line = document.createElement("span");
        line.className = "ui-editor-text-item-value";
        line.textContent = item.value;

        const meta = document.createElement("small");
        meta.textContent = item.tag + (overrides.has(item.path) ? " · sudah diubah" : "");

        button.append(line, meta);
        button.addEventListener("click", () => openEditor(item.node, true));
        fragment.appendChild(button);
      });

      if (filtered.length > maxItems) {
        const note = document.createElement("div");
        note.className = "ui-editor-list-note";
        note.textContent = "Menampilkan 180 dari " + filtered.length + " hasil. Gunakan pencarian untuk mempersempit daftar.";
        fragment.appendChild(note);
      }
    }

    container.replaceChildren(fragment);
    $("#uiEditorTextCount").textContent = filtered.length + " teks";
    $("#uiEditorChangeCount").textContent = overrides.size + " perubahan";
  }

  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    window.requestAnimationFrame(() => {
      scanQueued = false;
      applyOverrides();
      renderTextList();
    });
  }

  function applyOverrides() {
    if (applying || !overrides.size) return;
    applying = true;
    try {
      collectTextNodes().forEach(node => {
        const record = overrides.get(keyFor(node));
        if (record && node.nodeValue !== record.override_text) {
          node.nodeValue = record.override_text;
        }
      });
    } finally {
      applying = false;
    }
  }

  function setViewport(value) {
    const allowed = ["fluid", "laptop", "tablet", "mobile"];
    const next = allowed.includes(value) ? value : "fluid";
    previewContent.dataset.viewport = next;
    $("#uiEditorViewport").value = next;
  }

  function setMode(navigate) {
    selectionMode = !navigate;
    document.body.classList.toggle("ui-editor-select-mode", selectionMode);
    $("#uiEditorModeBtn").classList.toggle("is-active", selectionMode);
    $("#uiEditorNavigateBtn").classList.toggle("is-active", !selectionMode);
    $("#uiEditorModeHelp").textContent = selectionMode
      ? "Klik teks di area kiri untuk mengedit. Pindah tab dengan mode Navigasi."
      : "Navigasi aktif. Tab dan tombol di area kiri bisa digunakan seperti website biasa.";
    if (!selectionMode) closeEditor(true);
    setStatus(selectionMode ? "Mode pilih teks aktif." : "Mode navigasi aktif.");
  }

  function updateCharacterCount() {
    $("#uiEditorCharCount").textContent = $("#uiEditorTextInput").value.length.toLocaleString("id-ID") + " karakter";
  }

  function closeEditor(restorePreview = true) {
    if (restorePreview && selectedNode?.isConnected && selectedBaseline !== null) {
      selectedNode.nodeValue = selectedBaseline;
    }
    selectedNode?.parentElement?.classList.remove("ui-editor-selected");
    selectedNode = null;
    selectedKey = "";
    selectedOriginal = "";
    selectedBaseline = "";
    selectedRecord = null;
    $("#uiEditorForm").hidden = true;
    $("#uiEditorNoSelection").hidden = false;
    $("#uiEditorSelectedTitle").textContent = "Belum ada pilihan";
    $("#uiEditorSelectedState").textContent = "PILIH TEKS";
    renderTextList();
  }

  function openEditor(node, fromList = false) {
    if (!isEditableTextNode(node)) {
      setStatus("Elemen ini tidak dapat diedit sebagai teks.", true);
      return;
    }
    const key = keyFor(node);
    if (!key) return;
    closeEditor(true);
    selectedNode = node;
    selectedKey = key;
    selectedRecord = overrides.get(key) || null;
    selectedBaseline = node.nodeValue;
    selectedOriginal = selectedRecord?.original_text ?? node.nodeValue;

    const parent = node.parentElement;
    const heading = (node.nodeValue || "").trim().replace(/\s+/g, " ");
    $("#uiEditorSelectedTitle").textContent = heading.length > 46 ? heading.slice(0, 43) + "…" : heading;
    $("#uiEditorSelectedState").textContent = selectedRecord ? "SUDAH DIUBAH" : "TEKS ASLI";
    $("#uiEditorElementPath").textContent = elementPath(parent);
    $("#uiEditorTextInput").value = node.nodeValue;
    $("#uiEditorPreviewToggle").checked = true;
    previewEnabled = true;
    $("#uiEditorForm").hidden = false;
    $("#uiEditorNoSelection").hidden = true;
    $("#uiEditorResetOneBtn").hidden = !selectedRecord;
    parent.classList.add("ui-editor-selected");
    updateCharacterCount();
    renderTextList();
    if (!previewRoot.contains(parent)) return;
    parent.scrollIntoView({ block: "nearest", behavior: "smooth" });
    $("#uiEditorTextInput").focus();
  }

  async function loadOverrides() {
    const { data, error } = await client
      .from(TABLE)
      .select("id,page_key,element_key,original_text,override_text,updated_at")
      .eq("workspace_id", activeWorkspaceId)
      .eq("page_key", PAGE_KEY);
    if (error) throw error;
    overrides = new Map((data || []).map(row => [row.element_key, row]));
    applyOverrides();
    renderTextList();
    $("#uiEditorWorkspaceName").textContent = activeWorkspaceName;
    $("#uiEditorSignedIn").textContent = user?.email || "Admin Workspace";
    $("#uiEditorChangeCount").textContent = overrides.size + " perubahan";
    setStatus(overrides.size + " perubahan teks diterapkan pada workspace " + activeWorkspaceName + ".", false, true);
  }

  function restoreWorkspaceOverrides() {
    const nodes = collectTextNodes(true);
    nodes.forEach(node => {
      const record = overrides.get(keyFor(node));
      if (record) node.nodeValue = record.original_text;
    });
  }

  async function saveOverride(event) {
    event.preventDefault();
    if (busy || !selectedNode || !selectedKey) return;
    const nextValue = $("#uiEditorTextInput").value;
    if (!nextValue.trim()) return setStatus("Teks tidak boleh kosong. Gunakan Kembalikan asli bila ingin menghapus perubahan.", true);
    if (nextValue.length > 2000) return setStatus("Maksimal 2.000 karakter.", true);

    const payload = {
      workspace_id: activeWorkspaceId,
      page_key: PAGE_KEY,
      element_key: selectedKey,
      original_text: selectedOriginal,
      override_text: nextValue,
      updated_by: user.id,
      updated_at: new Date().toISOString()
    };

    setBusy(true);
    setStatus("Menyimpan perubahan ke workspace…");
    try {
      const { data, error } = await client.from(TABLE)
        .upsert(payload, { onConflict: "workspace_id,page_key,element_key" })
        .select("id,page_key,element_key,original_text,override_text,updated_at")
        .single();
      if (error) throw error;
      overrides.set(selectedKey, data);
      if (selectedNode?.isConnected) selectedNode.nodeValue = nextValue;
      closeEditor(false);
      renderTextList();
      setStatus("Teks berhasil disimpan. Perubahan akan terlihat oleh anggota workspace.", false, true);
    } catch (error) {
      setStatus(error.message || "Teks gagal disimpan.", true);
    } finally {
      setBusy(false);
    }
  }

  async function resetOne() {
    if (busy || !selectedRecord) return;
    const record = selectedRecord;
    const node = selectedNode;
    const key = selectedKey;
    setBusy(true);
    setStatus("Mengembalikan teks asli…");
    try {
      const { error } = await client.from(TABLE)
        .delete()
        .eq("id", record.id)
        .eq("workspace_id", activeWorkspaceId);
      if (error) throw error;
      overrides.delete(key);
      if (node?.isConnected) node.nodeValue = record.original_text;
      closeEditor(false);
      renderTextList();
      setStatus("Teks terpilih sudah dikembalikan ke versi asli.", false, true);
    } catch (error) {
      setStatus(error.message || "Gagal mengembalikan teks asli.", true);
    } finally {
      setBusy(false);
    }
  }

  async function resetAll() {
    if (busy || overrides.size === 0) return;
    const ok = window.confirm("Reset semua " + overrides.size + " perubahan teks untuk workspace " + activeWorkspaceName + "? Semua tulisan akan kembali ke versi asli.");
    if (!ok) return;
    setBusy(true);
    setStatus("Mengembalikan semua teks ke versi asli…");
    try {
      const { error } = await client.from(TABLE)
        .delete()
        .eq("workspace_id", activeWorkspaceId)
        .eq("page_key", PAGE_KEY);
      if (error) throw error;
      restoreWorkspaceOverrides();
      overrides.clear();
      closeEditor(false);
      renderTextList();
      setStatus("Semua perubahan teks berhasil direset.", false, true);
    } catch (error) {
      setStatus(error.message || "Reset semua gagal.", true);
    } finally {
      setBusy(false);
    }
  }

  async function changeWorkspace(id) {
    const target = workspaces.find(item => item.id === id);
    if (!target || target.id === activeWorkspaceId) return;
    restoreWorkspaceOverrides();
    closeEditor(false);
    activeWorkspaceId = target.id;
    activeWorkspaceName = target.name;
    overrides.clear();
    $("#uiEditorWorkspaceName").textContent = activeWorkspaceName;
    try {
      await loadOverrides();
    } catch (error) {
      setStatus(error.message || "Gagal memuat data workspace.", true);
    }
  }

  function downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportOverrides() {
    const records = [...overrides.values()].map(({ page_key, element_key, original_text, override_text }) => ({
      page_key, element_key, original_text, override_text
    }));
    downloadJson({
      format: "unitee-ui-text-overrides",
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace: { id: activeWorkspaceId, name: activeWorkspaceName },
      overrides: records
    }, "unitee-ui-text-backup.json");
    setStatus(records.length + " perubahan berhasil diekspor ke backup JSON.", false, true);
  }

  async function importOverrides(file) {
    if (!file || busy) return;
    setBusy(true);
    setStatus("Membaca backup JSON…");
    try {
      const backup = JSON.parse(await file.text());
      const rows = backup?.overrides;
      if (!Array.isArray(rows) || rows.length === 0) throw new Error("File tidak memiliki daftar perubahan teks.");
      const payload = rows.map(row => {
        if (!row.element_key || !row.original_text || !String(row.override_text || "").trim()) {
          throw new Error("Backup memiliki data perubahan yang tidak lengkap.");
        }
        return {
          workspace_id: activeWorkspaceId,
          page_key: PAGE_KEY,
          element_key: String(row.element_key).slice(0, 1600),
          original_text: String(row.original_text).slice(0, 2000),
          override_text: String(row.override_text).slice(0, 2000),
          updated_by: user.id,
          updated_at: new Date().toISOString()
        };
      });
      const { error } = await client.from(TABLE).upsert(payload, { onConflict: "workspace_id,page_key,element_key" });
      if (error) throw error;
      await loadOverrides();
      setStatus(payload.length + " perubahan berhasil diimpor.", false, true);
    } catch (error) {
      setStatus(error.message || "Backup gagal diimpor.", true);
    } finally {
      $("#uiEditorImportFile").value = "";
      setBusy(false);
    }
  }

  async function verifyAdmin() {
    const config = window.SPK_CONFIG;
    if (!config?.supabaseUrl || !config?.supabaseAnonKey || !window.supabase?.createClient) {
      throw new Error("Konfigurasi Supabase tidak tersedia.");
    }
    client = window.supabase.createClient(config.supabaseUrl.trim(), config.supabaseAnonKey.trim(), {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    user = sessionData.session?.user;
    if (!user) throw new Error("Login dahulu melalui Akun / Login SPK Generator, lalu buka mode edit kembali.");

    const { data: memberships, error: membershipError } = await client.from("workspace_members")
      .select("workspace_id")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .eq("status", "active");
    if (membershipError) throw membershipError;
    if (!memberships?.length) throw new Error("Akses ditolak. Akun ini bukan Admin Workspace.");

    const { data: rows, error: workspaceError } = await client.from("workspaces")
      .select("id,name")
      .in("id", memberships.map(row => row.workspace_id))
      .order("name", { ascending: true });
    if (workspaceError) throw workspaceError;
    workspaces = rows || [];
    if (!workspaces.length) throw new Error("Workspace admin tidak ditemukan.");

    activeWorkspaceId = workspaces[0].id;
    activeWorkspaceName = workspaces[0].name;
    if (workspaces.length > 1) {
      const select = document.createElement("select");
      select.id = "uiEditorWorkspaceSelect";
      select.className = "ui-editor-workspace-select";
      select.setAttribute("aria-label", "Pilih workspace");
      workspaces.forEach(row => {
        const option = document.createElement("option");
        option.value = row.id;
        option.textContent = row.name;
        select.appendChild(option);
      });
      $("#uiEditorWorkspaceSlot").replaceChildren(select);
      select.addEventListener("change", () => void changeWorkspace(select.value));
    }
    $("#uiEditorWorkspaceName").textContent = activeWorkspaceName;
    $("#uiEditorSignedIn").textContent = user.email || "Admin Workspace";
    await loadOverrides();
  }

  function handlePreviewInput() {
    if (!selectedNode || !selectedNode.isConnected) return;
    updateCharacterCount();
    if (previewEnabled) {
      selectedNode.nodeValue = $("#uiEditorTextInput").value;
    }
  }

  function getTextNodeAtPoint(event) {
    let range = null;
    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(event.clientX, event.clientY);
      if (range?.startContainer?.nodeType === Node.TEXT_NODE && isEditableTextNode(range.startContainer)) return range.startContainer;
    }
    if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(event.clientX, event.clientY);
      if (pos?.offsetNode?.nodeType === Node.TEXT_NODE && isEditableTextNode(pos.offsetNode)) return pos.offsetNode;
    }
    let target = event.target;
    while (target && target !== previewContent) {
      if (target.nodeType === Node.ELEMENT_NODE) {
        const direct = textNodesFor(target).find(node => node.nodeValue.trim() && isEditableTextNode(node));
        if (direct && target.childElementCount === 0) return direct;
      }
      target = target.parentElement;
    }
    return null;
  }

  function bindEvents() {
    document.addEventListener("click", event => {
      if (!previewContent?.contains(event.target) || !selectionMode || busy) return;
      const node = getTextNodeAtPoint(event);
      if (!node) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      openEditor(node, false);
    }, true);

    $("#uiEditorModeBtn").addEventListener("click", () => setMode(false));
    $("#uiEditorNavigateBtn").addEventListener("click", () => setMode(true));
    $("#uiEditorViewport").addEventListener("change", event => setViewport(event.target.value));
    $("#uiEditorSearch").addEventListener("input", renderTextList);
    $("#uiEditorClearSearch").addEventListener("click", () => {
      $("#uiEditorSearch").value = "";
      renderTextList();
      $("#uiEditorSearch").focus();
    });
    $("#uiEditorForm").addEventListener("submit", saveOverride);
    $("#uiEditorTextInput").addEventListener("input", handlePreviewInput);
    $("#uiEditorPreviewToggle").addEventListener("change", event => {
      previewEnabled = event.target.checked;
      if (selectedNode?.isConnected) {
        selectedNode.nodeValue = previewEnabled ? $("#uiEditorTextInput").value : selectedBaseline;
      }
    });
    $("#uiEditorCancelBtn").addEventListener("click", () => closeEditor(true));
    $("#uiEditorResetOneBtn").addEventListener("click", resetOne);
    $("#uiEditorResetAllBtn").addEventListener("click", resetAll);
    $("#uiEditorReloadBtn").addEventListener("click", async () => {
      if (busy) return;
      closeEditor(true);
      try {
        await loadOverrides();
        setStatus("Data teks berhasil dimuat ulang.", false, true);
      } catch (error) {
        setStatus(error.message || "Gagal memuat ulang.", true);
      }
    });
    $("#uiEditorExportBtn").addEventListener("click", exportOverrides);
    $("#uiEditorImportFile").addEventListener("change", event => void importOverrides(event.target.files?.[0]));
    $("#uiEditorCloseBtn").addEventListener("click", () => {
      observer?.disconnect();
      const url = new URL(window.location.href);
      url.searchParams.delete("ui-edit");
      window.location.href = url.pathname + url.search + url.hash;
    });
    document.addEventListener("keydown", event => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "e") {
        event.preventDefault();
        setMode(selectionMode);
      }
      if (event.ctrlKey && event.key.toLowerCase() === "s" && !$("#uiEditorForm").hidden) {
        event.preventDefault();
        $("#uiEditorForm").requestSubmit();
      }
      if (event.key === "Escape" && !$("#uiEditorForm").hidden) closeEditor(true);
    });
  }

  async function init() {
    createWorkspaceLayout();
    createConsole();
    setViewport("fluid");
    bindEvents();
    try {
      await verifyAdmin();
      setMode(false);
      observer = new MutationObserver(() => {
        if (!applying) queueScan();
      });
      observer.observe(previewContent, { childList: true, subtree: true, characterData: true });
      setMode(false);
      renderTextList();
    } catch (error) {
      setStatus(error.message || "Konsol editor tidak dapat dibuka.", true);
      $("#uiEditorAccessState").textContent = "AKSES DITOLAK";
      $("#uiEditorResetAllBtn").disabled = true;
      $("#uiEditorImportLabel").classList.add("is-disabled");
      setMode(true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { void init(); }, { once: true });
  } else {
    void init();
  }
})();
