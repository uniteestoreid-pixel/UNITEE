"use strict";
(() => {
  const PARAM = new URLSearchParams(window.location.search);
  if (PARAM.get("ui-edit") !== "1") return;

  const PAGE_KEY = "index";
  const TABLE = "ui_text_overrides";
  let client = null;
  let user = null;
  let workspaces = [];
  let activeWorkspaceId = "";
  let activeWorkspaceName = "";
  let overrides = new Map();
  let selectedNode = null;
  let selectedKey = "";
  let selectedOriginal = "";
  let selectedRecord = null;
  let selectionMode = true;
  let busy = false;
  let observer = null;
  let applying = false;
  let selectionRange = null;

  const $ = selector => document.querySelector(selector);

  function makeStatus(message, error = false) {
    const status = $("#uiEditorStatus");
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("is-error", Boolean(error));
  }

  function createPanel() {
    if ($("#uiEditorRoot")) return;
    const root = document.createElement("section");
    root.id = "uiEditorRoot";
    root.className = "ui-editor-root";
    root.setAttribute("aria-label", "Editor teks website");
    root.innerHTML = `
      <div class="ui-editor-topbar">
        <div class="ui-editor-brand"><span class="ui-editor-brand-dot"></span><div><strong>EDIT TAMPILAN WEBSITE</strong><small id="uiEditorWorkspaceName">Workspace</small></div></div>
        <div class="ui-editor-top-actions">
          <button type="button" id="uiEditorModeBtn" class="ui-editor-utility">Navigasi Halaman</button>
          <button type="button" id="uiEditorCloseBtn" class="ui-editor-utility">Tutup Mode Edit</button>
        </div>
      </div>
      <div class="ui-editor-instruction" id="uiEditorInstruction">Klik tulisan yang ingin diperbaiki. Judul menu, label, keterangan, dan teks tombol bisa dipilih.</div>
      <div id="uiEditorStatus" class="ui-editor-status">Memeriksa akses admin…</div>
      <form id="uiEditorForm" class="ui-editor-form" hidden>
        <div class="ui-editor-form-heading"><div><strong>Edit tulisan terpilih</strong><small id="uiEditorElementPath"></small></div><button type="button" class="ui-editor-close" id="uiEditorCancelBtn" aria-label="Tutup editor">×</button></div>
        <label for="uiEditorTextInput">Teks baru</label>
        <textarea id="uiEditorTextInput" rows="3" maxlength="2000"></textarea>
        <div class="ui-editor-form-actions">
          <button type="button" class="ui-editor-reset" id="uiEditorResetBtn" hidden>Kembalikan asli</button>
          <span class="ui-editor-spacer"></span>
          <button type="button" class="ui-editor-cancel" id="uiEditorCancelBtn2">Batal</button>
          <button type="submit" class="ui-editor-save" id="uiEditorSaveBtn">Simpan perubahan</button>
        </div>
      </form>`;
    document.body.appendChild(root);
  }

  function setBusy(value) {
    busy = Boolean(value);
    ["#uiEditorSaveBtn","#uiEditorResetBtn","#uiEditorModeBtn"].forEach(selector => {
      const el = $(selector);
      if (el) el.disabled = busy;
    });
  }

  function cssEscape(value) {
    if (window.CSS?.escape) return CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, char => "\\" + char);
  }

  function segmentFor(element) {
    if (element.id) return "#" + cssEscape(element.id);
    const tag = element.tagName.toLowerCase();
    const parent = element.parentElement;
    if (!parent) return tag;
    const siblings = [...parent.children].filter(node => node.tagName === element.tagName);
    const index = siblings.indexOf(element) + 1;
    return tag + ":nth-of-type(" + index + ")";
  }

  function elementPath(element) {
    const parts = [];
    let current = element;
    while (current && current !== document.body && current !== document.documentElement) {
      parts.unshift(segmentFor(current));
      if (current.id) break;
      current = current.parentElement;
    }
    return parts.length ? "body > " + parts.join(" > ") : "body";
  }

  function textNodesFor(element) {
    return [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE);
  }

  function keyFor(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.parentElement) return "";
    const parent = node.parentElement;
    const textNodes = textNodesFor(parent);
    const index = textNodes.indexOf(node);
    if (index < 0) return "";
    return elementPath(parent) + "::text[" + index + "]";
  }

  function isEditableTextNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.parentElement) return false;
    const parent = node.parentElement;
    const value = node.nodeValue || "";
    if (!value.trim() || value.length > 2000) return false;
    if (parent.closest("#uiEditorRoot,[data-ui-noedit],script,style,textarea,input,select,option,svg,canvas,pre,code,iframe,[contenteditable='true']")) return false;
    if (parent.closest(".toast,.modal-backdrop,.modal,.dropdown-menu,.select-options")) return false;
    if (parent.closest(".ui-editor-ignore")) return false;
    if (parent.isContentEditable) return false;
    return true;
  }

  function visitTextNodes(callback) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (isEditableTextNode(node)) callback(node);
    }
  }

  function updateHighlights() {
    document.body.classList.toggle("ui-editor-select-mode", selectionMode);
    $("#uiEditorModeBtn").textContent = selectionMode ? "Navigasi Halaman" : "Pilih Tulisan";
    $("#uiEditorInstruction").textContent = selectionMode
      ? "Klik tulisan yang ingin diperbaiki. Untuk berpindah tab/halaman, tekan Navigasi Halaman."
      : "Mode navigasi aktif. Pindah ke tab yang ingin diedit, lalu tekan Pilih Tulisan.";
  }

  function applyOverrides() {
    if (applying || !document.body || overrides.size === 0) return;
    applying = true;
    try {
      visitTextNodes(node => {
        const key = keyFor(node);
        const record = overrides.get(key);
        if (!record) return;
        const current = node.nodeValue;
        if (current === record.original_text || current === record.override_text) {
          if (current !== record.override_text) node.nodeValue = record.override_text;
        }
      });
    } finally {
      applying = false;
    }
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
    makeStatus(overrides.size
      ? overrides.size + " perubahan teks sudah diterapkan. Klik tulisan untuk mengedit atau mengembalikan aslinya."
      : "Mode edit siap. Belum ada perubahan teks tersimpan.");
  }

  function closeEditor() {
    selectedNode = null;
    selectedKey = "";
    selectedOriginal = "";
    selectedRecord = null;
    $("#uiEditorForm").hidden = true;
    document.querySelectorAll(".ui-editor-selected").forEach(node => node.classList.remove("ui-editor-selected"));
  }

  function openEditor(node) {
    if (!isEditableTextNode(node)) return;
    const key = keyFor(node);
    if (!key) return;
    closeEditor();
    selectedNode = node;
    selectedKey = key;
    selectedRecord = overrides.get(key) || null;
    selectedOriginal = selectedRecord?.original_text ?? node.nodeValue;
    const input = $("#uiEditorTextInput");
    input.value = selectedRecord?.override_text ?? node.nodeValue;
    $("#uiEditorElementPath").textContent = key.length > 90 ? key.slice(0, 87) + "…" : key;
    $("#uiEditorResetBtn").hidden = !selectedRecord;
    $("#uiEditorForm").hidden = false;
    node.parentElement.classList.add("ui-editor-selected");
    input.focus();
    input.select();
  }

  function closeSelectionMode() {
    selectionMode = !selectionMode;
    closeEditor();
    updateHighlights();
    if (!selectionMode) makeStatus("Navigasi aktif. Tab dan tombol dapat digunakan normal.");
    else makeStatus("Mode pilih tulisan aktif. Klik teks yang ingin diperbaiki.");
  }

  function getTextNodeAtPoint(event) {
    let range = null;
    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(event.clientX, event.clientY);
      if (range?.startContainer?.nodeType === Node.TEXT_NODE && isEditableTextNode(range.startContainer)) {
        return range.startContainer;
      }
    }
    if (document.caretPositionFromPoint) {
      const position = document.caretPositionFromPoint(event.clientX, event.clientY);
      if (position?.offsetNode?.nodeType === Node.TEXT_NODE && isEditableTextNode(position.offsetNode)) {
        return position.offsetNode;
      }
    }
    let target = event.target;
    while (target && target !== document.body) {
      if (target.nodeType === Node.ELEMENT_NODE) {
        const direct = textNodesFor(target).find(node => node.nodeValue.trim());
        if (direct && isEditableTextNode(direct) && target.childElementCount === 0) return direct;
      }
      target = target.parentElement;
    }
    return null;
  }

  async function saveOverride(event) {
    event.preventDefault();
    if (busy || !selectedNode || !selectedKey) return;
    const nextValue = $("#uiEditorTextInput").value;
    if (!nextValue.trim()) {
      makeStatus("Tulisan tidak boleh kosong. Gunakan Kembalikan asli bila ingin menghapus perubahan.", true);
      return;
    }
    if (nextValue.length > 2000) {
      makeStatus("Maksimal 2.000 karakter.", true);
      return;
    }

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
    makeStatus("Menyimpan teks tampilan…");
    try {
      const { data, error } = await client
        .from(TABLE)
        .upsert(payload, { onConflict: "workspace_id,page_key,element_key" })
        .select("id,page_key,element_key,original_text,override_text,updated_at")
        .single();
      if (error) throw error;
      overrides.set(selectedKey, data);
      if (selectedNode?.isConnected) selectedNode.nodeValue = nextValue;
      closeEditor();
      makeStatus("Perubahan berhasil disimpan dan akan tampil untuk seluruh anggota workspace.");
    } catch (error) {
      makeStatus(error.message || "Gagal menyimpan perubahan.", true);
    } finally {
      setBusy(false);
    }
  }

  async function resetOverride() {
    if (busy || !selectedRecord) return;
    setBusy(true);
    makeStatus("Mengembalikan teks asli…");
    try {
      const { error } = await client.from(TABLE)
        .delete()
        .eq("id", selectedRecord.id)
        .eq("workspace_id", activeWorkspaceId);
      if (error) throw error;
      const key = selectedKey;
      const original = selectedOriginal;
      overrides.delete(key);
      if (selectedNode?.isConnected) selectedNode.nodeValue = original;
      closeEditor();
      makeStatus("Perubahan dihapus. Teks asli dikembalikan.");
    } catch (error) {
      makeStatus(error.message || "Gagal mengembalikan teks asli.", true);
    } finally {
      setBusy(false);
    }
  }

  async function switchWorkspace(id) {
    const row = workspaces.find(item => item.id === id);
    if (!row || id === activeWorkspaceId) return;
    activeWorkspaceId = row.id;
    activeWorkspaceName = row.name;
    $("#uiEditorWorkspaceName").textContent = activeWorkspaceName;
    closeEditor();
    overrides.clear();
    try {
      await loadOverrides();
    } catch (error) {
      makeStatus(error.message || "Tidak dapat memuat perubahan teks workspace.", true);
    }
  }

  async function verifyAdminAndStart() {
    const url = window.SPK_CONFIG?.supabaseUrl;
    const anonKey = window.SPK_CONFIG?.supabaseAnonKey;
    if (!url || !anonKey || !window.supabase?.createClient) {
      makeStatus("Konfigurasi login tidak tersedia.", true);
      return;
    }

    client = window.supabase.createClient(url.trim(), anonKey.trim(), {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    user = sessionData.session?.user;
    if (!user) {
      makeStatus("Login dahulu melalui Akun / Login SPK Generator, lalu buka mode edit kembali.", true);
      return;
    }

    const { data: memberships, error: membershipError } = await client
      .from("workspace_members")
      .select("workspace_id")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .eq("status", "active");
    if (membershipError) throw membershipError;
    if (!memberships?.length) {
      makeStatus("Akses ditolak. Akun ini bukan Admin Workspace.", true);
      return;
    }

    const { data: rows, error: workspaceError } = await client
      .from("workspaces")
      .select("id,name")
      .in("id", memberships.map(item => item.workspace_id))
      .order("name", { ascending: true });
    if (workspaceError) throw workspaceError;
    workspaces = rows || [];
    if (!workspaces.length) {
      makeStatus("Workspace admin tidak ditemukan.", true);
      return;
    }

    activeWorkspaceId = workspaces[0].id;
    activeWorkspaceName = workspaces[0].name;
    $("#uiEditorWorkspaceName").textContent = activeWorkspaceName;
    if (workspaces.length > 1) {
      const select = document.createElement("select");
      select.id = "uiEditorWorkspaceSelect";
      select.className = "ui-editor-workspace-select";
      select.setAttribute("aria-label", "Pilih workspace");
      workspaces.forEach(item => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        select.appendChild(option);
      });
      $("#uiEditorRoot .ui-editor-top-actions").prepend(select);
      select.addEventListener("change", () => void switchWorkspace(select.value));
    }

    await loadOverrides();
    selectionMode = true;
    updateHighlights();
    observer = new MutationObserver(() => {
      if (!applying) applyOverrides();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function bindEvents() {
    document.addEventListener("click", event => {
      const root = $("#uiEditorRoot");
      if (root?.contains(event.target)) return;
      if (!selectionMode || busy) return;
      const node = getTextNodeAtPoint(event);
      if (!node) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      openEditor(node);
    }, true);

    $("#uiEditorForm").addEventListener("submit", saveOverride);
    $("#uiEditorCancelBtn").addEventListener("click", closeEditor);
    $("#uiEditorCancelBtn2").addEventListener("click", closeEditor);
    $("#uiEditorResetBtn").addEventListener("click", resetOverride);
    $("#uiEditorModeBtn").addEventListener("click", closeSelectionMode);
    $("#uiEditorCloseBtn").addEventListener("click", () => {
      observer?.disconnect();
      const url = new URL(window.location.href);
      url.searchParams.delete("ui-edit");
      window.location.href = url.pathname + url.search + url.hash;
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !$("#uiEditorForm").hidden) closeEditor();
    });
  }

  async function init() {
    createPanel();
    try {
      bindEvents();
      await verifyAdminAndStart();
    } catch (error) {
      makeStatus(error.message || "Mode edit tidak dapat dibuka.", true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { void init(); }, { once: true });
  } else {
    void init();
  }
})();
