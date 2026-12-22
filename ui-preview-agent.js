"use strict";
(() => {
  const params = new URLSearchParams(window.location.search);
  if (params.get("ui-preview") !== "1" || window.parent === window) return;

  const CHANNEL = "UNITEE_UI_PREVIEW";
  let selectionMode = true;
  let overrides = new Map();
  let applying = false;
  let scanQueued = false;

  function send(type, payload = {}) {
    window.parent.postMessage({ channel: CHANNEL, type, payload }, window.location.origin);
  }

  function ignored(element) {
    return Boolean(element.closest(
      "script,style,textarea,input,select,option,svg,canvas,pre,code,iframe,[contenteditable='true']," +
      ".toast,.modal,.modal-backdrop,.dropdown-menu,.select-options," +
      ".accessory-preview-card,.delivery-preview-card,.invoice-preview-side," +
      "#accessoryPrintDocument,#deliveryPrintDocument,#invoiceDocument"
    ));
  }

  function allowed(node, includeHidden = false) {
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.parentElement) return false;
    const element = node.parentElement;
    const value = node.nodeValue || "";
    if (!value.trim() || value.length > 2000) return false;
    if (ignored(element) || element.isContentEditable) return false;
    if (!includeHidden && element.getClientRects().length === 0) return false;
    return true;
  }

  function directTextNodes(element) {
    return [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE);
  }

  function segment(element) {
    if (element.id) return "#" + element.id;
    const parent = element.parentElement;
    if (!parent) return element.tagName.toLowerCase();
    const siblings = [...parent.children].filter(node => node.tagName === element.tagName);
    return element.tagName.toLowerCase() + ":nth-of-type(" + (siblings.indexOf(element) + 1) + ")";
  }

  function elementPath(element) {
    const parts = [];
    let current = element;
    while (current && current !== document.body && current !== document.documentElement) {
      parts.unshift(segment(current));
      if (current.id) break;
      current = current.parentElement;
    }
    return "body" + (parts.length ? " > " + parts.join(" > ") : "");
  }

  function keyFor(node) {
    if (!node?.parentElement) return "";
    const index = directTextNodes(node.parentElement).indexOf(node);
    if (index < 0) return "";
    return elementPath(node.parentElement) + "::text[" + index + "]";
  }

  function collect(includeHidden = false) {
    const nodes = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (allowed(node, includeHidden)) nodes.push(node);
    }
    return nodes;
  }

  function scan() {
    const items = collect().map(node => ({
      key: keyFor(node),
      text: (node.nodeValue || "").trim().replace(/\s+/g, " "),
      tag: node.parentElement?.tagName?.toLowerCase() || "text",
      changed: overrides.has(keyFor(node))
    })).filter(item => item.key && item.text);
    send("SCAN_RESULT", { items });
  }

  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    window.requestAnimationFrame(() => {
      scanQueued = false;
      applyOverrides();
      scan();
    });
  }

  function findNode(key, includeHidden = false) {
    return collect(includeHidden).find(node => keyFor(node) === key) || null;
  }

  function applyOverrides() {
    if (applying || !overrides.size) return;
    applying = true;
    try {
      collect(true).forEach(node => {
        const record = overrides.get(keyFor(node));
        if (record && node.nodeValue !== record.override_text) {
          node.nodeValue = record.override_text;
        }
      });
    } finally {
      applying = false;
    }
  }

  function selected(node) {
    if (!allowed(node, true)) return;
    const key = keyFor(node);
    if (!key) return;
    node.parentElement.scrollIntoView({ block: "nearest", behavior: "smooth" });
    send("SELECTED", {
      key,
      text: node.nodeValue,
      tag: node.parentElement.tagName.toLowerCase(),
      path: key,
      changed: overrides.has(key)
    });
  }

  function textNodeAtPoint(event) {
    let range = null;
    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(event.clientX, event.clientY);
      if (range?.startContainer?.nodeType === Node.TEXT_NODE && allowed(range.startContainer)) {
        return range.startContainer;
      }
    }
    if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(event.clientX, event.clientY);
      if (pos?.offsetNode?.nodeType === Node.TEXT_NODE && allowed(pos.offsetNode)) {
        return pos.offsetNode;
      }
    }
    let target = event.target;
    while (target && target !== document.body) {
      if (target.nodeType === Node.ELEMENT_NODE) {
        const direct = directTextNodes(target).find(node => allowed(node));
        if (direct && target.children.length === 0) return direct;
      }
      target = target.parentElement;
    }
    return null;
  }

  function setOverride(payload) {
    if (!payload?.key || typeof payload.override_text !== "string") return;
    overrides.set(payload.key, payload);
    const node = findNode(payload.key, true);
    if (node) node.nodeValue = payload.override_text;
    scheduleScan();
  }

  function handleMessage(event) {
    if (event.source !== window.parent || event.origin !== window.location.origin) return;
    const message = event.data;
    if (!message || message.channel !== CHANNEL) return;
    const payload = message.payload || {};

    switch (message.type) {
      case "SET_MODE":
        selectionMode = Boolean(payload.selectionMode);
        document.body.classList.toggle("ui-preview-select-mode", selectionMode);
        send("MODE_CHANGED", { selectionMode });
        break;
      case "SCAN":
        scan();
        break;
      case "SELECT_ELEMENT": {
        const node = findNode(payload.key, true);
        if (node) selected(node);
        else send("SELECT_NOT_FOUND", { key: payload.key });
        break;
      }
      case "APPLY_ALL":
        overrides = new Map((payload.items || []).map(item => [item.element_key, {
          key: item.element_key,
          original_text: item.original_text,
          override_text: item.override_text
        }]));
        applyOverrides();
        scan();
        break;
      case "APPLY_ONE":
        setOverride(payload);
        break;
      case "PREVIEW_TEXT": {
        const node = findNode(payload.key, true);
        if (node) node.nodeValue = payload.text;
        break;
      }
      case "RESTORE_ONE": {
        const node = findNode(payload.key, true);
        if (node) node.nodeValue = payload.text;
        overrides.delete(payload.key);
        scan();
        break;
      }
      case "CANCEL_PREVIEW": {
        const node = findNode(payload.key, true);
        if (node) node.nodeValue = payload.text;
        break;
      }
      case "RESTORE_ALL":
        collect(true).forEach(node => {
          const record = overrides.get(keyFor(node));
          if (record) node.nodeValue = record.original_text;
        });
        overrides.clear();
        scan();
        break;
    }
  }

  window.addEventListener("message", handleMessage);
  document.addEventListener("click", event => {
    if (!selectionMode) return;
    const node = textNodeAtPoint(event);
    if (!node) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    selected(node);
  }, true);

  const observer = new MutationObserver(() => {
    if (!applying) scheduleScan();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["hidden", "class", "style", "aria-hidden"]
  });

  send("READY", { href: window.location.href });
  scan();
  window.setTimeout(() => send("READY", { href: window.location.href }), 600);
})();
