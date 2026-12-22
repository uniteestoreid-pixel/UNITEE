"use strict";
(() => {
  const CHANNEL = "UNITEE_UI_PREVIEW";
  const TABLE = "ui_text_overrides";
  const $ = selector => document.querySelector(selector);

  let client = null;
  let user = null;
  let workspaces = [];
  let activeWorkspaceId = "";
  let activeWorkspaceName = "";
  let overrides = new Map();
  let items = [];
  let selected = null;
  let previewReady = false;
  let selectionMode = true;
  let livePreview = true;
  let busy = false;

  const frame = $("#visualPreviewFrame");

  function status(message, kind = "info") {
    const node = $("#visualStatus");
    node.textContent = message;
    node.classList.toggle("is-error", kind === "error");
    node.classList.toggle("is-success", kind === "success");
  }

  function setBusy(value) {
    busy = Boolean(value);
    [
      "#visualSaveText", "#visualResetOne", "#visualResetAll",
      "#visualExport", "#visualImportLabel", "#visualRefreshBtn"
    ].forEach(selector => {
      const node = $(selector);
      if (node) node.disabled = busy;
    });
  }

  function send(type, payload = {}) {
    if (!frame.contentWindow || !previewReady) return;
    frame.contentWindow.postMessage({ channel: CHANNEL, type, payload }, window.location.origin);
  }

  function syncOverridesToPreview() {
    send("APPLY_ALL", {
      items: [...overrides.values()].map(row => ({
        element_key: row.element_key,
        original_text: row.original_text,
        override_text: row.override_text
      }))
    });
    send("SET_MODE", { selectionMode });
  }

  function setMode(navigate) {
    selectionMode = !navigate;
    $("#visualSelectMode").classList.toggle("is-active", selectionMode);
    $("#visualNavigateMode").classList.toggle("is-active", !selectionMode);
    $("#visualModeHelp").textContent = selectionMode
      ? "Klik tulisan di area kiri untuk memilih teks. Gunakan mode Navigasi untuk berpindah tab."
      : "Mode navigasi aktif. Tab, tombol, dan menu di preview kiri dapat digunakan seperti website biasa.";
    send("SET_MODE", { selectionMode });
    status(selectionMode ? "Mode pilih teks aktif." : "Mode navigasi aktif.");
  }

  function updateCounts() {
    const query = $("#visualSearch").value.trim().toLowerCase();
    const filtered = items.filter(item => !query || item.text.toLowerCase().includes(query));
    $("#visualTextCount").textContent = filtered.length + " teks";
    $("#visualChangeCount").textContent = overrides.size + " perubahan";
  }

  function renderTextList() {
    const query = $("#visualSearch").value.trim().toLowerCase();
    const filtered = items.filter(item => !query || item.text.toLowerCase().includes(query));
    const container = $("#visualTextList");
    const fragment = document.createDocumentFragment();

    if (!previewReady) {
      const empty = document.createElement("div");
      empty.className = "visual-empty";
      empty.textContent = "Menghubungkan preview website…";
      fragment.appendChild(empty);
    } else if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "visual-empty";
      empty.textContent = query ? "Teks tidak ditemukan pada tab yang sedang tampil." : "Belum ada teks yang dapat diedit pada tab aktif.";
      fragment.appendChild(empty);
    } else {
      filtered.slice(0, 180).forEach(item => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "visual-text-item" + (selected?.key === item.key ? " is-selected" : "");
        const text = document.createElement("span");
        text.className = "visual-text-item-text";
        text.textContent = item.text;
        const meta = document.createElement("small");
        meta.textContent = item.tag + (overrides.has(item.key) ? " · diubah" : "");
        button.append(text, meta);
        button.addEventListener("click", () => {
          setMode(false);
          send("SELECT_ELEMENT", { key: item.key });
        });
        fragment.appendChild(button);
      });
      if (filtered.length > 180) {
        const note = document.createElement("div");
        note.className = "visual-list-note";
        note.textContent = "Menampilkan 180 dari " + filtered.length + " hasil. Gunakan pencarian untuk mempersempit daftar.";
        fragment.appendChild(note);
      }
    }

    container.replaceChildren(fragment);
    updateCounts();
  }

  function updateCharCount() {
    $("#visualCharCount").textContent = $("#visualTextInput").value.length.toLocaleString("id-ID") + " karakter";
  }

  function clearSelection(restorePreview = true) {
    if (restorePreview && selected && livePreview) {
      const value = overrides.get(selected.key)?.override_text || selected.currentText;
      send("CANCEL_PREVIEW", { key: selected.key, text: value });
    }
    selected = null;
    $("#visualEditForm").hidden = true;
    $("#visualNoSelection").hidden = false;
    $("#visualSelectedTitle").textContent = "Belum ada teks dipilih";
    $("#visualSelectedBadge").textContent = "TEKS ASLI";
    renderTextList();
  }

  function openSelection(payload) {
    if (!payload?.key) return;
    if (selected && selected.key !== payload.key) clearSelection(true);

    const record = overrides.get(payload.key) || null;
    selected = {
      key: payload.key,
      originalText: record?.original_text ?? payload.text,
      currentText: payload.text,
      tag: payload.tag || "text",
      path: payload.path || payload.key,
      record
    };

    const title = (payload.text || "").trim().replace(/\s+/g, " ");
    $("#visualSelectedTitle").textContent = title.length > 52 ? title.slice(0, 49) + "…" : title;
    $("#visualSelectedBadge").textContent = record ? "SUDAH DIUBAH" : "TEKS ASLI";
    $("#visualElementPath").textContent = selected.path;
    $("#visualTextInput").value = payload.text || "";
    $("#visualEditForm").hidden = false;
    $("#visualNoSelection").hidden = true;
    $("#visualResetOne").hidden = !record;
    $("#visualLivePreview").checked = true;
    livePreview = true;
    updateCharCount();
    renderTextList();
    $("#visualTextInput").focus();
    $("#visualTextInput").select();
  }

  async function loadOverrides() {
    const { data, error } = await client
      .from(TABLE)
      .select("id,page_key,element_key,original_text,override_text,updated_at")
      .eq("workspace_id", activeWorkspaceId)
      .eq("page_key", "index");
    if (error) throw error;
    overrides = new Map((data || []).map(row => [row.element_key, row]));
    $("#visualWorkspaceName").textContent = activeWorkspaceName;
    $("#visualSignedIn").textContent = user?.email || "Admin Workspace";
    updateCounts();
    if (previewReady) syncOverridesToPreview();
    status(overrides.size
      ? overrides.size + " perubahan berhasil dimuat dari workspace " + activeWorkspaceName + "."
      : "Workspace siap. Belum ada perubahan teks yang tersimpan.", "success");
  }

  async function verifyAdmin() {
    const config = window.SPK_CONFIG;
    if (!config?.supabaseUrl || !config?.supabaseAnonKey || !window.supabase?.createClient) {
      throw new Error("Konfigurasi Supabase tidak tersedia. Muat ulang halaman.");
    }
    client = window.supabase.createClient(config.supabaseUrl.trim(), config.supabaseAnonKey.trim(), {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });

    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    user = sessionData.session?.user;
    if (!user) throw new Error("Kamu belum login. Login dahulu di SPK Generator atau Konsol Admin Prompt, kemudian buka Visual Editor.");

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
      select.className = "visual-workspace-select";
      select.setAttribute("aria-label", "Pilih workspace");
      workspaces.forEach(row => {
        const option = document.createElement("option");
        option.value = row.id;
        option.textContent = row.name;
        select.appendChild(option);
      });
      $("#visualWorkspaceSlot").replaceChildren(select);
      select.addEventListener("change", () => void switchWorkspace(select.value));
    }
    $("#visualWorkspaceName").textContent = activeWorkspaceName;
    $("#visualSignedIn").textContent = user.email || "Admin Workspace";
    await loadOverrides();
  }

  async function switchWorkspace(id) {
    const target = workspaces.find(row => row.id === id);
    if (!target || target.id === activeWorkspaceId) return;
    clearSelection(false);
    activeWorkspaceId = target.id;
    activeWorkspaceName = target.name;
    overrides.clear();
    await loadOverrides();
  }

  async function saveText(event) {
    event.preventDefault();
    if (busy || !selected) return;
    const value = $("#visualTextInput").value;
    if (!value.trim()) return status("Teks tidak boleh kosong.", "error");
    if (value.length > 2000) return status("Maksimal 2.000 karakter.", "error");

    const payload = {
      workspace_id: activeWorkspaceId,
      page_key: "index",
      element_key: selected.key,
      original_text: selected.originalText,
      override_text: value,
      updated_by: user.id,
      updated_at: new Date().toISOString()
    };
    setBusy(true);
    status("Menyimpan perubahan…");
    try {
      const { data, error } = await client.from(TABLE)
        .upsert(payload, { onConflict: "workspace_id,page_key,element_key" })
        .select("id,page_key,element_key,original_text,override_text,updated_at")
        .single();
      if (error) throw error;
      overrides.set(selected.key, data);
      send("APPLY_ONE", {
        key: selected.key,
        original_text: data.original_text,
        override_text: data.override_text
      });
      selected = null;
      $("#visualEditForm").hidden = true;
      $("#visualNoSelection").hidden = false;
      $("#visualSelectedTitle").textContent = "Belum ada teks dipilih";
      $("#visualSelectedBadge").textContent = "TEKS ASLI";
      renderTextList();
      status("Teks berhasil disimpan untuk seluruh anggota workspace.", "success");
    } catch (error) {
      status(error.message || "Gagal menyimpan teks.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function resetOne() {
    if (busy || !selected?.record) return;
    const row = selected.record;
    setBusy(true);
    status("Mengembalikan teks asli…");
    try {
      const { error } = await client.from(TABLE)
        .delete()
        .eq("id", row.id)
        .eq("workspace_id", activeWorkspaceId);
      if (error) throw error;
      overrides.delete(selected.key);
      send("RESTORE_ONE", { key: selected.key, text: row.original_text });
      selected = null;
      $("#visualEditForm").hidden = true;
      $("#visualNoSelection").hidden = false;
      $("#visualSelectedTitle").textContent = "Belum ada teks dipilih";
      $("#visualSelectedBadge").textContent = "TEKS ASLI";
      renderTextList();
      status("Teks dikembalikan ke versi asli.", "success");
    } catch (error) {
      status(error.message || "Gagal mengembalikan teks.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function resetAll() {
    if (busy || overrides.size === 0) return;
    const yes = window.confirm("Reset semua " + overrides.size + " perubahan teks untuk workspace " + activeWorkspaceName + "?");
    if (!yes) return;
    setBusy(true);
    status("Mereset seluruh perubahan…");
    try {
      const { error } = await client.from(TABLE).delete()
        .eq("workspace_id", activeWorkspaceId)
        .eq("page_key", "index");
      if (error) throw error;
      overrides.clear();
      clearSelection(false);
      send("RESTORE_ALL");
      renderTextList();
      status("Semua teks berhasil dikembalikan ke versi asli.", "success");
    } catch (error) {
      status(error.message || "Reset seluruh teks gagal.", "error");
    } finally {
      setBusy(false);
    }
  }

  function downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportBackup() {
    const rows = [...overrides.values()].map(({ page_key, element_key, original_text, override_text }) => ({
      page_key, element_key, original_text, override_text
    }));
    downloadJson({
      format: "unitee-ui-text-overrides",
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace: { id: activeWorkspaceId, name: activeWorkspaceName },
      overrides: rows
    }, "unitee-ui-text-backup.json");
    status(rows.length + " perubahan berhasil diekspor.", "success");
  }

  async function importBackup(file) {
    if (!file || busy) return;
    setBusy(true);
    status("Membaca file backup…");
    try {
      const backup = JSON.parse(await file.text());
      if (!Array.isArray(backup?.overrides) || !backup.overrides.length) {
        throw new Error("File backup tidak memiliki daftar perubahan.");
      }
      const rows = backup.overrides.map(row => {
        if (!row.element_key || !row.original_text || !String(row.override_text || "").trim()) {
          throw new Error("File backup berisi perubahan yang tidak lengkap.");
        }
        return {
          workspace_id: activeWorkspaceId,
          page_key: "index",
          element_key: String(row.element_key).slice(0, 1600),
          original_text: String(row.original_text).slice(0, 2000),
          override_text: String(row.override_text).slice(0, 2000),
          updated_by: user.id,
          updated_at: new Date().toISOString()
        };
      });
      const { error } = await client.from(TABLE).upsert(rows, { onConflict: "workspace_id,page_key,element_key" });
      if (error) throw error;
      await loadOverrides();
      status(rows.length + " perubahan berhasil diimpor.", "success");
    } catch (error) {
      status(error.message || "Impor backup gagal.", "error");
    } finally {
      $("#visualImportFile").value = "";
      setBusy(false);
    }
  }

  function onPreviewMessage(event) {
    if (event.source !== frame.contentWindow || event.origin !== window.location.origin) return;
    const message = event.data;
    if (!message || message.channel !== CHANNEL) return;
    const payload = message.payload || {};

    switch (message.type) {
      case "READY":
        previewReady = true;
        syncOverridesToPreview();
        send("SCAN");
        status("Preview website terhubung. Pilih tulisan di sebelah kiri untuk mengedit.", "success");
        break;
      case "SCAN_RESULT":
        items = Array.isArray(payload.items) ? payload.items : [];
        renderTextList();
        break;
      case "SELECTED":
        openSelection(payload);
        break;
      case "SELECT_NOT_FOUND":
        status("Teks yang dipilih tidak ditemukan. Muat ulang daftar teks.", "error");
        break;
      case "MODE_CHANGED":
        break;
    }
  }

  function bindEvents() {
    window.addEventListener("message", onPreviewMessage);
    frame.addEventListener("load", () => {
      previewReady = true;
      syncOverridesToPreview();
      send("SCAN");
    });

    $("#visualSelectMode").addEventListener("click", () => setMode(false));
    $("#visualNavigateMode").addEventListener("click", () => setMode(true));
    $("#visualSearch").addEventListener("input", renderTextList);
    $("#visualClearSearch").addEventListener("click", () => {
      $("#visualSearch").value = "";
      renderTextList();
      $("#visualSearch").focus();
    });

    $("#visualEditForm").addEventListener("submit", saveText);
    $("#visualTextInput").addEventListener("input", () => {
      updateCharCount();
      if (livePreview && selected) {
        send("PREVIEW_TEXT", { key: selected.key, text: $("#visualTextInput").value });
      }
    });
    $("#visualLivePreview").addEventListener("change", event => {
      livePreview = event.target.checked;
      if (selected) {
        send("CANCEL_PREVIEW", {
          key: selected.key,
          text: livePreview ? $("#visualTextInput").value : (overrides.get(selected.key)?.override_text || selected.currentText)
        });
      }
    });
    $("#visualCancelEdit").addEventListener("click", () => clearSelection(true));
    $("#visualResetOne").addEventListener("click", resetOne);
    $("#visualResetAll").addEventListener("click", resetAll);
    $("#visualExport").addEventListener("click", exportBackup);
    $("#visualImportFile").addEventListener("change", event => void importBackup(event.target.files?.[0]));
    $("#visualRefreshBtn").addEventListener("click", async () => {
      if (busy) return;
      clearSelection(false);
      try {
        await loadOverrides();
        if (previewReady) send("SCAN");
      } catch (error) {
        status(error.message || "Gagal memuat ulang data.", "error");
      }
    });
    $("#visualReloadPreview").addEventListener("click", () => {
      previewReady = false;
      frame.contentWindow.location.reload();
      status("Memuat ulang preview website…");
    });
    $("#visualViewport").addEventListener("change", event => {
      const widths = { fluid: "100%", laptop: "1280px", tablet: "820px", mobile: "390px" };
      const next = widths[event.target.value] || "100%";
      frame.style.width = next;
      frame.style.minWidth = next === "100%" ? "0" : next;
      $("#visualPreviewFrame").dataset.viewport = event.target.value;
    });

    document.addEventListener("keydown", event => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "e") {
        event.preventDefault();
        setMode(selectionMode);
      }
      if (event.ctrlKey && event.key.toLowerCase() === "s" && !$("#visualEditForm").hidden) {
        event.preventDefault();
        $("#visualEditForm").requestSubmit();
      }
      if (event.key === "Escape" && !$("#visualEditForm").hidden) clearSelection(true);
    });
  }

  async function init() {
    bindEvents();
    try {
      await verifyAdmin();
      setMode(false);
      if (previewReady) syncOverridesToPreview();
    } catch (error) {
      $("#visualAccessBadge").textContent = "AKSES DITOLAK";
      status(error.message || "Visual Editor tidak dapat dibuka.", "error");
      $("#visualResetAll").disabled = true;
      $("#visualImportLabel").classList.add("is-disabled");
      setMode(true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { void init(); }, { once: true });
  } else {
    void init();
  }
})();
