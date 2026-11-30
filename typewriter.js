/* Typewriter intro: types out every [data-typewriter] block once on page load.
   - The text is already in the page (good for search engines and no-JS visitors);
     this only hides it and reveals it one character at a time.
   - Characters keep their final positions while hidden, so nothing reflows as it types.
   - Click, tap, or press any key to skip to the end.
   - Skipped entirely for visitors who ask for reduced motion. */
(function () {
  var root = document.documentElement;
  var blocks = document.querySelectorAll("[data-typewriter]");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!blocks.length || reduce) {
    root.classList.remove("tw-pending");
    return;
  }

  var HEADING_MS = 70;   // per character in the "hi, i'm matt," line
  var BODY_MS = 3;       // per character everywhere else
  var PAUSES = { ".": 70, ",": 30, ":": 50 };
  var BLOCK_PAUSE = 150; // between paragraphs / blocks

  var chars = [];        // { el, at } — `at` is when (ms) the character appears
  var runs = [];         // { span, text } — to restore plain text afterwards
  var t = 0;

  function wrapTextNodes(container, isHeading) {
    var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    var nodes = [];
    while (walker.nextNode()) {
      if (walker.currentNode.nodeValue.trim()) nodes.push(walker.currentNode);
    }
    nodes.forEach(function (node) {
      var text = node.nodeValue.replace(/\s+/g, " ");
      var run = document.createElement("span");
      run.className = "tw-run";
      for (var i = 0; i < text.length; i++) {
        var ch = document.createElement("span");
        ch.className = "tw";
        ch.textContent = text[i];
        run.appendChild(ch);
        t += isHeading ? HEADING_MS : BODY_MS;
        chars.push({ el: ch, at: t });
        t += PAUSES[text[i]] || 0;
      }
      node.parentNode.replaceChild(run, node);
      runs.push({ span: run, text: node.nodeValue });
    });
  }

  blocks.forEach(function (block) {
    var parts = block.children.length ? block.children : [block];
    Array.prototype.forEach.call(parts, function (part) {
      wrapTextNodes(part, /^H[1-6]$/.test(part.tagName));
      t += BLOCK_PAUSE;
    });
  });

  root.classList.remove("tw-pending");

  var shown = 0;
  var cursor = null;
  var start = null;
  var done = false;

  function moveCursor(el) {
    if (cursor) cursor.classList.remove("tw-cursor");
    cursor = el;
    if (cursor) cursor.classList.add("tw-cursor");
  }

  function finish() {
    if (done) return;
    done = true;
    moveCursor(null);
    // Put the original text nodes back so the page is plain HTML again.
    runs.forEach(function (r) {
      r.span.parentNode.replaceChild(document.createTextNode(r.text), r.span);
    });
    // Leave a blinking caret at the end of the bio.
    var last = document.querySelector(".bio > :last-child");
    if (last) {
      var caret = document.createElement("span");
      caret.className = "caret";
      caret.setAttribute("aria-hidden", "true");
      last.appendChild(caret);
    }
    window.removeEventListener("keydown", finish);
    window.removeEventListener("pointerdown", finish);
  }

  function tick(now) {
    if (done) return;
    if (start === null) start = now;
    var elapsed = now - start;
    while (shown < chars.length && chars[shown].at <= elapsed) {
      chars[shown].el.classList.add("on");
      shown++;
    }
    if (shown >= chars.length) return finish();
    moveCursor(chars[shown].el);
    requestAnimationFrame(tick);
  }

  window.addEventListener("keydown", finish);
  window.addEventListener("pointerdown", finish);

  // Wait for the web font so the text doesn't jump when it swaps in.
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () {
    requestAnimationFrame(tick);
  });
})();
