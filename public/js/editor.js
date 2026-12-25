/**
 * Sanitize untrusted/stored HTML before inserting into DOM to prevent XSS.
 */
export function sanitizeHtml(html) {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc
    .querySelectorAll("script, iframe, object, embed, style, link, meta, base, form, input, button, textarea, select, svg, math")
    .forEach((node) => node.remove());
  doc.querySelectorAll("*").forEach((node) => {
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      const val = (attr.value || "").replace(/[\u0000-\u0020]+/g, "").toLowerCase();
      if (
        name.startsWith("on") ||
        name === "srcdoc" ||
        name === "formaction" ||
        name === "action" ||
        name === "xlink:href"
      ) {
        node.removeAttribute(attr.name);
      } else if (
        (name === "href" || name === "src" || name === "srcset") &&
        (val.startsWith("javascript:") || val.startsWith("vbscript:") || val.startsWith("data:"))
      ) {
        node.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

/**
 * Rich-text editor controller with visualViewport mobile keyboard positioning
 * and live word/character/reading-time statistics.
 */
export function initEditor({ editorEl, toolbarEl, statsEls, onChange }) {
  function computeStats() {
    const rawText = (editorEl.innerText || "").replace(/\u00a0/g, " ").trim();
    const chars = rawText.length;
    const words = rawText ? rawText.split(/\s+/).filter(Boolean).length : 0;
    const mins = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;

    statsEls.words.textContent = `${words} ${words === 1 ? "word" : "words"}`;
    statsEls.chars.textContent = `${chars} ${chars === 1 ? "char" : "chars"}`;
    statsEls.read.textContent = `${mins} min read`;
  }

  function execCommand(cmd) {
    editorEl.focus();
    if (cmd === "heading") {
      const currentBlock = document.queryCommandValue("formatBlock").toLowerCase();
      document.execCommand("formatBlock", false, currentBlock === "h2" ? "p" : "h2");
    } else if (cmd === "blockquote") {
      const currentBlock = document.queryCommandValue("formatBlock").toLowerCase();
      document.execCommand("formatBlock", false, currentBlock === "blockquote" ? "p" : "blockquote");
    } else if (cmd === "quoteWrap") {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        const text = range.toString();
        if (text.length > 0) {
          document.execCommand("insertText", false, `"${text}"`);
        } else {
          document.execCommand("insertText", false, `""`);
          if (sel.rangeCount > 0) {
            const r = sel.getRangeAt(0).cloneRange();
            if (r.startContainer.nodeType === Node.TEXT_NODE && r.startOffset > 0) {
              r.setStart(r.startContainer, r.startOffset - 1);
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
            }
          }
        }
      }
    } else {
      document.execCommand(cmd, false, null);
    }
    updateToolbarState();
    computeStats();
    if (onChange) onChange();
  }

  function updateToolbarState() {
    const buttons = toolbarEl.querySelectorAll(".tb-btn[data-cmd]");
    const block = (document.queryCommandValue("formatBlock") || "").toLowerCase();
    for (const btn of buttons) {
      const cmd = btn.dataset.cmd;
      let isActive = false;
      if (cmd === "heading") {
        isActive = block === "h2" || block === "h3";
      } else if (cmd === "blockquote") {
        isActive = block === "blockquote";
      } else if (
        cmd === "bold" ||
        cmd === "italic" ||
        cmd === "underline" ||
        cmd === "strikeThrough" ||
        cmd === "insertUnorderedList" ||
        cmd === "insertOrderedList"
      ) {
        try {
          isActive = document.queryCommandState(cmd);
        } catch {
          isActive = false;
        }
      }
      btn.classList.toggle("active", isActive);
    }
  }

  // Prevent toolbar mousedown from stealing editor selection on desktop/mobile
  toolbarEl.addEventListener("mousedown", (e) => {
    const btn = e.target.closest(".tb-btn[data-cmd]");
    if (btn) {
      e.preventDefault();
      execCommand(btn.dataset.cmd);
    }
  });

  editorEl.addEventListener("input", () => {
    computeStats();
    updateToolbarState();
    if (onChange) onChange();
  });

  document.addEventListener("selectionchange", () => {
    if (document.activeElement === editorEl) {
      updateToolbarState();
    }
  });

  // Keep mobile rich-text toolbar positioned directly above the virtual keyboard
  if (window.visualViewport) {
    const updateKeyboardOffset = () => {
      const vv = window.visualViewport;
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty("--keyboard-offset", `${Math.round(offset)}px`);
    };
    window.visualViewport.addEventListener("resize", updateKeyboardOffset);
    window.visualViewport.addEventListener("scroll", updateKeyboardOffset);
  }

  return {
    computeStats,
    setContent(html) {
      editorEl.innerHTML = sanitizeHtml(html || "");
      computeStats();
    },
    getContent() {
      return {
        html: editorEl.innerHTML,
        text: (editorEl.innerText || "").replace(/\u00a0/g, " ").trim(),
      };
    },
  };
}
