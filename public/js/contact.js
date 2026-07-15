(function () {
  const form = document.getElementById("contact-form");
  if (!form) return;

  const statusEl = document.getElementById("contact-status");
  const interest = document.getElementById("interest");
  const defaultInterest = form.dataset.defaultInterest || "general";
  const googleScriptUrl =
    form.dataset.googleScriptUrl || window.ATOMO_CONTACT_SCRIPT_URL || "";

  if (interest) interest.value = defaultInterest;

  const INTEREST_LABELS = {
    general: "General inquiry",
    demo: "Request a demo",
    enterprise: "Discuss a deployment",
    product: "Product inquiry",
    specs: "Get specifications",
    partnership: "Partner enquiry",
    developer: "Developer access",
    media: "Media inquiry",
    career: "Careers",
    support: "Technical support",
  };

  function formatValidationErrors(details) {
    if (!details || typeof details !== "object") return "";
    const messages = [];
    for (const field of Object.values(details)) {
      if (Array.isArray(field)) messages.push(...field);
    }
    return messages.join(" ");
  }

  function showError(message) {
    statusEl.textContent = message;
    statusEl.classList.remove("hidden", "is-success");
    statusEl.classList.add("is-error");
    statusEl.setAttribute("role", "alert");
  }

  function showSuccess() {
    statusEl.textContent = "Thank you. Your message has been received. The Atomo team will respond shortly.";
    statusEl.classList.remove("hidden", "is-error");
    statusEl.classList.add("is-success");
    statusEl.setAttribute("role", "status");
    form.reset();
    if (interest) interest.value = defaultInterest;
  }

  function validateClient(data) {
    const name = (data.name || "").trim();
    const email = (data.email || "").trim();
    const country = (data.country || "").trim();
    const useCase = (data.useCase || "").trim();

    if (name.length < 2) return "Full name must be at least 2 characters.";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid email address.";
    if (country.length < 2) return "Country must be at least 2 characters.";
    if (useCase.length < 10) return "Please describe your use case in at least 10 characters.";
    return "";
  }

  function formatGooglePayload(data) {
    const interestValue = data.interest || defaultInterest;
    return {
      timestamp: new Date().toISOString(),
      name: (data.name || "").trim(),
      company: (data.company || "").trim(),
      email: (data.email || "").trim(),
      phone: (data.phone || "").trim(),
      city: (data.city || "").trim(),
      country: (data.country || "").trim(),
      interest: interestValue,
      interestLabel: INTEREST_LABELS[interestValue] || interestValue,
      useCase: (data.useCase || "").trim(),
      source: "contact_form",
      ip: "",
    };
  }

  function parseGoogleResponse(text) {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  async function submitViaGoogleScript(data) {
    if (!googleScriptUrl) {
      throw new Error("Unable to send message.");
    }

    if ((data.website || "").trim()) {
      return;
    }

    const payload = formatGooglePayload(data);
    const params = new URLSearchParams(payload);
    const url = `${googleScriptUrl}?${params.toString()}`;

    try {
      const response = await fetch(url, { method: "GET", redirect: "follow" });
      const text = await response.text().catch(function () {
        return "";
      });
      const json = parseGoogleResponse(text);

      if (response.ok && json && json.saved) {
        return;
      }
    } catch {
      // Browser CORS can block reading the response — fall back to iframe submit.
    }

    await submitViaGoogleIframe(payload);
  }

  function submitViaGoogleIframe(payload) {
    return new Promise(function (resolve, reject) {
      const iframeName = "atomo-contact-" + Date.now();
      const iframe = document.createElement("iframe");
      iframe.name = iframeName;
      iframe.style.cssText = "display:none;width:0;height:0;border:0";
      document.body.appendChild(iframe);

      const tempForm = document.createElement("form");
      tempForm.method = "GET";
      tempForm.action = googleScriptUrl;
      tempForm.target = iframeName;

      Object.entries(payload).forEach(function ([key, value]) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = key;
        input.value = value;
        tempForm.appendChild(input);
      });

      document.body.appendChild(tempForm);
      tempForm.submit();

      window.setTimeout(function () {
        tempForm.remove();
        iframe.remove();
        resolve();
      }, 1500);
    });
  }

  async function submitViaApi(data) {
    const response = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const payload = await response.json().catch(function () {
      return null;
    });

    if (!response.ok) {
      const detailMsg = payload && formatValidationErrors(payload.details);
      throw new Error(detailMsg || (payload && payload.error) || "Unable to send message.");
    }
  }

  async function submitContact(data) {
    try {
      await submitViaApi(data);
      return;
    } catch (apiError) {
      if (!googleScriptUrl) {
        throw apiError;
      }
    }

    await submitViaGoogleScript(data);
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    statusEl.classList.add("hidden");
    statusEl.classList.remove("is-success", "is-error");
    statusEl.removeAttribute("role");

    const data = Object.fromEntries(new FormData(form).entries());
    const clientError = validateClient(data);
    if (clientError) {
      showError(clientError);
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "Sending…";

    try {
      await submitContact(data);
      showSuccess();
    } catch (error) {
      showError(error.message || "Something went wrong.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Send message";
    }
  });
})();
