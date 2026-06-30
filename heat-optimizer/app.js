// CoolSpot — AI heat-leak finder for rooms.
// Calls the Claude vision API directly from the browser. The user supplies
// their own Anthropic API key (kept in localStorage, sent only to Anthropic).

const MODEL = "claude-opus-4-8";
const API_URL = "https://api.anthropic.com/v1/messages";
const KEY_STORAGE = "coolspot_api_key";
const MAX_IMAGE_EDGE = 1024; // downscale before sending to keep cost/latency low

// ---- State ----
const state = {
  imageDataUrl: null, // full-res preview (data URL)
  sendBase64: null, // downscaled base64 (no prefix) sent to the API
  sendMediaType: "image/jpeg",
  unit: "C",
};

// ---- Elements ----
const $ = (id) => document.getElementById(id);
const els = {
  settingsBtn: $("settingsBtn"),
  settingsPanel: $("settingsPanel"),
  apiKeyInput: $("apiKeyInput"),
  saveKeyBtn: $("saveKeyBtn"),
  clearKeyBtn: $("clearKeyBtn"),
  keyStatus: $("keyStatus"),
  dropZone: $("dropZone"),
  fileInput: $("fileInput"),
  tempInput: $("tempInput"),
  notesInput: $("notesInput"),
  analyzeBtn: $("analyzeBtn"),
  formHint: $("formHint"),
  inputPanel: $("inputPanel"),
  resultsPanel: $("resultsPanel"),
  summary: $("summary"),
  resultImage: $("resultImage"),
  markerLayer: $("markerLayer"),
  findingsList: $("findingsList"),
  restartBtn: $("restartBtn"),
  loading: $("loading"),
  loadingText: $("loadingText"),
  errorBox: $("errorBox"),
};

// ---- API key handling ----
function getKey() {
  return localStorage.getItem(KEY_STORAGE) || "";
}
function refreshKeyStatus() {
  const key = getKey();
  els.keyStatus.textContent = key ? "✓ key saved" : "no key saved yet";
  els.apiKeyInput.value = key;
  updateAnalyzeState();
}
els.settingsBtn.addEventListener("click", () => {
  els.settingsPanel.classList.toggle("hidden");
});
els.saveKeyBtn.addEventListener("click", () => {
  const v = els.apiKeyInput.value.trim();
  if (!v) return;
  localStorage.setItem(KEY_STORAGE, v);
  refreshKeyStatus();
  els.settingsPanel.classList.add("hidden");
});
els.clearKeyBtn.addEventListener("click", () => {
  localStorage.removeItem(KEY_STORAGE);
  refreshKeyStatus();
});

// ---- Unit toggle ----
document.querySelectorAll(".unit").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".unit").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.unit = btn.dataset.unit;
  });
});

// ---- Image input ----
els.dropZone.addEventListener("click", () => els.fileInput.click());
els.fileInput.addEventListener("change", (e) => {
  if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
});
["dragover", "dragenter"].forEach((ev) =>
  els.dropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    els.dropZone.classList.add("dragover");
  })
);
["dragleave", "dragend", "drop"].forEach((ev) =>
  els.dropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    els.dropZone.classList.remove("dragover");
  })
);
els.dropZone.addEventListener("drop", (e) => {
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) handleFile(f);
});

function handleFile(file) {
  if (!file.type.startsWith("image/")) {
    showError("That doesn't look like an image file. Please choose a photo.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      // Downscale to a JPEG for the API; keep the original for a crisp preview.
      const { canvas } = downscale(img, MAX_IMAGE_EDGE);
      const jpegUrl = canvas.toDataURL("image/jpeg", 0.85);
      state.sendBase64 = jpegUrl.split(",")[1];
      state.sendMediaType = "image/jpeg";
      state.imageDataUrl = reader.result;
      showPreview(reader.result);
      updateAnalyzeState();
    };
    img.onerror = () => showError("Could not read that image. Try another photo.");
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function downscale(img, maxEdge) {
  let { width, height } = img;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  width = Math.round(width * scale);
  height = Math.round(height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(img, 0, 0, width, height);
  return { canvas, width, height };
}

function showPreview(dataUrl) {
  els.dropZone.classList.add("has-image");
  els.dropZone.innerHTML = "";
  const img = document.createElement("img");
  img.className = "preview";
  img.src = dataUrl;
  img.alt = "Selected room photo";
  els.dropZone.appendChild(img);
  const hint = document.createElement("p");
  hint.className = "muted small";
  hint.style.textAlign = "center";
  hint.style.margin = "8px 0 12px";
  hint.textContent = "Tap to choose a different photo";
  els.dropZone.appendChild(hint);
}

// ---- Form readiness ----
function updateAnalyzeState() {
  const hasImage = !!state.sendBase64;
  const hasTemp = els.tempInput.value.trim() !== "";
  const hasKey = !!getKey();
  els.analyzeBtn.disabled = !(hasImage && hasTemp && hasKey);
  const missing = [];
  if (!hasImage) missing.push("a photo");
  if (!hasTemp) missing.push("the temperature");
  if (!hasKey) missing.push("an API key (⚙️ Settings)");
  els.formHint.textContent = missing.length ? "Still need: " + missing.join(", ") + "." : "";
}
els.tempInput.addEventListener("input", updateAnalyzeState);

// ---- Analyze ----
els.analyzeBtn.addEventListener("click", runAnalysis);
els.restartBtn.addEventListener("click", () => {
  els.resultsPanel.classList.add("hidden");
  els.inputPanel.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
});

function buildPrompt() {
  const temp = els.tempInput.value.trim();
  const notes = els.notesInput.value.trim();
  return [
    `This is a photo of a room. The current temperature inside is ${temp}°${state.unit}` +
      (notes ? `, and the person notes: "${notes}".` : ".") +
      ` The room feels too warm and they want to lower the heat.`,
    "",
    "Carefully study the image and identify the specific physical things in THIS room that are letting heat in, trapping heat, or could be adjusted to cool the room down. Examples: blinds/curtains open to direct sun, a fan pointed the wrong way, a window that could be shaded or opened for cross-breeze, a heat-producing appliance or device, a radiator/vent, dark surfaces in sunlight, lamps giving off heat, poor airflow paths.",
    "",
    "For each weak point you find, give:",
    "- a short label,",
    "- a category (one of: sunlight, airflow, window, appliance, heating, insulation, other),",
    "- a severity (low, medium, or high) based on how much it likely affects the room temperature,",
    "- x and y coordinates of the spot in the image as PERCENTAGES (0-100), where x=0 is the left edge, x=100 the right edge, y=0 the top edge, y=100 the bottom edge,",
    "- a one-sentence description of the problem,",
    "- a concrete, actionable suggestion to reduce heat (e.g. 'Angle the fan ~30° to the right toward the seating area' or 'Close the blinds on this west-facing window during the afternoon').",
    "",
    "Only mark things actually visible in the photo. Aim for 2-6 of the most impactful weak points. Also give a one or two sentence overall summary.",
  ].join("\n");
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          label: { type: "string" },
          category: {
            type: "string",
            enum: ["sunlight", "airflow", "window", "appliance", "heating", "insulation", "other"],
          },
          severity: { type: "string", enum: ["low", "medium", "high"] },
          x: { type: "number" },
          y: { type: "number" },
          issue: { type: "string" },
          suggestion: { type: "string" },
        },
        required: ["label", "category", "severity", "x", "y", "issue", "suggestion"],
      },
    },
  },
  required: ["summary", "findings"],
};

async function runAnalysis() {
  hideError();
  setLoading(true);
  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": getKey(),
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2048,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: { type: "base64", media_type: state.sendMediaType, data: state.sendBase64 },
              },
              { type: "text", text: buildPrompt() },
            ],
          },
        ],
        output_config: { format: { type: "json_schema", schema: SCHEMA } },
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || `Request failed (${res.status}).`;
      throw new Error(friendlyApiError(res.status, msg));
    }
    if (data.stop_reason === "refusal") {
      throw new Error("Claude declined to analyze this image. Try a different photo of the room.");
    }

    const textBlock = (data.content || []).find((b) => b.type === "text");
    if (!textBlock) throw new Error("No analysis was returned. Please try again.");

    let parsed;
    try {
      parsed = JSON.parse(textBlock.text);
    } catch (e) {
      throw new Error("Could not read the analysis result. Please try again.");
    }

    renderResults(parsed);
  } catch (err) {
    showError(err.message || String(err));
  } finally {
    setLoading(false);
  }
}

function friendlyApiError(status, msg) {
  if (status === 401) return "Your API key was rejected. Check it in ⚙️ Settings.\n\n" + msg;
  if (status === 403) return "This API key doesn't have access to " + MODEL + ".\n\n" + msg;
  if (status === 429) return "Rate limited by the API. Wait a moment and try again.\n\n" + msg;
  if (status >= 500) return "Anthropic's API had a server error. Try again shortly.\n\n" + msg;
  return msg;
}

// ---- Render ----
function renderResults(result) {
  const findings = Array.isArray(result.findings) ? result.findings : [];
  els.summary.textContent =
    result.summary ||
    (findings.length ? "Here are the weak points found in your room." : "No clear weak points were found.");

  els.resultImage.src = state.imageDataUrl;
  els.markerLayer.innerHTML = "";
  els.findingsList.innerHTML = "";

  findings.forEach((f, i) => {
    const n = i + 1;
    const sev = ["low", "medium", "high"].includes(f.severity) ? f.severity : "medium";
    const x = clamp(Number(f.x), 0, 100);
    const y = clamp(Number(f.y), 0, 100);

    // Marker on the image
    const marker = document.createElement("button");
    marker.className = `marker ${sev}`;
    marker.style.left = x + "%";
    marker.style.top = y + "%";
    marker.textContent = n;
    marker.title = f.label || `Weak point ${n}`;
    marker.addEventListener("click", () => focusFinding(n));
    els.markerLayer.appendChild(marker);

    // List item
    const li = document.createElement("li");
    li.className = "finding";
    li.id = "finding-" + n;
    li.innerHTML = `
      <div class="finding-head">
        <span class="badge ${sev}">${n}</span>
        <span class="finding-title"></span>
        <span class="sev-tag">${sev}${f.category ? " · " + f.category : ""}</span>
      </div>
      <p class="finding-issue"></p>
      <p class="finding-fix"><strong>Try:</strong> <span></span></p>
    `;
    li.querySelector(".finding-title").textContent = f.label || `Weak point ${n}`;
    li.querySelector(".finding-issue").textContent = f.issue || "";
    li.querySelector(".finding-fix span").textContent = f.suggestion || "";
    li.addEventListener("click", () => focusFinding(n));
    els.findingsList.appendChild(li);
  });

  if (!findings.length) {
    const li = document.createElement("li");
    li.className = "finding";
    li.textContent =
      "No specific weak points were detected. The room may already be well set up, or the photo may not show the main heat sources.";
    els.findingsList.appendChild(li);
  }

  els.inputPanel.classList.add("hidden");
  els.resultsPanel.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function focusFinding(n) {
  document.querySelectorAll(".marker").forEach((m) => m.classList.remove("active"));
  document.querySelectorAll(".finding").forEach((f) => f.classList.remove("active"));
  const marker = els.markerLayer.children[n - 1];
  const li = document.getElementById("finding-" + n);
  if (marker) marker.classList.add("active");
  if (li) {
    li.classList.add("active");
    li.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function clamp(v, lo, hi) {
  if (Number.isNaN(v)) return (lo + hi) / 2;
  return Math.max(lo, Math.min(hi, v));
}

// ---- UI helpers ----
function setLoading(on) {
  els.loading.classList.toggle("hidden", !on);
  els.analyzeBtn.disabled = on || els.analyzeBtn.disabled;
  if (on) {
    els.loadingText.textContent = "Looking for heat leaks…";
  } else {
    updateAnalyzeState();
  }
}
function showError(msg) {
  els.errorBox.textContent = msg;
  els.errorBox.classList.remove("hidden");
  els.errorBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function hideError() {
  els.errorBox.classList.add("hidden");
  els.errorBox.textContent = "";
}

// ---- Init ----
refreshKeyStatus();
updateAnalyzeState();
