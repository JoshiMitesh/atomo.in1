(function () {
  "use strict";

  var page = document.querySelector(".asnn-page");
  if (!page) return;

  var revealEls = page.querySelectorAll(".reveal");
  if (revealEls.length && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach(function (el) {
      io.observe(el);
    });
  } else {
    revealEls.forEach(function (el) {
      el.classList.add("in");
    });
  }

  setupCodeTyping();

  function setupCodeTyping() {
    var pre = page.querySelector(".code-panel pre");
    var panel = page.querySelector(".code-panel");
    if (!pre || !panel) return;

    var reduceMotion =
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Flatten the highlighted markup into a stream of characters,
    // each remembering the syntax class of its wrapping span.
    var tokens = [];
    (function walk(node) {
      for (var i = 0; i < node.childNodes.length; i++) {
        var child = node.childNodes[i];
        if (child.nodeType === 3) {
          var cls = node !== pre && node.nodeType === 1 ? node.className : "";
          var text = child.nodeValue;
          for (var c = 0; c < text.length; c++) {
            tokens.push({ ch: text.charAt(c), cls: cls });
          }
        } else if (child.nodeType === 1) {
          walk(child);
        }
      }
    })(pre);

    if (!tokens.length) return;

    var fullHTML = pre.innerHTML;

    // Lock in the final height so the layout never jumps while typing.
    pre.style.minHeight = pre.offsetHeight + "px";

    if (reduceMotion) return;

    function escapeHTML(str) {
      return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    }

    function render(count) {
      var html = "";
      var openCls = null;
      var buffer = "";
      function flush() {
        if (!buffer) return;
        if (openCls) {
          html += '<span class="' + openCls + '">' + escapeHTML(buffer) + "</span>";
        } else {
          html += escapeHTML(buffer);
        }
        buffer = "";
      }
      for (var i = 0; i < count; i++) {
        var t = tokens[i];
        if (t.cls !== openCls) {
          flush();
          openCls = t.cls;
        }
        buffer += t.ch;
      }
      flush();
      pre.innerHTML = html + '<span class="type-caret" aria-hidden="true"></span>';
    }

    var started = false;
    function startTyping() {
      if (started) return;
      started = true;
      panel.classList.add("is-typing");
      var i = 0;
      render(0);
      (function tick() {
        i++;
        render(i);
        if (i >= tokens.length) {
          panel.classList.remove("is-typing");
          return;
        }
        var justTyped = tokens[i - 1].ch;
        var delay = 15 + Math.random() * 20;
        if (justTyped === "\n") delay += 150;
        else if (justTyped === "." || justTyped === "(") delay += 30;
        setTimeout(tick, delay);
      })();
    }

    if ("IntersectionObserver" in window) {
      var codeIO = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              codeIO.unobserve(entry.target);
              startTyping();
            }
          });
        },
        { threshold: 0.35 }
      );
      codeIO.observe(panel);
    } else {
      startTyping();
    }
  }

  var latencyEl = document.getElementById("latencyReadout");
  var fpsEl = document.getElementById("fpsReadout");
  if (latencyEl && fpsEl) {
    setInterval(function () {
      var latency = (7.8 + Math.random() * 1.6).toFixed(1);
      var fps = 106 + Math.floor(Math.random() * 14);
      latencyEl.textContent = latency + "ms";
      fpsEl.textContent = fps + " fps";
    }, 1400);
  }
})();
