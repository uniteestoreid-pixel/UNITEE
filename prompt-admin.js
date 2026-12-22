"use strict";
(() => {
  const $ = selector => document.querySelector(selector);
  const TABLE = "prompt_library_items";

  let client = null;
  let currentUser = null;
  let activeWorkspaceId = "";
  let activeWorkspaceName = "";
  let adminWorkspaces = [];
  let allPrompts = [];
  let editingPromptId = null;
  let handlingUserId = "";
  let busy = false;

  function status(message, error = false) {
    const node = $("#adminStatus");
    node.textContent = message;
    node.classList.toggle("is-error", Boolean(error));
    node.classList.toggle("is-success", !error && Boolean(message));
  }

  function setBusy(value) {
    busy = Boolean(value);
    [
      "#adminLoginBtn", "#newPromptBtn", "#savePromptBtn", "#importDefaultPromptsBtn",
      "#exportPromptsBtn", "#adminLogoutBtn", "#adminWorkspaceSelect"
    ].forEach(selector => {
      const node = $(selector);
      if (node) node.disabled = busy;
    });
  }

  function slugify(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "prompt-baru";
  }

  function uniqueSlug(title, currentId = null) {
    const base = slugify(title);
    const occupied = new Set(allPrompts
      .filter(item => item.id !== currentId)
      .map(item => item.slug));
    if (!occupied.has(base)) return base;
    let number = 2;
    while (occupied.has((base.slice(0, 74) + "-" + number).slice(0, 80))) number++;
    return (base.slice(0, 74) + "-" + number).slice(0, 80);
  }

  function setPanels(mode) {
    $("#adminLoginPanel").hidden = mode !== "login";
    $("#adminDeniedPanel").hidden = mode !== "denied";
    $("#promptAdminConsole").hidden = mode !== "console";
  }

  function friendlyError(error, fallback) {
    const message = String(error?.message || error || fallback || "Terjadi kesalahan.");
    if (/Invalid login credentials/i.test(message)) return "Email atau kata sandi tidak sesuai.";
    if (/Failed to fetch|network/i.test(message)) return "Koneksi gagal. Periksa internet, lalu coba lagi.";
    if (/row-level security|permission denied|42501/i.test(message)) return "Akses ditolak. Pastikan akun memiliki peran Admin Workspace.";
    return message.slice(0, 300);
  }

  async function loadAdminWorkspaces() {
    if (!currentUser) return;
    status("Memeriksa peran admin workspace…");
    const { data: memberships, error: membershipError } = await client
      .from("workspace_members")
      .select("workspace_id,role,status")
      .eq("user_id", currentUser.id)
      .eq("status", "active")
      .eq("role", "admin");

    if (membershipError) throw membershipError;
    if (!memberships?.length) {
      adminWorkspaces = [];
      setPanels("denied");
      status("Akun berhasil login, tetapi tidak memiliki peran Admin Workspace.", true);
      return;
    }

    const workspaceIds = memberships.map(row => row.workspace_id);
    const { data: workspaces, error: workspaceError } = await client
      .from("workspaces")
      .select("id,name")
      .in("id", workspaceIds)
      .order("name", { ascending: true });

    if (workspaceError) throw workspaceError;
    adminWorkspaces = workspaces || [];
    if (!adminWorkspaces.length) {
      setPanels("denied");
      status("Workspace admin tidak dapat ditemukan.", true);
      return;
    }

    const select = $("#adminWorkspaceSelect");
    select.replaceChildren();
    adminWorkspaces.forEach(workspace => {
      const option = document.createElement("option");
      option.value = workspace.id;
      option.textContent = workspace.name;
      select.appendChild(option);
    });

    setPanels("console");
    $("#adminSignedInAs").textContent = "Login sebagai " + (currentUser.email || "Admin");
    activeWorkspaceId = adminWorkspaces[0].id;
    activeWorkspaceName = adminWorkspaces[0].name;
    select.value = activeWorkspaceId;
    await loadPrompts();
  }

  async function loadPrompts() {
    if (!activeWorkspaceId) return;
    status("Memuat koleksi prompt workspace…");
    const { data, error } = await client
      .from(TABLE)
      .select("id,workspace_id,slug,title,filename,content,sort_order,is_active,created_at,updated_at")
      .eq("workspace_id", activeWorkspaceId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) throw error;
    allPrompts = data || [];
    renderPromptList();
    closeEditor();
    const activeCount = allPrompts.filter(item => item.is_active).length;
    $("#adminPromptCount").textContent = activeCount + " prompt aktif";
    status(activeCount
      ? activeCount + " prompt aktif dimuat dari workspace " + activeWorkspaceName + "."
      : "Belum ada prompt tersimpan di workspace. Tekan “Muat Prompt Bawaan” untuk mengisi tiga prompt awal.");
  }

  function renderPromptList() {
    const container = $("#adminPromptList");
    const search = $("#promptSearchInput").value.trim().toLowerCase();
    const active = allPrompts.filter(item => item.is_active);
    const visible = active.filter(item => !search || item.title.toLowerCase().includes(search));
    container.replaceChildren();

    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "prompt-admin-list-empty";
      empty.textContent = search ? "Tidak ada prompt yang cocok dengan pencarian." : "Koleksi masih kosong. Muat prompt bawaan atau buat prompt baru.";
      container.appendChild(empty);
      return;
    }

    visible.forEach(item => {
      const index = active.findIndex(row => row.id === item.id);
      const row = document.createElement("article");
      row.className = "prompt-admin-list-item" + (editingPromptId === item.id ? " is-selected" : "");
      row.dataset.id = item.id;

      const info = document.createElement("button");
      info.type = "button";
      info.className = "prompt-admin-list-main";
      info.dataset.action = "edit";
      info.dataset.id = item.id;

      const title = document.createElement("strong");
      title.textContent = item.title;
      const meta = document.createElement("span");
      meta.textContent = (item.filename || item.slug) + " · " + (item.content || "").length.toLocaleString("id-ID") + " karakter";
      info.append(title, meta);

      const actions = document.createElement("div");
      actions.className = "prompt-admin-list-actions";

      const up = document.createElement("button");
      up.type = "button";
      up.className = "prompt-admin-icon-btn";
      up.textContent = "↑";
      up.title = "Naikkan urutan";
      up.setAttribute("aria-label", "Naikkan urutan " + item.title);
      up.dataset.action = "up";
      up.dataset.id = item.id;
      up.disabled = index <= 0;

      const down = document.createElement("button");
      down.type = "button";
      down.className = "prompt-admin-icon-btn";
      down.textContent = "↓";
      down.title = "Turunkan urutan";
      down.setAttribute("aria-label", "Turunkan urutan " + item.title);
      down.dataset.action = "down";
      down.dataset.id = item.id;
      down.disabled = index >= active.length - 1;

      actions.append(up, down);
      row.append(info, actions);
      container.appendChild(row);
    });
  }

  function openEditor(item = null) {
    editingPromptId = item?.id || null;
    $("#promptEditorEmpty").hidden = true;
    $("#promptEditorForm").hidden = false;
    $("#promptEditorHeading").textContent = item ? "Edit Prompt" : "Prompt Baru";
    $("#promptEditorMode").textContent = item ? "EDIT KONTEN" : "BUAT BARU";
    $("#promptTitleInput").value = item?.title || "";
    $("#promptFilenameInput").value = item?.filename || "";
    $("#promptContentInput").value = item?.content || "";
    const active = allPrompts.filter(row => row.is_active);
    const currentIndex = item ? active.findIndex(row => row.id === item.id) : active.length;
    $("#promptOrderInput").value = String(currentIndex >= 0 ? currentIndex + 1 : active.length + 1);
    $("#archivePromptBtn").hidden = !item;
    $("#savePromptBtn").textContent = item ? "Simpan Perubahan" : "Tambah Prompt";
    updateCharCount();
    renderPromptList();
    $("#promptTitleInput").focus();
  }

  function closeEditor() {
    editingPromptId = null;
    $("#promptEditorForm").hidden = true;
    $("#promptEditorEmpty").hidden = false;
    $("#promptEditorHeading").textContent = "Pilih Prompt";
    $("#promptEditorMode").textContent = "BELUM DIPILIH";
    $("#promptTitleInput").value = "";
    $("#promptFilenameInput").value = "";
    $("#promptContentInput").value = "";
    $("#promptOrderInput").value = "1";
    $("#archivePromptBtn").hidden = true;
    updateCharCount();
    renderPromptList();
  }

  function updateCharCount() {
    const length = $("#promptContentInput").value.length;
    $("#promptCharCount").textContent = length.toLocaleString("id-ID") + " karakter";
  }

  async function savePrompt(event) {
    event.preventDefault();
    if (busy || !activeWorkspaceId) return;

    const title = $("#promptTitleInput").value.trim();
    const filename = $("#promptFilenameInput").value.trim();
    const content = $("#promptContentInput").value;
    const order = Number($("#promptOrderInput").value);

    if (!title) return status("Judul prompt wajib diisi.", true);
    if (!content.trim()) return status("Isi prompt tidak boleh kosong.", true);
    if (!Number.isInteger(order) || order < 1 || order > 999) return status("Urutan harus berupa angka 1–999.", true);
    if (content.length > 250000) return status("Isi prompt melebihi batas 250.000 karakter.", true);

    const existing = editingPromptId ? allPrompts.find(item => item.id === editingPromptId) : null;
    const payload = {
      workspace_id: activeWorkspaceId,
      slug: existing?.slug || uniqueSlug(title),
      title,
      filename,
      content,
      sort_order: (order - 1) * 10,
      is_active: true,
      updated_at: new Date().toISOString()
    };

    setBusy(true);
    status("Menyimpan prompt…");
    try {
      let result;
      if (existing) {
        result = await client.from(TABLE)
          .update(payload)
          .eq("id", existing.id)
          .eq("workspace_id", activeWorkspaceId)
          .select("id")
          .single();
      } else {
        payload.created_by = currentUser.id;
        result = await client.from(TABLE)
          .insert(payload)
          .select("id")
          .single();
      }
      if (result.error) throw result.error;
      await loadPrompts();
      status('Prompt "' + title + '" berhasil disimpan. Halaman Prompt Kebutuhan akan menampilkan versi terbaru.');
    } catch (error) {
      status(friendlyError(error, "Prompt gagal disimpan."), true);
    } finally {
      setBusy(false);
    }
  }

  async function archivePrompt() {
    if (!editingPromptId || busy) return;
    const item = allPrompts.find(row => row.id === editingPromptId);
    if (!item) return;
    if (!window.confirm('Arsipkan prompt "' + item.title + '"? Prompt tidak akan tampil di halaman utama, tetapi datanya tetap tersimpan.')) return;

    setBusy(true);
    status("Mengarsipkan prompt…");
    try {
      const { error } = await client.from(TABLE)
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("id", item.id)
        .eq("workspace_id", activeWorkspaceId);
      if (error) throw error;
      await loadPrompts();
      status('Prompt "' + item.title + '" berhasil diarsipkan.');
    } catch (error) {
      status(friendlyError(error, "Prompt gagal diarsipkan."), true);
    } finally {
      setBusy(false);
    }
  }

  async function movePrompt(id, direction) {
    if (busy) return;
    const active = allPrompts.filter(item => item.is_active).sort((a,b) => a.sort_order - b.sort_order);
    const index = active.findIndex(item => item.id === id);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= active.length) return;
    const [item] = active.splice(index, 1);
    active.splice(next, 0, item);

    setBusy(true);
    status("Memperbarui urutan prompt…");
    try {
      for (let i = 0; i < active.length; i++) {
        const { error } = await client.from(TABLE)
          .update({ sort_order: (i + 1) * 10, updated_at: new Date().toISOString() })
          .eq("id", active[i].id)
          .eq("workspace_id", activeWorkspaceId);
        if (error) throw error;
      }
      await loadPrompts();
      status("Urutan prompt berhasil diperbarui.");
    } catch (error) {
      status(friendlyError(error, "Urutan prompt gagal diperbarui."), true);
    } finally {
      setBusy(false);
    }
  }

  async function importDefaultPrompts() {
    if (busy || !activeWorkspaceId || !window.SpkPromptLibrary?.loadDefaults) return;
    const defaults = await window.SpkPromptLibrary.loadDefaults();
    if (!window.confirm("Muat " + defaults.length + " prompt bawaan ke workspace " + activeWorkspaceName + "? Prompt dengan slug yang sama akan diperbarui; prompt lain tetap dipertahankan.")) return;

    setBusy(true);
    status("Menyiapkan prompt bawaan…");
    try {
      const defaultSlugs = new Set();
      const rows = defaults.map((item, index) => {
        const baseSlug = slugify(item.title);
        let slug = baseSlug;
        let suffix = 2;
        while (defaultSlugs.has(slug)) slug = (baseSlug.slice(0, 74) + "-" + suffix++).slice(0, 80);
        defaultSlugs.add(slug);
        return {
          workspace_id: activeWorkspaceId,
          slug,
          title: item.title,
          filename: item.filename || "",
          content: item.content,
          sort_order: (index + 1) * 10,
          is_active: true,
          created_by: currentUser.id,
          updated_at: new Date().toISOString()
        };
      });
      const { error } = await client.from(TABLE).upsert(rows, { onConflict: "workspace_id,slug" });
      if (error) throw error;
      await loadPrompts();
      status(defaults.length + " prompt bawaan berhasil dimuat ke workspace.");
    } catch (error) {
      status(friendlyError(error, "Prompt bawaan gagal dimuat."), true);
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
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportPrompts() {
    const prompts = allPrompts
      .filter(item => item.is_active)
      .sort((a,b) => a.sort_order - b.sort_order)
      .map(({ slug, title, filename, content, sort_order }) => ({ slug, title, filename, content, sort_order }));
    downloadJson({
      format: "unitee-prompt-library-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace: { id: activeWorkspaceId, name: activeWorkspaceName },
      prompts
    }, "unitee-prompt-library-backup.json");
    status(prompts.length + " prompt berhasil diekspor ke file JSON.");
  }

  async function importPromptsFile(file) {
    if (!file || busy) return;
    setBusy(true);
    status("Membaca file backup prompt…");
    try {
      const backup = JSON.parse(await file.text());
      const source = Array.isArray(backup) ? backup : backup.prompts;
      if (!Array.isArray(source) || !source.length) throw new Error("File backup tidak memiliki daftar prompt.");

      const used = new Set(allPrompts.map(item => item.slug));
      const rows = source.map((item, index) => {
        const title = String(item.title || "").trim();
        const content = String(item.content || "");
        if (!title || !content.trim()) throw new Error("Setiap prompt harus memiliki judul dan isi.");
        let slug = slugify(item.slug || title);
        if (used.has(slug)) {
          const base = slug;
          let n = 2;
          while (used.has(slug)) slug = (base.slice(0, 74) + "-" + n++).slice(0, 80);
        }
        used.add(slug);
        return {
          workspace_id: activeWorkspaceId,
          slug,
          title: title.slice(0, 180),
          filename: String(item.filename || "").slice(0, 180),
          content,
          sort_order: Number.isInteger(item.sort_order) && item.sort_order >= 0 ? Math.min(item.sort_order, 9999) : (index + 1) * 10,
          is_active: true,
          created_by: currentUser.id,
          updated_at: new Date().toISOString()
        };
      });

      if (!window.confirm("Impor " + rows.length + " prompt ke workspace " + activeWorkspaceName + "? Prompt lama tidak akan dihapus.")) return;
      const { error } = await client.from(TABLE).insert(rows);
      if (error) throw error;
      await loadPrompts();
      status(rows.length + " prompt berhasil diimpor.");
    } catch (error) {
      status(friendlyError(error, "File backup gagal diimpor."), true);
    } finally {
      $("#importPromptsFile").value = "";
      setBusy(false);
    }
  }

  async function handleSession(session) {
    if (!session?.user) {
      currentUser = null;
      handlingUserId = "";
      adminWorkspaces = [];
      activeWorkspaceId = "";
      allPrompts = [];
      setPanels("login");
      status("Silakan login menggunakan akun SPK Generator.");
      return;
    }

    currentUser = session.user;
    if (handlingUserId === session.user.id) return;
    handlingUserId = session.user.id;
    $("#adminEmail").value = session.user.email || $("#adminEmail").value;
    try {
      await loadAdminWorkspaces();
    } catch (error) {
      setPanels("login");
      status(friendlyError(error, "Gagal memeriksa workspace admin."), true);
    }
  }

  function bindEvents() {
    $("#adminLoginForm").addEventListener("submit", async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      status("Memverifikasi login…");
      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: $("#adminEmail").value.trim(),
          password: $("#adminPassword").value
        });
        if (error) throw error;
        $("#adminPassword").value = "";
        await handleSession(data.session);
      } catch (error) {
        status(friendlyError(error, "Login gagal."), true);
      } finally {
        setBusy(false);
      }
    });

    const logout = async () => {
      if (busy) return;
      setBusy(true);
      try {
        const { error } = await client.auth.signOut();
        if (error) throw error;
        await handleSession(null);
      } catch (error) {
        status(friendlyError(error, "Logout gagal."), true);
      } finally {
        setBusy(false);
      }
    };
    $("#adminLogoutBtn").addEventListener("click", logout);
    $("#adminDeniedLogoutBtn").addEventListener("click", logout);

    $("#adminWorkspaceSelect").addEventListener("change", async event => {
      const selected = adminWorkspaces.find(item => item.id === event.target.value);
      if (!selected) return;
      activeWorkspaceId = selected.id;
      activeWorkspaceName = selected.name;
      try { await loadPrompts(); }
      catch (error) { status(friendlyError(error, "Gagal memuat prompt workspace."), true); }
    });

    $("#newPromptBtn").addEventListener("click", () => openEditor(null));
    $("#cancelPromptEditBtn").addEventListener("click", closeEditor);
    $("#promptEditorForm").addEventListener("submit", savePrompt);
    $("#archivePromptBtn").addEventListener("click", archivePrompt);
    $("#promptContentInput").addEventListener("input", updateCharCount);
    $("#promptSearchInput").addEventListener("input", renderPromptList);
    $("#importDefaultPromptsBtn").addEventListener("click", importDefaultPrompts);
    $("#exportPromptsBtn").addEventListener("click", exportPrompts);
    $("#importPromptsFile").addEventListener("change", event => {
      void importPromptsFile(event.target.files?.[0]);
    });

    $("#adminPromptList").addEventListener("click", event => {
      const button = event.target.closest("[data-action]");
      if (!button || busy) return;
      const id = button.dataset.id;
      const action = button.dataset.action;
      if (action === "edit") {
        const item = allPrompts.find(row => row.id === id);
        if (item) openEditor(item);
      } else if (action === "up") {
        void movePrompt(id, -1);
      } else if (action === "down") {
        void movePrompt(id, 1);
      }
    });
  }

  async function init() {
    if (!window.SPK_CONFIG?.supabaseUrl || !window.SPK_CONFIG?.supabaseAnonKey || !window.supabase?.createClient) {
      setPanels("login");
      status("Konfigurasi Supabase belum tersedia. Buka halaman utama SPK Generator lalu muat ulang konsol.", true);
      return;
    }

    client = window.supabase.createClient(
      window.SPK_CONFIG.supabaseUrl.trim(),
      window.SPK_CONFIG.supabaseAnonKey.trim(),
      { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
    );

    bindEvents();
    client.auth.onAuthStateChange((_event, session) => {
      void handleSession(session);
    });

    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      await handleSession(data.session);
    } catch (error) {
      setPanels("login");
      status(friendlyError(error, "Sesi login tidak dapat diperiksa."), true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { void init(); }, { once: true });
  } else {
    void init();
  }
})();
