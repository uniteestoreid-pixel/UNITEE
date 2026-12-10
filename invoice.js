(() => {
  "use strict";

  const TABLE = "design_invoice_records";
  const LOCAL_KEY = "unitee_design_invoice_records_v1";
  const LOCAL_COUNTER_KEY = "unitee_design_invoice_counter_v1";
  const LOGO_STORAGE_KEY = "spk_generator_logos_v1";
  const BRAND_BY_SLOT = { 1: "UNITEE", 2: "VENTURO", 3: "RYTMO", 4: "FORME" };
  const $ = selector => document.querySelector(selector);
  const state = {
    records: [], activeId: null, version: 0, workspaceId: null, userId: null,
    selectedLogoSnapshot: null, saving: false, printing: false, loading: false, numberRequest: 0
  };

  function localDateIso() {
    const date = new Date();
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
  }
  function makeId() {
    return globalThis.crypto?.randomUUID?.() || "inv-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }
  function makeLocalInvoiceNo() {
    const savedSequence = Number(localStorage.getItem(LOCAL_COUNTER_KEY)) || 100000;
    const previousSequence = exportLocalRecords().reduce((highest, record) => {
      const match = String(record?.invoice_no || "").match(/^UCA\/\d{8}\/(\d{6})$/);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 100000);
    const nextSequence = Math.max(100000, savedSequence, previousSequence) + 1;
    if (nextSequence > 999999) throw new Error("Nomor invoice enam digit sudah mencapai batas maksimum.");
    localStorage.setItem(LOCAL_COUNTER_KEY, String(nextSequence));
    return "UCA/" + localDateIso().replaceAll("-", "") + "/" + String(nextSequence).padStart(6, "0");
  }
  async function makeInvoiceNo() {
    const context = getContext();
    if (!context) return makeLocalInvoiceNo();
    const { data, error } = await context.client.rpc("next_design_invoice_number", {
      p_workspace_id: context.workspaceId
    });
    if (error) throw error;
    const invoiceNo = String(data || "");
    if (!/^UCA\/\d{8}\/\d{6}$/.test(invoiceNo)) {
      throw new Error("Nomor invoice dari server tidak sesuai format. Coba muat ulang halaman.");
    }
    if (!contextStillMatches(context)) throw new Error("Workspace berubah saat nomor invoice dibuat. Coba lagi.");
    return invoiceNo;
  }
  function formatMoney(amount) {
    return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Number(amount) || 0);
  }
  function money(amount) { return "Rp " + formatMoney(amount); }
  function formatDate(dateValue) {
    if (!dateValue) return "—";
    const parts = String(dateValue).split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return String(dateValue);
    return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" })
      .format(new Date(parts[0], parts[1] - 1, parts[2]));
  }
  function terbilang(value) {
    const n = Math.floor(Math.abs(Number(value) || 0));
    const words = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
    function spell(num) {
      if (num < 12) return words[num];
      if (num < 20) return spell(num - 10) + " belas";
      if (num < 100) return spell(Math.floor(num / 10)) + " puluh " + spell(num % 10);
      if (num < 200) return "seratus " + spell(num - 100);
      if (num < 1000) return spell(Math.floor(num / 100)) + " ratus " + spell(num % 100);
      if (num < 2000) return "seribu " + spell(num - 1000);
      if (num < 1000000) return spell(Math.floor(num / 1000)) + " ribu " + spell(num % 1000);
      if (num < 1000000000) return spell(Math.floor(num / 1000000)) + " juta " + spell(num % 1000000);
      if (num < 1000000000000) return spell(Math.floor(num / 1000000000)) + " miliar " + spell(num % 1000000000);
      return spell(Math.floor(num / 1000000000000)) + " triliun " + spell(num % 1000000000000);
    }
    const result = n === 0 ? "nol" : spell(n);
    return result.replace(/\s+/g, " ").trim().replace(/^./, letter => letter.toUpperCase()) + " Rupiah";
  }
  function text(selector, content) {
    const node = $(selector);
    if (node) node.textContent = content == null || content === "" ? "—" : String(content);
  }
  function value(selector) { return String($(selector)?.value || "").trim(); }
  function status(message, error = false) {
    const node = $("#invoiceStatus");
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("error-text", Boolean(error));
  }
  function localRecords() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.filter(row => row && !row.deleted_at) : [];
    } catch { return []; }
  }
  function saveLocalRecords(records) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(records));
  }
  function getContext() {
    const api = window.SpkCloud;
    if (!api?.isActive?.()) return null;
    const client = api.getClient?.();
    const workspaceId = api.getWorkspaceId?.();
    const userId = api.getUserId?.();
    if (!client || !workspaceId || !userId) throw new Error("Sesi workspace belum siap. Muat ulang workspace lalu coba lagi.");
    return { client, workspaceId, userId };
  }
  function contextStillMatches(context) {
    return Boolean(window.SpkCloud?.isActive?.())
      && window.SpkCloud.getWorkspaceId?.() === context.workspaceId
      && window.SpkCloud.getUserId?.() === context.userId;
  }

  function getSpkLogos() {
    try {
      const list = JSON.parse(localStorage.getItem(LOGO_STORAGE_KEY) || "[]");
      if (!Array.isArray(list)) return [];
      return list.filter(logo => logo && typeof logo.id === "string" && (logo.active === true || logo.dataUrl || logo.storagePath))
        .slice(0, 4)
        .map((logo, index) => {
          const slot = Number(logo.slot) || index + 1;
          const rawLabel = String(logo.label || "").trim();
          const genericLabel = !rawLabel || /^logo\s*\d*$/i.test(rawLabel)
            || ["UNITEE", "FORME", "RYTMO", "VENTURO"].includes(rawLabel.toUpperCase());
          return {
            id: logo.id,
            label: genericLabel ? (BRAND_BY_SLOT[slot] || "Logo " + slot) : rawLabel,
            dataUrl: typeof logo.dataUrl === "string" ? logo.dataUrl : "",
            storagePath: typeof logo.storagePath === "string" ? logo.storagePath : null,
            version: Number(logo.version) || 1,
            slot
          };
        });
    } catch {
      return [];
    }
  }
  function selectedInvoiceLogo() {
    return getSpkLogos().find(logo => logo.id === value("#invLogoSelect")) || null;
  }
  function logoSnapshot(logo) {
    return logo ? {
      id: logo.id, label: logo.label, dataUrl: logo.dataUrl || "",
      storagePath: logo.storagePath || null, version: Number(logo.version) || 1, slot: Number(logo.slot) || null
    } : null;
  }
  function renderLogoChoices(selectedId = value("#invLogoSelect"), savedSnapshot = state.selectedLogoSnapshot) {
    const select = $("#invLogoSelect");
    const logos = getSpkLogos();
    select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Pilih logo seperti pada SPK";
    select.append(placeholder);
    logos.forEach(logo => {
      const option = document.createElement("option");
      option.value = logo.id;
      option.textContent = logo.label;
      select.append(option);
    });
    if (selectedId && !logos.some(logo => logo.id === selectedId) && savedSnapshot?.id === selectedId) {
      const option = document.createElement("option");
      option.value = savedSnapshot.id;
      option.textContent = (savedSnapshot.label || "Logo tersimpan") + " (tersimpan di invoice)";
      select.append(option);
    }
    select.value = selectedId || "";
  }
  function updateLogoPreview() {
    const selected = state.selectedLogoSnapshot?.id
      ? state.selectedLogoSnapshot
      : selectedInvoiceLogo();
    const image = $("#invPreviewLogo");
    const fallback = $("#invPreviewLogoFallback");
    if (selected?.dataUrl) {
      image.src = selected.dataUrl;
      image.alt = "Logo " + (selected.label || "perusahaan");
      image.hidden = false;
      fallback.hidden = true;
    } else {
      image.removeAttribute("src");
      image.alt = "";
      image.hidden = true;
      fallback.hidden = false;
    }
  }
  async function restoreLogoSnapshot(record) {
    const localSnapshot = record.selected_logo_snapshot && typeof record.selected_logo_snapshot === "object"
      ? { ...record.selected_logo_snapshot }
      : null;
    const id = localSnapshot?.id || record.selected_logo_id || null;
    let snapshot = localSnapshot || (id ? {
      id,
      label: record.selected_logo_label || "",
      dataUrl: "",
      storagePath: record.selected_logo_storage_path || null,
      slot: null
    } : null);
    if (snapshot) {
      const idSlot = Number(String(snapshot.id || "").match(/(?:logo-)?([1-4])$/i)?.[1]) || null;
      const slot = Number(snapshot.slot) || idSlot;
      const label = String(snapshot.label || "").trim();
      if (slot && (!label || /^logo\s*\d*$/i.test(label)
        || ["UNITEE", "FORME", "RYTMO", "VENTURO"].includes(label.toUpperCase()))) {
        snapshot = { ...snapshot, slot, label: BRAND_BY_SLOT[slot] || label };
      }
    }
    if (snapshot && !snapshot.dataUrl) {
      const current = getSpkLogos().find(logo => logo.id === snapshot.id);
      if (current?.dataUrl) snapshot = { ...snapshot, dataUrl: current.dataUrl, storagePath: snapshot.storagePath || current.storagePath };
    }
    if (snapshot?.storagePath && window.SpkCloud?.isActive?.() && typeof window.SpkCloud.signPath === "function") {
      try { snapshot.dataUrl = await window.SpkCloud.signPath(snapshot.storagePath); }
      catch (error) { console.warn("Invoice logo could not be signed", error); }
    }
    state.selectedLogoSnapshot = snapshot;
    renderLogoChoices(snapshot?.id || "", snapshot);
    updateLogoPreview();
  }
  async function selectInvoiceLogo() {
    const selected = selectedInvoiceLogo();
    state.selectedLogoSnapshot = logoSnapshot(selected);
    if (state.selectedLogoSnapshot?.storagePath
      && window.SpkCloud?.isActive?.() && typeof window.SpkCloud.signPath === "function") {
      try { state.selectedLogoSnapshot.dataUrl = await window.SpkCloud.signPath(state.selectedLogoSnapshot.storagePath); }
      catch (error) { status("Logo dipilih, tetapi gambarnya belum bisa dimuat. Muat ulang workspace lalu coba lagi.", true); }
    }
    updateLogoPreview();
  }
  function addItemRow(item = {}) {
    const row = document.createElement("div");
    row.className = "invoice-item-row";
    const fields = [
      { key: "description", type: "text", placeholder: "Nama layanan / desain", value: item.description || "" },
      { key: "quantity", type: "number", placeholder: "1", min: "1", value: item.quantity == null ? "1" : String(item.quantity) },
      { key: "unit_price", type: "number", placeholder: "Harga", min: "0", value: item.unit_price == null ? "" : String(item.unit_price) }
    ];
    fields.forEach(field => {
      const input = document.createElement("input");
      input.type = field.type;
      input.placeholder = field.placeholder;
      input.value = field.value;
      input.dataset.invoiceField = field.key;
      if (field.min != null) input.min = field.min;
      if (field.key === "quantity" || field.key === "unit_price") {
        input.step = "1";
        input.inputMode = "numeric";
      }
      row.append(input);
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "invoice-remove-row";
    remove.textContent = "Hapus";
    remove.setAttribute("aria-label", "Hapus item invoice");
    remove.addEventListener("click", () => {
      if ($("#invoiceItemRows").children.length <= 1) {
        row.querySelector('[data-invoice-field="description"]').value = "";
        row.querySelector('[data-invoice-field="quantity"]').value = "1";
        row.querySelector('[data-invoice-field="unit_price"]').value = "";
      } else row.remove();
      renumberItems();
      updatePreview();
    });
    row.append(remove);
    $("#invoiceItemRows").append(row);
    renumberItems();
  }
  function renumberItems() {
    const rows = [...$("#invoiceItemRows").querySelectorAll(".invoice-item-row")];
    rows.forEach((row, index) => {
      row.querySelectorAll("input").forEach(input => {
        input.setAttribute("aria-label", input.dataset.invoiceField + " item " + (index + 1));
      });
    });
    $("#invoiceItemCount").textContent = rows.length + " baris";
    $("#invoiceAddItemBtn").disabled = rows.length >= 30;
  }
  function readItems(shouldValidate = false) {
    const rows = [...$("#invoiceItemRows").querySelectorAll(".invoice-item-row")];
    const items = [];
    rows.forEach((row, index) => {
      const get = key => String(row.querySelector('[data-invoice-field="' + key + '"]')?.value || "").trim();
      const description = get("description");
      const rawQty = get("quantity");
      const rawPrice = get("unit_price");
      if (!description && rawPrice === "") return;
      const quantity = rawQty === "" ? 0 : Number(rawQty);
      const unitPrice = rawPrice === "" ? 0 : Number(rawPrice);
      const lineTotal = quantity * unitPrice;
      if (shouldValidate) {
        if (!description) throw new Error("Nama layanan / desain pada item " + (index + 1) + " wajib diisi.");
        if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error("Qty item " + (index + 1) + " harus angka bulat minimal 1.");
        if (!Number.isSafeInteger(unitPrice) || unitPrice < 0) throw new Error("Harga item " + (index + 1) + " harus angka bulat dan tidak boleh negatif.");
        if (!Number.isSafeInteger(lineTotal)) throw new Error("Total harga item " + (index + 1) + " terlalu besar.");
      }
      items.push({
        description, quantity,
        unit_price: unitPrice,
        line_total: Number.isSafeInteger(lineTotal) ? lineTotal : 0
      });
    });
    if (shouldValidate && (!items.length || items.length > 30)) throw new Error("Isi minimal satu item dan maksimal 30 item invoice.");
    return items;
  }
  function calculate(items) {
    const subtotal = items.reduce((sum, item) => sum + (Number(item.line_total) || 0), 0);
    const discount = Math.max(0, Number($("#invDiscount").value) || 0);
    const downPayment = Math.max(0, Number($("#invDownPayment").value) || 0);
    const grandTotal = Math.max(0, subtotal - discount);
    return { subtotal, discount, grandTotal, downPayment, outstanding: Math.max(0, grandTotal - downPayment) };
  }
  function renderPreviewRows(items) {
    const body = $("#invPreviewRows");
    body.replaceChildren();
    const shown = items.filter(item => item.description || item.unit_price);
    shown.forEach((item, index) => {
      const row = document.createElement("tr");
      const cells = [
        String(index + 1),
        item.description || "—",
        String(item.quantity || 0),
        money(item.unit_price || 0),
        money(item.line_total || 0)
      ];
      cells.forEach((content, cellIndex) => {
        const cell = document.createElement("td");
        cell.textContent = content;
        if (cellIndex === 0) cell.className = "invoice-number-cell";
        if (cellIndex >= 2) cell.className = "invoice-money-cell";
        row.append(cell);
      });
      body.append(row);
    });
    for (let i = shown.length; i < 4; i++) {
      const row = document.createElement("tr");
      for (let j = 0; j < 5; j++) {
        const cell = document.createElement("td");
        cell.innerHTML = "&nbsp;";
        row.append(cell);
      }
      body.append(row);
    }
  }
  function updatePreview() {
    if (!$("#invoiceDocument")) return;
    const items = readItems(false);
    const totals = calculate(items);
    text("#invPreviewNo", value("#invNumber"));
    text("#invPreviewDate", formatDate(value("#invDate")));
    text("#invPreviewPayment", value("#invPayment"));
    text("#invPreviewSales", value("#invSales"));
    text("#invPreviewCustomer", value("#invCustomer"));
    text("#invPreviewPhone", value("#invPhone"));
    text("#invPreviewSubtotal", money(totals.subtotal));
    text("#invPreviewDiscount", totals.discount ? money(totals.discount) : "—");
    text("#invPreviewGrandTotal", money(totals.grandTotal));
    text("#invPreviewDownPayment", totals.downPayment ? money(totals.downPayment) : "—");
    text("#invPreviewOutstanding", money(totals.outstanding));
    text("#invPreviewWords", terbilang(totals.grandTotal));
    text("#invPreviewBank", value("#invBank"));
    $("#invPreviewNotes").textContent = value("#invNotes") || "—";
    text("#invoiceEditSubtotal", money(totals.subtotal));
    text("#invoiceEditDiscount", money(totals.discount));
    text("#invoiceEditGrand", money(totals.grandTotal));
    text("#invoiceEditDp", money(totals.downPayment));
    text("#invoiceEditOutstanding", money(totals.outstanding));
    text("#invPreviewSignDate", formatDate(value("#invDate")) + " · Dibuat Oleh");
    updateLogoPreview();
    renderPreviewRows(items);
  }
  async function startNew(showMessage = true, reserveNumber = true) {
    const numberRequest = ++state.numberRequest;
    state.activeId = null;
    state.version = 0;
    state.selectedLogoSnapshot = null;
    renderLogoChoices("");
    $("#invNumber").value = "";
    $("#invDate").value = localDateIso();
    $("#invCustomer").value = "";
    $("#invPhone").value = "";
    $("#invPayment").value = "PENJUALAN NON TUNAI";
    $("#invSales").value = "";
    $("#invDiscount").value = "0";
    $("#invDownPayment").value = "0";
    $("#invNotes").value = "Invoice ini untuk pemesanan jasa desain, bukan untuk produksi pakaian.\nWaktu pengerjaan desain 2–4 hari kerja setelah DP diterima.\nTermasuk revisi minor maksimal 2 kali.\nFile akhir dikirim dalam format PNG / JPG (HD) dan PNG (Transparent).";
    $("#invBank").value = "REK BCA No. 013 2718111 - a.n KIRANA ENDHITA SATYANI";
    $("#invoiceItemRows").replaceChildren();
    for (let i = 0; i < 3; i++) addItemRow();
    $("#invoiceSaveBtn").textContent = "Simpan Invoice";
    updatePreview();
    if (reserveNumber) {
      status("Menyiapkan nomor invoice berikutnya…");
      try {
        const invoiceNo = await makeInvoiceNo();
        if (numberRequest !== state.numberRequest) return;
        $("#invNumber").value = invoiceNo;
        updatePreview();
        if (showMessage) status("Invoice " + invoiceNo + " siap. Simpan ke arsip atau cetak PDF.");
      } catch (error) {
        if (numberRequest === state.numberRequest) status(error.message || "Nomor invoice gagal dibuat.", true);
      }
    } else if (showMessage) {
      status("Invoice siap. Nomor akan dibuat saat membuka invoice baru.");
    }
  }
  function validate() {
    if (!value("#invNumber")) throw new Error("Nomor invoice wajib diisi.");
    if (!value("#invDate")) throw new Error("Tanggal invoice wajib diisi.");
    if (!value("#invCustomer")) throw new Error("Nama customer wajib diisi.");
    const selectedLogo = state.selectedLogoSnapshot?.id ? state.selectedLogoSnapshot : selectedInvoiceLogo();
    if (!selectedLogo?.id) throw new Error("Pilih logo dari daftar logo SPK sebelum menyimpan atau mencetak invoice.");
    const items = readItems(true);
    const totals = calculate(items);
    if (![totals.subtotal, totals.discount, totals.grandTotal, totals.downPayment].every(Number.isSafeInteger)) {
      throw new Error("Nilai transaksi melebihi batas angka yang aman.");
    }
    if (totals.discount > totals.subtotal) throw new Error("Diskon tidak boleh melebihi subtotal.");
    if (totals.downPayment > totals.grandTotal) throw new Error("Uang muka tidak boleh melebihi grand total.");
    if ([totals.subtotal, totals.discount, totals.grandTotal, totals.downPayment].some(amount => amount > 9007199254740991)) {
      throw new Error("Nilai transaksi terlalu besar.");
    }
    return { items, totals, selectedLogo };
  }
  function setBusy(busy) {
    $("#invoiceEditor").querySelectorAll("input, textarea, select, button").forEach(node => {
      if (busy) {
        node.dataset.invoiceWasDisabled = String(node.disabled);
        node.disabled = true;
      } else if (node.dataset.invoiceWasDisabled !== undefined) {
        node.disabled = node.dataset.invoiceWasDisabled === "true";
        delete node.dataset.invoiceWasDisabled;
      }
    });
    $("#invoiceNewBtn").disabled = busy;
    $("#invoicePrintBtn").disabled = busy;
    $("#invoiceSaveBtn").disabled = busy;
    $("#invoiceRefreshBtn").disabled = busy;
  }
  function payload(items, totals, context, selectedLogo) {
    const data = {
      invoice_no: value("#invNumber"),
      invoice_date: value("#invDate"),
      payment_method: value("#invPayment"),
      sales_person: value("#invSales"),
      customer_name: value("#invCustomer"),
      customer_phone: value("#invPhone"),
      items,
      subtotal: totals.subtotal,
      discount: totals.discount,
      grand_total: totals.grandTotal,
      down_payment: totals.downPayment,
      notes: value("#invNotes"),
      bank_account: value("#invBank"),
      selected_logo_id: selectedLogo?.id || null,
      selected_logo_label: selectedLogo?.label || "",
      selected_logo_storage_path: selectedLogo?.storagePath || null,
      updated_at: new Date().toISOString()
    };
    if (context) {
      data.workspace_id = context.workspaceId;
      data.created_by = context.userId;
    }
    return data;
  }
  async function loadRecords() {
    let context;
    try { context = getContext(); }
    catch (error) { state.records = localRecords(); renderHistory(); status(error.message || "Tidak dapat memuat arsip.", true); return; }
    if (!context) {
      state.workspaceId = null;
      state.userId = null;
      state.records = localRecords();
      renderHistory();
      status("Mode lokal: invoice tersimpan di browser ini. Login dan pilih workspace untuk arsip bersama.");
      return;
    }
    const token = makeId();
    state.loading = token;
    const result = await context.client.from(TABLE)
      .select("id,workspace_id,invoice_no,version,invoice_date,payment_method,sales_person,customer_name,customer_phone,items,subtotal,discount,grand_total,down_payment,notes,bank_account,selected_logo_id,selected_logo_label,selected_logo_storage_path,created_at,updated_at,deleted_at")
      .eq("workspace_id", context.workspaceId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(300);
    if (result.error) throw result.error;
    if (!contextStillMatches(context) || state.loading !== token) return;
    const changed = Boolean((state.workspaceId && state.workspaceId !== context.workspaceId) || (state.userId && state.userId !== context.userId));
    if (changed) await startNew(false);
    state.workspaceId = context.workspaceId;
    state.userId = context.userId;
    state.records = result.data || [];
    renderHistory();
    status("Arsip invoice desain workspace berhasil dimuat.");
  }
  function renderHistory() {
    const target = $("#invoiceHistory");
    target.replaceChildren();
    $("#invoiceHistoryCount").textContent = state.records.length + " invoice";
    if (!state.records.length) {
      const empty = document.createElement("div");
      empty.className = "invoice-empty-state";
      empty.textContent = "Belum ada invoice pemesanan desain tersimpan.";
      target.append(empty);
      return;
    }
    state.records.forEach(record => {
      const row = document.createElement("div");
      row.className = "invoice-history-row";
      const info = document.createElement("div");
      info.className = "invoice-history-info";
      const title = document.createElement("strong");
      title.textContent = record.invoice_no || "Invoice";
      const meta = document.createElement("span");
      meta.textContent = [record.customer_name, formatDate(record.invoice_date), money(record.grand_total)].filter(Boolean).join(" · ");
      const actions = document.createElement("div");
      actions.className = "invoice-history-actions";
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = "Buka";
      open.addEventListener("click", () => openRecord(record.id));
      const archive = document.createElement("button");
      archive.type = "button";
      archive.className = "archive";
      archive.textContent = "Arsipkan";
      archive.addEventListener("click", () => archiveRecord(record));
      info.append(title, meta);
      actions.append(open, archive);
      row.append(info, actions);
      target.append(row);
    });
  }
  async function fillRecord(record) {
    await startNew(false, false);
    state.activeId = record.id;
    state.version = Number(record.version) || 1;
    $("#invNumber").value = record.invoice_no || "";
    $("#invDate").value = record.invoice_date || localDateIso();
    $("#invCustomer").value = record.customer_name || "";
    $("#invPhone").value = record.customer_phone || "";
    $("#invPayment").value = record.payment_method || "";
    $("#invSales").value = record.sales_person || "";
    $("#invDiscount").value = String(record.discount || 0);
    $("#invDownPayment").value = String(record.down_payment || 0);
    $("#invNotes").value = record.notes || "";
    $("#invBank").value = record.bank_account || "";
    $("#invoiceItemRows").replaceChildren();
    (Array.isArray(record.items) && record.items.length ? record.items : [{}]).forEach(item => addItemRow({
      description: item.description, quantity: item.quantity, unit_price: item.unit_price
    }));
    $("#invoiceSaveBtn").textContent = "Perbarui Invoice";
    await restoreLogoSnapshot(record);
    updatePreview();
    status((record.invoice_no || "Invoice") + " dibuka. Perubahan masuk ke arsip setelah disimpan.");
  }
  async function openRecord(id) {
    if (state.saving || state.printing) return;
    const context = getContext();
    if (!context) {
      const record = state.records.find(item => item.id === id);
      if (!record) return status("Invoice tidak ditemukan.", true);
      await fillRecord(record);
      return;
    }
    status("Membuka invoice…");
    const result = await context.client.from(TABLE).select("*")
      .eq("id", id).eq("workspace_id", context.workspaceId).is("deleted_at", null).maybeSingle();
    if (result.error) return status(result.error.message || "Invoice gagal dibuka.", true);
    if (!result.data) return status("Invoice tidak ditemukan atau sudah diarsipkan.", true);
    if (!contextStillMatches(context)) return status("Workspace berubah. Pilih workspace kembali sebelum membuka invoice.", true);
    await fillRecord(result.data);
  }
  async function saveRecord() {
    if (state.saving || state.printing) return;
    let validated;
    try { validated = validate(); }
    catch (error) { status(error.message, true); return; }
    let context;
    try { context = getContext(); }
    catch (error) { status(error.message || "Sesi belum siap.", true); return; }
    const button = $("#invoiceSaveBtn");
    state.saving = true;
    setBusy(true);
    const originalText = button.textContent;
    button.textContent = "Menyimpan…";
    try {
      const data = payload(validated.items, validated.totals, context, validated.selectedLogo);
      if (context) {
        let result;
        if (state.activeId) {
          result = await context.client.from(TABLE)
            .update({ ...data, version: state.version + 1 })
            .eq("id", state.activeId).eq("workspace_id", context.workspaceId)
            .eq("version", state.version).is("deleted_at", null)
            .select("*").maybeSingle();
        } else {
          result = await context.client.from(TABLE)
            .insert({ ...data, version: 1 })
            .select("*").single();
        }
        if (result.error) throw result.error;
        if (!result.data) throw new Error("Invoice berubah di sesi lain. Muat ulang arsip lalu buka kembali sebelum menyimpan.");
        if (!contextStillMatches(context)) throw new Error("Workspace berubah saat invoice disimpan. Buka kembali invoice di workspace aktif.");
        await fillRecord(result.data);
        await loadRecords();
        status(result.data.invoice_no + " berhasil disimpan ke arsip workspace.");
      } else {
        const rows = localRecords();
        const now = new Date().toISOString();
        const existingIndex = rows.findIndex(row => row.id === state.activeId);
        const record = {
          ...data,
          selected_logo_snapshot: logoSnapshot(state.selectedLogoSnapshot || selectedInvoiceLogo()),
          id: state.activeId || makeId(),
          version: state.version + 1,
          created_at: existingIndex >= 0 ? rows[existingIndex].created_at : now,
          updated_at: now,
          deleted_at: null
        };
        if (existingIndex >= 0) rows[existingIndex] = record;
        else rows.unshift(record);
        saveLocalRecords(rows);
        await fillRecord(record);
        state.records = rows;
        renderHistory();
        status(record.invoice_no + " berhasil disimpan di browser ini. Gunakan login workspace untuk arsip bersama.");
      }
    } catch (error) {
      const message = String(error?.message || error);
      status(/duplicate key|unique constraint/i.test(message)
        ? "Nomor invoice sudah digunakan. Ganti nomor invoice lalu simpan kembali."
        : message.slice(0, 260), true);
    } finally {
      state.saving = false;
      setBusy(false);
      button.textContent = state.activeId ? "Perbarui Invoice" : "Simpan Invoice";
    }
  }
  async function archiveRecord(record) {
    if (state.saving || state.printing) return;
    if (!confirm("Arsipkan invoice " + record.invoice_no + "? Invoice disembunyikan dari arsip aktif, bukan dihapus permanen.")) return;
    let context;
    try { context = getContext(); } catch (error) { status(error.message, true); return; }
    state.saving = true;
    setBusy(true);
    try {
      if (context) {
        const now = new Date().toISOString();
        const result = await context.client.from(TABLE)
          .update({ deleted_at: now, updated_at: now, version: (Number(record.version) || 1) + 1 })
          .eq("id", record.id).eq("workspace_id", context.workspaceId)
          .eq("version", Number(record.version) || 1).is("deleted_at", null)
          .select("id").maybeSingle();
        if (result.error) throw result.error;
        if (!result.data) throw new Error("Invoice berubah di sesi lain. Muat ulang arsip terlebih dahulu.");
      } else {
        saveLocalRecords(localRecords().filter(item => item.id !== record.id));
        if (state.activeId === record.id) await startNew(false);
      }
      await loadRecords();
      if (state.activeId === record.id) await startNew(false);
      status(record.invoice_no + " berhasil diarsipkan.");
    } catch (error) { status(error.message || "Invoice gagal diarsipkan.", true); }
    finally { state.saving = false; setBusy(false); }
  }
  function validateForPrint() {
    try { validate(); return true; }
    catch (error) { status(error.message, true); return false; }
  }
  function waitForImage(image, timeout = 10000) {
    if (!image || image.hidden || !image.getAttribute("src")) return Promise.resolve(false);
    const ready = () => image.complete && image.naturalWidth > 0;
    if (image.complete) return Promise.resolve(ready());
    return new Promise(resolve => {
      let timer;
      let settled = false;
      const finish = success => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        image.removeEventListener("load", onLoad);
        image.removeEventListener("error", onError);
        resolve(Boolean(success && ready()));
      };
      const onLoad = () => finish(true);
      const onError = () => finish(false);
      image.addEventListener("load", onLoad);
      image.addEventListener("error", onError);
      timer = setTimeout(() => finish(ready()), timeout);
    });
  }
  async function prepareLogoForPrint() {
    let selected = state.selectedLogoSnapshot?.id ? state.selectedLogoSnapshot : selectedInvoiceLogo();
    if (!selected?.id) throw new Error("Pilih logo dari daftar logo SPK terlebih dahulu.");
    const image = $("#invPreviewLogo");
    updateLogoPreview();
    if (await waitForImage(image)) return;
    if (selected.storagePath && window.SpkCloud?.isActive?.() && typeof window.SpkCloud.signPath === "function") {
      selected = { ...selected, dataUrl: await window.SpkCloud.signPath(selected.storagePath) };
      state.selectedLogoSnapshot = selected;
      updateLogoPreview();
      if (await waitForImage(image)) return;
    }
    throw new Error("Gambar logo belum berhasil dimuat. Muat ulang workspace atau pilih logo lain, lalu coba cetak kembali.");
  }
  async function printDocument() {
    if (state.printing || state.saving || !validateForPrint()) return;
    state.printing = true;
    setBusy(true);
    const originalTitle = document.title;
    try {
      updatePreview();
      await prepareLogoForPrint();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      document.title = (value("#invNumber") + " " + value("#invCustomer") + " Invoice")
        .replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
      status("Invoice siap dicetak. Pilih “Simpan sebagai PDF” pada dialog cetak.");
      window.print();
    } catch (error) { status("Invoice tidak dapat disiapkan untuk dicetak: " + (error.message || error), true); }
    finally {
      document.title = originalTitle;
      state.printing = false;
      setBusy(false);
    }
  }
  async function setPage() {
    document.body.classList.remove("accessory-mode", "delivery-mode");
    document.body.classList.add("invoice-mode");
    $("#accessoryPage").hidden = true;
    $("#deliveryPage").hidden = true;
    $("#invoicePage").hidden = false;
    ["spkPageTab", "accessoryPageTab", "deliveryPageTab", "invoicePageTab"].forEach(id => {
      const node = $("#" + id);
      const active = id === "invoicePageTab";
      node.classList.toggle("active", active);
      node.setAttribute("aria-selected", String(active));
    });
    try {
      await loadRecords();
      if (!state.activeId && !value("#invNumber")) await startNew(false);
    } catch (error) {
      status(error.message || "Arsip invoice gagal dimuat.", true);
    }
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  }
  function bind() {
    $("#invoicePageTab").addEventListener("click", setPage);
    $("#pageNav").addEventListener("click", event => {
      if (event.target.closest("#invoicePageTab")) return;
      document.body.classList.remove("invoice-mode");
      $("#invoicePage").hidden = true;
      $("#invoicePageTab").classList.remove("active");
      $("#invoicePageTab").setAttribute("aria-selected", "false");
    });
    $("#invoiceEditor").addEventListener("input", updatePreview);
    $("#invoiceEditor").addEventListener("change", updatePreview);
    $("#invLogoSelect").addEventListener("change", () => { void selectInvoiceLogo(); });
    $("#invoiceAddItemBtn").addEventListener("click", () => {
      if ($("#invoiceItemRows").children.length >= 30) return status("Maksimal 30 item invoice.", true);
      addItemRow();
      updatePreview();
    });
    $("#invoiceNewBtn").addEventListener("click", () => { void startNew(true); });
    $("#invoiceSaveBtn").addEventListener("click", saveRecord);
    $("#invoicePrintBtn").addEventListener("click", printDocument);
    $("#invoiceRefreshBtn").addEventListener("click", () => loadRecords().catch(error => status(error.message || "Arsip gagal dimuat.", true)));
  }
  async function importRecords(rows) {
    if (!Array.isArray(rows) || !rows.length) return { added: 0, skipped: 0 };
    const context = getContext();
    let added = 0, skipped = 0;
    if (!context) {
      const existing = localRecords();
      const numbers = new Set(existing.map(row => String(row.invoice_no)));
      for (const row of rows) {
        if (!row || !row.invoice_no || !row.customer_name || !Array.isArray(row.items) || numbers.has(String(row.invoice_no))) {
          skipped++; continue;
        }
        const subtotal = Number(row.subtotal) || 0;
        const discount = Number(row.discount) || 0;
        const grandTotal = Number(row.grand_total);
        const downPayment = Number(row.down_payment) || 0;
        if (![subtotal, discount, grandTotal, downPayment].every(Number.isSafeInteger)
          || discount > subtotal || grandTotal !== Math.max(0, subtotal - discount)
          || downPayment > grandTotal) { skipped++; continue; }
        const copy = {
          ...row, id: makeId(), version: 1,
          invoice_no: String(row.invoice_no).slice(0, 64),
          customer_name: String(row.customer_name).slice(0, 200),
          items: row.items.slice(0, 30).map(item => ({
            description: String(item.description || "").slice(0, 300),
            quantity: Number(item.quantity) || 0,
            unit_price: Number(item.unit_price) || 0,
            line_total: Number(item.line_total) || 0
          })),
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null
        };
        existing.unshift(copy);
        numbers.add(copy.invoice_no);
        added++;
      }
      saveLocalRecords(existing);
      state.records = existing;
      renderHistory();
      return { added, skipped };
    }
    for (const row of rows) {
      if (!row || !row.invoice_no || !row.customer_name || !Array.isArray(row.items)) { skipped++; continue; }
      try {
        const subtotal = Number(row.subtotal) || 0;
        const discount = Number(row.discount) || 0;
        const grandTotal = Number(row.grand_total);
        const downPayment = Number(row.down_payment) || 0;
        if (![subtotal, discount, grandTotal, downPayment].every(Number.isSafeInteger)
          || discount > subtotal || grandTotal !== Math.max(0, subtotal - discount)
          || downPayment > grandTotal) throw new Error("Nilai total invoice tidak valid.");
        const copy = {
          workspace_id: context.workspaceId,
          invoice_no: String(row.invoice_no).slice(0, 64),
          version: 1,
          invoice_date: row.invoice_date || localDateIso(),
          payment_method: String(row.payment_method || "").slice(0, 80),
          sales_person: String(row.sales_person || "").slice(0, 160),
          customer_name: String(row.customer_name).slice(0, 200),
          customer_phone: String(row.customer_phone || "").slice(0, 80),
          items: row.items.slice(0, 30),
          subtotal, discount, grand_total: grandTotal, down_payment: downPayment,
          notes: String(row.notes || "").slice(0, 5000),
          bank_account: String(row.bank_account || "").slice(0, 300),
          selected_logo_id: row.selected_logo_id || row.selected_logo_snapshot?.id || null,
          selected_logo_label: String(row.selected_logo_label || row.selected_logo_snapshot?.label || "").slice(0, 40),
          selected_logo_storage_path: row.selected_logo_storage_path || row.selected_logo_snapshot?.storagePath || null,
          created_by: context.userId,
          deleted_at: row.deleted_at || null
        };
        const result = await context.client.from(TABLE).insert(copy).select("id").single();
        if (result.error) throw result.error;
        added++;
      } catch (error) { skipped++; console.warn("Invoice backup row skipped", row.invoice_no, error); }
    }
    await loadRecords();
    return { added, skipped };
  }
  function exportLocalRecords() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  }

  bind();
  void startNew(false, false);
  loadRecords().catch(error => status(error.message || "Arsip invoice gagal dimuat.", true));
  window.addEventListener("spkcloud:loaded", () => {
    const selectedId = state.selectedLogoSnapshot?.id || value("#invLogoSelect");
    renderLogoChoices(selectedId);
    if (selectedId && getSpkLogos().some(logo => logo.id === selectedId)) void selectInvoiceLogo();
    else updateLogoPreview();
    loadRecords().catch(error => status(error.message || "Arsip invoice gagal dimuat.", true));
  });
  window.SpkInvoice = { importRecords, exportLocalRecords, refresh: loadRecords };
})();