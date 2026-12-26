"use strict";
(() => {
  const $ = selector => document.querySelector(selector);
  const PROMPT_GZIP_BASE64 = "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";

  let promptEditMode = false;
  let currentPrompts = [];
  let editingPromptId = null;

  function setStatus(message, error = false) {
    const node = $("#promptStatus");
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("error-text", error);
  }

  function cloudContext() {
    const cloud = window.SpkCloud;
    if (!cloud?.isActive?.() || !cloud?.isAdmin?.()) return null;
    const workspaceId = cloud.getWorkspaceId?.();
    const client = cloud.getClient?.();
    const userId = cloud.getUserId?.();
    if (!workspaceId || !client || !userId) return null;
    return { cloud, workspaceId, client, userId };
  }

  function syncAdminTools() {
    const tools = $("#promptAdminTools");
    const count = $("#promptLibraryCount");
    if (!tools) return;
    const allowed = Boolean(cloudContext());
    tools.hidden = !allowed;
    if (!allowed) {
      promptEditMode = false;
      const toggle = $("#promptEditToggleBtn");
      if (toggle) toggle.textContent = "Edit Prompt";
    }
    if (count) count.textContent = currentPrompts.length + " PROMPT TERSEDIA";
    return allowed;
  }

  async function decodePromptLibrary() {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Browser ini belum mendukung pembacaan prompt. Silakan perbarui Chrome atau Edge.");
    }
    const binary = atob(PROMPT_GZIP_BASE64);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    const json = await new Response(stream).text();
    const prompts = JSON.parse(json);
    if (!Array.isArray(prompts) || prompts.length !== 3 || prompts.some(item => !item.title || !item.content)) {
      throw new Error("Data Prompt Kebutuhan tidak lengkap.");
    }
    return prompts;
  }

  async function loadWorkspacePrompts(fallback) {
    const cloud = window.SpkCloud;
    const workspaceId = cloud?.getWorkspaceId?.();
    if (!cloud?.isActive?.() || !workspaceId) {
      return { prompts: fallback, shared: false, note: "" };
    }

    const client = cloud.getClient?.();
    if (!client) return { prompts: fallback, shared: false, note: "Koneksi workspace belum siap." };

    const { data, error } = await client
      .from("prompt_library_items")
      .select("id,slug,title,filename,content,sort_order,is_active")
      .eq("workspace_id", workspaceId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      console.warn("Prompt library cloud read failed:", error.message);
      return { prompts: fallback, shared: false, note: "Versi cloud belum dapat dibaca; menampilkan prompt bawaan." };
    }
    if (!Array.isArray(data) || data.length === 0) {
      return { prompts: fallback, shared: false, note: "Prompt cloud belum diinisialisasi; menampilkan prompt bawaan." };
    }
    return { prompts: data.filter(item => item.is_active), shared: true, note: "" };
  }

  function slugify(value) {
    const base = String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 70);
    const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return (base || "prompt") + "-" + suffix;
  }

  function openPromptEditor(prompt = null) {
    if (!cloudContext()) {
      setStatus("Hanya Admin Workspace yang dapat menambah atau mengedit prompt.", true);
      syncAdminTools();
      return;
    }
    const dialog = $("#promptEditorDialog");
    const form = $("#promptEditorForm");
    if (!dialog || !form) {
      setStatus("Form editor prompt tidak ditemukan. Muat ulang halaman.", true);
      return;
    }

    editingPromptId = prompt?.id || null;
    $("#promptEditorHeading").textContent = prompt ? "Edit Prompt" : "Tambah Prompt Baru";
    $("#promptEditorTitle").value = prompt?.title || "";
    $("#promptEditorFilename").value = prompt?.filename || "";
    $("#promptEditorContent").value = prompt?.content || "";
    $("#promptEditorError").textContent = "";
    $("#promptEditorSaveBtn").textContent = prompt ? "Simpan Perubahan" : "Tambah Prompt";
    dialog.showModal();
    $("#promptEditorTitle").focus();
  }

  function closePromptEditor() {
    const dialog = $("#promptEditorDialog");
    if (dialog?.open) dialog.close();
    editingPromptId = null;
    $("#promptEditorForm")?.reset();
    $("#promptEditorError").textContent = "";
  }

  async function savePrompt(event) {
    event.preventDefault();
    const context = cloudContext();
    if (!context) {
      $("#promptEditorError").textContent = "Akses ditolak. Login sebagai Admin Workspace terlebih dahulu.";
      return;
    }

    const title = $("#promptEditorTitle").value.trim();
    const filename = $("#promptEditorFilename").value.trim() || (title ? title + ".txt" : "");
    const content = $("#promptEditorContent").value;
    const errorNode = $("#promptEditorError");
    errorNode.textContent = "";

    if (!title) {
      errorNode.textContent = "Judul prompt wajib diisi.";
      $("#promptEditorTitle").focus();
      return;
    }
    if (!content.trim()) {
      errorNode.textContent = "Isi prompt wajib diisi.";
      $("#promptEditorContent").focus();
      return;
    }
    if (title.length > 180 || filename.length > 240 || content.length > 150000) {
      errorNode.textContent = "Batas panjang terlampaui. Judul maks. 180, nama file 240, isi 150.000 karakter.";
      return;
    }

    const saveButton = $("#promptEditorSaveBtn");
    saveButton.disabled = true;
    saveButton.textContent = "Menyimpan…";
    try {
      if (editingPromptId) {
        const { data, error } = await context.client
          .from("prompt_library_items")
          .update({
            title,
            filename,
            content,
            updated_at: new Date().toISOString()
          })
          .eq("id", editingPromptId)
          .eq("workspace_id", context.workspaceId)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Prompt tidak ditemukan atau akses workspace berubah.");
        setStatus('Prompt "' + title + '" berhasil diperbarui.');
      } else {
        const nextOrder = currentPrompts.reduce((maximum, item) => {
          const value = Number(item.sort_order);
          return Number.isFinite(value) ? Math.max(maximum, value) : maximum;
        }, -10) + 10;
        const { data, error } = await context.client
          .from("prompt_library_items")
          .insert({
            workspace_id: context.workspaceId,
            slug: slugify(title),
            title,
            filename,
            content,
            sort_order: nextOrder,
            is_active: true
          })
          .select("id")
          .single();
        if (error) throw error;
        if (!data) throw new Error("Prompt belum berhasil disimpan.");
        setStatus('Prompt "' + title + '" berhasil ditambahkan.');
      }

      closePromptEditor();
      await loadPrompts();
    } catch (error) {
      console.error("Prompt save failed:", error);
      errorNode.textContent = error.message || "Prompt gagal disimpan. Periksa koneksi dan akses workspace.";
      setStatus(errorNode.textContent, true);
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = editingPromptId ? "Simpan Perubahan" : "Tambah Prompt";
    }
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch {}
    }
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "-9999px";
    field.style.top = "0";
    document.body.appendChild(field);
    field.focus();
    field.select();
    field.setSelectionRange(0, field.value.length);
    const copied = document.execCommand("copy");
    field.remove();
    if (!copied) throw new Error("Browser menolak akses salin. Coba buka website melalui Chrome atau Edge terbaru.");
  }

  function buildCard(prompt) {
    const card = document.createElement("article");
    card.className = "prompt-card";

    const head = document.createElement("div");
    head.className = "prompt-card-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "prompt-card-title-wrap";

    const tag = document.createElement("span");
    tag.className = "prompt-readonly-tag";
    tag.textContent = "PROMPT · HANYA BACA";

    const title = document.createElement("h2");
    title.textContent = prompt.title;

    const filename = document.createElement("p");
    filename.className = "prompt-filename";
    filename.textContent = prompt.filename || "";

    titleWrap.append(tag, title, filename);

    const actions = document.createElement("div");
    actions.className = "prompt-card-actions";

    if (cloudContext() && promptEditMode && prompt.id) {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn prompt-edit-card-btn";
      edit.textContent = "Edit";
      edit.setAttribute("aria-label", "Edit prompt " + prompt.title);
      edit.addEventListener("click", () => openPromptEditor(prompt));
      actions.appendChild(edit);
    }

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "btn primary prompt-copy-btn";
    copy.textContent = "Salin Prompt";
    copy.setAttribute("aria-label", "Salin prompt " + prompt.title);
    copy.addEventListener("click", async () => {
      const original = copy.textContent;
      copy.disabled = true;
      copy.textContent = "Menyalin…";
      try {
        await copyText(prompt.content);
        copy.textContent = "Tersalin ✓";
        setStatus('Prompt "' + prompt.title + '" berhasil disalin. Siap ditempel di tempat lain.');
      } catch (error) {
        copy.textContent = "Gagal menyalin";
        setStatus(error.message || "Prompt gagal disalin.", true);
      } finally {
        window.setTimeout(() => {
          copy.disabled = false;
          if (copy.textContent !== original) copy.textContent = original;
        }, 1800);
      }
    });

    actions.appendChild(copy);
    head.append(titleWrap, actions);

    const meta = document.createElement("div");
    meta.className = "prompt-card-meta";
    meta.textContent = prompt.content.length.toLocaleString("id-ID") + " karakter · Isi prompt hanya-baca";

    const text = document.createElement("pre");
    text.className = "prompt-readonly-content";
    text.textContent = prompt.content;
    text.setAttribute("aria-label", "Isi prompt " + prompt.title);
    text.setAttribute("aria-readonly", "true");

    card.append(head, meta, text);
    return card;
  }

  async function loadPrompts() {
    const container = $("#promptCards");
    if (!container) return;
    try {
      syncAdminTools();
      setStatus("Memuat koleksi prompt…");
      const defaults = await decodePromptLibrary();
      const result = await loadWorkspacePrompts(defaults);
      currentPrompts = result.prompts;
      const fragment = document.createDocumentFragment();
      currentPrompts.forEach(prompt => fragment.appendChild(buildCard(prompt)));
      container.replaceChildren(fragment);
      const count = $("#promptLibraryCount");
      if (count) count.textContent = currentPrompts.length + " PROMPT TERSEDIA";
      const sourceNote = result.shared ? " tersinkron ke workspace." : (result.note ? " · " + result.note : ".");
      setStatus(currentPrompts.length + " prompt siap digunakan. Baca isi prompt, lalu tekan Salin Prompt untuk menyalin seluruh teks." + sourceNote);
      syncAdminTools();
    } catch (error) {
      container.replaceChildren();
      setStatus(error.message || "Koleksi prompt gagal dimuat.", true);
    }
  }

  function activatePromptPage() {
    document.body.classList.remove("accessory-mode", "delivery-mode", "invoice-mode");
    document.body.classList.add("prompt-mode");
    ["#accessoryPage", "#deliveryPage", "#invoicePage"].forEach(selector => {
      const page = $(selector);
      if (page) page.hidden = true;
    });
    $("#promptPage").hidden = false;
    document.querySelectorAll(".page-tab").forEach(tab => {
      const active = tab.id === "promptPageTab";
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  }

  function bindNavigation() {
    const tab = $("#promptPageTab");
    const page = $("#promptPage");
    const nav = $("#pageNav");
    if (!tab || !page || !nav) return;
    tab.addEventListener("click", activatePromptPage);
    nav.addEventListener("click", event => {
      if (event.target.closest("#promptPageTab")) return;
      document.body.classList.remove("prompt-mode");
      page.hidden = true;
      tab.classList.remove("active");
      tab.setAttribute("aria-selected", "false");
    });
  }

  function bindEditor() {
    $("#promptAddBtn")?.addEventListener("click", () => openPromptEditor());
    $("#promptEditToggleBtn")?.addEventListener("click", () => {
      if (!cloudContext()) return syncAdminTools();
      promptEditMode = !promptEditMode;
      $("#promptEditToggleBtn").textContent = promptEditMode ? "Selesai Edit" : "Edit Prompt";
      void loadPrompts();
    });
    $("#promptEditorForm")?.addEventListener("submit", savePrompt);
    $("#promptEditorCancelBtn")?.addEventListener("click", closePromptEditor);
    $("#promptEditorCloseBtn")?.addEventListener("click", closePromptEditor);
    $("#promptEditorDialog")?.addEventListener("click", event => {
      if (event.target === $("#promptEditorDialog")) closePromptEditor();
    });
  }

  function init() {
    bindNavigation();
    bindEditor();
    syncAdminTools();
    void loadPrompts();
    window.addEventListener("spkcloud:loaded", () => {
      syncAdminTools();
      void loadPrompts();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
